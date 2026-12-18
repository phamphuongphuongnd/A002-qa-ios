/** @jest-environment node */
import { dragCorner, fastDecodeBound, fitRect, initialCrop, MIN_CROP, moveRect, shrinkTo, toImagePixels } from '../crop';
import { sliderValue } from '../sliderValue';

const area = fitRect(2000, 1000, 320, 400); // landscape photo in a portrait frame

describe('S-07 crop', () => {
  it('fits the picture inside the frame', () => {
    expect(area).toEqual({ x: 0, y: 120, w: 320, h: 160 });
  });
  it('starts with the largest centred rectangle of the ratio', () => {
    expect(initialCrop(area, 'free')).toEqual(area);
    expect(initialCrop(area, 'square')).toEqual({ x: 80, y: 120, w: 160, h: 160 });
    const tf = initialCrop(area, 'threeFour');
    expect(tf.h).toBe(160);
    expect(tf.w / tf.h).toBeCloseTo(0.75);
  });
  it('moves inside the picture only', () => {
    const r = { x: 80, y: 120, w: 160, h: 160 };
    expect(moveRect(r, 500, 500, area)).toEqual({ x: 160, y: 120, w: 160, h: 160 });
    expect(moveRect(r, -500, 0, area).x).toBe(0);
  });
  it('drags a corner with the opposite corner fixed, keeps the ratio and the minimum', () => {
    const r = { x: 80, y: 120, w: 160, h: 160 };
    const free = dragCorner(r, 'br', -40, -100, area, 'free');
    expect(free).toEqual({ x: 80, y: 120, w: 120, h: MIN_CROP });
    const sq = dragCorner(r, 'tl', 40, 0, area, 'square');
    expect(sq.w).toBe(120);
    expect(sq.h).toBe(120);
    expect(sq.x + sq.w).toBe(240);
    expect(sq.y + sq.h).toBe(280);
    const big = dragCorner(r, 'br', 999, 999, area, 'free');
    expect(big.x + big.w).toBe(320);
    expect(big.y + big.h).toBe(280);
  });
  it('maps the rectangle to image pixels', () => {
    expect(toImagePixels({ x: 80, y: 120, w: 160, h: 160 }, area, 2000, 1000)).toEqual({ originX: 500, originY: 0, width: 1000, height: 1000 });
    expect(toImagePixels(area, area, 2000, 1000)).toEqual({ originX: 0, originY: 0, width: 2000, height: 1000 });
  });
  it('shrinks to 2,048 on the long edge', () => {
    expect(shrinkTo(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(shrinkTo(1000, 800, 2048)).toBeNull();
  });
  it('Detail slider position → 1…10', () => {
    expect(sliderValue(0, 200)).toBe(1);
    expect(sliderValue(200, 200)).toBe(10);
    expect(sliderValue(100, 200)).toBe(6);
    expect(sliderValue(-5, 200)).toBe(1);
    expect(sliderValue(50, 0)).toBe(1);
  });
});

describe('S-07 fast decode bound', () => {
  /** Glide (expo-image-loader, centerInside) inSampleSize for a square bound — Downsampler.calculateScaling. */
  const glideSample = (w: number, h: number, bound: number) => {
    const s = Math.min(1, bound / w, bound / h);
    const outW = Math.floor(s * w + 0.5);
    const outH = Math.floor(s * h + 0.5);
    const f = Math.min(Math.floor(w / outW), Math.floor(h / outH));
    return 2 ** Math.floor(Math.log2(Math.max(1, f)));
  };

  test.each([
    [6120, 8160, 4], // 50 MP camera (A13 report)
    [8000, 6000, 4],
    [4000, 3000, 2],
    [4032, 3024, 2],
    [4000, 2251, 2], // odd short side
    [9248, 6936, 4],
  ])('%i×%i decodes at 1/%i and stays ≤ 2,048, ≥ ¾ of it', (w, h, sample) => {
    const b = fastDecodeBound(w, h, 2048)!;
    expect(b).toBeLessThanOrEqual(2048);
    expect(b).toBeGreaterThanOrEqual(1536);
    expect(glideSample(w, h, b)).toBe(sample);
  });

  test('small enough: no bound; just over: plain 2,048 (no halving to ~1,000 px)', () => {
    expect(fastDecodeBound(2048, 1536, 2048)).toBeNull();
    expect(fastDecodeBound(1200, 900, 2048)).toBeNull();
    expect(fastDecodeBound(2100, 1500, 2048)).toBe(2048);
    expect(fastDecodeBound(3000, 2000, 2048)).toBe(2048);
  });

  test('Crop preview (1,024): 12 MP decodes at 1/4, 48 MP at 1/8 — sharp enough for the ~1,000 px frame', () => {
    expect(fastDecodeBound(4000, 3000, 1024)).toBe(999);
    expect(glideSample(4000, 3000, 999)).toBe(4);
    expect(fastDecodeBound(8000, 6000, 1024)).toBe(999);
    expect(glideSample(8000, 6000, 999)).toBe(8);
  });
});
