import { classifyCameraError, isBenignCameraError, isTorchError, isTorchNotApplied, retryDelayMs, RETRY_MAX_MS } from '../errors';
import { fitLongSide, jpegQuality100 } from '../size';
import { neutralZoomFor, nextZoomPreset, zoomPresets } from '../zoom';

describe('zoom presets (§3.6)', () => {
  it('Android without ultra-wide: 1× 2×', () => {
    expect(zoomPresets({ minZoom: 1, maxZoom: 8, neutralZoom: 1 })).toEqual([
      { label: '1×', zoom: 1 },
      { label: '2×', zoom: 2 },
    ]);
  });
  it('Android logical camera with ultra-wide (min 0.5): 0.5× 1× 2×', () => {
    expect(zoomPresets({ minZoom: 0.5, maxZoom: 10, neutralZoom: 1 }).map((p) => p.label)).toEqual(['0.5×', '1×', '2×']);
  });
  it('0.6 is still offered as "0.5×" (clamped to the real minimum)', () => {
    expect(zoomPresets({ minZoom: 0.6, maxZoom: 10, neutralZoom: 1 })[0]).toEqual({ label: '0.5×', zoom: 0.6 });
  });
  it('no 2× when the camera cannot zoom', () => {
    expect(zoomPresets({ minZoom: 1, maxZoom: 1, neutralZoom: 1 }).map((p) => p.label)).toEqual(['1×']);
  });
  it('iOS virtual device: 1× = first lens switch', () => {
    const n = neutralZoomFor('ios', true, true, [2, 6]);
    expect(n).toBe(2);
    expect(zoomPresets({ minZoom: 1, maxZoom: 30, neutralZoom: n })).toEqual([
      { label: '0.5×', zoom: 1 },
      { label: '1×', zoom: 2 },
      { label: '2×', zoom: 4 },
    ]);
    expect(neutralZoomFor('android', true, true, [2])).toBe(1);
    expect(neutralZoomFor('ios', false, false, [])).toBe(1);
  });
  it('cycles 1× → 2× → 0.5× → 1×', () => {
    const p = zoomPresets({ minZoom: 0.5, maxZoom: 10, neutralZoom: 1 });
    expect(nextZoomPreset(p, 1).label).toBe('2×');
    expect(nextZoomPreset(p, 2).label).toBe('0.5×');
    expect(nextZoomPreset(p, 0.5).label).toBe('1×');
    expect(nextZoomPreset(p, 3.3).label).toBe('1×');
  });
});

describe('photo size (§3.7)', () => {
  it('long side ≤ 2560, aspect kept', () => {
    expect(fitLongSide(3024, 4032, 2560)).toEqual({ width: 1920, height: 2560 });
    expect(fitLongSide(1944, 2592, 2560)).toEqual({ width: 1920, height: 2560 });
  });
  it('never upscales', () => {
    expect(fitLongSide(1080, 1920, 2560)).toEqual({ width: 1080, height: 1920 });
  });
  it('degenerate', () => {
    expect(fitLongSide(0, 100, 10)).toEqual({ width: 0, height: 0 });
  });
  it('quality 0.9 → 90', () => {
    expect(jpegQuality100(0.9)).toBe(90);
    expect(jpegQuality100(2)).toBe(100);
  });
});

describe('camera errors', () => {
  it.each([
    ['Camera is in use by another app', 'busy'],
    ['ERROR_MAX_CAMERAS_IN_USE', 'busy'],
    ['CAMERA_DISABLED by policy', 'busy'],
    ['Session configuration failed', 'error'],
  ])('%s → %s', (m, k) => {
    expect(classifyCameraError(m)).toBe(k);
  });
});

it('zoom/torch set before the session runs is not an error', () => {
  expect(isBenignCameraError('androidx.camera.core.CameraControl$OperationCanceledException: Camera is not active.')).toBe(true);
  expect(isBenignCameraError('Camera is in use')).toBe(false);
});

describe('torch errors (only the torch command itself; A13 10/12 "the torch never turns on")', () => {
  test('a torch / flash message is a torch error', () => {
    expect(isTorchError('No flash unit')).toBe(true);
    expect(isTorchError('Torch is not available')).toBe(true);
  });
  test('any other error is not, however soon after switching the torch', () => {
    expect(isTorchError('Encountered an unknown error')).toBe(false);
    expect(isTorchError('Camera device is already in use!')).toBe(false);
  });
  test('a torch command dropped while the session is not running is not a failure', () => {
    expect(isTorchNotApplied('androidx.camera.core.CameraControl$OperationCanceledException: Camera is not active.')).toBe(true);
    expect(isTorchNotApplied('Cancelled by another enableTorch()')).toBe(true);
    // CameraX supersedes an older torch request when a newer one arrives (seen on the A13, 10/12).
    expect(isTorchNotApplied('mq: There is a new enableTorch being set')).toBe(true);
    expect(isTorchNotApplied('Torch is not available')).toBe(false);
  });
});

describe('camera busy back-off (no CameraX retry storm)', () => {
  test('1 s, 2 s, 4 s … capped at 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(retryDelayMs)).toEqual([1000, 2000, 4000, 8000, 16000, RETRY_MAX_MS, RETRY_MAX_MS, RETRY_MAX_MS]);
    expect(retryDelayMs(-1)).toBe(1000);
  });
});
