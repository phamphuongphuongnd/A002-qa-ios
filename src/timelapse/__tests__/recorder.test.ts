import { FREE_CHECK_FRAMES, MAX_RECORDING_MS, STOP_FREE_BYTES, framesFor } from '@/domain/timelapsePlan';

import {
  frameFileName,
  TIMELAPSE_FPS,
  VIDEO_LONG_EDGE,
  TimelapseRecorder,
  type EncodeResult,
  type RecorderDeps,
} from '../recorder';

/** Fake clock + timers + native module. */
function setup(opts: { failFinish?: boolean; slowCapture?: boolean } = {}) {
  let now = 1_000_000;
  const phone = { free: 10 * 1024 * 1024 * 1024, asked: 0 };
  const timers: { ms: number; fn: () => void; next: number; on: boolean }[] = [];
  const captured: string[] = [];
  const deleted: string[] = [];
  const nativeFrames: string[] = [];
  const calls: string[] = [];
  let pendingCapture: (() => void) | null = null;
  let finishImpl: () => Promise<EncodeResult> = async () => ({
    path: '/out/t.mp4',
    durationMs: Math.round((nativeFrames.length * 1000) / TIMELAPSE_FPS),
    frames: nativeFrames.length,
    width: 576,
    height: 1280,
    skipped: 0,
  });
  if (opts.failFinish) finishImpl = async () => Promise.reject(new Error('codec died'));

  const deps: RecorderDeps = {
    now: () => now,
    every: (ms, fn) => {
      const t = { ms, fn, next: now + ms, on: true };
      timers.push(t);
      return () => {
        t.on = false;
      };
    },
    captureFrame: (path) => {
      captured.push(path);
      if (opts.slowCapture) return new Promise<void>((res) => (pendingCapture = res));
      return Promise.resolve();
    },
    makeSessionDir: (session) => (calls.push(`session ${JSON.stringify(session.about ?? null)}`), '/cache/frames/s1/'),
    keepVideo: (dir, session, result) => {
      calls.push(`keep ${dir} ${session.about?.designRef ?? '-'} ${result.path}`);
      deleted.push(dir);
    },
    deleteDir: (d) => deleted.push(d),
    deleteFile: (f) => deleted.push(f),
    makeOutputPath: () => '/out/t.mp4',
    freeBytes: () => (phone.asked++, phone.free),
    native: {
      start: (dir, fps, longSide) => {
        calls.push(`start ${dir} ${fps} ${longSide}`);
        nativeFrames.length = 0;
      },
      addFrame: (p) => nativeFrames.push(p),
      finish: (out, fps, longSide) => {
        calls.push(`finish ${out} ${fps} ${longSide}`);
        return finishImpl();
      },
      encode: (paths, out) => {
        calls.push(`encode ${paths.length} ${out}`);
        return finishImpl();
      },
      cancel: () => calls.push('cancel'),
      reset: () => calls.push('reset'),
    },
  };

  /** Advance the fake clock, firing due timers; lets promise callbacks run. */
  async function advance(ms: number) {
    await flush();
    const end = now + ms;
    for (;;) {
      const due = timers.filter((t) => t.on && t.next <= end).sort((a, b) => a.next - b.next)[0];
      if (!due) break;
      now = due.next;
      due.next += due.ms;
      due.fn();
      await flush();
    }
    now = end;
    await flush();
  }
  return {
    deps,
    captured,
    deleted,
    nativeFrames,
    calls,
    phone,
    advance,
    setFinish: (f: () => Promise<EncodeResult>) => (finishImpl = f),
    releaseCapture: () => pendingCapture?.(),
  };
}

const flush = () => new Promise<void>((r) => setImmediate(r));

describe('TimelapseRecorder', () => {
  it('takes a frame every interval (first after one interval), then encodes 30 fps / 1280', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await flush();
    await s.advance(10_000);
    expect(s.captured).toHaveLength(framesFor(10_000, 1000));
    expect(s.captured[0]).toBe(`/cache/frames/s1/${frameFileName(0)}`);
    expect(r.snapshot.frames).toBe(10);
    expect(r.snapshot.elapsedMs).toBe(10_000);
    const done = await r.stop();
    expect(done.state).toBe('done');
    // The native stream gets the same fps / size at start as finish() — frames are encoded while recording.
    expect(s.calls[1]).toBe(`start /cache/frames/s1/ ${TIMELAPSE_FPS} ${VIDEO_LONG_EDGE}`);
    expect(s.calls).toContain(`finish /out/t.mp4 ${TIMELAPSE_FPS} ${VIDEO_LONG_EDGE}`);
    expect(done.result?.frames).toBe(10);
    // frames deleted after success
    expect(s.deleted).toContain('/cache/frames/s1/');
  });

  it('interval 0.5 s / 2 s', async () => {
    for (const [iv, n] of [
      [500, 20],
      [2000, 5],
    ] as const) {
      const s = setup();
      const r = new TimelapseRecorder(s.deps, iv);
      r.start();
      await s.advance(10_000);
      expect(s.captured).toHaveLength(n);
    }
  });

  it('pause stops frames and the clock; resume continues', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(3_000);
    r.pause();
    expect(r.snapshot).toMatchObject({ state: 'paused', pauseReason: 'user' });
    await s.advance(60_000);
    expect(s.captured).toHaveLength(3);
    expect(r.snapshot.elapsedMs).toBe(3_000);
    r.resume();
    await s.advance(2_000);
    expect(s.captured).toHaveLength(5);
    expect(r.snapshot.elapsedMs).toBe(5_000);
  });

  it('background pauses by itself and does not resume by itself (§3.8)', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(1_000);
    r.onAppStateChange(false);
    expect(r.snapshot).toMatchObject({ state: 'paused', pauseReason: 'background' });
    r.onAppStateChange(true);
    expect(r.snapshot.state).toBe('paused');
  });

  it('stops by itself at 60 minutes and flags it', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 2000);
    r.start();
    await s.advance(MAX_RECORDING_MS + 4_000);
    expect(r.snapshot.state).toBe('done');
    expect(r.snapshot.limitReached).toBe(true);
    expect(r.snapshot.elapsedMs).toBe(MAX_RECORDING_MS);
    expect(s.captured.length).toBe(framesFor(MAX_RECORDING_MS, 2000)); // 2,4,…,3600 s
  });

  it('B-23: stops by itself when the phone is nearly full, with the frames it has, and says so', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(5_000);
    expect(r.snapshot.state).toBe('recording');
    s.phone.free = STOP_FREE_BYTES - 1;
    await s.advance(FREE_CHECK_FRAMES * 1000);
    expect(r.snapshot).toMatchObject({ state: 'done', storageLow: true, limitReached: false });
    // looked at every FREE_CHECK_FRAMES frames, not every frame
    expect(s.phone.asked).toBeLessThanOrEqual(3);
    expect(r.snapshot.result?.frames).toBeGreaterThanOrEqual(10);
  });

  it('B-23: plenty of room: it records on and never reports low storage', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(40_000);
    expect(r.snapshot).toMatchObject({ state: 'recording', storageLow: false });
    expect(s.phone.asked).toBe(4);
  });

  it('B-23: a frame that cannot be written (phone full) looks at the free space at once', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(2_000);
    s.phone.free = 0;
    s.deps.captureFrame = () => Promise.reject(new Error('ENOSPC'));
    await s.advance(1_000);
    expect(r.snapshot).toMatchObject({ state: 'done', storageLow: true });
  });

  it('B-23: full before the first frame: nothing to make (too short), flagged', async () => {
    const s = setup();
    s.phone.free = 0;
    s.deps.captureFrame = () => Promise.reject(new Error('ENOSPC'));
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(1_000);
    expect(r.snapshot).toMatchObject({ state: 'failed', error: 'no-frames', storageLow: true });
  });

  it('B-23: after Resume the space is looked at after the first frame', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(2_000);
    r.pause();
    s.phone.free = 0;
    r.resume();
    await s.advance(1_000);
    expect(r.snapshot.storageLow).toBe(true);
  });

  it('B-10: the design is written with the session, and after the video is made a note of it replaces the frames', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start({ about: { designRef: 'catalog:palm-lotus-01' } });
    expect(s.calls[0]).toBe('session {"designRef":"catalog:palm-lotus-01"}');
    await s.advance(3_000);
    await r.stop();
    expect(s.calls).toContain('keep /cache/frames/s1/ catalog:palm-lotus-01 /out/t.mp4');
    expect(s.deleted).toContain('/cache/frames/s1/');
  });

  it('B-10: a recording left on disk is taken over: its frames are encoded again, the design stays', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    const frames = ['/d/s9/f-000000.jpg', '/d/s9/f-000001.jpg', '/d/s9/f-000002.jpg'];
    const done = await r.recover({ dir: '/d/s9', designRef: 'user:4', frames });
    expect(done.state).toBe('done');
    expect(s.calls).toContain('encode 3 /out/t.mp4');
    expect(s.calls.some((c) => c.startsWith('start '))).toBe(false); // no live stream: nothing was recording
    expect(s.calls).toContain('keep /d/s9 user:4 /out/t.mp4');
    expect(s.deleted).toContain('/d/s9');
  });

  it('B-10: a recovery that fails keeps the frames; Try again works; cancel drops them', async () => {
    const s = setup({ failFinish: true });
    const r = new TimelapseRecorder(s.deps, 1000);
    const failed = await r.recover({ dir: '/d/s9', designRef: null, frames: ['/d/s9/f-000000.jpg', '/d/s9/f-000001.jpg'] });
    expect(failed.state).toBe('failed');
    expect(s.deleted).not.toContain('/d/s9');
    r.cancel();
    expect(s.deleted).toContain('/d/s9');
    expect(r.snapshot.state).toBe('idle');
  });

  it('B-10: cannot recover while recording', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await expect(r.recover({ dir: '/d/s9', designRef: null, frames: ['/x'] })).rejects.toThrow();
  });

  it('a slow capture skips ticks instead of piling up; stop waits for it', async () => {
    const s = setup({ slowCapture: true });
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(5_000);
    expect(s.captured).toHaveLength(1);
    const stopping = r.stop();
    s.releaseCapture();
    const done = await stopping;
    expect(done.state).toBe('done');
    expect(s.nativeFrames).toHaveLength(1);
  });

  it('failed encode keeps the frames; Try again re-encodes the kept files', async () => {
    const s = setup({ failFinish: true });
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(2_000);
    const failed = await r.stop();
    expect(failed).toMatchObject({ state: 'failed', error: 'codec died' });
    expect(s.deleted).not.toContain('/cache/frames/s1/');
    expect(s.deleted).toContain('/out/t.mp4'); // partial output removed
    expect(r.frameFiles).toHaveLength(2);
    s.setFinish(async () => ({ path: '/out/t.mp4', durationMs: 100, frames: 2, width: 576, height: 1280, skipped: 0 }));
    const ok = await r.retry();
    expect(ok.state).toBe('done');
    expect(s.calls).toContain('encode 2 /out/t.mp4');
  });

  it('no frames → failed without calling native', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    s.deps.captureFrame = () => Promise.reject(new Error('no camera'));
    r.start();
    await s.advance(3_000);
    const res = await r.stop();
    expect(res).toMatchObject({ state: 'failed', error: 'no-frames' });
    expect(s.calls.some((c) => c.startsWith('finish'))).toBe(false);
  });

  it('cancel while making the video drops everything', async () => {
    const s = setup();
    let release: (v: EncodeResult) => void = () => {};
    s.setFinish(() => new Promise((res) => (release = res)));
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    await s.advance(1_000);
    const p = r.stop();
    await flush();
    expect(r.snapshot.state).toBe('finishing');
    r.onProgress(0.42);
    expect(r.snapshot.progress).toBe(0.42);
    r.cancel();
    expect(s.calls).toContain('cancel');
    expect(r.snapshot.state).toBe('idle');
    release({ path: '/out/t.mp4', durationMs: 1, frames: 1, width: 1, height: 1, skipped: 0 });
    await p;
    expect(r.snapshot.state).toBe('idle');
    expect(s.deleted).toContain('/cache/frames/s1/');
  });

  it('cannot start twice', () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    r.start();
    expect(() => r.start()).toThrow();
  });

  it('notifies subscribers', async () => {
    const s = setup();
    const r = new TimelapseRecorder(s.deps, 1000);
    const states: string[] = [];
    r.subscribe((x) => states.push(x.state));
    r.start();
    await s.advance(1_000);
    await r.stop();
    expect(states[0]).toBe('recording');
    expect(states).toContain('finishing');
    expect(states.at(-1)).toBe('done');
  });
});

describe('helpers', () => {
  it('frame names sort', () => {
    expect(frameFileName(7)).toBe('f-000007.jpg');
  });
});
