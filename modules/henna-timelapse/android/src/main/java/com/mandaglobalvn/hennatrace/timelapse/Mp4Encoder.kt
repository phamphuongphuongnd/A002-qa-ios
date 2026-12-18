package com.mandaglobalvn.hennatrace.timelapse

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.util.Log
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * JPEG files → H.264 MP4 (video only) with MediaCodec + MediaMuxer: all at once (encode) or one frame at a time
 * while recording (StreamEncoder).
 *
 * Input goes through `getInputImage()` (YUV_420_888 "flexible"), so the plane layout (I420 / NV12 / NV21, strides)
 * is whatever this phone's encoder wants. Presentation times are exact (frame i at i / fps s) — unlike an input
 * Surface, whose timestamps come from the wall clock. Frames that can't be decoded are skipped (counted), so one
 * damaged file doesn't lose the whole timelapse.
 */
object Mp4Encoder {
  class Cancelled : Exception("cancelled")

  data class Result(val path: String, val durationMs: Long, val frames: Int, val width: Int, val height: Int, val skipped: Int)

  private const val MIME = MediaFormat.MIMETYPE_VIDEO_AVC
  private const val TIMEOUT_US = 10_000L
  private const val TAG = "HennaTimelapse"

  /** Output size: long side ≤ longSide (no upscale), both sides multiples of 16 (encoder-safe). */
  fun outputSize(srcW: Int, srcH: Int, longSide: Int): Pair<Int, Int> {
    val k = minOf(1.0, longSide.toDouble() / max(srcW, srcH))
    fun align(v: Double) = max(16, ((v / 16.0).roundToInt()) * 16)
    return Pair(align(srcW * k), align(srcH * k))
  }

  /** Batch form: every frame of the list into one MP4 (recovered frames, "Try again"). */
  fun encode(
    frames: List<String>,
    outPath: String,
    fps: Int,
    longSide: Int,
    isCancelled: () -> Boolean,
    onProgress: (done: Int, total: Int) -> Unit,
  ): Result {
    val enc = StreamEncoder(outPath, fps, longSide, isCancelled)
    var ok = false
    try {
      for ((i, path) in frames.withIndex()) {
        if (isCancelled()) throw Cancelled()
        enc.add(path)
        onProgress(i + 1, frames.size)
      }
      val r = enc.finish()
      ok = true
      return r
    } finally {
      if (!ok) enc.abort()
    }
  }

  /**
   * One MP4 written frame by frame: add() as each JPEG arrives (while recording, so the video is ready a moment after
   * Stop), finish() closes it, abort() drops it. The encoder opens on the first readable frame (its size decides the
   * video size). Not thread-safe: one thread calls add / finish / abort. Writes ".<name>.part" next to the output and
   * renames it when finished, so a killed app never leaves a half MP4 under the real name.
   */
  class StreamEncoder(
    private val outPath: String,
    private val fps: Int,
    private val longSide: Int,
    private val isCancelled: () -> Boolean = { false },
  ) {
    private var codec: MediaCodec? = null
    private var muxer: MediaMuxer? = null
    private var tmp: File? = null
    private var w = 0
    private var h = 0
    private var rotate = false
    private var frameBmp: Bitmap? = null
    private var canvas: Canvas? = null
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private var argb = IntArray(0)
    private val info = MediaCodec.BufferInfo()
    private var track = -1
    private var muxing = false
    private var closed = false
    var written = 0
      private set
    var skipped = 0
      private set

    /** Encodes one JPEG; false = skipped (unreadable). Throws on encoder / disk failure (the stream is then dead). */
    fun add(path: String): Boolean {
      check(!closed) { "stream closed" }
      val b = boundsOf(path)
      if (b == null) {
        val f = File(path)
        Log.w(TAG, "skip frame (no bounds): $path exists=${f.exists()} size=${f.length()}")
        skipped++
        return false
      }
      if (codec == null) open(b.first, b.second)
      val bmp = decode(path, b, w, h, rotate)
      if (bmp == null) {
        skipped++
        return false
      }
      val c = codec!!
      drawCover(canvas!!, paint, bmp, w, h, rotate)
      bmp.recycle()
      frameBmp!!.getPixels(argb, 0, w, 0, 0, w, h)
      var inIdx: Int
      do {
        if (isCancelled()) throw Cancelled()
        inIdx = c.dequeueInputBuffer(TIMEOUT_US)
        if (inIdx < 0) drain(false)
      } while (inIdx < 0)
      val image = c.getInputImage(inIdx) ?: throw IllegalStateException("Encoder gives no input image")
      YuvWriter.write(argb, w, h, image)
      c.queueInputBuffer(inIdx, 0, w * h * 3 / 2, written.toLong() * 1_000_000L / fps, 0)
      written++
      drain(false)
      return true
    }

    /** Ends the stream and moves the MP4 to outPath. Throws IllegalArgumentException("No readable frame") if empty. */
    fun finish(): Result {
      check(!closed) { "stream closed" }
      val c = codec
      if (c == null || written == 0) {
        abort()
        throw IllegalArgumentException("No readable frame")
      }
      var ok = false
      try {
        var eosIdx: Int
        do {
          eosIdx = c.dequeueInputBuffer(TIMEOUT_US)
          if (eosIdx < 0) drain(false)
        } while (eosIdx < 0)
        c.queueInputBuffer(eosIdx, 0, 0, written.toLong() * 1_000_000L / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
        drain(true)
        ok = true
      } finally {
        release(ok)
      }
      val out = File(outPath)
      val part = tmp!!
      out.delete()
      if (!part.renameTo(out)) {
        part.copyTo(out, overwrite = true)
        part.delete()
      }
      val outW = if (rotate) h else w
      val outH = if (rotate) w else h
      return Result(out.absolutePath, written.toLong() * 1000L / fps, written, outW, outH, skipped)
    }

    /** Drops the stream and its partial file. Safe to call twice. */
    fun abort() {
      if (closed) return
      release(false)
    }

    private fun open(srcW: Int, srcH: Int) {
      var (ow, oh) = outputSize(srcW, srcH, longSide)
      val c = MediaCodec.createEncoderByType(MIME)
      // Portrait sizes some encoders reject (width < height): encode landscape + rotation hint instead.
      val caps = c.codecInfo.getCapabilitiesForType(MIME).videoCapabilities
      if (caps != null && !caps.isSizeSupported(ow, oh)) {
        if (caps.isSizeSupported(oh, ow)) {
          rotate = true
          val t = ow
          ow = oh
          oh = t
        } else {
          c.release()
          throw IllegalStateException("Encoder does not support ${ow}x$oh")
        }
      }
      w = ow
      h = oh
      val format = MediaFormat.createVideoFormat(MIME, w, h).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
        // ~0.12 bit per pixel per frame at 30 fps: crisp lines, ~2.5 Mbit/s at 576x1280.
        setInteger(MediaFormat.KEY_BIT_RATE, max(1_000_000, (w * h * fps * 0.12).toInt()))
        setInteger(MediaFormat.KEY_FRAME_RATE, fps)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
      }
      codec = c
      try {
        c.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val out = File(outPath)
        out.parentFile?.mkdirs()
        val part = File(out.parentFile, ".${out.name}.part")
        part.delete()
        tmp = part
        val m = MediaMuxer(part.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        if (rotate) m.setOrientationHint(90)
        muxer = m
        frameBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also { canvas = Canvas(it) }
        argb = IntArray(w * h)
        c.start()
      } catch (e: Throwable) {
        release(false)
        throw e
      }
    }

    private fun drain(endOfStream: Boolean) {
      val c = codec ?: return
      val m = muxer ?: return
      while (true) {
        val idx = c.dequeueOutputBuffer(info, if (endOfStream) TIMEOUT_US else 0)
        when {
          idx == MediaCodec.INFO_TRY_AGAIN_LATER -> if (!endOfStream) return
          idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            check(!muxing) { "format changed twice" }
            track = m.addTrack(c.outputFormat)
            m.start()
            muxing = true
          }
          idx >= 0 -> {
            val buf = c.getOutputBuffer(idx)!!
            if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
            if (info.size > 0 && muxing) {
              buf.position(info.offset)
              buf.limit(info.offset + info.size)
              m.writeSampleData(track, buf, info)
            }
            c.releaseOutputBuffer(idx, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
          }
        }
      }
    }

    private fun release(ok: Boolean) {
      closed = true
      frameBmp?.recycle()
      frameBmp = null
      codec?.let { c ->
        try { c.stop() } catch (_: Throwable) {}
        try { c.release() } catch (_: Throwable) {}
      }
      codec = null
      var stopError: Throwable? = null
      muxer?.let { m ->
        try { if (muxing) m.stop() } catch (e: Throwable) { stopError = e }
        try { m.release() } catch (_: Throwable) {}
      }
      muxer = null
      if (!ok || stopError != null) tmp?.delete()
      if (ok && stopError != null) throw stopError!!
    }
  }

  private fun boundsOf(path: String): Pair<Int, Int>? {
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, o)
    return if (o.outWidth > 0 && o.outHeight > 0) Pair(o.outWidth, o.outHeight) else null
  }

  /** Decodes at the smallest power-of-two sample that still covers the output (fast + low memory). */
  private fun decode(path: String, b: Pair<Int, Int>, w: Int, h: Int, rotate: Boolean): Bitmap? {
    val (tw, th) = if (rotate) Pair(h, w) else Pair(w, h)
    var sample = 1
    while (b.first / (sample * 2) >= tw && b.second / (sample * 2) >= th) sample *= 2
    val o = BitmapFactory.Options().apply {
      inSampleSize = sample
      inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    return try {
      BitmapFactory.decodeFile(path, o).also { if (it == null) Log.w(TAG, "skip frame (decode null): $path") }
    } catch (e: Throwable) {
      Log.w(TAG, "skip frame (${e.javaClass.simpleName}): $path ${e.message}")
      null
    }
  }

  /** Scale-to-cover (centre crop) into w×h, rotated 90° clockwise when encoding a portrait frame as landscape. */
  private fun drawCover(canvas: Canvas, paint: Paint, src: Bitmap, w: Int, h: Int, rotate: Boolean) {
    canvas.drawColor(Color.BLACK)
    val m = Matrix()
    val sw = src.width.toFloat()
    val sh = src.height.toFloat()
    if (!rotate) {
      val k = max(w / sw, h / sh)
      m.postScale(k, k)
      m.postTranslate((w - sw * k) / 2f, (h - sh * k) / 2f)
    } else {
      // Portrait source into a landscape buffer: rotate −90° here, the muxer's +90° hint turns it back.
      val k = max(w / sh, h / sw)
      m.postTranslate(-sw / 2f, -sh / 2f)
      m.postRotate(-90f)
      m.postScale(k, k)
      m.postTranslate(w / 2f, h / 2f)
    }
    canvas.drawBitmap(src, m, paint)
  }
}
