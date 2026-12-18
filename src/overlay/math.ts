/**
 * Overlay maths for the UI thread. The RULES live in `src/domain/overlay.ts` (lane 2C, single source): scale is
 * relative to the fitted size (1 = fits in 80 % of the view), clamped 0.2–5; rotation snaps within 4°; the centre
 * stays inside the view. Gesture callbacks run as worklets and cannot call those plain functions, so this file
 * mirrors them as worklets built on the same constants — `__tests__/math.test.ts` checks each mirror against the
 * domain function on many inputs, so the two can't drift apart.
 *
 * Extra here (drawing only, no product rule): pinch / twist keep the point under the fingers fixed, and the affine
 * matrices that place the design on screen or in a captured photo.
 */
import { FIT_WIDTH, MAX_SCALE, MIN_SCALE, SNAP_DEGREES, type OverlayTransform, type Size } from '@/domain/overlay';

export type { OverlayTransform, Size };

/** = domain clampScale. */
export function clampScaleW(s: number): number {
  'worklet';
  return Number.isFinite(s) ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, s)) : 1;
}

/** = domain normalizeDegrees. */
export function normalizeDegreesW(deg: number): number {
  'worklet';
  if (!Number.isFinite(deg)) return 0;
  const r = deg % 360;
  const out = r < 0 ? r + 360 : r;
  return Object.is(out, -0) || out === 360 ? 0 : out;
}

/** = domain snapRotation. */
export function snapRotationW(deg: number): { rotation: number; snapped: boolean } {
  'worklet';
  const r = normalizeDegreesW(deg);
  const nearest = Math.round(r / 90) * 90;
  if (Math.abs(r - nearest) <= SNAP_DEGREES) return { rotation: normalizeDegreesW(nearest), snapped: true };
  return { rotation: r, snapped: false };
}

/** = domain fitTransform (double-tap / first open). */
export function fitTransformW(view: Size, flipH: boolean): OverlayTransform {
  'worklet';
  return { x: view.width / 2, y: view.height / 2, scale: 1, rotation: 0, flipH };
}

/** = domain clampCenter. */
export function clampCenterW(t: OverlayTransform, view: Size): OverlayTransform {
  'worklet';
  const x = Number.isFinite(t.x) ? t.x : view.width / 2;
  const y = Number.isFinite(t.y) ? t.y : view.height / 2;
  return { ...t, x: Math.min(view.width, Math.max(0, x)), y: Math.min(view.height, Math.max(0, y)) };
}

/** One-finger drag by the per-event change (same result as domain applyGesture with the summed translation). */
export function applyPan(t: OverlayTransform, dx: number, dy: number, view: Size): OverlayTransform {
  'worklet';
  return clampCenterW({ ...t, x: t.x + dx, y: t.y + dy }, view);
}

/**
 * Two-finger pinch + twist by the per-event deltas (ratio, radians) about the focal point, so the design stays
 * under the fingers. Scale clamped like the domain (the centre only moves by the clamped ratio); rotation is kept
 * raw — it snaps on release (domain endGesture) and for display (snapRotationW).
 */
export function applyPinchRotate(
  t: OverlayTransform,
  scaleChange: number,
  rotationChangeRad: number,
  focalX: number,
  focalY: number,
  view: Size,
): OverlayTransform {
  'worklet';
  const ratio = Number.isFinite(scaleChange) && scaleChange > 0 ? scaleChange : 1;
  const scale = clampScaleW(t.scale * ratio);
  const k = t.scale > 0 ? scale / t.scale : 1;
  const a = Number.isFinite(rotationChangeRad) ? rotationChangeRad : 0;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const dx = (t.x - focalX) * k;
  const dy = (t.y - focalY) * k;
  return clampCenterW(
    { ...t, scale, rotation: t.rotation + (a * 180) / Math.PI, x: focalX + dx * cos - dy * sin, y: focalY + dx * sin + dy * cos },
    view,
  );
}

/** View dp per design unit at `scale` (domain displaySize: at scale 1 the design fits in 80 % of the view's width and height). */
export function pixelsPerUnit(view: Size, design: Size, scale: number): number {
  'worklet';
  if (!(design.width > 0)) return scale;
  const byWidth = (view.width * FIT_WIDTH) / design.width;
  const byHeight = design.height > 0 && view.height > 0 ? (view.height * FIT_WIDTH) / design.height : byWidth;
  return Math.min(byWidth, byHeight) * scale;
}

/** 2D affine [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = [number, number, number, number, number, number];

export function multiply(m: Affine, n: Affine): Affine {
  'worklet';
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function applyAffine(m: Affine, x: number, y: number): { x: number; y: number } {
  'worklet';
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

/**
 * Design units → view dp: translate(x, y) · rotate(θ) · scale(±s, s) · translate(−w/2, −h/2).
 * `rotationDeg` is passed separately so the caller can draw the snapped angle.
 */
export function overlayMatrix(t: OverlayTransform, design: Size, view: Size, rotationDeg: number): Affine {
  'worklet';
  const s = pixelsPerUnit(view, design, t.scale);
  const r = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const sx = t.flipH ? -s : s;
  const ox = -design.width / 2;
  const oy = -design.height / 2;
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * s;
  const d = cos * s;
  return [a, b, c, d, a * ox + c * oy + t.x, b * ox + d * oy + t.y];
}

/**
 * View dp → pixels of an image that fills the view with "cover" (centred crop, as the camera preview).
 * Used to burn the overlay into a captured photo whose pixels are `image` sized.
 */
export function viewToCoverImage(view: Size, image: Size): Affine {
  'worklet';
  const ps = Math.max(view.width / image.width, view.height / image.height);
  const offX = (view.width - image.width * ps) / 2;
  const offY = (view.height - image.height * ps) / 2;
  const k = 1 / ps;
  return [k, 0, 0, k, -offX * k, -offY * k];
}

/**
 * Resolution (pixels per design unit) to rasterise the design at: the next power of two at or above what is on
 * screen, capped so the raster's long side stays ≤ maxSide. Powers of two → it only re-renders when a pinch crosses
 * 2×, not every frame.
 */
export function rasterScaleBucket(onScreenPxPerUnit: number, design: Size, maxSide: number): number {
  'worklet';
  const long = Math.max(design.width, design.height);
  const cap = long > 0 ? maxSide / long : 1;
  if (!(onScreenPxPerUnit > 0) || !Number.isFinite(onScreenPxPerUnit)) return Math.min(1, cap);
  return Math.min(Math.pow(2, Math.ceil(Math.log2(onScreenPxPerUnit))), cap);
}
