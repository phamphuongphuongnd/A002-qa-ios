package com.mandaglobalvn.hennatrace.timelapse

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import android.os.Process
import android.util.Log
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/**
 * Timelapse (product.md §3.8): JPEG frames written by JS → silent H.264 MP4, no ffmpeg.
 *
 * Also prepareImage(): imported photos decoded straight to ≤ 2 048 px (line art, §3.9).
 *
 * Session API (one recording at a time): start(dir, fps, longSide) → addFrame(path)… → finish(outPath, fps, longSide).
 * With fps + longSide, start() opens an encoder at once and every addFrame() is encoded on a background thread while
 * recording (in order, low priority — the camera and the UI come first), so finish() only flushes and closes the file
 * (≈ 1 s instead of ~0.1 s per frame). If that stream fails (disk full, encoder error) or was started without fps, or
 * finish() asks for another fps / size, finish() falls back to encoding the frame list in one go — the frames stay on
 * disk until JS deletes them, so nothing is lost. The frame list also survives a failed finish ("Try again");
 * `encode(paths, …)` is the stateless form for frames found on disk after the app was killed. cancel() is a plain
 * Function (JS thread) so it is not queued behind a running encode.
 */
class HennaTimelapseModule : Module() {
  private val frames = mutableListOf<String>()
  private var sessionDir: String? = null

  @Volatile private var cancelRequested = false
  @Volatile private var encoding = false

  /** The live stream of the current session (null = none / failed / closed). Touched on the JS thread only. */
  private var stream: Stream? = null

  /**
   * Encoder fed while recording. All encoder work runs on [executor] (one thread, in submission order). [failed] /
   * [done] are read from the JS thread.
   */
  private inner class Stream(val partOut: String, val fps: Int, val longSide: Int) {
    val executor: ExecutorService = Executors.newSingleThreadExecutor { r ->
      Thread({
        Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
        r.run()
      }, "henna-timelapse-stream").apply { isDaemon = true }
    }
    @Volatile var aborted = false
    @Volatile var failed: Throwable? = null
    val submitted = AtomicInteger(0)
    val done = AtomicInteger(0)
    @Volatile var reportProgress = false
    val encoder = Mp4Encoder.StreamEncoder(partOut, fps, longSide) { aborted || cancelRequested }

    fun add(path: String) {
      submitted.incrementAndGet()
      executor.execute {
        if (!aborted && failed == null) {
          try {
            encoder.add(path)
          } catch (e: Throwable) {
            Log.w(TAG, "stream failed at frame ${done.get() + 1}, finish() will encode all frames: ${e.message}")
            failed = e
            try { encoder.abort() } catch (_: Throwable) {}
          }
        }
        val n = done.incrementAndGet()
        if (reportProgress) progress(n, submitted.get())
      }
    }

    /** Drops the stream (partial file deleted). Returns at once; the encoder is released on its thread. */
    fun abort() {
      aborted = true
      executor.execute { try { encoder.abort() } catch (_: Throwable) {} }
      executor.shutdown()
    }
  }

  private var lastPct = -1

  private fun progress(done: Int, total: Int) {
    if (total <= 0) return
    val pct = (done * 100) / total
    if (pct != lastPct) {
      lastPct = pct
      sendEvent("onProgress", mapOf("progress" to done.toDouble() / total, "frames" to done, "total" to total))
    }
  }

  override fun definition() = ModuleDefinition {
    Name("HennaTimelapse")
    Events("onProgress")

    Function("start") { dir: String, fps: Int?, longSide: Int? ->
      if (encoding) throw IllegalStateException("A timelapse is being encoded")
      val d = File(stripScheme(dir))
      if (!d.exists() && !d.mkdirs()) throw IllegalArgumentException("Cannot create $dir")
      synchronized(frames) { frames.clear() }
      stream?.abort()
      stream = null
      sessionDir = d.absolutePath
      cancelRequested = false
      if (fps != null && longSide != null) {
        // The MP4 grows inside the session folder (deleted with it); finish() moves it to the real output path.
        stream = Stream(File(d, "stream.mp4").absolutePath, fps.coerceIn(1, 60), longSide.coerceIn(160, 3840))
      }
    }

    Function("addFrame") { jpegPath: String ->
      val path = stripScheme(jpegPath)
      val n = synchronized(frames) {
        frames.add(path)
        frames.size
      }
      stream?.add(path)
      n
    }

    /** Frames already encoded by the live stream (diagnostics); -1 = no stream / failed. */
    Function("streamedFrames") {
      val s = stream
      if (s == null || s.failed != null || s.aborted) -1 else s.encoder.written
    }

    Function("frameCount") {
      synchronized(frames) { frames.size }
    }

    Function("isEncoding") { encoding }

    Function("cancel") {
      cancelRequested = true
    }

    /** Clears the session (frames are files owned by JS — JS deletes them). */
    Function("reset") {
      synchronized(frames) { frames.clear() }
      stream?.abort()
      stream = null
      sessionDir = null
    }

    AsyncFunction("finish") { outPath: String, fps: Int, longSide: Int, promise: Promise ->
      val list = synchronized(frames) { frames.toList() }
      val s = stream
      stream = null
      if (s != null && s.failed == null && !s.aborted && s.fps == fps.coerceIn(1, 60) &&
        s.longSide == longSide.coerceIn(160, 3840) && s.submitted.get() == list.size && list.isNotEmpty()
      ) {
        finishStream(s, list, outPath, fps, longSide, promise)
      } else {
        s?.abort()
        runEncode(list, outPath, fps, longSide, promise)
      }
    }

    AsyncFunction("encode") { framePaths: List<String>, outPath: String, fps: Int, longSide: Int, promise: Promise ->
      runEncode(framePaths.map { stripScheme(it) }, outPath, fps, longSide, promise)
    }

    /** Imported photo → upright JPEG, long side ≤ maxLongSide, decoded without the full-size bitmap (§3.9). */
    AsyncFunction("prepareImage") { src: String, dst: String, maxLongSide: Int, quality: Int, promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) {
        promise.reject("ERR_NO_CONTEXT", "No React context", null)
        return@AsyncFunction
      }
      thread(name = "henna-image-prep", isDaemon = true) {
        try {
          val r = ImagePrep.prepare(ctx, src, dst, maxLongSide.coerceIn(64, 8192), quality)
          promise.resolve(
            mapOf("path" to r.path, "width" to r.width, "height" to r.height, "sourceWidth" to r.sourceWidth, "sourceHeight" to r.sourceHeight),
          )
        } catch (e: Throwable) {
          promise.reject("ERR_IMAGE", e.message ?: e.javaClass.simpleName, e)
        }
      }
    }

    /**
     * Timelapse frame from the camera preview: what the screen shows, long side ≤ longSide, optional design overlay
     * PNG (same size ratio, drawn stretched over the frame). Resolves with path, size and timings (FrameGrab).
     */
    AsyncFunction("captureCameraFrame") { path: String, longSide: Int, quality: Int, overlayPng: String?, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ERR_NO_ACTIVITY", "No activity", null)
        return@AsyncFunction
      }
      FrameGrab.capture(
        activity, stripScheme(path), longSide.coerceIn(64, 4096), quality, overlayPng?.let { stripScheme(it) },
        { r ->
          promise.resolve(
            mapOf(
              "path" to r.path, "width" to r.width, "height" to r.height, "method" to r.method,
              "grabMs" to r.grabMs, "encodeMs" to r.encodeMs,
            ),
          )
        },
        { e -> promise.reject("ERR_FRAME", e.message ?: e.javaClass.simpleName, e) },
      )
    }

    Function("clearFrameOverlay") { FrameGrab.clearOverlay() }
  }

  /**
   * Waits for the stream to catch up (progress events meanwhile), ends it and moves the MP4 to outPath. If the stream
   * failed on the way (or holds no readable frame), encodes the list in one go instead.
   */
  private fun finishStream(s: Stream, list: List<String>, outPath: String, fps: Int, longSide: Int, promise: Promise) {
    if (encoding) {
      s.abort()
      promise.reject("ERR_BUSY", "A timelapse is already being encoded", null)
      return
    }
    encoding = true
    cancelRequested = false
    lastPct = -1
    s.reportProgress = true
    progress(s.done.get(), list.size)
    s.executor.execute {
      var fallback = false
      try {
        if (cancelRequested) throw Mp4Encoder.Cancelled()
        if (s.failed != null) {
          fallback = true
        } else {
          val r = s.encoder.finish()
          val out = File(stripScheme(outPath))
          out.parentFile?.mkdirs()
          out.delete()
          val src = File(r.path)
          if (!src.renameTo(out)) {
            src.copyTo(out, overwrite = true)
            src.delete()
          }
          progress(list.size, list.size)
          promise.resolve(
            mapOf(
              "path" to out.absolutePath, "durationMs" to r.durationMs, "frames" to r.frames,
              "width" to r.width, "height" to r.height, "skipped" to r.skipped, "streamed" to true,
            ),
          )
        }
      } catch (e: Mp4Encoder.Cancelled) {
        try { s.encoder.abort() } catch (_: Throwable) {}
        promise.reject("ERR_CANCELLED", "Timelapse cancelled", null)
      } catch (e: Throwable) {
        // No readable frame in the stream, muxer error on close…: the batch path decides (and reports) for real.
        Log.w(TAG, "stream finish failed, encoding all frames: ${e.message}")
        try { s.encoder.abort() } catch (_: Throwable) {}
        fallback = true
      } finally {
        s.executor.shutdown()
        encoding = false
        if (!fallback) cancelRequested = false
      }
      if (fallback) runEncode(list, outPath, fps, longSide, promise)
    }
  }

  private fun runEncode(list: List<String>, outPath: String, fps: Int, longSide: Int, promise: Promise) {
    if (encoding) {
      promise.reject("ERR_BUSY", "A timelapse is already being encoded", null)
      return
    }
    if (list.isEmpty()) {
      promise.reject("ERR_NO_FRAMES", "No frames to encode", null)
      return
    }
    encoding = true
    cancelRequested = false
    thread(name = "henna-timelapse", isDaemon = true) {
      try {
        lastPct = -1
        val result = Mp4Encoder.encode(
          frames = list,
          outPath = stripScheme(outPath),
          fps = fps.coerceIn(1, 60),
          longSide = longSide.coerceIn(160, 3840),
          isCancelled = { cancelRequested },
          onProgress = { done, total -> progress(done, total) },
        )
        promise.resolve(
          mapOf(
            "path" to result.path,
            "durationMs" to result.durationMs,
            "frames" to result.frames,
            "width" to result.width,
            "height" to result.height,
            "skipped" to result.skipped,
            "streamed" to false,
          ),
        )
      } catch (e: Mp4Encoder.Cancelled) {
        promise.reject("ERR_CANCELLED", "Timelapse cancelled", null)
      } catch (e: Throwable) {
        promise.reject("ERR_ENCODE", e.message ?: e.javaClass.simpleName, e)
      } finally {
        encoding = false
        cancelRequested = false
      }
    }
  }

  private companion object {
    const val TAG = "HennaTimelapse"
  }

  private fun stripScheme(p: String): String =
    if (p.startsWith("file://")) android.net.Uri.decode(p.removePrefix("file://")) else p
}
