/** @jest-environment node */
import { listUserDesigns, getUserDesign, listFavoriteIds } from '@/db/repos/designs';
import { getResult, getTraceState, listResults, listResultsForDesign, upsertTraceState } from '@/db/repos/results';
import { getSettings } from '@/db/repos/settings';
import { rawRows } from '@/db/raw';
import { TABLE_NAMES } from '@/db/repos/data';

import { changeSettings, completeOnboarding, initialRoute, markTipSeen, needsOnboarding, showTipsAgain, tipSeen, saveLibraryFilter, clearLibraryFilter } from '../appSettings';
import { defaultDesignName, deleteDesign, renameDesign, saveImportedDesign, toggleFavorite } from '../designs';
import { cleanUpOnStart, deleteAllData, deleteConfirmed, formatBytes, storageUse } from '../housekeeping';
import { assertAppPath, designPath, resultPath, thumbPathFor } from '../paths';
import { deleteResult, forSuggestions, markSavedToPhotos, saveResult, updateResult } from '../results';
import { makeTestDeps } from '../testing/fakes';
import { openOverlay, saveOverlay, withDrawingHand } from '../trace';

const view = { width: 360, height: 640 };

async function importDesign(deps: ReturnType<typeof makeTestDeps>, name = 'My design 1') {
  const r = await saveImportedDesign(deps, { imageUri: deps.files.temp(`lines-${name}.png`), width: 800, height: 1000, mode: 'lines', detail: 5, inverted: false, name });
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe('favorites', () => {
  it('♡ toggles', () => {
    const deps = makeTestDeps();
    expect(toggleFavorite(deps, 'palm-lotus-01')).toBe(true);
    expect(listFavoriteIds(deps.db)).toEqual(['palm-lotus-01']);
    expect(toggleFavorite(deps, 'palm-lotus-01')).toBe(false);
    expect(listFavoriteIds(deps.db)).toEqual([]);
  });
});

describe('§3.9 imported designs', () => {
  it('save moves the file into designs/ and names it "My design N"', async () => {
    const deps = makeTestDeps();
    expect(defaultDesignName(deps)).toBe('My design 1');
    const r = await importDesign(deps);
    const row = getUserDesign(deps.db, r.id)!;
    expect(row).toMatchObject({ name: 'My design 1', mode: 'lines', width: 800, height: 1000, detail: 5, inverted: false });
    expect(row.filePath).toMatch(/^designs\/d-20261208-100000-t1\.png$/);
    expect(deps.files.exists(row.filePath)).toBe(true);
    expect(deps.files.outside.size).toBe(0);
    expect(defaultDesignName(deps)).toBe('My design 2');
  });

  it('same name → " (2)"; empty / 41 chars refused; rename keeps unique', async () => {
    const deps = makeTestDeps();
    await importDesign(deps, 'Lotus');
    expect((await importDesign(deps, 'lotus')).name).toBe('lotus (2)');
    expect(await saveImportedDesign(deps, { imageUri: deps.files.temp('x.png'), width: 1, height: 1, mode: 'photo', detail: 99, inverted: true, name: ' ' })).toEqual({ ok: false, error: 'empty' });
    expect(await saveImportedDesign(deps, { imageUri: deps.files.temp('y.png'), width: 1, height: 1, mode: 'photo', detail: 5, inverted: true, name: 'x'.repeat(41) })).toEqual({ ok: false, error: 'too_long' });
    const third = await importDesign(deps, 'Rose');
    expect(renameDesign(deps, third.id, 'LOTUS')).toEqual({ ok: true, id: third.id, name: 'LOTUS (3)' });
    expect(renameDesign(deps, third.id, 'LOTUS (3)')).toEqual({ ok: true, id: third.id, name: 'LOTUS (3)' }); // unchanged
    expect(listUserDesigns(deps.db)).toHaveLength(3);
  });

  it('deleting a design used by a result: result keeps its photo and reads "Deleted design"; id never reused', async () => {
    const deps = makeTestDeps();
    const d = await importDesign(deps);
    const ref = `user:${d.id}` as const;
    saveOverlay(deps, ref, 'paper', openOverlay(deps, { designRef: ref, mode: 'paper', view, stepCount: 1 }).state, view);
    const saved = await saveResult(deps, { kind: 'photo', fileUri: deps.files.temp('p.jpg'), designRef: ref, person: '', occasion: null, drawnOn: 'paper', date: '2026-12-08', note: '' });
    if (!saved.ok) throw new Error('save');
    const file = getUserDesign(deps.db, d.id)!.filePath;
    deleteDesign(deps, d.id);
    expect(getUserDesign(deps.db, d.id)).toBeNull();
    expect(deps.files.exists(file)).toBe(false);
    expect(getResult(deps.db, saved.id)!.designRef).toBe('deleted');
    expect(deps.files.exists(getResult(deps.db, saved.id)!.filePath)).toBe(true);
    expect(getTraceState(deps.db, ref, 'paper')).toBeNull();
    expect((await importDesign(deps, 'Next')).id).toBe(d.id + 1);
  });
});

describe('§3.10 results', () => {
  it('save: file + 512 px thumb into results/, fields cleaned; Date ≤ today enforced', async () => {
    const deps = makeTestDeps();
    const bad = await saveResult(deps, { kind: 'photo', fileUri: deps.files.temp('a.jpg'), designRef: null, person: '', occasion: null, drawnOn: null, date: '2026-12-09', note: '' });
    expect(bad).toEqual({ ok: false, errors: [{ field: 'date', code: 'future' }] });
    expect(deps.files.files.size).toBe(0);

    const r = await saveResult(deps, { kind: 'photo', fileUri: deps.files.temp('a.jpg'), designRef: 'catalog:palm-lotus-01', person: '  Aisha ', occasion: 'wedding', drawnOn: 'hand', date: '2026-12-08', note: ' first try ' });
    if (!r.ok) throw new Error('save');
    const row = getResult(deps.db, r.id)!;
    expect(row).toMatchObject({ kind: 'photo', person: 'Aisha', note: 'first try', occasion: 'wedding', drawnOn: 'hand', savedToPhotos: false, durationMs: null });
    expect(row.filePath).toBe(resultPath(deps.clock.now(), 't1', 'photo'));
    expect(row.thumbPath).toBe(thumbPathFor(row.filePath));
    expect(deps.files.exists(row.thumbPath!)).toBe(true);
    expect(listResultsForDesign(deps.db, 'catalog:palm-lotus-01')).toHaveLength(1);
  });

  it('video: duration kept, its thumb comes from the caller; no thumb → null', async () => {
    const deps = makeTestDeps();
    const v = await saveResult(deps, { kind: 'video', fileUri: deps.files.temp('t.mp4'), thumbUri: deps.files.temp('t.jpg'), durationMs: 21_000, designRef: null, person: 'Me', occasion: 'everyday', drawnOn: 'paper', date: '2026-12-08', note: '' });
    if (!v.ok) throw new Error('save');
    expect(getResult(deps.db, v.id)).toMatchObject({ kind: 'video', durationMs: 21_000 });
    expect(getResult(deps.db, v.id)!.filePath).toMatch(/\.mp4$/);
    const noThumb = makeTestDeps({ images: { makeThumb: async () => false } });
    const p = await saveResult(noThumb, { kind: 'photo', fileUri: noThumb.files.temp('a.jpg'), designRef: null, person: '', occasion: null, drawnOn: null, date: '2026-12-08', note: '' });
    expect(p.ok && getResult(noThumb.db, p.id)!.thumbPath).toBeNull();
  });

  it('edit, "Saved ✓", For suggestions, filter, delete (files gone)', async () => {
    const deps = makeTestDeps();
    const mk = async (person: string, occasion: 'wedding' | 'eid', date: string) => {
      const r = await saveResult(deps, { kind: 'photo', fileUri: deps.files.temp(`${person}${date}.jpg`), designRef: null, person, occasion, drawnOn: 'hand', date, note: '' });
      if (!r.ok) throw new Error('save');
      return r.id;
    };
    const a = await mk('Aisha', 'wedding', '2026-12-01');
    deps.clock.set('2026-12-08T11:00:00');
    await mk('Priya', 'eid', '2026-12-02');
    expect(forSuggestions(deps)).toEqual(['Me', 'Priya', 'Aisha']);
    expect(forSuggestions(deps, 'a')).toEqual(['Aisha']);

    expect(updateResult(deps, a, { person: 'x'.repeat(41), occasion: 'eid', drawnOn: 'hand', date: '2026-12-01', note: '' })).toMatchObject({ ok: false });
    expect(updateResult(deps, a, { person: 'Aisha', occasion: 'eid', drawnOn: 'paper', date: '2026-11-30', note: 'edited' })).toEqual({ ok: true, id: a });
    expect(getResult(deps.db, a)).toMatchObject({ occasion: 'eid', drawnOn: 'paper', date: '2026-11-30', note: 'edited', updatedAt: deps.clock.now().toISOString() });
    expect(listResults(deps.db, { occasion: 'eid' })).toHaveLength(2);
    expect(listResults(deps.db, { person: ' aisha' }).map((r) => r.id)).toEqual([a]);

    markSavedToPhotos(deps, a);
    expect(getResult(deps.db, a)!.savedToPhotos).toBe(true);
    const files = [getResult(deps.db, a)!.filePath, getResult(deps.db, a)!.thumbPath!];
    deleteResult(deps, a);
    expect(getResult(deps.db, a)).toBeNull();
    for (const f of files) expect(deps.files.exists(f)).toBe(false);
  });
});

describe('§3.4 remembered overlay per design + mode', () => {
  it('first open = mode defaults; then exactly what was saved; other mode separate', () => {
    const deps = makeTestDeps();
    changeSettings(deps, { drawingHand: 'left' });
    const ref = 'catalog:palm-lotus-01' as const;
    const first = openOverlay(deps, { designRef: ref, mode: 'hand', view, stepCount: 3 });
    expect(first.remembered).toBe(false);
    expect(first.state).toMatchObject({ opacity: 55, lineColor: 'white', flipH: true, scale: 1, x: 180, y: 320 });
    const moved = { ...first.state, x: 150, scale: 2.5, rotation: 90, opacity: 70, lineColor: 'henna' as const, stepIndex: 2 };
    saveOverlay(deps, ref, 'hand', moved, view);
    expect(openOverlay(deps, { designRef: ref, mode: 'hand', view, stepCount: 3 })).toEqual({ state: moved, remembered: true });
    expect(openOverlay(deps, { designRef: ref, mode: 'paper', view, stepCount: 3 }).state).toMatchObject({ opacity: 75, lineColor: 'black', flipH: false });
    // Fewer steps next time: made safe.
    expect(openOverlay(deps, { designRef: ref, mode: 'hand', view, stepCount: 2 }).state).toMatchObject({ stepIndex: 1 });
    expect(withDrawingHand(moved, 'hand', 'right').flipH).toBe(false);
    expect(withDrawingHand(moved, 'paper', 'left')).toBe(moved);
  });

  it('the centre is stored as a fraction of the view: another screen size keeps the same place (not dp)', () => {
    const deps = makeTestDeps();
    const ref = 'catalog:palm-lotus-01' as const;
    const state = { ...openOverlay(deps, { designRef: ref, mode: 'paper', view, stepCount: 1 }).state, x: 90, y: 480 }; // ¼ across, ¾ down
    saveOverlay(deps, ref, 'paper', state, view);
    expect(getTraceState(deps.db, ref, 'paper')).toMatchObject({ x: 0.25, y: 0.75 });
    expect(openOverlay(deps, { designRef: ref, mode: 'paper', view, stepCount: 1 }).state).toMatchObject({ x: 90, y: 480 });
    // a tablet / split-screen / smaller phone: same relative place, scale (relative to the view's width) unchanged
    expect(openOverlay(deps, { designRef: ref, mode: 'paper', view: { width: 800, height: 1280 }, stepCount: 1 }).state).toMatchObject({ x: 200, y: 960, scale: 1 });
    expect(openOverlay(deps, { designRef: ref, mode: 'paper', view: { width: 320, height: 568 }, stepCount: 1 }).state).toMatchObject({ x: 80, y: 426 });
  });

  it('rows saved before (dp) still open where they were, kept inside a smaller view', () => {
    const deps = makeTestDeps();
    const ref = 'catalog:palm-lotus-01' as const;
    // as the old saveOverlay wrote it: dp
    upsertTraceState(deps.db, { designRef: ref, mode: 'hand', x: 150, y: 300, scale: 1.5, rotation: 0, flipH: false, opacity: 55, lineColor: 'white', stepIndex: 0, showAll: false, showGrid: false, strokeWidth: 'normal', updatedAt: '2026-12-01T00:00:00.000Z' });
    expect(openOverlay(deps, { designRef: ref, mode: 'hand', view, stepCount: 1 }).state).toMatchObject({ x: 150, y: 300, scale: 1.5 });
    expect(openOverlay(deps, { designRef: ref, mode: 'hand', view: { width: 100, height: 100 }, stepCount: 1 }).state).toMatchObject({ x: 100, y: 100 });
  });
});

describe('settings, onboarding gate, tips', () => {
  it('first open → Onboarding until completed', () => {
    const deps = makeTestDeps();
    expect(needsOnboarding(deps)).toBe(true);
    expect(initialRoute(deps)).toBe('/onboarding');
    completeOnboarding(deps);
    expect(needsOnboarding(deps)).toBe(false);
    expect(initialRoute(deps)).toBe('/');
  });

  it('tips seen once; "Show tips again" brings them back', () => {
    const deps = makeTestDeps();
    expect(tipSeen(deps, 'trace.pin')).toBe(false);
    markTipSeen(deps, 'trace.pin');
    markTipSeen(deps, 'trace.pin');
    expect(getSettings(deps.db).seenTips).toEqual(['trace.pin']);
    showTipsAgain(deps);
    expect(tipSeen(deps, 'trace.pin')).toBe(false);
  });

  it('library filter kept across restarts; Clear all', () => {
    const deps = makeTestDeps();
    saveLibraryFilter(deps, { placements: ['palm', 'wrist'], difficulties: ['easy'], styles: [], occasions: [] }, 'quickest');
    expect(getSettings(deps.db)).toMatchObject({ libraryFilter: { placements: ['palm', 'wrist'], difficulties: ['easy'] }, librarySort: 'quickest' });
    clearLibraryFilter(deps);
    expect(getSettings(deps.db).libraryFilter).toEqual({ placements: [], difficulties: [], styles: [], occasions: [] });
    expect(getSettings(deps.db).librarySort).toBe('quickest');
  });
});

describe('housekeeping', () => {
  it('app start removes files no row points at and leaves a recording the app was closed on (A003 B-10 / B-25)', async () => {
    const deps = makeTestDeps();
    const r = await saveResult(deps, { kind: 'photo', fileUri: deps.files.temp('a.jpg'), designRef: null, person: '', occasion: null, drawnOn: null, date: '2026-12-08', note: '' });
    if (!r.ok) throw new Error('save');
    deps.files.files.set('timelapse-tmp/s1/f0001.jpg', new Uint8Array(10));
    deps.files.files.set('timelapse-tmp/s1/f0002.jpg', new Uint8Array(10));
    deps.files.files.set('timelapse-tmp/live/f0001.jpg', new Uint8Array(10));
    deps.files.files.set('results/r-crashed.jpg', new Uint8Array(10));
    expect(cleanUpOnStart(deps)).toEqual({ orphans: 1 });
    expect([...deps.files.files.keys()].sort()).toEqual(
      [getResult(deps.db, r.id)!.filePath, getResult(deps.db, r.id)!.thumbPath!, 'timelapse-tmp/s1/f0001.jpg', 'timelapse-tmp/s1/f0002.jpg', 'timelapse-tmp/live/f0001.jpg'].sort(),
    );
  });

  it('never deletes app files when the database has no row at all', () => {
    const deps = makeTestDeps();
    deps.files.files.set('results/r-1.jpg', new Uint8Array(10));
    expect(cleanUpOnStart(deps).orphans).toBe(0);
    expect(deps.files.exists('results/r-1.jpg')).toBe(true);
  });

  it('storage use: photos + designs, videos, temp', () => {
    const deps = makeTestDeps();
    deps.files.files.set('results/a.jpg', new Uint8Array(1000));
    deps.files.files.set('results/b.mp4', new Uint8Array(5000));
    deps.files.files.set('designs/d.png', new Uint8Array(200));
    deps.files.files.set('timelapse-tmp/s/f.jpg', new Uint8Array(7));
    expect(storageUse(deps.files)).toEqual({ photosAndDesigns: 1200, videos: 5000, temp: 7, total: 6207 });
    expect(formatBytes(184_000_000)).toBe('184 MB');
    expect(formatBytes(85_400)).toBe('85 KB');
  });

  it('S-19 delete all: every table, every app folder → Onboarding again', async () => {
    const deps = makeTestDeps();
    completeOnboarding(deps);
    await importDesign(deps);
    toggleFavorite(deps, 'x');
    await saveResult(deps, { kind: 'photo', fileUri: deps.files.temp('a.jpg'), designRef: null, person: '', occasion: null, drawnOn: null, date: '2026-12-08', note: '' });
    deps.files.files.set('timelapse-tmp/s/f.jpg', new Uint8Array(1));
    deps.files.files.set('other/keep.txt', new Uint8Array(1));
    expect(deleteConfirmed('delete')).toBe(false);
    expect(deleteConfirmed(' DELETE ')).toBe(true);
    deleteAllData(deps);
    for (const t of TABLE_NAMES) expect(rawRows(deps.db, `select * from ${t}`)).toHaveLength(0);
    expect([...deps.files.files.keys()]).toEqual(['other/keep.txt']);
    expect(needsOnboarding(deps)).toBe(true);
  });
});

describe('paths', () => {
  it('relative paths under the app folders only', () => {
    expect(designPath(new Date(2026, 11, 8, 9, 5, 7), 'Ab-12/../x', 'png')).toBe('designs/d-20261208-090507-Ab12x.png');
    expect(assertAppPath('results/a.jpg')).toBe('results/a.jpg');
    for (const bad of ['', '/results/a.jpg', 'results/../x', 'results\\a', 'other/a.jpg', 'results', 'file:///results/a', 'results//a']) {
      expect(() => assertAppPath(bad)).toThrow();
    }
  });
});
