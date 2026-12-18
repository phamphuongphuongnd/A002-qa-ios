/** @jest-environment node */
// saveResult for a video without a ready thumbnail: the last frame (durationMs) becomes the S-11 grid thumb.
import { saveResult } from '@/services/results';
import { makeTestDeps } from '@/services/testing/fakes';
import { getResult } from '@/db/repos/results';

const draft = { designRef: null, person: 'Me', occasion: null, drawnOn: 'paper' as const, date: '2026-12-08', note: '' };

describe('video result thumbnails', () => {
  it('asks for the last frame and keeps it', async () => {
    const calls: unknown[][] = [];
    const deps = makeTestDeps({
      images: {
        makeThumb: async () => true,
        async makeVideoThumb(from, to, edge, atMs) {
          calls.push([from, to, edge, atMs]);
          deps.files.files.set(to, new Uint8Array([0xff, 0xd8]));
          return true;
        },
      },
    });
    const out = await saveResult(deps, { ...draft, kind: 'video', fileUri: deps.files.temp('v.mp4', new Uint8Array(64)), durationMs: 21_000 });
    if (!out.ok) throw new Error('not saved');
    const row = getResult(deps.db, out.id)!;
    expect(calls).toEqual([[row.filePath, row.thumbPath, 512, 21_000]]);
    expect(row.thumbPath).toMatch(/\.thumb\.jpg$/);
  });

  it('saves the video without a thumb when no frame can be made', async () => {
    const deps = makeTestDeps({ images: { makeThumb: async () => true, makeVideoThumb: async () => false } });
    const out = await saveResult(deps, { ...draft, kind: 'video', fileUri: deps.files.temp('v.mp4', new Uint8Array(64)), durationMs: 5000 });
    if (!out.ok) throw new Error('not saved');
    expect(getResult(deps.db, out.id)!.thumbPath).toBeNull();
  });

  it('a ready thumbnail wins (no frame grab)', async () => {
    const grab = jest.fn(async () => true);
    const deps = makeTestDeps({ images: { makeThumb: async () => true, makeVideoThumb: grab } });
    const out = await saveResult(deps, { ...draft, kind: 'video', fileUri: deps.files.temp('v.mp4', new Uint8Array(64)), thumbUri: deps.files.temp('t.jpg', new Uint8Array([1])), durationMs: 5000 });
    expect(out.ok).toBe(true);
    expect(grab).not.toHaveBeenCalled();
  });
});
