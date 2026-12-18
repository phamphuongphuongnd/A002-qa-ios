/**
 * S-05 / S-06 / S-08 / S-09 screen logic that is not drawing (product.md §3.4–3.8): pure, unit-tested in
 * __tests__/model.test.ts. The rules themselves (numbers, Back, controls locked while recording) are lane 2C's
 * `src/domain/traceRules` + `src/domain/overlay`; this file only turns them into what the screens show.
 */
import { LINE_COLORS, STROKE_WIDTH_FACTOR, type LineColor, type OverlayState, type Size, type StrokeWidth } from '@/domain/overlay';
import { estimateVideoMs, formatRecordingClock } from '@/domain/timelapsePlan';
import { UNLOCK_HOLD_MS } from '@/domain/traceRules';
import type { Snapshot } from '@/timelapse/recorder';

export { UNLOCK_HOLD_MS };

// ---------------------------------------------------------------- hold the lock 2 s (§3.5)

export interface TimerPort {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: TimerPort = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/**
 * "Hold the lock 2 s to unlock": `press()` starts the count, `release()` before the end cancels it, `onDone` fires once
 * after `ms` of continuous hold. The ring on screen animates alongside; the unlock itself is this timer (testable).
 */
export class HoldToUnlock {
  private handle: unknown = null;
  constructor(
    private onDone: () => void,
    private readonly ms: number = UNLOCK_HOLD_MS,
    private readonly timers: TimerPort = realTimers,
  ) {}

  /** The screen passes its latest callback. */
  setOnDone(fn: () => void): void {
    this.onDone = fn;
  }

  get holding(): boolean {
    return this.handle != null;
  }

  press(): void {
    if (this.handle != null) return;
    this.handle = this.timers.set(() => {
      this.handle = null;
      this.onDone();
    }, this.ms);
  }

  release(): void {
    if (this.handle == null) return;
    this.timers.clear(this.handle);
    this.handle = null;
  }
}

// ---------------------------------------------------------------- recording (§3.8)

export type RecordingPhase = 'idle' | 'recording' | 'paused' | 'pausedBackground' | 'making' | 'failed' | 'done';

/**
 * S-08 buttons: 'inline' = scroll after the fields (short screens, big text: a sticky footer would leave the fields no
 * room); 'footerRow' = sticky footer in ONE row (landscape tablet 1280×800 dp, B4-43: the two-row footer hid the Note
 * input — now Note and Save are both in view); 'footer' = the usual two-row sticky footer (phones, portrait tablets).
 */
export type SaveButtonsLayout = 'inline' | 'footerRow' | 'footer';

export function saveButtonsLayout(win: { width: number; height: number; fontScale: number }): SaveButtonsLayout {
  if (win.height < 700 || win.fontScale >= 1.6) return 'inline';
  return win.width > win.height && win.height < 900 ? 'footerRow' : 'footer';
}

/** The view changed size (rotation, split screen): the same place relative to it, in the new view's dp. */
export function remapCenter<T extends { x: number; y: number }>(t: T, from: Size, to: Size): T {
  if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0)) return t;
  if (from.width === to.width && from.height === to.height) return t;
  return { ...t, x: (t.x * to.width) / from.width, y: (t.y * to.height) / from.height };
}

/** The recorder's error when Stop came before the first frame was written (src/timelapse/recorder.ts). */
export const NO_FRAMES = 'no-frames';

/** Stopped before any frame: nothing to make — S-05 says "Too short" and stays (no Try again, no S-09, nothing saved). */
export function stoppedTooShort(s: Pick<Snapshot, 'state' | 'error'>): boolean {
  return s.state === 'failed' && s.error === NO_FRAMES;
}

/** What the Trace screen draws for the recorder's state. */
export function recordingPhase(s: Pick<Snapshot, 'state' | 'pauseReason' | 'error'>): RecordingPhase {
  switch (s.state) {
    case 'recording':
      return 'recording';
    case 'paused':
      return s.pauseReason === 'background' ? 'pausedBackground' : 'paused';
    case 'finishing':
      return 'making';
    case 'failed':
      // no frames = too short, not a failed video: never the "Couldn't make the video" panel
      return stoppedTooShort(s) ? 'idle' : 'failed';
    case 'done':
      return 'done';
    default:
      return 'idle';
  }
}

/** Recording or paused: the design stays pinned, Back asks first, Hand|Paper / Flip / zoom are greyed. */
export const isRecordingSession = (p: RecordingPhase) => p === 'recording' || p === 'paused' || p === 'pausedBackground';

/** The red clock "03:24" (pauses excluded). */
export const recordingClock = (s: Pick<Snapshot, 'elapsedMs'>) => formatRecordingClock(s.elapsedMs);

/** "12 min of tracing → about 24 s of video" on the making screen. */
export function makingEstimate(recordedMs: number, intervalMs: number): { minutes: number; seconds: number } {
  return {
    minutes: Math.max(1, Math.round(recordedMs / 60000)),
    seconds: Math.max(1, Math.round(estimateVideoMs(recordedMs, intervalMs) / 1000)),
  };
}

/** Encoder progress 0–1 → whole percent (never 100 before it is done). */
export const makingPercent = (p: number) => Math.min(99, Math.max(0, Math.floor((Number.isFinite(p) ? p : 0) * 100)));

/** 2D reports an ETA before the codec warmed up that runs high: "about N min left" only from this progress on. */
export const ETA_MIN_PROGRESS = 0.1;

/** "42% · about 3 min left" (product.md §3.8): 2D's snapshot.etaMs once progress ≥ 10 %; null = no line. */
export function makingLeftMs(snap: { progress: number; etaMs: number | null }): number | null {
  return snap.etaMs != null && Number.isFinite(snap.etaMs) && snap.progress >= ETA_MIN_PROGRESS ? Math.max(0, snap.etaMs) : null;
}

/** Whole minutes for "about N min left" (rounded up); 0 = "less than a minute left". */
export const leftMinutes = (ms: number) => (ms < 60000 ? 0 : Math.ceil(ms / 60000));

/** S-05 while recording: the phone can't keep the chosen interval → "Capturing every 0.7 s on this phone" (§3.8). */
export function slowCaptureNote(snap: { requestedIntervalMs: number; intervalMs: number }): string | null {
  return snap.intervalMs > snap.requestedIntervalMs ? String(Math.round(snap.intervalMs / 100) / 10) : null;
}

/**
 * The torch failed (busy, overheated — HennaCamera onTorchError; the camera itself keeps running): the button goes back
 * to off and the user is told once.
 */
export function torchFailed(ports: { setTorch: (on: boolean) => void; hint: (text: string) => void }, text: string): void {
  ports.setTorch(false);
  ports.hint(text);
}

/**
 * B4-60: what the camera's torch does. The user's switch (`wanted`) is never touched; the light itself goes off once the
 * photo is taken and S-08 (the save sheet) is showing it, and comes back when the sheet closes (✕ / Save → S-05). While
 * the photo is still being taken (`photoReady` false) it stays on: the shot needs the light. OFF before stays OFF.
 */
export function torchShining(wanted: boolean, photoReady: boolean): boolean {
  return wanted && !photoReady;
}

// ---------------------------------------------------------------- design drawing

/** Earlier steps at 50 % of the chosen opacity (§3.4); "All" / a one-step design: every step at the chosen opacity. */
export const PREV_STEP_FACTOR = 0.5;

export interface StepView {
  /** 1-based step composed (steps 1…n). */
  step: number;
  /** Opacity of the earlier steps inside the SVG (the whole layer then takes the chosen opacity). */
  prevOpacity: number;
}

export function stepView(stepCount: number, stepIndex: number, showAll: boolean): StepView {
  const n = Math.max(1, stepCount);
  if (showAll || n === 1) return { step: n, prevOpacity: 1 };
  const i = Math.min(n - 1, Math.max(0, Math.round(stepIndex)));
  return { step: i + 1, prevOpacity: PREV_STEP_FACTOR };
}

/** "Step 2 of 4 · Big flowers" — name optional (imported designs have one step, no row). */
export function stepLabelParts(stepNames: readonly string[], stepIndex: number): { n: number; total: number; name: string } {
  const total = Math.max(1, stepNames.length);
  const i = Math.min(total - 1, Math.max(0, stepIndex));
  return { n: i + 1, total, name: stepNames[i] ?? '' };
}

export const lineColorHex = (c: LineColor) => LINE_COLORS[c];
export const strokeScaleOf = (w: StrokeWidth) => STROKE_WIDTH_FACTOR[w];

/** The overlay as the database keeps it, with one field changed (Trace saves after each change). */
export function patchOverlay(s: OverlayState, patch: Partial<OverlayState>): OverlayState {
  return { ...s, ...patch };
}

// ---------------------------------------------------------------- layout

/**
 * The right column holds 7 round buttons + "Hide controls"; on a short screen (mockup 320×640) the torch and camera
 * zoom move to the top-left so the column clears the bottom bar.
 */
export function compactControls(height: number, fit?: { columnBottom: number; bottomTop: number }): boolean {
  // short screens, or (B4-40) a full column that would reach into the bottom controls (landscape tablet)
  return height < 720 || (fit != null && fit.columnBottom + 8 > fit.bottomTop);
}

// ---------------------------------------------------------------- save a result (S-08 / S-09)

export type PhotosOutcome = 'saved' | 'denied' | 'failed';

export interface SaveFlowPorts<I> {
  /** src/services/results saveResult (moves the temporary file into the app, then writes the row). */
  save(input: I): Promise<{ ok: true; id: number } | { ok: false; errors: unknown[] }>;
  /** file:// uri of the saved result (for the Photos copy). */
  resultUri(id: number): string | null;
  toPhotos(uri: string): Promise<PhotosOutcome>;
  markSavedToPhotos(id: number): void;
}

export type SaveFlowOutcome =
  | { ok: true; id: number; photos: PhotosOutcome | 'skipped' }
  | { ok: false; reason: 'invalid'; errors: unknown[] }
  | { ok: false; reason: 'error'; error: unknown };

/**
 * "Save" / "Save & add to Photos" (or Settings › Auto-save to Photos): the result is saved in the app FIRST (awaited —
 * the file is in results/ before the row exists), then copied to Photos. A refused Photos permission never loses the
 * result (§6): the outcome says so and the screen shows the toast with "Settings".
 */
export async function saveWithPhotos<I>(ports: SaveFlowPorts<I>, input: I, addToPhotos: boolean): Promise<SaveFlowOutcome> {
  let saved: Awaited<ReturnType<SaveFlowPorts<I>['save']>>;
  try {
    saved = await ports.save(input);
  } catch (error) {
    return { ok: false, reason: 'error', error };
  }
  if (!saved.ok) return { ok: false, reason: 'invalid', errors: saved.errors };
  if (!addToPhotos) return { ok: true, id: saved.id, photos: 'skipped' };
  const uri = ports.resultUri(saved.id);
  if (!uri) return { ok: true, id: saved.id, photos: 'failed' };
  let photos: PhotosOutcome;
  try {
    photos = await ports.toPhotos(uri);
  } catch {
    photos = 'failed';
  }
  if (photos === 'saved') {
    try {
      ports.markSavedToPhotos(saved.id);
    } catch {
      // the copy is in Photos; only the "Saved ✓" mark is missing
    }
  }
  return { ok: true, id: saved.id, photos };
}

/** The toast after a save (§S-08: "Saved to My henna" + " and Photos"). */
export function savedToastKey(o: Extract<SaveFlowOutcome, { ok: true }>): 'saved' | 'savedPhotos' | 'photosDenied' | 'photosFailed' {
  if (o.photos === 'saved') return 'savedPhotos';
  if (o.photos === 'denied') return 'photosDenied';
  if (o.photos === 'failed') return 'photosFailed';
  return 'saved';
}

// ---------------------------------------------------------------- tips order

export type TraceTip = 'trace.handSafety' | 'trace.gestures' | 'trace.pin' | 'trace.lock';

/**
 * What to show first: the On-hand safety card (§3.12, not blocking), then the coach marks (once). Coach marks wait
 * for the safety card so two cards never overlap. Camera must be running (no tips over a permission screen).
 */
export function tipsToShow(o: { mode: 'hand' | 'paper'; seen: readonly string[]; cameraReady: boolean; recording: boolean }): 'safety' | 'coach' | null {
  if (!o.cameraReady || o.recording) return null;
  if (o.mode === 'hand' && !o.seen.includes('trace.handSafety')) return 'safety';
  if (!o.seen.includes('trace.gestures') || !o.seen.includes('trace.pin') || !o.seen.includes('trace.lock')) return 'coach';
  return null;
}
