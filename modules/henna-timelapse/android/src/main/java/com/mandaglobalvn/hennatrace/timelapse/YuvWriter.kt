package com.mandaglobalvn.hennatrace.timelapse

import android.media.Image

/**
 * ARGB pixels → an encoder input Image (YUV_420_888), honouring each plane's row / pixel stride, so the same code
 * fills I420, NV12 and NV21 layouts. BT.601 limited range (what H.264 players assume without VUI).
 */
object YuvWriter {
  fun write(argb: IntArray, w: Int, h: Int, image: Image) {
    val planes = image.planes
    val yPlane = planes[0]
    val uPlane = planes[1]
    val vPlane = planes[2]
    val yBuf = yPlane.buffer
    val uBuf = uPlane.buffer
    val vBuf = vPlane.buffer
    val yRow = yPlane.rowStride
    val yPix = yPlane.pixelStride
    val uRow = uPlane.rowStride
    val uPix = uPlane.pixelStride
    val vRow = vPlane.rowStride
    val vPix = vPlane.pixelStride

    val row = ByteArray(w)
    for (j in 0 until h) {
      val base = j * w
      for (i in 0 until w) {
        val c = argb[base + i]
        val r = (c shr 16) and 0xFF
        val g = (c shr 8) and 0xFF
        val b = c and 0xFF
        row[i] = (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).toByte()
      }
      if (yPix == 1) {
        yBuf.position(j * yRow)
        yBuf.put(row, 0, w)
      } else {
        for (i in 0 until w) yBuf.put(j * yRow + i * yPix, row[i])
      }
    }

    val cw = w / 2
    val ch = h / 2
    for (j in 0 until ch) {
      val y0 = j * 2
      for (i in 0 until cw) {
        val x0 = i * 2
        // Average the 2×2 block (less colour fringing on thin henna lines than taking one sample).
        var r = 0
        var g = 0
        var b = 0
        for (dy in 0..1) for (dx in 0..1) {
          val c = argb[(y0 + dy) * w + x0 + dx]
          r += (c shr 16) and 0xFF
          g += (c shr 8) and 0xFF
          b += c and 0xFF
        }
        r = r shr 2
        g = g shr 2
        b = b shr 2
        val u = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
        val v = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
        uBuf.put(j * uRow + i * uPix, u.coerceIn(0, 255).toByte())
        vBuf.put(j * vRow + i * vPix, v.coerceIn(0, 255).toByte())
      }
    }
  }
}
