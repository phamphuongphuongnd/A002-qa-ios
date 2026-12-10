package com.mandaglobalvn.hennatrace.timelapse

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import kotlin.concurrent.thread

/**
 * Timelapse (product.md §3.8): JPEG frames written by JS → silent H.264 MP4, no ffmpeg.
 *
 * Also prepareImage(): imported photos decoded straight to ≤ 2 048 px (line art, §3.9).
 *
 * Session API (one recording at a time): start(dir) → addFrame(path)… → finish(outPath, fps, longSide).
 * The frame list survives a failed finish so JS can offer "Try again"; `encode(paths, …)` is the stateless form for
 * frames found on disk after the app was killed. cancel() is a plain Function (JS thread) so it is not queued behind
 * a running encode.
 */
class HennaTimelapseModule : Module() {
  private val frames = mutableListOf<String>()
  private var sessionDir: String? = null

  @Volatile private var cancelRequested = false
  @Volatile private var encoding = false

  override fun definition() = ModuleDefinition {
    Name("HennaTimelapse")
    Events("onProgress")

    Function("start") { dir: String ->
      if (encoding) throw IllegalStateException("A timelapse is being encoded")
      val d = File(stripScheme(dir))
      if (!d.exists() && !d.mkdirs()) throw IllegalArgumentException("Cannot create $dir")
      synchronized(frames) { frames.clear() }
      sessionDir = d.absolutePath
      cancelRequested = false
    }

    Function("addFrame") { jpegPath: String ->
      synchronized(frames) {
        frames.add(stripScheme(jpegPath))
        frames.size
      }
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
      sessionDir = null
    }

    AsyncFunction("finish") { outPath: String, fps: Int, longSide: Int, promise: Promise ->
      val list = synchronized(frames) { frames.toList() }
      runEncode(list, outPath, fps, longSide, promise)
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
        var lastPct = -1
        val result = Mp4Encoder.encode(
          frames = list,
          outPath = stripScheme(outPath),
          fps = fps.coerceIn(1, 60),
          longSide = longSide.coerceIn(160, 3840),
          isCancelled = { cancelRequested },
          onProgress = { done, total ->
            val pct = (done * 100) / total
            if (pct != lastPct) {
              lastPct = pct
              sendEvent("onProgress", mapOf("progress" to done.toDouble() / total, "frames" to done, "total" to total))
            }
          },
        )
        promise.resolve(
          mapOf(
            "path" to result.path,
            "durationMs" to result.durationMs,
            "frames" to result.frames,
            "width" to result.width,
            "height" to result.height,
            "skipped" to result.skipped,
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

  private fun stripScheme(p: String): String =
    if (p.startsWith("file://")) android.net.Uri.decode(p.removePrefix("file://")) else p
}
