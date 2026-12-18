/**
 * S-05 / S-06 / S-08 / S-09 logic (product.md §3.4–3.8): hold the lock 2 s, Back while locked / recording, recording
 * phases (record → pause → background → resume → stop → make → done / failed → retry), steps, saving a result with
 * or without Photos (the result is never lost when Photos is refused).
 */
import { getResult, listResults } from '@/db/repos/results';
import { newDraft } from '@/domain/results';
import { t } from '@/i18n';
import { backAction, controlEnabled } from '@/domain/traceRules';
import { saveResult } from '@/services/results';
import { makeTestDeps } from '@/services/testing/fakes';
import { TimelapseRecorder, type EncodeResult, type RecorderDeps } from '@/timelapse/recorder';

import {
  compactControls,
  saveButtonsLayout,
  HoldToUnlock,
  isRecordingSession,
  leftMinutes,
  makingEstimate,
  makingLeftMs,
  makingPercent,
  recordingClock,
  recordingPhase,
  savedToastKey,
  saveWithPhotos,
  slowCaptureNote,
  stepLabelParts,
  stepView,
  stoppedTooShort,
  tipsToShow,
  torchFailed,
  UNLOCK_HOLD_MS,
  type SaveFlowPorts,
} from '../model';
import { saveToPhotosWith } from '@/features/results/photos';

describe('hold the lock 2 s to unlock (§3.5)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('unlocks after a 2 s hold, not before', () => {
    const done = jest.fn();
    const h = new HoldToUnlock(done);
    h.press();
    jest.advanceTimersByTime(UNLOCK_HOLD_MS - 1);
    expect(done).not.toHaveBeenCalled();
    expect(h.holding).toBe(true);
    jest.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(h.holding).toBe(false);
  });

  it('releasing early cancels; the next hold starts from zero', () => {
    const done = jest.fn();
    const h = new HoldToUnlock(done);
    h.press();
    jest.advanceTimersByTime(1500);
    h.release();
    jest.advanceTimersByTime(5000);
    expect(done).not.toHaveBeenCalled();
    h.press();
    jest.advanceTimersByTime(1999);
    expect(done).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('a second press while holding does not restart the count; the latest callback is used', () => {
    const first = jest.fn();
    const latest = jest.fn();
    const h = new HoldToUnlock(first);
    h.press();
    jest.advanceTimersByTime(1000);
    h.press();
    h.setOnDone(latest);
    jest.advanceTimersByTime(1000);
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it('Back: locked → hint only (never leaves); recording → ask; otherwise leave', () => {
    expect(backAction({ screenLocked: true, recording: true })).toBe('unlock_hint');
    expect(backAction({ screenLocked: true, recording: false })).toBe('unlock_hint');
    expect(backAction({ screenLocked: false, recording: true })).toBe('confirm_stop');
    expect(backAction({ screenLocked: false, recording: false })).toBe('leave');
  });

  it('Hand|Paper, Flip and camera zoom are greyed while recording; the rest stays usable', () => {
    for (const c of ['modeSwitch', 'flip', 'cameraZoom'] as const) expect(controlEnabled(c, true)).toBe(false);
    for (const c of ['opacity', 'lineColor', 'grid', 'steps', 'pin', 'torch'] as const) expect(controlEnabled(c, true)).toBe(true);
    expect(controlEnabled('flip', false)).toBe(true);
  });
});

/** Recorder with fake timers / native module (same shape as src/timelapse/__tests__/recorder.test.ts). */
function recorder(opts: { fail?: boolean } = {}) {
  let now = 1_000_000;
  const ticks: { fn: () => void; on: boolean }[] = [];
  const frames: string[] = [];
  let fail = !!opts.fail;
  const deps: RecorderDeps = {
    now: () => now,
    every: (_ms, fn) => {
      const t = { fn, on: true };
      ticks.push(t);
      return () => {
        t.on = false;
      };
    },
    captureFrame: async () => {},
    makeSessionDir: () => '/frames/s1',
    deleteDir: () => {},
    deleteFile: () => {},
    makeOutputPath: () => '/out/t.mp4',
    freeBytes: () => Number.MAX_SAFE_INTEGER,
    keepVideo: () => {},
    native: {
      start: () => {},
      addFrame: (p) => frames.push(p),
      finish: async (): Promise<EncodeResult> => {
        if (fail) throw new Error('codec');
        return { path: '/out/t.mp4', durationMs: Math.round((frames.length * 1000) / 30), frames: frames.length, width: 720, height: 1280, skipped: 0 };
      },
      encode: async (paths): Promise<EncodeResult> => ({ path: '/out/t.mp4', durationMs: 1000, frames: paths.length, width: 720, height: 1280, skipped: 0 }),
      cancel: () => {},
      reset: () => {},
    },
  };
  const r = new TimelapseRecorder(deps, 1000);
  const tick = async (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      for (const t of ticks.filter((x) => x.on)) t.fn();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  return { r, tick, setFail: (f: boolean) => (fail = f), advance: (ms: number) => (now += ms) };
}

describe('recording phases on S-05 (§3.8)', () => {
  it('record → user pause → resume → background pause (banner) → resume → stop → making → done', async () => {
    const { r, tick, advance } = recorder();
    expect(recordingPhase(r.snapshot)).toBe('idle');
    r.start();
    expect(recordingPhase(r.snapshot)).toBe('recording');
    expect(isRecordingSession('recording')).toBe(true);
    await tick(3);
    expect(recordingClock(r.snapshot)).toBe('00:03');

    r.pause('user');
    expect(recordingPhase(r.snapshot)).toBe('paused');
    advance(60_000); // paused time does not count
    expect(recordingClock(r.snapshot)).toBe('00:03');
    r.resume();

    // Home / phone locked → paused by itself; coming back does NOT resume by itself.
    r.onAppStateChange(false);
    expect(recordingPhase(r.snapshot)).toBe('pausedBackground');
    r.onAppStateChange(true);
    expect(recordingPhase(r.snapshot)).toBe('pausedBackground');
    r.resume();
    await tick(2);
    expect(r.snapshot.frames).toBe(5);

    const stopping = r.stop();
    expect(recordingPhase(r.snapshot)).toBe('making');
    expect(isRecordingSession('making')).toBe(false);
    const s = await stopping;
    expect(recordingPhase(s)).toBe('done');
    expect(s.result?.frames).toBe(5);
  });

  it('encode fails → failed (frames kept) → Try again → done', async () => {
    const { r, tick, setFail } = recorder({ fail: true });
    r.start();
    await tick(4);
    const s = await r.stop();
    expect(recordingPhase(s)).toBe('failed');
    expect(r.frameFiles).toHaveLength(4);
    setFail(false);
    const again = await r.retry();
    expect(recordingPhase(again)).toBe('done');
  });

  it('Stop before the first frame (< 1 interval) = too short: no "Couldn’t make the video" panel, no Try again, idle', async () => {
    const { r } = recorder();
    r.start();
    const s = await r.stop();
    expect(s.error).toBe('no-frames');
    expect(stoppedTooShort(s)).toBe(true);
    expect(recordingPhase(s)).toBe('idle');
    r.discard();
    expect(r.snapshot.state).toBe('idle');
    expect(r.snapshot.result).toBeNull();
    expect(r.frameFiles).toHaveLength(0);
    expect(t('trace:s05.tooShort')).toBe('Too short — record at least a second');
  });

  it('other encode errors are not "too short": the failed panel + Try again stay', async () => {
    const { r, tick } = recorder({ fail: true });
    r.start();
    await tick(2);
    const s = await r.stop();
    expect(stoppedTooShort(s)).toBe(false);
    expect(recordingPhase(s)).toBe('failed');
  });

  it('Cancel while making = the whole timelapse is dropped, back to idle', async () => {
    const { r, tick } = recorder();
    r.start();
    await tick(2);
    const p = r.stop();
    r.cancel();
    await p;
    expect(recordingPhase(r.snapshot)).toBe('idle');
    expect(r.frameFiles).toHaveLength(0);
  });

  it('making screen numbers: 10 min at 1 s ≈ 20 s of video; percent never shows 100 before done', () => {
    expect(makingEstimate(10 * 60_000, 1000)).toEqual({ minutes: 10, seconds: 20 });
    expect(makingEstimate(12 * 60_000, 1000)).toEqual({ minutes: 12, seconds: 24 });
    expect(makingEstimate(5_000, 1000).minutes).toBe(1);
    expect(makingPercent(0.42)).toBe(42);
    expect(makingPercent(1)).toBe(99);
    expect(makingPercent(Number.NaN)).toBe(0);
  });

  it('§3.8 time left while making (2D etaMs, from 10 %) and the slow-phone capture note (2D intervalMs)', () => {
    expect(makingLeftMs({ progress: 0.05, etaMs: 400_000 })).toBeNull(); // codec still warming up
    expect(makingLeftMs({ progress: 0.42, etaMs: null })).toBeNull();
    expect(makingLeftMs({ progress: 0.42, etaMs: 174_000 })).toBe(174_000);
    expect(leftMinutes(174_000)).toBe(3);
    expect(leftMinutes(59_000)).toBe(0);
    expect(slowCaptureNote({ requestedIntervalMs: 500, intervalMs: 700 })).toBe('0.7');
    expect(slowCaptureNote({ requestedIntervalMs: 500, intervalMs: 500 })).toBeNull();
    expect(slowCaptureNote({ requestedIntervalMs: 1000, intervalMs: 1500 })).toBe('1.5');
  });
});

describe('steps and layout', () => {
  it('step N shows steps 1…N, earlier at 50 %; All / one step = everything at full', () => {
    expect(stepView(4, 1, false)).toEqual({ step: 2, prevOpacity: 0.5 });
    expect(stepView(4, 1, true)).toEqual({ step: 4, prevOpacity: 1 });
    expect(stepView(1, 0, false)).toEqual({ step: 1, prevOpacity: 1 });
    expect(stepView(3, 9, false).step).toBe(3);
    expect(stepLabelParts(['Outline', 'Lotus petals', 'Dots & veins'], 1)).toEqual({ n: 2, total: 3, name: 'Lotus petals' });
    expect(stepLabelParts([''], 0)).toEqual({ n: 1, total: 1, name: '' });
  });

  it('short screens (320×640) move torch + zoom to the left', () => {
    expect(compactControls(640)).toBe(true);
    expect(compactControls(800)).toBe(false);
  });

  it('B4-43: S-08 buttons — one sticky row on a landscape tablet, scroll-after-fields when short / big text, else two rows', () => {
    expect(saveButtonsLayout({ width: 360, height: 800, fontScale: 1 })).toBe('footer'); // phone
    expect(saveButtonsLayout({ width: 412, height: 914, fontScale: 1 })).toBe('footer');
    expect(saveButtonsLayout({ width: 360, height: 640, fontScale: 1 })).toBe('inline'); // short
    expect(saveButtonsLayout({ width: 360, height: 800, fontScale: 2 })).toBe('inline'); // big text
    expect(saveButtonsLayout({ width: 1280, height: 800, fontScale: 1 })).toBe('footerRow'); // landscape tablet
    expect(saveButtonsLayout({ width: 1280, height: 800, fontScale: 1.7 })).toBe('inline');
    expect(saveButtonsLayout({ width: 800, height: 1280, fontScale: 1 })).toBe('footer'); // portrait tablet
    expect(saveButtonsLayout({ width: 1600, height: 1000, fontScale: 1 })).toBe('footer'); // big landscape: room enough
  });

  it('B4-40: a tall screen still goes compact when the full column would reach into the bottom controls', () => {
    // landscape tablet 1280×800 dp: column 86 + 7 × 56 + 48 = 526, bottom controls start at 496 (measured)
    expect(compactControls(800, { columnBottom: 526, bottomTop: 496 })).toBe(true);
    // room to spare (portrait tablet / tall phone)
    expect(compactControls(1280, { columnBottom: 526, bottomTop: 980 })).toBe(false);
    // 8 dp margin
    expect(compactControls(800, { columnBottom: 530, bottomTop: 537 })).toBe(true);
    expect(compactControls(800, { columnBottom: 529, bottomTop: 537 })).toBe(false);
  });

  it('safety card first (On hand, once), then the coach marks, never over a permission screen or while recording', () => {
    expect(tipsToShow({ mode: 'hand', seen: [], cameraReady: true, recording: false })).toBe('safety');
    expect(tipsToShow({ mode: 'paper', seen: [], cameraReady: true, recording: false })).toBe('coach');
    expect(tipsToShow({ mode: 'hand', seen: ['trace.handSafety'], cameraReady: true, recording: false })).toBe('coach');
    expect(tipsToShow({ mode: 'hand', seen: ['trace.handSafety', 'trace.gestures', 'trace.pin', 'trace.lock'], cameraReady: true, recording: false })).toBeNull();
    expect(tipsToShow({ mode: 'hand', seen: [], cameraReady: false, recording: false })).toBeNull();
    expect(tipsToShow({ mode: 'hand', seen: [], cameraReady: true, recording: true })).toBeNull();
  });
});

describe('save a result (S-08 / S-09)', () => {
  function ports(deps = makeTestDeps(), photos: 'saved' | 'denied' | 'failed' | 'throw' = 'saved') {
    const toPhotos = jest.fn(async () => {
      if (photos === 'throw') throw new Error('boom');
      return photos;
    });
    const marked: number[] = [];
    const p: SaveFlowPorts<Parameters<typeof saveResult>[1]> = {
      save: (i) => saveResult(deps, i),
      resultUri: (id) => {
        const row = getResult(deps.db, id);
        return row ? deps.files.uri(row.filePath) : null;
      },
      toPhotos,
      markSavedToPhotos: (id) => marked.push(id),
    };
    return { deps, p, toPhotos, marked };
  }
  const input = (deps: ReturnType<typeof makeTestDeps>, over: Partial<ReturnType<typeof newDraft>> = {}) => ({
    ...newDraft('2026-12-08', 'hand'),
    ...over,
    kind: 'photo' as const,
    fileUri: deps.files.temp('photo-1.jpg'),
    designRef: 'catalog:palm-lotus-01' as const,
  });

  it('"Save": the photo moves into results/ and the row is written; Photos untouched', async () => {
    const { deps, p, toPhotos } = ports();
    const o = await saveWithPhotos(p, input(deps, { person: 'Aisha', occasion: 'eid' }), false);
    expect(o).toMatchObject({ ok: true, photos: 'skipped' });
    expect(toPhotos).not.toHaveBeenCalled();
    const rows = listResults(deps.db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ person: 'Aisha', occasion: 'eid', drawnOn: 'hand', designRef: 'catalog:palm-lotus-01', kind: 'photo' });
    expect(deps.files.exists(rows[0]!.filePath)).toBe(true);
    expect(deps.files.outside.size).toBe(0);
    expect(savedToastKey(o as Extract<typeof o, { ok: true }>)).toBe('saved');
  });

  it('"Save & add to Photos": copy from the saved file, then marked "Saved ✓"', async () => {
    const { deps, p, toPhotos, marked } = ports();
    const o = await saveWithPhotos(p, input(deps), true);
    expect(o).toMatchObject({ ok: true, photos: 'saved' });
    const row = listResults(deps.db)[0]!;
    expect(toPhotos).toHaveBeenCalledWith(`file:///doc/${row.filePath}`);
    expect(marked).toEqual([row.id]);
    expect(savedToastKey(o as Extract<typeof o, { ok: true }>)).toBe('savedPhotos');
  });

  it('Photos refused or failing: the result stays saved in the app', async () => {
    for (const mode of ['denied', 'failed', 'throw'] as const) {
      const { deps, p, marked } = ports(makeTestDeps(), mode);
      const o = await saveWithPhotos(p, input(deps), true);
      expect(o.ok).toBe(true);
      expect(listResults(deps.db)).toHaveLength(1);
      expect(marked).toEqual([]);
      expect(savedToastKey(o as Extract<typeof o, { ok: true }>)).toBe(mode === 'denied' ? 'photosDenied' : 'photosFailed');
    }
  });

  it('invalid draft (note too long, future date) → nothing saved, the temp file stays for another try', async () => {
    const { deps, p } = ports();
    const i = input(deps, { note: 'x'.repeat(501) });
    const o = await saveWithPhotos(p, i, true);
    expect(o).toMatchObject({ ok: false, reason: 'invalid' });
    expect(listResults(deps.db)).toHaveLength(0);
    expect(deps.files.outside.has(i.fileUri)).toBe(true);
    const o2 = await saveWithPhotos(p, input(deps, { date: '2026-12-09' }), false);
    expect(o2).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('the file move failing → error outcome, no row pointing at a missing file', async () => {
    const { deps, p } = ports();
    const o = await saveWithPhotos(p, { ...input(deps), fileUri: 'file:///cache/gone.jpg' }, false);
    expect(o).toMatchObject({ ok: false, reason: 'error' });
    expect(listResults(deps.db)).toHaveLength(0);
  });

  it('video: thumb from S-05 kept, duration stored', async () => {
    const { deps, p } = ports();
    const o = await saveWithPhotos(
      p,
      { ...input(deps), kind: 'video', fileUri: deps.files.temp('t.mp4'), thumbUri: deps.files.temp('t.jpg'), durationMs: 21_000 },
      false,
    );
    expect(o.ok).toBe(true);
    const row = listResults(deps.db)[0]!;
    expect(row).toMatchObject({ kind: 'video', durationMs: 21_000 });
    expect(row.thumbPath && deps.files.exists(row.thumbPath)).toBe(true);
  });

  it('Photos port: asks once, refusal → denied, permission error from save → denied', async () => {
    expect(await saveToPhotosWith({ request: async () => ({ granted: false, canAskAgain: false }), save: jest.fn() }, 'file:///a.jpg')).toBe('denied');
    expect(await saveToPhotosWith({ request: async () => ({ granted: true, canAskAgain: true }), save: async () => {} }, 'file:///a.jpg')).toBe('saved');
    expect(
      await saveToPhotosWith(
        {
          request: async () => ({ granted: true, canAskAgain: true }),
          save: async () => {
            throw new Error('Not authorized');
          },
        },
        'file:///a.jpg',
      ),
    ).toBe('denied');
    expect(
      await saveToPhotosWith(
        {
          request: async () => ({ granted: true, canAskAgain: true }),
          save: async () => {
            throw new Error('disk full');
          },
        },
        'file:///a.jpg',
      ),
    ).toBe('failed');
  });
});

describe('torch error (HennaCamera onTorchError)', () => {
  it('turns the torch button off and says so; the camera is not marked unavailable', () => {
    const setTorch = jest.fn();
    const hint = jest.fn();
    torchFailed({ setTorch, hint }, t('trace:s05.torchUnavailable'));
    expect(setTorch).toHaveBeenCalledWith(false);
    expect(hint).toHaveBeenCalledWith("Flash isn't available right now");
  });
});
