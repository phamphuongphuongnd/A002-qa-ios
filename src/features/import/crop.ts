/**
 * S-07 step 2 crop maths (pure; tested): the picture drawn `contain` in a frame, a crop rectangle in frame coordinates
 * kept inside the picture, Free / Square / 3:4, corner drag, move, and the rectangle in image pixels for the cut.
 */
export type Ratio = 'free' | 'square' | 'threeFour';
export const RATIOS: readonly Ratio[] = ['free', 'square', 'threeFour'];
/** width / height; null = free. */
export const RATIO_VALUE: Record<Ratio, number | null> = { free: null, square: 1, threeFour: 3 / 4 };

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_CROP = 64;

/** Where a `contain`-fitted image of iw×ih sits inside a fw×fh frame. */
export function fitRect(iw: number, ih: number, fw: number, fh: number): Rect {
  const s = Math.min(fw / iw, fh / ih);
  const w = iw * s;
  const h = ih * s;
  return { x: (fw - w) / 2, y: (fh - h) / 2, w, h };
}

/** The largest rectangle of `ratio` centred in `area` (free = the whole area, inset a little so the corners show). */
export function initialCrop(area: Rect, ratio: Ratio): Rect {
  const r = RATIO_VALUE[ratio];
  if (r == null) return { ...area };
  let w = area.w;
  let h = w / r;
  if (h > area.h) {
    h = area.h;
    w = h * r;
  }
  return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Drag the whole rectangle by dx, dy; it stays inside `area`. */
export function moveRect(r: Rect, dx: number, dy: number, area: Rect): Rect {
  return { ...r, x: clamp(r.x + dx, area.x, area.x + area.w - r.w), y: clamp(r.y + dy, area.y, area.y + area.h - r.h) };
}

export type Corner = 'tl' | 'tr' | 'bl' | 'br';

/**
 * Drag one corner by dx, dy; the opposite corner stays put. With a ratio the height follows the width. Never smaller
 * than MIN_CROP, never outside `area`.
 */
export function dragCorner(r: Rect, corner: Corner, dx: number, dy: number, area: Rect, ratio: Ratio): Rect {
  const left = corner === 'tl' || corner === 'bl';
  const top = corner === 'tl' || corner === 'tr';
  // The fixed corner.
  const fx = left ? r.x + r.w : r.x;
  const fy = top ? r.y + r.h : r.y;
  // Room from the fixed corner to the area's edge on the dragged side.
  const maxW = left ? fx - area.x : area.x + area.w - fx;
  const maxH = top ? fy - area.y : area.y + area.h - fy;
  const min = Math.min(MIN_CROP, maxW, maxH);
  let w = clamp(r.w + (left ? -dx : dx), min, maxW);
  let h = clamp(r.h + (top ? -dy : dy), min, maxH);
  const k = RATIO_VALUE[ratio];
  if (k != null) {
    h = w / k;
    if (h > maxH) {
      h = maxH;
      w = h * k;
    }
    if (h < min) {
      h = min;
      w = h * k;
    }
  }
  return { x: left ? fx - w : fx, y: top ? fy - h : fy, w, h };
}

/** Crop rectangle (frame coordinates) → whole image pixels, inside the image. */
export function toImagePixels(r: Rect, area: Rect, iw: number, ih: number): { originX: number; originY: number; width: number; height: number } {
  const sx = iw / area.w;
  const sy = ih / area.h;
  const originX = clamp(Math.round((r.x - area.x) * sx), 0, iw - 1);
  const originY = clamp(Math.round((r.y - area.y) * sy), 0, ih - 1);
  const width = clamp(Math.round(r.w * sx), 1, iw - originX);
  const height = clamp(Math.round(r.h * sy), 1, ih - originY);
  return { originX, originY, width, height };
}

/** Size that keeps the long edge ≤ max (product.md §3.9: images come in at ≤ 2,048 px). null = already fine. */
export function shrinkTo(w: number, h: number, max: number): { width: number; height: number } | null {
  const long = Math.max(w, h);
  if (long <= max) return null;
  const s = max / long;
  return { width: Math.round(w * s), height: Math.round(h * s) };
}

/**
 * Bound to ask the image decoder for so a big photo decodes straight at a power-of-two reduction (JPEG DCT scaling,
 * no full-size bitmap, no extra resample): long side / 2^k, just under, as long as that keeps ≥ ¾ of `max`. Else
 * `max` (the decoder then reduces less and scales). `null` = no bound needed (already ≤ max).
 * Glide (expo-image-loader, centerInside) picks inSampleSize = highestOneBit(min(w / outW, h / outH)) with
 * integer division — one pixel under long / 2^k keeps both quotients at 2^k.
 */
export function fastDecodeBound(w: number, h: number, max: number): number | null {
  const long = Math.max(w, h);
  if (!(long > max)) return null;
  const k = Math.ceil(Math.log2(long / max));
  const edge = Math.floor(long / 2 ** k) - 1;
  return edge >= Math.ceil(max * 0.75) ? edge : max;
}
