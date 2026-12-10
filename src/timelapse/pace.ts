/**
 * Timelapse pacing and encode-time estimates (product.md §3.8, Phương 9/12: "as fast as possible").
 *
 * - A frame that takes longer to grab than the chosen interval made the recorder skip every other tick (0.5 s on a
 *   Galaxy A13 gave a frame per second). Instead the recorder slows down to the fastest interval this phone keeps up
 *   with and reports it, so the screen can say "Capturing every 0.7 s on this phone".
 * - "Making your timelapse… about N min left" (S-09): from the encode progress once it moves, before that from the
 *   frame count × the speed measured on the last encode (or a per-platform default).
 */

/** Adapted intervals are multiples of this (0.6 s, 0.7 s…): a stable figure to show, no timer churn. */
export const PACE_STEP_MS = 100;
/** Keep this much slack over the average grab time so ticks are not skipped. */
export const PACE_HEADROOM = 1.15;
/** Grabs measured before the interval may change (the first one pays one-off warm-up). */
export const PACE_MIN_SAMPLES = 3;
/** Weight of the newest grab in the running average. */
export const PACE_ALPHA = 0.3;

/** Running average of the grab time (exponential, so a slow phone that warms up recovers). */
export function nextCaptureAverage(prev: number | null, sampleMs: number): number {
  if (prev == null) return sampleMs;
  return prev + PACE_ALPHA * (sampleMs - prev);
}

/** The interval to tick at: the requested one, or the fastest multiple of 100 ms this phone keeps up with. */
export function paceIntervalMs(requestedMs: number, avgCaptureMs: number | null, samples: number): number {
  if (avgCaptureMs == null || samples < PACE_MIN_SAMPLES) return requestedMs;
  const needed = Math.ceil((avgCaptureMs * PACE_HEADROOM) / PACE_STEP_MS) * PACE_STEP_MS;
  return Math.max(requestedMs, needed);
}

/** Encode speed before any encode was measured on this phone (Galaxy A13: 144 ms a frame; iOS Simulator 35–60). */
export const DEFAULT_ENCODE_MS_PER_FRAME = { android: 150, ios: 60 } as const;

export function estimateEncodeMs(frames: number, msPerFrame: number): number {
  return Math.max(0, Math.round(frames * msPerFrame));
}

/**
 * Time left while encoding. `startProgress` = progress when the encode began (a video encoded while recording starts
 * near 100 %: only the frames still queued are left). Once the progress has moved (≥ 5 % of the total and ≥ 1 s in)
 * the measured rate wins; before that the frames left × msPerFrame.
 */
export function encodeRemainingMs(o: {
  frames: number;
  progress: number;
  elapsedMs: number;
  msPerFrame: number;
  startProgress?: number;
}): number {
  const p = Math.min(1, Math.max(0, o.progress));
  const p0 = Math.min(p, Math.max(0, o.startProgress ?? 0));
  if (p >= 1) return 0;
  if (p - p0 >= 0.05 && o.elapsedMs >= 1000) return Math.round((o.elapsedMs * (1 - p)) / (p - p0));
  return Math.max(0, estimateEncodeMs(o.frames * (1 - p0), o.msPerFrame) - o.elapsedMs);
}
