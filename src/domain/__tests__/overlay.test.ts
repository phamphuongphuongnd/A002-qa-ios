import {
  GRID,
  LINE_COLORS,
  MAX_SCALE,
  MIN_SCALE,
  applyGesture,
  clampOpacity,
  clampScale,
  defaultOverlay,
  displaySize,
  endGesture,
  fitTransform,
  gridLines,
  nextStep,
  normalizeDegrees,
  prevStep,
  resetTransform,
  sanitizeOverlay,
  snapRotation,
  viewBoxSize,
  visibleLayers,
  type OverlayState,
} from '../overlay';

const view = { width: 360, height: 640 };
const prefs = { drawingHand: 'right' as const, defaultLineColor: 'auto' as const };

describe('§8 transform numbers', () => {
  it('rotate 92° and let go → snaps to 90°', () => {
    expect(snapRotation(92)).toEqual({ rotation: 90, snapped: true });
    const start = { ...fitTransform(view) };
    const moved = applyGesture(start, { rotation: 92 }, view);
    expect(endGesture(moved)).toMatchObject({ rotation: 90, snapped: true });
  });

  it('rotate 95° → stays 95°', () => {
    expect(snapRotation(95)).toEqual({ rotation: 95, snapped: false });
  });

  it('pinch to 7 → clamped to 5.0; pinch to 0.1 → 0.2', () => {
    const t = fitTransform(view);
    expect(applyGesture(t, { scale: 7 }, view).scale).toBe(MAX_SCALE);
    expect(applyGesture(t, { scale: 0.1 }, view).scale).toBe(MIN_SCALE);
    expect(clampScale(7)).toBe(5);
    expect(clampScale(Number.NaN)).toBe(1);
  });
});

describe('§3.4 rules', () => {
  it('snap works at every right angle, both directions, within ±4° only', () => {
    expect(snapRotation(-3).rotation).toBe(0);
    expect(snapRotation(357).rotation).toBe(0);
    expect(snapRotation(184).rotation).toBe(180);
    expect(snapRotation(266).rotation).toBe(270);
    expect(snapRotation(265)).toEqual({ rotation: 265, snapped: false });
    expect(snapRotation(450 + 2).rotation).toBe(90);
    expect(normalizeDegrees(-90)).toBe(270);
  });

  it('first open: fitted to 80 % of the width, centred, upright', () => {
    const t = fitTransform(view);
    expect(t).toEqual({ x: 180, y: 320, scale: 1, rotation: 0, flipH: false });
    expect(displaySize(view, { width: 300, height: 400 }, 1)).toEqual({ width: 288, height: 384 });
    expect(displaySize(view, { width: 300, height: 400 }, 2).width).toBe(576);
  });

  it('B4-41 landscape: at scale 1 the design fits in 80 % of the view height too (never taller than the view)', () => {
    const land = { width: 1280, height: 800 };
    const square = { width: 500, height: 500 };
    expect(displaySize(land, square, 1)).toEqual({ width: 640, height: 640 }); // 80 % of 800, not 80 % of 1280
    const tall = { width: 300, height: 600 };
    expect(displaySize(land, tall, 1).height).toBeCloseTo(640);
    // portrait phone, usual designs: still 80 % of the width
    expect(displaySize({ width: 360, height: 640 }, square, 1)).toEqual({ width: 288, height: 288 });
    // degenerate sizes fall back to the width rule
    expect(displaySize({ width: 360, height: 0 }, square, 1).width).toBeCloseTo(288);
  });

  it('drag moves the centre, kept inside the view', () => {
    const t = fitTransform(view);
    expect(applyGesture(t, { translationX: 20, translationY: -30 }, view)).toMatchObject({ x: 200, y: 290 });
    expect(applyGesture(t, { translationX: 9999 }, view).x).toBe(360);
  });

  it('pinned: gestures and double-tap do nothing', () => {
    const t = { ...fitTransform(view), x: 100 };
    expect(applyGesture(t, { translationX: 50, scale: 2, rotation: 30 }, view, true)).toBe(t);
    expect(resetTransform(t, view, true)).toBe(t);
  });

  it('double-tap resets position / size / rotation, keeps the flip', () => {
    const t = { x: 10, y: 20, scale: 3, rotation: 45, flipH: true };
    expect(resetTransform(t, view)).toEqual({ x: 180, y: 320, scale: 1, rotation: 0, flipH: true });
  });

  it('defaults per mode — hand 55 % White, left hand flips; paper 75 % Black; lightbox 100 % Black', () => {
    expect(defaultOverlay('hand', view, prefs)).toMatchObject({ opacity: 55, lineColor: 'white', flipH: false, stepIndex: 0, showAll: false });
    expect(defaultOverlay('hand', view, { ...prefs, drawingHand: 'left' }).flipH).toBe(true);
    expect(defaultOverlay('paper', view, { ...prefs, drawingHand: 'left' })).toMatchObject({ opacity: 75, lineColor: 'black', flipH: false });
    expect(defaultOverlay('lightbox', view, { drawingHand: 'left', defaultLineColor: 'red' })).toMatchObject({ opacity: 100, lineColor: 'black', flipH: false });
    // S-13 "Default line colour" other than Auto applies to hand and paper.
    expect(defaultOverlay('hand', view, { ...prefs, defaultLineColor: 'henna' }).lineColor).toBe('henna');
    expect(defaultOverlay('paper', view, { ...prefs, defaultLineColor: 'red' }).lineColor).toBe('red');
  });

  it('4 line colours with their hex values', () => {
    expect(LINE_COLORS).toEqual({ black: '#1A1A1A', white: '#FFFFFF', henna: '#7A3B12', red: '#C62828' });
  });

  it('opacity 10–100 %', () => {
    expect(clampOpacity(5)).toBe(10);
    expect(clampOpacity(130)).toBe(100);
    expect(clampOpacity(55.4)).toBe(55);
  });
});

describe('§3.1 / §3.4 steps', () => {
  it('current step at the chosen opacity, earlier steps at 50 % of it', () => {
    expect(visibleLayers(4, 2, false, 60)).toEqual([
      { index: 0, opacity: 0.3 },
      { index: 1, opacity: 0.3 },
      { index: 2, opacity: 0.6 },
    ]);
  });

  it('"All" and one-step designs: every layer at full chosen opacity', () => {
    expect(visibleLayers(3, 0, true, 80)).toEqual([0, 1, 2].map((index) => ({ index, opacity: 0.8 })));
    expect(visibleLayers(1, 0, false, 75)).toEqual([{ index: 0, opacity: 0.75 }]);
    expect(visibleLayers(0, 0, false, 75)).toEqual([]);
  });

  it('‹ / › stay in range and turn "All" off', () => {
    expect(nextStep({ stepIndex: 3, showAll: true }, 4)).toEqual({ stepIndex: 3, showAll: false });
    expect(nextStep({ stepIndex: 0, showAll: false }, 4)).toEqual({ stepIndex: 1, showAll: false });
    expect(prevStep({ stepIndex: 0, showAll: false }, 4).stepIndex).toBe(0);
  });
});

describe('grid', () => {
  it('6 × 8 fine grid with the centre axes marked', () => {
    const lines = gridLines({ width: 300, height: 400 });
    expect(lines).toHaveLength(GRID.cols + 1 + GRID.rows + 1);
    expect(lines.filter((l) => l.axis)).toEqual([
      { x1: 150, y1: 0, x2: 150, y2: 400, axis: true },
      { x1: 0, y1: 200, x2: 300, y2: 200, axis: true },
    ]);
    expect(GRID.opacity).toBe(0.35);
  });

  it('viewBox size', () => {
    expect(viewBoxSize('0 0 300 400')).toEqual({ width: 300, height: 400 });
    expect(viewBoxSize('0,0,300,300')).toEqual({ width: 300, height: 300 });
    expect(viewBoxSize('bad')).toEqual({ width: 300, height: 400 });
  });
});

describe('remembered state made safe', () => {
  it('clamps everything (old backup / another screen size / fewer steps)', () => {
    const s: OverlayState = {
      x: 900,
      y: -5,
      scale: 9,
      rotation: -30,
      flipH: true,
      opacity: 3,
      lineColor: 'purple' as never,
      showGrid: true,
      stepIndex: 7,
      showAll: false,
      strokeWidth: 'huge' as never,
    };
    expect(sanitizeOverlay(s, view, 3)).toEqual({ ...s, x: 360, y: 0, scale: 5, rotation: 330, opacity: 10, lineColor: 'black', stepIndex: 2, strokeWidth: 'normal' });
  });
});
