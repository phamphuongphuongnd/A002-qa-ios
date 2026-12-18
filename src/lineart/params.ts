/**
 * Photo → line art parameters (product.md §3.9). Pure: the Detail slider (1–10) → blur + edge threshold, scaled with
 * the image size so the preview (small) and the saved file (≤ 2 048) look the same.
 */

export const DETAIL_MIN = 1;
export const DETAIL_MAX = 10;
export const DETAIL_DEFAULT = 5;
/** Imported photos are reduced to this long side (§3.9). */
export const LINEART_MAX_LONG_SIDE = 2048;
/** Preview size: fast enough for ≤ 300 ms after the slider is released on a Galaxy A13. */
export const PREVIEW_LONG_SIDE = 720;
/** Images smaller than this are refused (S-07 "This image is too small to trace clearly"). */
export const MIN_SOURCE_SIDE = 300;

/** Blur / edge sizes are tuned at this long side. */
const REFERENCE_LONG_SIDE = 1024;

export type LineArtParams = {
  /** Small Gaussian sigma (px): removes skin texture / paper grain from the pixel itself. */
  sigmaSmall: number;
  /** Large Gaussian sigma (px): the local background a line is compared with. */
  sigmaLarge: number;
  /** How much darker than its surroundings (0–1 luminance) a pixel must be to count as ink. */
  threshold: number;
  /** Half-width of the soft ramp around the threshold (anti-aliased lines). */
  softness: number;
};

export function clampDetail(detail: number): number {
  if (!Number.isFinite(detail)) return DETAIL_DEFAULT;
  return Math.min(DETAIL_MAX, Math.max(DETAIL_MIN, Math.round(detail)));
}

/**
 * Difference of Gaussians ("ink" = darker than the local background): one solid line per stroke, unlike a plain
 * edge filter that outlines both sides of every stroke. More detail = lower threshold + less pre-blur (more, finer
 * lines); the threshold falls geometrically (0.12 at 1 → 0.02 at 10) so each slider step changes the picture alike.
 */
export function detailToParams(detail: number, longSide: number): LineArtParams {
  const d = clampDetail(detail);
  const t = (d - DETAIL_MIN) / (DETAIL_MAX - DETAIL_MIN); // 0..1
  const size = Math.max(1, longSide) / REFERENCE_LONG_SIDE;
  const threshold = 0.12 * Math.pow(0.02 / 0.12, t);
  return {
    sigmaSmall: (1.4 - 0.9 * t) * size,
    sigmaLarge: 7 * size,
    threshold,
    softness: threshold * 0.5,
  };
}

/** Size to process at: long side ≤ max, never upscaled. */
export function processSize(width: number, height: number, maxLongSide: number): { width: number; height: number } {
  const long = Math.max(width, height);
  const k = long > maxLongSide ? maxLongSide / long : 1;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

export function isTooSmall(width: number, height: number): boolean {
  return Math.max(width, height) < MIN_SOURCE_SIDE;
}
