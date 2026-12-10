package com.mandaglobalvn.hennatrace.timelapse

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.PixelCopy
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import androidx.camera.view.PreviewView
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * One timelapse frame straight from the camera preview, video-sized (§3.8 "as fast as possible").
 *
 * VisionCamera's takeSnapshot() copies the whole preview surface at full size on the UI thread, transforms it into a
 * view-sized bitmap, and JS then resizes and encodes it (~0.5 s a frame on a Galaxy A13). Here the visible part of the
 * preview SurfaceView is copied by PixelCopy straight into a small bitmap (the GPU scales it), the optional design
 * overlay (one PNG rendered by JS when recording starts — the design is locked meanwhile) is drawn on top, and the
 * JPEG is written on a background thread. The output matches takeSnapshot(): what the screen shows, cropped the same.
 *
 * Falls back to PreviewView.getBitmap() (CameraX applies its own transform) when the preview is a TextureView or the
 * SurfaceView is rotated.
 */
object FrameGrab {
  class Result(
    val path: String,
    val width: Int,
    val height: Int,
    /** "pixelcopy" or "previewview". */
    val method: String,
    val grabMs: Long,
    val encodeMs: Long,
  )

  private val thread = HandlerThread("henna-frame-grab").apply { start() }
  private val handler = Handler(thread.looper)
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)

  // The overlay PNG is the same for every frame of a recording: decode it once.
  private var overlayPath: String? = null
  private var overlayBitmap: Bitmap? = null

  fun capture(
    activity: Activity,
    path: String,
    longSide: Int,
    quality: Int,
    overlayPng: String?,
    onDone: (Result) -> Unit,
    onError: (Throwable) -> Unit,
  ) {
    val t0 = SystemClock.elapsedRealtime()
    activity.runOnUiThread {
      try {
        val preview = findPreviewView(activity.window.decorView)
          ?: throw IllegalStateException("Camera preview not found")
        val pw = preview.width
        val ph = preview.height
        if (pw <= 0 || ph <= 0) throw IllegalStateException("Camera preview not laid out")
        val k = min(1.0, longSide.toDouble() / max(pw, ph))
        val dw = max(1, (pw * k).roundToInt())
        val dh = max(1, (ph * k).roundToInt())

        val surface = (0 until preview.childCount).map { preview.getChildAt(it) }.firstOrNull { it is SurfaceView } as SurfaceView?
        val src = surface?.let { visibleBufferRect(preview, it) }
        if (surface != null && src != null && surface.holder.surface.isValid) {
          val dst = Bitmap.createBitmap(dw, dh, Bitmap.Config.ARGB_8888)
          PixelCopy.request(surface, src, dst, { status ->
            if (status != PixelCopy.SUCCESS) {
              dst.recycle()
              onError(IllegalStateException("PixelCopy failed ($status)"))
            } else {
              finish(dst, path, quality, overlayPng, "pixelcopy", t0, onDone, onError)
            }
          }, handler)
        } else {
          val full = preview.bitmap ?: throw IllegalStateException("Camera preview not ready")
          handler.post {
            try {
              val dst = Bitmap.createBitmap(dw, dh, Bitmap.Config.ARGB_8888)
              Canvas(dst).drawBitmap(full, null, Rect(0, 0, dw, dh), paint)
              full.recycle()
              finish(dst, path, quality, overlayPng, "previewview", t0, onDone, onError)
            } catch (e: Throwable) {
              onError(e)
            }
          }
        }
      } catch (e: Throwable) {
        onError(e)
      }
    }
  }

  /** Drops the cached overlay (recording finished). */
  fun clearOverlay() {
    handler.post {
      overlayBitmap?.recycle()
      overlayBitmap = null
      overlayPath = null
    }
  }

  private fun finish(
    frame: Bitmap,
    path: String,
    quality: Int,
    overlayPng: String?,
    method: String,
    t0: Long,
    onDone: (Result) -> Unit,
    onError: (Throwable) -> Unit,
  ) {
    try {
      val t1 = SystemClock.elapsedRealtime()
      if (overlayPng != null) {
        val ov = overlay(overlayPng)
        if (ov != null) Canvas(frame).drawBitmap(ov, null, Rect(0, 0, frame.width, frame.height), paint)
      }
      val out = File(path)
      out.parentFile?.mkdirs()
      FileOutputStream(out).use { frame.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), it) }
      val w = frame.width
      val h = frame.height
      frame.recycle()
      onDone(Result(out.absolutePath, w, h, method, t1 - t0, SystemClock.elapsedRealtime() - t1))
    } catch (e: Throwable) {
      frame.recycle()
      onError(e)
    }
  }

  private fun overlay(path: String): Bitmap? {
    if (path != overlayPath) {
      overlayBitmap?.recycle()
      overlayBitmap = BitmapFactory.decodeFile(path)
      overlayPath = path
    }
    return overlayBitmap
  }

  /**
   * The camera's PreviewView (one on screen while the Trace camera runs). By type, not class name: release builds
   * are minified and R8 renames the class (the first A13 run fell back to the slow path because of that).
   */
  private fun findPreviewView(v: View): PreviewView? {
    if (v is PreviewView) return if (v.isShown) v else null
    if (v is ViewGroup) {
      for (i in 0 until v.childCount) findPreviewView(v.getChildAt(i))?.let { return it }
    }
    return null
  }

  /**
   * The part of the SurfaceView's buffer that is visible inside the PreviewView (CameraX scales/translates the
   * SurfaceView to fill the view). Null when it can't be expressed as an axis-aligned rect (rotated view).
   */
  private fun visibleBufferRect(preview: ViewGroup, sv: SurfaceView): Rect? {
    if (sv.rotation % 360f != 0f || sv.width <= 0 || sv.height <= 0) return null
    val toParent = Matrix(sv.matrix)
    toParent.postTranslate(sv.left.toFloat(), sv.top.toFloat())
    val toLocal = Matrix()
    if (!toParent.invert(toLocal)) return null
    val r = RectF(0f, 0f, preview.width.toFloat(), preview.height.toFloat())
    toLocal.mapRect(r)
    if (!r.intersect(0f, 0f, sv.width.toFloat(), sv.height.toFloat())) return null
    val frame = sv.holder.surfaceFrame
    if (frame.width() <= 0 || frame.height() <= 0) return null
    val sx = frame.width().toFloat() / sv.width
    val sy = frame.height().toFloat() / sv.height
    val rect = Rect(
      (r.left * sx).roundToInt(),
      (r.top * sy).roundToInt(),
      (r.right * sx).roundToInt(),
      (r.bottom * sy).roundToInt(),
    )
    return if (rect.width() > 0 && rect.height() > 0) rect else null
  }
}
