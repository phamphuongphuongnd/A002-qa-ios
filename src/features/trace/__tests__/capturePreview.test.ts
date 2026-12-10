/**
 * Shutter → S-08 (Phương 10/12, A13 1.43 s to the full photo): the preview frame shows first, the full photo replaces
 * it, Save waits for the full photo; no temp file is left behind in any order (sheet closed early, preview late,
 * camera error, no preview on iOS).
 */
import { captureWithPreview, PREVIEW_LONG_SIDE, type CapturePorts } from '../capturePreview';

type Img = { uri: string; width: number };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(opts: { preview?: boolean } = {}) {
  const pv = deferred<string>();
  const full = deferred<Img>();
  const events: string[] = [];
  let open = true;
  let t = 0;
  const ports: CapturePorts<Img> = {
    preview: opts.preview === false ? undefined : () => pv.promise,
    full: () => full.promise,
    isOpen: () => open,
    showPreview: (u) => events.push(`preview ${u}`),
    showFull: (i) => events.push(`full ${i.uri}`),
    drop: (u) => events.push(`drop ${u}`),
    log: (w, ms) => events.push(`log ${w} ${ms}`),
    now: () => t,
  };
  return {
    ports,
    pv,
    full,
    events,
    close: () => {
      open = false;
    },
    at: (ms: number) => {
      t = ms;
    },
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('S-08 preview frame', () => {
  it('preview first (timed), then the full photo replaces it and the preview file goes', async () => {
    const s = setup();
    const done = captureWithPreview(s.ports);
    s.at(180);
    s.pv.resolve('p.jpg');
    await flush();
    expect(s.events).toEqual(['log preview 180', 'preview p.jpg']);
    s.at(1430);
    s.full.resolve({ uri: 'f.jpg', width: 1920 });
    await expect(done).resolves.toEqual({ uri: 'f.jpg', width: 1920 });
    expect(s.events).toEqual(['log preview 180', 'preview p.jpg', 'log full 1430', 'full f.jpg', 'drop p.jpg']);
  });

  it('a preview that comes after the full photo is never shown, only deleted', async () => {
    const s = setup();
    const done = captureWithPreview(s.ports);
    s.full.resolve({ uri: 'f.jpg', width: 1920 });
    await flush();
    s.pv.resolve('p.jpg');
    await done;
    expect(s.events.filter((e) => !e.startsWith('log'))).toEqual(['full f.jpg', 'drop p.jpg']);
  });

  it('sheet closed (Retake / ✕) before anything arrived: both files deleted, nothing shown', async () => {
    const s = setup();
    const done = captureWithPreview(s.ports);
    s.close();
    s.pv.resolve('p.jpg');
    s.full.resolve({ uri: 'f.jpg', width: 1920 });
    await done;
    const shown = s.events.filter((e) => e.startsWith('preview') || e.startsWith('full'));
    expect(shown).toEqual([]);
    expect(s.events.filter((e) => e.startsWith('drop')).sort()).toEqual(['drop f.jpg', 'drop p.jpg']);
  });

  it('sheet closed after the preview was shown: the full photo and the preview are deleted', async () => {
    const s = setup();
    const done = captureWithPreview(s.ports);
    s.pv.resolve('p.jpg');
    await flush();
    s.close();
    s.full.resolve({ uri: 'f.jpg', width: 1920 });
    await done;
    expect(s.events.filter((e) => !e.startsWith('log'))).toEqual(['preview p.jpg', 'drop f.jpg', 'drop p.jpg']);
  });

  it('camera error: rejects like the camera did (Trace closes the sheet + hint); the shown preview is deleted', async () => {
    const s = setup();
    const done = captureWithPreview(s.ports);
    s.pv.resolve('p.jpg');
    await flush();
    s.full.reject(new Error('capture failed'));
    await expect(done).rejects.toThrow('capture failed');
    expect(s.events.filter((e) => !e.startsWith('log'))).toEqual(['preview p.jpg', 'drop p.jpg']);
  });

  it('a failed preview grab changes nothing: spinner until the full photo', async () => {
    const s = setup();
    const done = captureWithPreview(s.ports);
    s.pv.reject(new Error('PixelCopy refused'));
    await flush();
    s.full.resolve({ uri: 'f.jpg', width: 1920 });
    await done;
    expect(s.events.filter((e) => !e.startsWith('log'))).toEqual(['full f.jpg']);
  });

  it('no preview port (iOS): only the full photo', async () => {
    const s = setup({ preview: false });
    const done = captureWithPreview(s.ports);
    s.full.resolve({ uri: 'f.jpg', width: 1920 });
    await done;
    expect(s.events.filter((e) => !e.startsWith('log'))).toEqual(['full f.jpg']);
  });

  it('the preview is small (the sheet box is 72 dp)', () => {
    expect(PREVIEW_LONG_SIDE).toBeLessThanOrEqual(480);
  });
});
