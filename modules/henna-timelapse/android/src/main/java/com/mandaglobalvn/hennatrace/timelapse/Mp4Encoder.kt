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
 * JPEG files → H.264 MP4 (video only) with MediaCodec + MediaMuxer.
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

  fun encode(
    frames: List<String>,
    outPath: String,
    fps: Int,
    longSide: Int,
    isCancelled: () -> Boolean,
    onProgress: (done: Int, total: Int) -> Unit,
  ): Result {
    val first = frames.firstNotNullOfOrNull { p -> boundsOf(p) } ?: throw IllegalArgumentException("No readable frame")
    var (w, h) = outputSize(first.first, first.second, longSide)

    val codec = MediaCodec.createEncoderByType(MIME)
    // Portrait sizes some encoders reject (width < height): encode landscape + rotation hint instead.
    val caps = codec.codecInfo.getCapabilitiesForType(MIME).videoCapabilities
    var rotate = false
    if (caps != null && !caps.isSizeSupported(w, h)) {
      if (caps.isSizeSupported(h, w)) {
        rotate = true
        val t = w; w = h; h = t
      } else {
        codec.release()
        throw IllegalStateException("Encoder does not support ${w}x$h")
      }
    }

    val format = MediaFormat.createVideoFormat(MIME, w, h).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
      // ~0.12 bit per pixel per frame at 30 fps: crisp lines, ~2.5 Mbit/s at 576×1280.
      setInteger(MediaFormat.KEY_BIT_RATE, max(1_000_000, (w * h * fps * 0.12).toInt()))
      setInteger(MediaFormat.KEY_FRAME_RATE, fps)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
    }
    codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)

    val out = File(outPath)
    out.parentFile?.mkdirs()
    val tmp = File(out.parentFile, ".${out.name}.part")
    tmp.delete()
    val muxer = MediaMuxer(tmp.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    if (rotate) muxer.setOrientationHint(90)

    val frameBmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(frameBmp)
    val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    val argb = IntArray(w * h)
    val info = MediaCodec.BufferInfo()
    var track = -1
    var muxing = false
    var written = 0
    var skipped = 0
    var ok = false

    fun drain(endOfStream: Boolean) {
      while (true) {
        val idx = codec.dequeueOutputBuffer(info, if (endOfStream) TIMEOUT_US else 0)
        when {
          idx == MediaCodec.INFO_TRY_AGAIN_LATER -> if (!endOfStream) return
          idx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            check(!muxing) { "format changed twice" }
            track = muxer.addTrack(codec.outputFormat)
            muxer.start()
            muxing = true
          }
          idx >= 0 -> {
            val buf = codec.getOutputBuffer(idx)!!
            if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
            if (info.size > 0 && muxing) {
              buf.position(info.offset)
              buf.limit(info.offset + info.size)
              muxer.writeSampleData(track, buf, info)
            }
            codec.releaseOutputBuffer(idx, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
          }
        }
      }
    }

    try {
      codec.start()
      for ((i, path) in frames.withIndex()) {
        if (isCancelled()) throw Cancelled()
        val bmp = decode(path, w, h, rotate)
        if (bmp == null) {
          skipped++
        } else {
          drawCover(canvas, paint, bmp, w, h, rotate)
          bmp.recycle()
          frameBmp.getPixels(argb, 0, w, 0, 0, w, h)
          var inIdx: Int
          do {
            if (isCancelled()) throw Cancelled()
            inIdx = codec.dequeueInputBuffer(TIMEOUT_US)
            if (inIdx < 0) drain(false)
          } while (inIdx < 0)
          val image = codec.getInputImage(inIdx) ?: throw IllegalStateException("Encoder gives no input image")
          YuvWriter.write(argb, w, h, image)
          val pts = written.toLong() * 1_000_000L / fps
          codec.queueInputBuffer(inIdx, 0, w * h * 3 / 2, pts, 0)
          written++
          drain(false)
        }
        onProgress(i + 1, frames.size)
      }
      if (written == 0) throw IllegalArgumentException("No readable frame")
      var eosIdx: Int
      do {
        eosIdx = codec.dequeueInputBuffer(TIMEOUT_US)
        if (eosIdx < 0) drain(false)
      } while (eosIdx < 0)
      codec.queueInputBuffer(eosIdx, 0, 0, written.toLong() * 1_000_000L / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
      drain(true)
      ok = true
    } finally {
      frameBmp.recycle()
      try { codec.stop() } catch (_: Throwable) {}
      codec.release()
      try { if (muxing) muxer.stop() } catch (e: Throwable) { if (ok) throw e }
      muxer.release()
      if (!ok) tmp.delete()
    }
    out.delete()
    if (!tmp.renameTo(out)) {
      tmp.copyTo(out, overwrite = true)
      tmp.delete()
    }
    val outW = if (rotate) h else w
    val outH = if (rotate) w else h
    return Result(out.absolutePath, written.toLong() * 1000L / fps, written, outW, outH, skipped)
  }

  private fun boundsOf(path: String): Pair<Int, Int>? {
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, o)
    return if (o.outWidth > 0 && o.outHeight > 0) Pair(o.outWidth, o.outHeight) else null
  }

  /** Decodes at the smallest power-of-two sample that still covers the output (fast + low memory). */
  private fun decode(path: String, w: Int, h: Int, rotate: Boolean): Bitmap? {
    val b = boundsOf(path)
    if (b == null) {
      val f = File(path)
      Log.w(TAG, "skip frame (no bounds): $path exists=${f.exists()} size=${f.length()}")
      return null
    }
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
