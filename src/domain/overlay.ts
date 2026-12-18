/**
 * The design laid over the camera / lightbox (product.md §3.4). Pure maths, no React Native: the Trace and Lightbox
 * screens feed gesture values in and draw what comes out.
 *
 * Coordinates: `x, y` = the design's centre in dp of the viewing area; `scale` is relative to the FITTED size
 * (scale 1 = the design's width is 80 % of the view's width), clamped 0.2–5; `rotation` in degrees, kept in [0, 360).
 * trace_state stores the centre as a FRACTION of the viewing area (centerToStored / centerFromStored), so a remembered
 * position survives another screen size; scale is already relative to the view's width (the short edge, portrait).
 */
import type { LineColor, OverlayMode, StrokeWidth } from './types';

export type { LineColor, OverlayMode, StrokeWidth };

export interface Size {
  width: number;
  height: number;
}

export interface OverlayTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipH: boolean;
}

/** What trace_state remembers per design + mode. */
export interface OverlayState extends OverlayTransform {
  /** 10–100 (%). */
  opacity: number;
  lineColor: LineColor;
  showGrid: boolean;
  /** 0-based step shown (§3.1 progressive steps). */
  stepIndex: number;
  /** "All" on: every step at full opacity. */
  showAll: boolean;
  /** Lightbox line thickness. */
  strokeWidth: StrokeWidth;
}

export const FIT_WIDTH = 0.8;
export const MIN_SCALE = 0.2;
export const MAX_SCALE = 5;
export const MIN_OPACITY = 10;
export const MAX_OPACITY = 100;
/** Rotation snaps to 0 / 90 / 180 / 270 when released within this many degrees (light haptic). */
export const SNAP_DEGREES = 4;

/** §3.4 line colours. */
export const LINE_COLORS: Readonly<Record<LineColor, string>> = {
  black: '#1A1A1A',
  white: '#FFFFFF',
  henna: '#7A3B12',
  red: '#C62828',
};
export const LINE_COLOR_ORDER: readonly LineColor[] = ['black', 'white', 'henna', 'red'];

/** Lightbox "Thin / Normal / Bold": multiplier of the design's own stroke width. */
export const STROKE_WIDTH_FACTOR: Readonly<Record<StrokeWidth, number>> = { thin: 0.6, normal: 1, bold: 1.8 };

/** Symmetry grid: one vertical + one horizontal axis through the centre, a fine 6 × 8 grid, 35 % opacity. */
export const GRID = { cols: 6, rows: 8, opacity: 0.35 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function clampScale(s: number): number {
  return Number.isFinite(s) ? clamp(s, MIN_SCALE, MAX_SCALE) : 1;
}

export function clampOpacity(o: number): number {
  return Number.isFinite(o) ? Math.round(clamp(o, MIN_OPACITY, MAX_OPACITY)) : MAX_OPACITY;
}

/** Degrees into [0, 360). */
export function normalizeDegrees(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const r = deg % 360;
  const out = r < 0 ? r + 360 : r;
  return Object.is(out, -0) || out === 360 ? 0 : out;
}

/** Released rotation: within ±4° of a right angle → that angle (snapped = true for the haptic). 92 → 90, 95 → 95. */
export function snapRotation(deg: number): { rotation: number; snapped: boolean } {
  const r = normalizeDegrees(deg);
  const nearest = Math.round(r / 90) * 90;
  if (Math.abs(r - nearest) <= SNAP_DEGREES) return { rotation: normalizeDegrees(nearest), snapped: true };
  return { rotation: r, snapped: false };
}

/**
 * Width of the design on screen at scale 1: the design fits inside 80 % of the view's width AND height (B4-41, 11/12:
 * by width only, a landscape tablet drew it taller than the view and cut its top and bottom). Portrait phones are
 * unchanged for any design no taller than the view's own shape.
 */
export function fittedWidth(view: Size, art?: Size): number {
  const byWidth = view.width * FIT_WIDTH;
  if (!art || !(art.width > 0) || !(art.height > 0) || !(view.height > 0)) return byWidth;
  return Math.min(byWidth, (view.height * FIT_WIDTH * art.width) / art.height);
}

/** Size on screen (dp) of a design with aspect `art` at `scale`. */
export function displaySize(view: Size, art: Size, scale: number): Size {
  const w = fittedWidth(view, art) * scale;
  return { width: w, height: art.width > 0 ? (w * art.height) / art.width : w };
}

/** First open / double-tap: centred, fitted, upright. `flipH` kept (it follows the drawing hand, not the gesture). */
export function fitTransform(view: Size, flipH = false): OverlayTransform {
  return { x: view.width / 2, y: view.height / 2, scale: 1, rotation: 0, flipH };
}

/** Keeps the centre inside the view (a state saved on a taller screen, or dragged off the edge). */
export function clampCenter<T extends Pick<OverlayTransform, 'x' | 'y'>>(t: T, view: Size): T {
  return { ...t, x: clamp(Number.isFinite(t.x) ? t.x : view.width / 2, 0, view.width), y: clamp(Number.isFinite(t.y) ? t.y : view.height / 2, 0, view.height) };
}

/** Remembered centre → trace_state: fractions of the viewing area (0–1), not dp. */
export function centerToStored(t: Pick<OverlayTransform, 'x' | 'y'>, view: Size): { x: number; y: number } {
  return { x: view.width > 0 ? t.x / view.width : 0.5, y: view.height > 0 ? t.y / view.height : 0.5 };
}

/**
 * trace_state → centre in dp of this view. Rows written before the change (and old backups) hold dp: a coordinate > 1
 * can only be dp (fractions are 0–1 since the centre is kept inside the view), so those are read as they are.
 */
export function centerFromStored(s: Pick<OverlayTransform, 'x' | 'y'>, view: Size): { x: number; y: number } {
  if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) return { x: view.width / 2, y: view.height / 2 };
  if (s.x > 1 || s.y > 1) return { x: s.x, y: s.y };
  return { x: s.x * view.width, y: s.y * view.height };
}

/** Running gesture values relative to its start (react-native-gesture-handler gives totals since the gesture began). */
export interface GestureDelta {
  translationX?: number;
  translationY?: number;
  /** Pinch factor since start (1 = unchanged). */
  scale?: number;
  /** Twist since start, degrees. */
  rotation?: number;
}

/**
 * During a gesture: one finger drags, two fingers zoom + rotate together. Scale is clamped live; rotation snaps only
 * on release (`endGesture`). `locked` (pin on) → the transform does not move.
 */
export function applyGesture<T extends OverlayTransform>(start: T, g: GestureDelta, view: Size, locked = false): T {
  if (locked) return start;
  return clampCenter(
    {
      ...start,
      x: start.x + (g.translationX ?? 0),
      y: start.y + (g.translationY ?? 0),
      scale: clampScale(start.scale * (g.scale ?? 1)),
      rotation: start.rotation + (g.rotation ?? 0),
    },
    view,
  );
}

/** Finger lifted: rotation snaps (or is just normalised). */
export function endGesture<T extends OverlayTransform>(t: T): T & { snapped: boolean } {
  const s = snapRotation(t.rotation);
  return { ...t, rotation: s.rotation, snapped: s.snapped };
}

/** Double-tap = fit again (ignored while pinned). */
export function resetTransform<T extends OverlayTransform>(t: T, view: Size, locked = false): T {
  return locked ? t : { ...t, ...fitTransform(view, t.flipH) };
}

export interface ModeDefaultsInput {
  /** S-13 / S-04 "Drawing on": the catalog is drawn for the right hand, so the left hand flips it. */
  drawingHand: 'right' | 'left';
  /** S-13 "Default line colour": 'auto' = by mode (hand White, paper Black). */
  defaultLineColor: 'auto' | LineColor;
}

/**
 * §3.4 defaults per mode — On hand: 55 %, White, flipped for a left hand. On paper: 75 %, Black, not flipped.
 * Lightbox: 100 %, Black (no colour choice there), not flipped.
 */
export function defaultOverlay(mode: OverlayMode, view: Size, prefs: ModeDefaultsInput): OverlayState {
  const base = { showGrid: false, stepIndex: 0, showAll: false, strokeWidth: 'normal' as StrokeWidth };
  if (mode === 'lightbox') return { ...fitTransform(view, false), ...base, opacity: 100, lineColor: 'black' };
  if (mode === 'paper') return { ...fitTransform(view, false), ...base, opacity: 75, lineColor: prefs.defaultLineColor === 'auto' ? 'black' : prefs.defaultLineColor };
  return { ...fitTransform(view, prefs.drawingHand === 'left'), ...base, opacity: 55, lineColor: prefs.defaultLineColor === 'auto' ? 'white' : prefs.defaultLineColor };
}

/** A remembered state made safe for this screen and this design (step count may differ; values from an old backup). */
export function sanitizeOverlay(s: OverlayState, view: Size, stepCount: number): OverlayState {
  return clampCenter(
    {
      ...s,
      scale: clampScale(s.scale),
      rotation: normalizeDegrees(s.rotation),
      opacity: clampOpacity(s.opacity),
      lineColor: s.lineColor in LINE_COLORS ? s.lineColor : 'black',
      strokeWidth: s.strokeWidth in STROKE_WIDTH_FACTOR ? s.strokeWidth : 'normal',
      stepIndex: clampStep(s.stepIndex, stepCount),
    },
    view,
  );
}

// ---------------------------------------------------------------- steps

export const clampStep = (i: number, stepCount: number) => (stepCount <= 1 || !Number.isFinite(i) ? 0 : clamp(Math.round(i), 0, stepCount - 1));

/** "›" (turns "All" off). */
export function nextStep(s: Pick<OverlayState, 'stepIndex' | 'showAll'>, stepCount: number) {
  return { stepIndex: clampStep(s.stepIndex + 1, stepCount), showAll: false };
}
/** "‹". */
export function prevStep(s: Pick<OverlayState, 'stepIndex' | 'showAll'>, stepCount: number) {
  return { stepIndex: clampStep(s.stepIndex - 1, stepCount), showAll: false };
}

export interface VisibleLayer {
  /** Index into PatternArt.layers. */
  index: number;
  /** 0–1, already multiplied by the chosen opacity. */
  opacity: number;
}

/**
 * Layers to draw (progressive steps: step N shows layers 0…N). The current step at the chosen opacity, earlier
 * steps at 50 % of it; "All" (or a one-step design) = every layer at the chosen opacity.
 */
export function visibleLayers(stepCount: number, stepIndex: number, showAll: boolean, opacityPercent: number): VisibleLayer[] {
  const o = clampOpacity(opacityPercent) / 100;
  if (stepCount <= 0) return [];
  if (showAll || stepCount === 1) return Array.from({ length: stepCount }, (_, index) => ({ index, opacity: o }));
  const cur = clampStep(stepIndex, stepCount);
  return Array.from({ length: cur + 1 }, (_, index) => ({ index, opacity: index === cur ? o : o / 2 }));
}

// ---------------------------------------------------------------- grid

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Centre axes are drawn a little stronger than the fine grid. */
  axis: boolean;
}

/** Grid lines in the design's own units (drawn with its transform, so they scale / rotate / flip with it). */
export function gridLines(art: Size): Line[] {
  const out: Line[] = [];
  for (let i = 0; i <= GRID.cols; i++) {
    const x = (art.width * i) / GRID.cols;
    out.push({ x1: x, y1: 0, x2: x, y2: art.height, axis: i * 2 === GRID.cols });
  }
  for (let j = 0; j <= GRID.rows; j++) {
    const y = (art.height * j) / GRID.rows;
    out.push({ x1: 0, y1: y, x2: art.width, y2: y, axis: j * 2 === GRID.rows });
  }
  return out;
}

/** "0 0 300 400" → { width: 300, height: 400 } (fallback 3:4). */
export function viewBoxSize(viewBox: string): Size {
  const n = viewBox.trim().split(/[\s,]+/).map(Number);
  const w = n[2];
  const h = n[3];
  return w && h && w > 0 && h > 0 ? { width: w, height: h } : { width: 300, height: 400 };
}
