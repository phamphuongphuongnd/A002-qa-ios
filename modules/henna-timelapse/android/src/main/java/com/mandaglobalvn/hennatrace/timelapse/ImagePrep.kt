package com.mandaglobalvn.hennatrace.timelapse

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import kotlin.math.max

/**
 * Imported photo → upright JPEG with long side ≤ maxLongSide (product.md §3.9), WITHOUT decoding the full image:
 * BitmapFactory's inSampleSize decodes a 48 MP photo straight at ~1/4 size (~12 MB instead of ~192 MB), then one
 * exact scale + the EXIF rotation. Line art (Skia, JS) then works on a ≤ 2 048 image.
 */
object ImagePrep {
  data class Result(val path: String, val width: Int, val height: Int, val sourceWidth: Int, val sourceHeight: Int)

  private fun open(ctx: Context, src: String): InputStream =
    when {
      src.startsWith("content://") -> ctx.contentResolver.openInputStream(Uri.parse(src)) ?: throw IllegalArgumentException("Cannot open $src")
      src.startsWith("file://") -> File(Uri.decode(src.removePrefix("file://"))).inputStream()
      else -> File(src).inputStream()
    }

  /** Degrees to rotate clockwise + horizontal mirror, from the EXIF orientation tag. */
  private fun orientation(ctx: Context, src: String): Pair<Int, Boolean> {
    val o = try {
      open(ctx, src).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
    } catch (_: Throwable) {
      ExifInterface.ORIENTATION_NORMAL
    }
    return when (o) {
      ExifInterface.ORIENTATION_ROTATE_90 -> Pair(90, false)
      ExifInterface.ORIENTATION_ROTATE_180 -> Pair(180, false)
      ExifInterface.ORIENTATION_ROTATE_270 -> Pair(270, false)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> Pair(0, true)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> Pair(180, true)
      ExifInterface.ORIENTATION_TRANSPOSE -> Pair(90, true)
      ExifInterface.ORIENTATION_TRANSVERSE -> Pair(270, true)
      else -> Pair(0, false)
    }
  }

  fun prepare(ctx: Context, src: String, dst: String, maxLongSide: Int, quality: Int): Result {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open(ctx, src).use { BitmapFactory.decodeStream(it, null, bounds) }
    val w0 = bounds.outWidth
    val h0 = bounds.outHeight
    if (w0 <= 0 || h0 <= 0) throw IllegalArgumentException("Unreadable image")
    var sample = 1
    while (max(w0, h0) / (sample * 2) >= maxLongSide) sample *= 2
    val opts = BitmapFactory.Options().apply {
      inSampleSize = sample
      inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    var bmp = open(ctx, src).use { BitmapFactory.decodeStream(it, null, opts) } ?: throw IllegalArgumentException("Unreadable image")
    val (deg, mirror) = orientation(ctx, src)
    val long = max(bmp.width, bmp.height)
    val k = if (long > maxLongSide) maxLongSide.toFloat() / long else 1f
    if (k != 1f || deg != 0 || mirror) {
      val m = Matrix()
      if (k != 1f) m.postScale(k, k)
      if (mirror) m.postScale(-1f, 1f)
      if (deg != 0) m.postRotate(deg.toFloat())
      val out = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
      if (out !== bmp) bmp.recycle()
      bmp = out
    }
    val f = File(if (dst.startsWith("file://")) Uri.decode(dst.removePrefix("file://")) else dst)
    f.parentFile?.mkdirs()
    FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), it) }
    val r = Result(f.absolutePath, bmp.width, bmp.height, if (deg % 180 == 0) w0 else h0, if (deg % 180 == 0) h0 else w0)
    bmp.recycle()
    return r
  }
}
