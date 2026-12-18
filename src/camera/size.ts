/** Photo / frame sizing (§3.7, §3.8). Pure. */

export const PHOTO_MAX_LONG_SIDE = 2560;
export const PHOTO_JPEG_QUALITY = 0.9;

/** Size that keeps the aspect ratio with the long side ≤ max (never upscales). Integers ≥ 1. */
export function fitLongSide(width: number, height: number, max: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const long = Math.max(width, height);
  if (long <= max) return { width: Math.round(width), height: Math.round(height) };
  const k = max / long;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** nitro-image takes JPEG quality 0–100 on both platforms; the product speaks 0–1. */
export function jpegQuality100(q: number): number {
  return Math.round(Math.min(1, Math.max(0, q)) * 100);
}
