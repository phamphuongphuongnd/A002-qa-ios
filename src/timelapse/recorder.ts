/**
 * Timelapse recording state machine (product.md §3.8) — no React, no native imports: everything platform-side is
 * injected, so the rules are unit-tested.
 *
 *   idle ─start→ recording ⇄ paused ─stop→ finishing ─→ done
 *                                             └─→ failed ─retry→ finishing
 *   (any) ─discard→ idle     finishing ─cancel→ idle (frames + video dropped)
 *   idle ─recover→ finishing   (a recording whose app was closed, leftover.ts)
 *
 * The session folder lives until the video is made (a note beside the MP4 takes over) or discard(): whatever closes the
 * app before the video is in My henna, it can be finished (A003 B-10).
 */

import {
  DEFAULT_INTERVAL_MS,
  elapsedMs,
  FREE_CHECK_FRAMES,
  mustStopRecording,
  pauseClock,
  resumeClock,
  shouldAutoStop,
  startClock,
  TIMELAPSE_FPS,
  VIDEO_LONG_EDGE,
  type RecordingClock,
  type TimelapseInterval,
} from '@/domain/timelapsePlan';

import { encodeRemainingMs, nextCaptureAverage, paceIntervalMs } from './pace';

/**
 * Numbers and the recording clock are lane 2C's rules (src/domain/timelapsePlan: intervals 0.5 / 1 / 2 s, 30 fps,
 * long edge 1 280, 60 min, ≥ 300 MB, first frame after the first full interval, pauses don't count).
 */
export { TIMELAPSE_FPS, VIDEO_LONG_EDGE, type TimelapseInterval };

export type TimelapseState = 'idle' | 'recording' | 'paused' | 'finishing' | 'failed' | 'done';
export type PauseReason = 'user' | 'background';

export type EncodeResult = {
  path: string;
  durationMs: number;
  frames: number;
  width: number;
  height: number;
  skipped: number;
  /** The video was encoded while recording (Stop only closed it). */
  streamed?: boolean;
};

/** What a recording knows about itself, written next to its frames (leftover.ts) so the next start can finish it. */
export type SessionOptions = {
  about?: { designRef: string | null };
};

/** A recording found on disk (leftover.ts): its frames in order. */
export type RecoveredSession = { dir: string; designRef: string | null; frames: string[] };

export type Snapshot = {
  state: TimelapseState;
  /** Recording time (pauses excluded) — the red "● 03:24" clock. */
  elapsedMs: number;
  frames: number;
  pauseReason: PauseReason | null;
  /** The 60-minute limit stopped the recording (tell the user). */
  limitReached: boolean;
  /** The phone was nearly full, so the recording stopped with what it had (tell the user). */
  storageLow: boolean;
  /** 0–1 while finishing. */
  progress: number;
  result: EncodeResult | null;
  error: string | null;
  /** Interval chosen in Settings (ms). */
  requestedIntervalMs: number;
  /**
   * Interval actually used: larger than requested when this phone can't grab frames that fast (show "Capturing every
   * 0.7 s on this phone" when they differ).
   */
  intervalMs: number;
  /** While finishing: estimated time left (ms) for "about N min left"; null otherwise. */
  etaMs: number | null;
};

export type RecorderDeps = {
  now(): number;
  /** Repeating timer; returns a cancel function. */
  every(ms: number, fn: () => void): () => void;
  /** Writes one JPEG frame (long side ≤ VIDEO_LONG_EDGE) at `path`. */
  captureFrame(path: string): Promise<void>;
  /** Creates and returns an empty folder for this recording's frames, with what is needed to find it again. */
  makeSessionDir(session: SessionOptions): string;
  /** The video is made: drops the frames' folder, keeps a note of the video until it is saved. */
  keepVideo(dir: string, session: SessionOptions, result: EncodeResult): void;
  deleteDir(dir: string): void;
  deleteFile(path: string): void;
  /** Free bytes on the phone. Asked every FREE_CHECK_FRAMES frames, and at once when a frame could not be written. */
  freeBytes(): number;
  native: {
    /** fps + longSide: encode each frame while recording (finish() then only closes the file). */
    start(dir: string, fps: number, longSide: number): void;
    addFrame(path: string): number;
    finish(outPath: string, fps: number, longSide: number): Promise<EncodeResult>;
    encode(paths: string[], outPath: string, fps: number, longSide: number): Promise<EncodeResult>;
    cancel(): void;
    reset(): void;
  };
  /** Where the finished MP4 goes. */
  makeOutputPath(): string;
  /** Encode speed to assume before one was measured (pace.ts DEFAULT_ENCODE_MS_PER_FRAME[platform]). */
  encodeMsPerFrame?: number;
};

/** A progress event this soon after Stop is the stream's starting point (frames already encoded while recording). */
const START_PROGRESS_WINDOW_MS = 300;

/** Encode speed measured on this phone by the last successful encode (ms per frame), shared by recorders. */
let measuredEncodeMsPerFrame: number | null = null;

export function frameFileName(index: number): string {
  return `f-${String(index).padStart(6, '0')}.jpg`;
}

export class TimelapseRecorder {
  private deps: RecorderDeps;
  private interval: TimelapseInterval;
  private snap: Snapshot = TimelapseRecorder.initial();
  private listeners = new Set<(s: Snapshot) => void>();
  private stopTimer: (() => void) | null = null;
  private clock: RecordingClock | null = null;
  private dir: string | null = null;
  private framePaths: string[] = [];
  private nextIndex = 0;
  private inflight: Promise<boolean> | null = null;
  /** Frames since the free space was looked at. */
  private unchecked = 0;
  private cancelled = false;
  private session: SessionOptions = {};
  private tickMs: number;
  private captureAvg: number | null = null;
  private captureSamples = 0;
  private encodeStartedAt: number | null = null;
  /** First progress reported by this encode (≈ 1 when the frames were encoded while recording). */
  private encodeStartProgress: number | null = null;

  constructor(deps: RecorderDeps, interval: TimelapseInterval = DEFAULT_INTERVAL_MS) {
    this.deps = deps;
    this.interval = interval;
    this.tickMs = interval;
  }

  static initial(interval: number = DEFAULT_INTERVAL_MS): Snapshot {
    return {
      state: 'idle',
      elapsedMs: 0,
      frames: 0,
      pauseReason: null,
      limitReached: false,
      storageLow: false,
      progress: 0,
      result: null,
      error: null,
      requestedIntervalMs: interval,
      intervalMs: interval,
      etaMs: null,
    };
  }

  get snapshot(): Snapshot {
    return { ...this.snap, elapsedMs: this.elapsed(), requestedIntervalMs: this.interval, intervalMs: this.tickMs, etaMs: this.eta() };
  }

  /** Estimated encode time (ms) for the frames recorded so far — "about N min" before stopping. */
  get encodeEstimateMs(): number {
    return Math.round(this.framePaths.length * this.msPerFrame());
  }

  subscribe(fn: (s: Snapshot) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Frames kept on disk for "Try again" (§3.8). */
  get frameFiles(): readonly string[] {
    return this.framePaths;
  }

  setInterval(interval: TimelapseInterval): void {
    this.interval = interval;
    this.repace(true);
  }

  start(session: SessionOptions = {}): void {
    if (this.snap.state !== 'idle' && this.snap.state !== 'done') throw new Error(`cannot start while ${this.snap.state}`);
    this.session = { ...session };
    this.dir = this.deps.makeSessionDir(this.session);
    // Frames are encoded as they come (native stream) — Stop only closes the video.
    this.deps.native.start(this.dir, TIMELAPSE_FPS, VIDEO_LONG_EDGE);
    this.framePaths = [];
    this.nextIndex = 0;
    this.unchecked = 0;
    this.cancelled = false;
    // Keep what was learned about this phone's grab speed (same screen, same camera).
    this.tickMs = paceIntervalMs(this.interval, this.captureAvg, this.captureSamples);
    this.snap = { ...TimelapseRecorder.initial(this.interval), state: 'recording' };
    this.clock = startClock(this.deps.now());
    // First frame after the first full interval (domain framesFor).
    this.startTicking();
    this.emit();
  }

  pause(reason: PauseReason = 'user'): void {
    if (this.snap.state !== 'recording') return;
    this.stopTicking();
    if (this.clock) this.clock = pauseClock(this.clock, this.deps.now());
    this.snap = { ...this.snap, state: 'paused', pauseReason: reason };
    this.emit();
  }

  resume(): void {
    if (this.snap.state !== 'paused') return;
    if (this.clock) this.clock = resumeClock(this.clock, this.deps.now());
    // Anything may have filled the phone meanwhile: look after the first frame.
    this.unchecked = FREE_CHECK_FRAMES;
    this.snap = { ...this.snap, state: 'recording', pauseReason: null };
    this.startTicking();
    this.emit();
  }

  /** AppState: going to background / locking the phone pauses (§3.8); coming back does NOT resume by itself. */
  onAppStateChange(active: boolean): void {
    if (!active && this.snap.state === 'recording') this.pause('background');
  }

  /** Stop → encode. Resolves with the snapshot after encoding (done or failed). */
  async stop(): Promise<Snapshot> {
    if (this.snap.state !== 'recording' && this.snap.state !== 'paused') return this.snapshot;
    this.stopTicking();
    if (this.clock) this.clock = pauseClock(this.clock, this.deps.now());
    // The frame being written right now belongs to the video.
    if (this.inflight) await this.inflight;
    return this.encode();
  }

  /** After a failed encode: the frames are still there. */
  async retry(): Promise<Snapshot> {
    if (this.snap.state !== 'failed') return this.snapshot;
    return this.encode(true);
  }

  /** Takes over a recording whose app was closed: makes its video from the frames on disk. */
  async recover(left: RecoveredSession): Promise<Snapshot> {
    if (this.snap.state !== 'idle') throw new Error(`cannot recover while ${this.snap.state}`);
    this.dir = left.dir;
    this.framePaths = [...left.frames];
    this.session = { about: { designRef: left.designRef } };
    this.cancelled = false;
    this.snap = { ...this.snap, frames: left.frames.length };
    return this.encode(true);
  }

  /** "Cancel" while making the video = drop the whole timelapse (the UI asks first). */
  cancel(): void {
    if (this.snap.state === 'finishing') {
      this.cancelled = true;
      this.deps.native.cancel();
    }
    this.discard();
  }

  /** Drop frames (and the session), back to idle. Call after the video was saved, too. */
  discard(): void {
    this.stopTicking();
    if (this.dir) this.deps.deleteDir(this.dir);
    this.deps.native.reset();
    this.dir = null;
    this.framePaths = [];
    this.clock = null;
    const keep = this.snap.state === 'done' ? this.snap.result : null;
    this.encodeStartedAt = null;
    this.snap = { ...TimelapseRecorder.initial(this.interval), result: keep };
    this.emit();
  }

  /** Encode progress from the native event. */
  onProgress(p: number): void {
    if (this.snap.state !== 'finishing') return;
    const v = Math.min(1, Math.max(0, p));
    // The native stream reports its catch-up point at once; a later first event is ordinary progress.
    if (this.encodeStartProgress == null) {
      const atStart = this.encodeStartedAt != null && this.deps.now() - this.encodeStartedAt < START_PROGRESS_WINDOW_MS;
      this.encodeStartProgress = atStart ? v : 0;
    }
    this.snap = { ...this.snap, progress: v };
    this.emit();
  }

  private async encode(isRetry = false): Promise<Snapshot> {
    if (this.framePaths.length === 0) {
      this.snap = { ...this.snap, state: 'failed', error: 'no-frames', progress: 0 };
      this.emit();
      return this.snapshot;
    }
    this.snap = { ...this.snap, state: 'finishing', progress: 0, error: null };
    this.encodeStartedAt = this.deps.now();
    this.encodeStartProgress = null;
    this.emit();
    const out = this.deps.makeOutputPath();
    const frames = this.framePaths.length;
    try {
      // On retry the native session may be gone (app restarted) — encode the files we kept.
      const result = isRetry
        ? await this.deps.native.encode([...this.framePaths], out, TIMELAPSE_FPS, VIDEO_LONG_EDGE)
        : await this.deps.native.finish(out, TIMELAPSE_FPS, VIDEO_LONG_EDGE);
      if (this.cancelled) return this.snapshot;
      // Only a full encode measures the speed (a streamed finish takes ~1 s whatever the length).
      if (!result.streamed && frames > 0 && this.encodeStartedAt != null) {
        measuredEncodeMsPerFrame = (this.deps.now() - this.encodeStartedAt) / frames;
      }
      this.encodeStartedAt = null;
      // Success: temporary frames go now (§3.8); a note beside the video stays until it is saved or discarded.
      if (this.dir) this.deps.keepVideo(this.dir, this.session, result);
      this.dir = null;
      this.framePaths = [];
      this.deps.native.reset();
      this.snap = { ...this.snap, state: 'done', progress: 1, result };
    } catch (e) {
      if (this.cancelled) return this.snapshot;
      this.deps.deleteFile(out);
      this.encodeStartedAt = null;
      this.snap = { ...this.snap, state: 'failed', error: e instanceof Error ? e.message : String(e) };
    }
    this.emit();
    return this.snapshot;
  }

  private elapsed(): number {
    return this.clock ? elapsedMs(this.clock, this.deps.now()) : 0;
  }

  private startTicking(): void {
    this.stopTimer = this.deps.every(this.tickMs, () => void this.tick());
  }

  /** Re-derives the tick interval; restarts the timer only when it changed (or `force`). */
  private repace(force = false): void {
    const next = paceIntervalMs(this.interval, this.captureAvg, this.captureSamples);
    if (next === this.tickMs && !force) return;
    const changed = next !== this.tickMs;
    this.tickMs = next;
    if (this.snap.state === 'recording' && (changed || force)) {
      this.stopTicking();
      this.startTicking();
    }
    if (changed) this.emit();
  }

  private msPerFrame(): number {
    return measuredEncodeMsPerFrame ?? this.deps.encodeMsPerFrame ?? 150;
  }

  private eta(): number | null {
    if (this.snap.state !== 'finishing' || this.encodeStartedAt == null) return null;
    return encodeRemainingMs({
      frames: this.framePaths.length,
      progress: this.snap.progress,
      elapsedMs: this.deps.now() - this.encodeStartedAt,
      msPerFrame: this.msPerFrame(),
      startProgress: this.encodeStartProgress ?? 0,
    });
  }

  private stopTicking(): void {
    this.stopTimer?.();
    this.stopTimer = null;
  }

  private async tick(): Promise<void> {
    if (this.snap.state !== 'recording' || !this.dir) return;
    // The tick that reaches 60:00 still takes its frame (10 min at 1 s = 600 frames, domain framesFor), then stops.
    const atLimit = this.clock != null && shouldAutoStop(this.clock, this.deps.now());
    let low = false;
    // A slow capture (big snapshot on a weak phone) skips this tick instead of piling up.
    if (!this.inflight) {
      this.inflight = this.capture(this.dir);
      let written = false;
      try {
        written = await this.inflight;
      } finally {
        this.inflight = null;
      }
      if (!written || ++this.unchecked >= FREE_CHECK_FRAMES) low = this.nearlyFull();
    }
    if ((atLimit || low) && this.snap.state === 'recording') {
      this.snap = { ...this.snap, limitReached: atLimit, storageLow: low && !atLimit };
      await this.stop();
    }
  }

  private nearlyFull(): boolean {
    this.unchecked = 0;
    try {
      return mustStopRecording(this.deps.freeBytes());
    } catch {
      return false; // the phone doesn't say: go on
    }
  }

  /** False = the frame could not be written. */
  private async capture(dir: string): Promise<boolean> {
    const path = `${dir.replace(/\/$/, '')}/${frameFileName(this.nextIndex++)}`;
    try {
      const t0 = this.deps.now();
      await this.deps.captureFrame(path);
      this.captureAvg = nextCaptureAverage(this.captureAvg, this.deps.now() - t0);
      this.captureSamples++;
      if (this.snap.state === 'recording') this.repace();
      // Discarded while the frame was being written: drop it.
      if (this.dir !== dir) return true;
      this.deps.native.addFrame(path);
      this.framePaths.push(path);
      this.snap = { ...this.snap, frames: this.framePaths.length };
      this.emit();
      return true;
    } catch {
      // One missed frame is invisible in a timelapse; the camera may be restarting. A full phone: tick() stops.
      return false;
    }
  }

  private emit(): void {
    const s = this.snapshot;
    for (const l of this.listeners) l(s);
  }
}
