import { clampDetail, DETAIL_DEFAULT, detailToParams, isTooSmall, processSize } from '../params';

describe('Detail → parameters', () => {
  it('clamps / rounds detail', () => {
    expect(clampDetail(0)).toBe(1);
    expect(clampDetail(11)).toBe(10);
    expect(clampDetail(4.6)).toBe(5);
    expect(clampDetail(NaN)).toBe(DETAIL_DEFAULT);
  });
  it('more detail = lower threshold and less pre-blur (monotonic)', () => {
    let prev = detailToParams(1, 1024);
    for (let d = 2; d <= 10; d++) {
      const p = detailToParams(d, 1024);
      expect(p.threshold).toBeLessThan(prev.threshold);
      expect(p.sigmaSmall).toBeLessThan(prev.sigmaSmall);
      expect(p.sigmaLarge).toBeGreaterThan(p.sigmaSmall);
      prev = p;
    }
    expect(detailToParams(1, 1024).threshold).toBeCloseTo(0.12);
    expect(detailToParams(10, 1024).threshold).toBeCloseTo(0.02);
  });
  it('blur scales with the image so preview ≈ export', () => {
    const small = detailToParams(5, 720);
    const big = detailToParams(5, 2048);
    expect(big.sigmaSmall / small.sigmaSmall).toBeCloseTo(2048 / 720);
    expect(big.sigmaLarge / small.sigmaLarge).toBeCloseTo(2048 / 720);
    expect(big.threshold).toBe(small.threshold);
  });
});

describe('sizes (§3.9)', () => {
  it('≤ 2048, never upscaled', () => {
    expect(processSize(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(processSize(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
  it('too small under 300 px', () => {
    expect(isTooSmall(299, 200)).toBe(true);
    expect(isTooSmall(300, 120)).toBe(false);
  });
});
