/**
 * Timelapse numbers (product.md §3.8), pure: one frame every 0.5 / 1 / 2 s of drawing, an MP4 at 30 fps, at most 60
 * minutes of recording, ≥ 300 MB free to start, stopped below 150 MB. The recording clock counts real drawing time — pauses (button, app in
 * the background) don't count. The capture / encode itself is lane 2D's (modules/henna-timelapse).
 */

export const TIMELAPSE_INTERVALS_MS = [500, 1000, 2000] as const;
export type TimelapseInterval = (typeof TIMELAPSE_INTERVALS_MS)[number];
export const DEFAULT_INTERVAL_MS: TimelapseInterval = 1000;
export const TIMELAPSE_FPS = 30;
export const MAX_RECORDING_MS = 60 * 60 * 1000;
export const MIN_FREE_BYTES = 300 * 1024 * 1024;
/**
 * Below this a recording stops by itself (A003 B-23). Enough to close the video and to save it: My henna takes a copy (an
 * hour at 1 s ≈ 50 MB, at 0.5 s ≈ 100 MB), and to encode it again if the live encoding failed.
 */
export const STOP_FREE_BYTES = 150 * 1024 * 1024;
/** Free space is looked at every so many frames: at 1 s a fast download (10 MB/s) takes ~100 MB in between, less than the reserve. */
export const FREE_CHECK_FRAMES = 10;
/** Long edge of the video (px). */
export const VIDEO_LONG_EDGE = 1280;

export const normalizeInterval = (ms: unknown): TimelapseInterval =>
  (TIMELAPSE_INTERVALS_MS as readonly unknown[]).includes(ms) ? (ms as TimelapseInterval) : DEFAULT_INTERVAL_MS;

/** "Not enough storage" is shown and recording does not start below 300 MB free. */
export const canStartRecording = (freeBytes: number) => freeBytes >= MIN_FREE_BYTES;
export const mustStopRecording = (freeBytes: number) => freeBytes < STOP_FREE_BYTES;

/** Frames taken after `recordedMs` of drawing (the first one at the first full interval). */
export function framesFor(recordedMs: number, intervalMs: number): number {
  return Math.max(0, Math.floor(Math.min(recordedMs, MAX_RECORDING_MS) / intervalMs));
}

/** Length of the video made of `frames` frames. */
export const videoMsFor = (frames: number) => Math.round((Math.max(0, frames) * 1000) / TIMELAPSE_FPS);

/** Estimated video length for a recording (10 min at 1 s → 600 frames → 20 s). */
export const estimateVideoMs = (recordedMs: number, intervalMs: number) => videoMsFor(framesFor(recordedMs, intervalMs));

// ---------------------------------------------------------------- recording clock

export interface RecordingClock {
  /** Time recorded before the current run (ms). */
  accumulatedMs: number;
  /** When the current run started (epoch ms), null while paused. */
  runningSince: number | null;
}

export const startClock = (now: number): RecordingClock => ({ accumulatedMs: 0, runningSince: now });

export function elapsedMs(c: RecordingClock, now: number): number {
  const run = c.runningSince == null ? 0 : Math.max(0, now - c.runningSince);
  return Math.min(MAX_RECORDING_MS, c.accumulatedMs + run);
}

/** "‖" or the app going to the background. */
export function pauseClock(c: RecordingClock, now: number): RecordingClock {
  return c.runningSince == null ? c : { accumulatedMs: elapsedMs(c, now), runningSince: null };
}

/** "Resume". */
export function resumeClock(c: RecordingClock, now: number): RecordingClock {
  return c.runningSince != null ? c : { ...c, runningSince: now };
}

export const isPaused = (c: RecordingClock) => c.runningSince == null;

/** 60 minutes recorded → stop by itself and tell the user. */
export const shouldAutoStop = (c: RecordingClock, now: number) => elapsedMs(c, now) >= MAX_RECORDING_MS;

/** Red clock "● 03:24" (mm:ss; 60:00 at the limit). */
export function formatRecordingClock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** "Making your timelapse… 42 %" from frames written / total. */
export const progressPercent = (done: number, total: number) => (total > 0 ? Math.min(100, Math.max(0, Math.floor((done * 100) / total))) : 0);
