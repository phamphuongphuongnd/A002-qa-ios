import {
  encodeRemainingMs,
  estimateEncodeMs,
  nextCaptureAverage,
  PACE_MIN_SAMPLES,
  paceIntervalMs,
} from '../pace';
import { TimelapseRecorder, type EncodeResult, type RecorderDeps } from '../recorder';

describe('pace', () => {
  test('keeps the requested interval while the phone keeps up', () => {
    expect(paceIntervalMs(500, 200, 10)).toBe(500);
    expect(paceIntervalMs(500, 430, 10)).toBe(500); // 430 × 1.15 = 494.5 → 500
  });

  test('slows to the fastest 100 ms step the phone keeps up with', () => {
    expect(paceIntervalMs(500, 505, 10)).toBe(600); // A13 before the native grab: 505 × 1.15 = 581
    expect(paceIntervalMs(500, 536, 10)).toBe(700);
    expect(paceIntervalMs(1000, 536, 10)).toBe(1000);
  });

  test('waits for a few samples (the first grab pays warm-up)', () => {
    expect(paceIntervalMs(500, 2000, PACE_MIN_SAMPLES - 1)).toBe(500);
    expect(paceIntervalMs(500, null, 10)).toBe(500);
  });

  test('running average follows the newest grabs', () => {
    let a = nextCaptureAverage(null, 1000);
    expect(a).toBe(1000);
    for (let i = 0; i < 20; i++) a = nextCaptureAverage(a, 200);
    expect(a).toBeLessThan(210);
  });

  test('a video encoded while recording: only the queued frames are left', () => {
    // Stop with 600 frames, 590 already encoded: 10 × 150 ms, not 600 × 150 ms.
    expect(encodeRemainingMs({ frames: 600, progress: 590 / 600, elapsedMs: 0, msPerFrame: 150, startProgress: 590 / 600 })).toBe(1500);
    // Measured rate counts from where it started (1 % in 1 s → 1 s left), not from 0.
    expect(encodeRemainingMs({ frames: 600, progress: 0.94, elapsedMs: 1000, msPerFrame: 150, startProgress: 0.88 })).toBe(1000);
  });

  test('encode estimates', () => {
    expect(estimateEncodeMs(3600, 150)).toBe(540_000);
    // Before progress moves: frames × speed minus time spent.
    expect(encodeRemainingMs({ frames: 600, progress: 0, elapsedMs: 0, msPerFrame: 150 })).toBe(90_000);
    expect(encodeRemainingMs({ frames: 600, progress: 0.02, elapsedMs: 2000, msPerFrame: 150 })).toBe(88_000);
    // Then the measured rate: 25 % in 30 s → 90 s left.
    expect(encodeRemainingMs({ frames: 600, progress: 0.25, elapsedMs: 30_000, msPerFrame: 150 })).toBe(90_000);
    expect(encodeRemainingMs({ frames: 600, progress: 1, elapsedMs: 120_000, msPerFrame: 150 })).toBe(0);
  });
});

/** Recorder with a fake clock where each grab takes `grabMs`. */
function harness(grabMs: () => number, encodeMs = 0) {
  let now = 0;
  const timers: { ms: number; fn: () => void; next: number; on: boolean }[] = [];
  let progress: ((p: number) => void) | null = null;
  let releaseEncode: ((extra?: Partial<EncodeResult>) => void) | null = null;
  const nativeFrames: string[] = [];
  const result = (): EncodeResult => ({ path: '/o.mp4', durationMs: 0, frames: nativeFrames.length, width: 576, height: 1280, skipped: 0 });
  const deps: RecorderDeps = {
    now: () => now,
    every: (ms, fn) => {
      const t = { ms, fn, next: now + ms, on: true };
      timers.push(t);
      return () => {
        t.on = false;
      };
    },
    captureFrame: async () => {
      now += grabMs();
    },
    makeSessionDir: () => '/s/',
    deleteDir: () => {},
    deleteFile: () => {},
    makeOutputPath: () => '/o.mp4',
    freeBytes: () => Number.MAX_SAFE_INTEGER,
    keepVideo: () => {},
    encodeMsPerFrame: 150,
    native: {
      start: () => {
        nativeFrames.length = 0;
      },
      addFrame: (p) => nativeFrames.push(p),
      finish: () =>
        new Promise<EncodeResult>((res) => {
          releaseEncode = (extra) => {
            now += encodeMs;
            res({ ...result(), ...extra });
          };
        }),
      encode: async () => result(),
      cancel: () => {},
      reset: () => {},
    },
  };
  const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  async function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      const due = timers.filter((t) => t.on && t.next <= end).sort((a, b) => a.next - b.next)[0];
      if (!due) break;
      if (due.next > now) now = due.next;
      due.next = now + due.ms;
      due.fn();
      await flush();
    }
    if (now < end) now = end;
  }
  const r = new TimelapseRecorder(deps, 500);
  progress = (p) => r.onProgress(p);
  return {
    r,
    advance,
    flush,
    setNow: (n: number) => (now = n),
    getNow: () => now,
    progress: (p: number) => progress?.(p),
    releaseEncode: (extra?: Partial<EncodeResult>) => releaseEncode?.(extra),
  };
}

describe('recorder pacing', () => {
  test('a phone that grabs in 200 ms keeps 0.5 s', async () => {
    const h = harness(() => 200);
    h.r.start();
    await h.advance(10_000);
    const s = h.r.snapshot;
    expect(s.requestedIntervalMs).toBe(500);
    expect(s.intervalMs).toBe(500);
    expect(s.frames).toBeGreaterThanOrEqual(17);
  });

  test('a phone that grabs in 536 ms slows to 0.7 s instead of a frame per second', async () => {
    const h = harness(() => 536);
    h.r.start();
    await h.advance(20_000);
    const s = h.r.snapshot;
    expect(s.intervalMs).toBe(700);
    // Skipping every other tick would give ~20 frames in 20 s; at 0.7 s it's ~26+.
    expect(s.frames).toBeGreaterThanOrEqual(25);
  });

  test('going back to 1 s keeps 1 s (already slower than the phone needs)', async () => {
    const h = harness(() => 536);
    h.r.start();
    await h.advance(5_000);
    h.r.setInterval(1000);
    expect(h.r.snapshot.intervalMs).toBe(1000);
  });

  test('encode ETA: estimate first, measured rate once progress moves, learned for next time', async () => {
    const h = harness(() => 100, 30_000);
    h.r.start();
    await h.advance(100_000); // ~200 frames
    const frames = h.r.snapshot.frames;
    expect(h.r.encodeEstimateMs).toBe(frames * 150);
    const done = h.r.stop();
    await h.flush();
    expect(h.r.snapshot.state).toBe('finishing');
    expect(h.r.snapshot.etaMs).toBe(frames * 150);
    h.setNow(h.getNow() + 10_000);
    h.progress(0.5);
    expect(h.r.snapshot.etaMs).toBe(10_000);
    h.releaseEncode();
    await done;
    expect(h.r.snapshot.etaMs).toBeNull();
    // Learned: (10 s + 30 s) / frames.
    h.r.discard();
    h.r.start();
    await h.advance(10_000);
    const f2 = h.r.snapshot.frames;
    expect(h.r.encodeEstimateMs).toBe(Math.round((f2 * 40_000) / frames));
  });

  test('stop after frames were encoded while recording: ETA from the queued rest, speed not learned', async () => {
    const h = harness(() => 100, 1_000);
    h.r.start();
    await h.advance(20_000);
    const frames = h.r.snapshot.frames;
    const perFrame = h.r.encodeEstimateMs / frames;
    const done = h.r.stop();
    await h.flush();
    h.progress(0.95); // native: 95 % already encoded while recording
    expect(h.r.snapshot.etaMs).toBe(Math.round(frames * 0.05 * perFrame));
    h.releaseEncode({ streamed: true });
    await done;
    expect(h.r.snapshot.state).toBe('done');
    // A ~1 s close of a streamed video says nothing about the encode speed: the estimate per frame is unchanged.
    h.r.discard();
    h.r.start();
    await h.advance(10_000);
    expect(h.r.encodeEstimateMs / h.r.snapshot.frames).toBeCloseTo(perFrame, 5);
  });
});
