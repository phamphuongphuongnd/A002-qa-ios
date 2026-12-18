import * as domain from '@/domain/overlay';

import {
  applyAffine,
  applyPan,
  applyPinchRotate,
  clampCenterW,
  clampScaleW,
  fitTransformW,
  multiply,
  normalizeDegreesW,
  overlayMatrix,
  pixelsPerUnit,
  rasterScaleBucket,
  snapRotationW,
  viewToCoverImage,
  type OverlayTransform,
} from '../math';

const view = { width: 400, height: 800 };
const design = { width: 300, height: 400 };

/** Same rules as src/domain/overlay (single source): every worklet mirror must agree on many inputs. */
describe('worklet mirrors = domain rules', () => {
  const nums = [-1e9, -725, -361, -360, -270.5, -90, -4, -3.99, -0.5, -0, 0, 0.1, 0.19, 0.2, 1, 3.9, 4, 4.01, 45, 86, 89.9, 94, 95, 176, 184, 266, 274, 356, 359.9, 360, 364, 720, 1e9, NaN, Infinity, -Infinity];
  it.each(nums)('clampScale(%p)', (n) => expect(clampScaleW(n)).toBe(domain.clampScale(n)));
  it.each(nums)('normalizeDegrees(%p)', (n) => expect(normalizeDegreesW(n)).toBe(domain.normalizeDegrees(n)));
  it.each(nums)('snapRotation(%p)', (n) => expect(snapRotationW(n)).toEqual(domain.snapRotation(n)));
  it('fitTransform', () => {
    expect(fitTransformW(view, true)).toEqual(domain.fitTransform(view, true));
    expect(fitTransformW(view, false)).toEqual(domain.fitTransform(view, false));
  });
  it.each([
    [200, 400],
    [-50, 900],
    [500, -1],
    [NaN, 10],
    [10, Infinity],
  ])('clampCenter(%p, %p)', (x, y) => {
    const t = { x, y, scale: 1, rotation: 0, flipH: false };
    expect(clampCenterW(t, view)).toEqual(domain.clampCenter(t, view));
  });
  it('a sequence of drags = domain applyGesture with the summed translation', () => {
    const start: OverlayTransform = { x: 200, y: 400, scale: 1.3, rotation: 10, flipH: false };
    let t = start;
    const moves = [
      [10, -5],
      [33, 12],
      [-80, 40],
      [5, 5],
    ];
    for (const [dx, dy] of moves) t = applyPan(t, dx!, dy!, view);
    expect(t).toEqual(domain.applyGesture(start, { translationX: -32, translationY: 52 }, view));
  });
  it('pinch + twist about the design centre = domain applyGesture (scale, rotation)', () => {
    const start: OverlayTransform = { x: 200, y: 400, scale: 1, rotation: 0, flipH: false };
    let t = start;
    for (const k of [1.1, 1.2, 0.95, 1.3]) t = applyPinchRotate(t, k, 0.05, start.x, start.y, view);
    const d = domain.applyGesture(start, { scale: 1.1 * 1.2 * 0.95 * 1.3, rotation: (0.2 * 180) / Math.PI }, view);
    expect(t.scale).toBeCloseTo(d.scale);
    expect(t.rotation).toBeCloseTo(d.rotation);
    expect(t.x).toBeCloseTo(d.x);
    expect(t.y).toBeCloseTo(d.y);
  });
  it('scale is clamped at the domain limits while pinching', () => {
    let t = fitTransformW(view, false);
    for (let i = 0; i < 40; i++) t = applyPinchRotate(t, 1.5, 0, 200, 400, view);
    expect(t.scale).toBe(domain.MAX_SCALE);
    for (let i = 0; i < 80; i++) t = applyPinchRotate(t, 0.5, 0, 200, 400, view);
    expect(t.scale).toBe(domain.MIN_SCALE);
  });
  it('released rotation snaps like domain endGesture', () => {
    const t: OverlayTransform = { x: 1, y: 1, scale: 1, rotation: 92.5, flipH: false };
    expect(snapRotationW(t.rotation).rotation).toBe(domain.endGesture(t).rotation);
  });
});

describe('gesture feel (2D only)', () => {
  const t0: OverlayTransform = { x: 200, y: 400, scale: 1, rotation: 0, flipH: false };
  it('pinch about an off-centre focal point keeps that design point under the fingers', () => {
    const focal = { x: 150, y: 350 };
    const before = overlayMatrix(t0, design, view, 0);
    const t1 = applyPinchRotate(t0, 1.5, 0, focal.x, focal.y, view);
    const after = overlayMatrix(t1, design, view, 0);
    const inv = (m: number[], x: number, y: number) => {
      const det = m[0]! * m[3]! - m[1]! * m[2]!;
      const dx = x - m[4]!;
      const dy = y - m[5]!;
      return { x: (m[3]! * dx - m[2]! * dy) / det, y: (-m[1]! * dx + m[0]! * dy) / det };
    };
    const p = inv(before, focal.x, focal.y);
    const q = applyAffine(after, p.x, p.y);
    expect(q.x).toBeCloseTo(focal.x);
    expect(q.y).toBeCloseTo(focal.y);
  });
  it('twist about an anchor rotates the centre around it (screen y down → clockwise)', () => {
    const t1 = applyPinchRotate(t0, 1, Math.PI / 2, 200, 300, view);
    expect(t1.rotation).toBeCloseTo(90);
    expect(t1.x).toBeCloseTo(100);
    expect(t1.y).toBeCloseTo(300);
  });
  it('drag off the edge stops at the edge (domain clampCenter)', () => {
    expect(applyPan(t0, -1000, 0, view).x).toBe(0);
  });
  it('NaN deltas change nothing', () => {
    expect(applyPinchRotate(t0, NaN, NaN, 0, 0, view)).toEqual(t0);
  });
});

describe('matrices', () => {
  it('scale 1 = fits in 80 % of the view (domain displaySize)', () => {
    expect(pixelsPerUnit(view, design, 1) * design.width).toBeCloseTo(domain.displaySize(view, design, 1).width);
  });
  it('B4-41: same as the domain on landscape / tall / odd views and designs', () => {
    const views = [
      { width: 1280, height: 800 },
      { width: 800, height: 1280 },
      { width: 360, height: 640 },
      { width: 2560, height: 400 },
      { width: 320, height: 0 },
    ];
    const designs = [
      { width: 500, height: 500 },
      { width: 300, height: 600 },
      { width: 900, height: 200 },
      { width: 1, height: 1000 },
    ];
    for (const v of views)
      for (const d of designs)
        for (const s of [0.2, 1, 3.7]) {
          expect(pixelsPerUnit(v, d, s) * d.width).toBeCloseTo(domain.displaySize(v, d, s).width);
          if (v.height > 0) expect(pixelsPerUnit(v, d, 1) * d.height).toBeLessThanOrEqual(v.height * 0.8 + 1e-9);
        }
  });
  it('maps the design centre to (x, y)', () => {
    const t = { x: 123, y: 456, scale: 2, rotation: 37, flipH: true };
    const c = applyAffine(overlayMatrix(t, design, view, t.rotation), design.width / 2, design.height / 2);
    expect(c.x).toBeCloseTo(123);
    expect(c.y).toBeCloseTo(456);
  });
  it('flipH mirrors left / right', () => {
    const t = { x: 0, y: 0, scale: 1, rotation: 0, flipH: true };
    const left = applyAffine(overlayMatrix(t, design, view, 0), 0, 200);
    expect(left.x).toBeCloseTo(160); // half of the fitted 320 dp width
  });
  it('multiply composes', () => {
    expect(applyAffine(multiply([2, 0, 0, 2, 10, 0], [1, 0, 0, 1, 5, 5]), 0, 0)).toEqual({ x: 20, y: 10 });
  });
  it('view → cover photo: portrait 4:3 photo behind a taller view crops left / right', () => {
    const m = viewToCoverImage({ width: 400, height: 800 }, { width: 1920, height: 2560 });
    expect(applyAffine(m, 0, 0)).toEqual({ x: 320, y: 0 });
    const br = applyAffine(m, 400, 800);
    expect(br.x).toBeCloseTo(1600);
    expect(br.y).toBeCloseTo(2560);
  });
});

describe('raster bucket', () => {
  const d = { width: 300, height: 400 };
  it('next power of two at or above the on-screen density', () => {
    expect(rasterScaleBucket(2.88, d, 2560)).toBe(4);
    expect(rasterScaleBucket(1, d, 2560)).toBe(1);
    expect(rasterScaleBucket(0.3, d, 2560)).toBe(0.5);
  });
  it('capped so the long side stays within maxSide', () => {
    expect(rasterScaleBucket(14.4, d, 2560)).toBe(6.4);
  });
  it('bad input → 1 (capped)', () => {
    expect(rasterScaleBucket(NaN, d, 2560)).toBe(1);
    expect(rasterScaleBucket(0, { width: 0, height: 0 }, 2560)).toBe(1);
  });
});
