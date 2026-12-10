/** @jest-environment node */
/**
 * "Backup cũ" (fact startup-order-and-time-edge-cases, A010): a file made by an older app — rows without the columns a later version added, settings keys this version no longer knows — must
 * restore and read as the old behaviour (SQL defaults), never fail or lose rows.
 */
import { getResult, getTraceState, listResults } from '@/db/repos/results';
import { getUserDesign } from '@/db/repos/designs';
import { getSettings } from '@/db/repos/settings';
import { saveImportedDesign } from '@/services/designs';
import { openOverlay } from '@/services/trace';
import { makeTestDeps } from '@/services/testing/fakes';

import { writeHeader } from '../format';
import { openBackup, restoreBackup } from '../service';
import { writeBackupStream } from '../stream';
import { backupFilesOf, bytes, memOutputs, memSource, testRng } from '../testing/fakes';

/** data.json as a 1.0 app with fewer columns would have written it. */
const OLD_DATA = {
  user_designs: [{ id: 4, name: 'Old import', filePath: 'designs/d-old.png', width: 600, height: 800, mode: 'lines', createdAt: '2026-10-01T10:00:00.000Z' }],
  favorites: [{ designId: 'palm-lotus-01', createdAt: '2026-10-02T10:00:00.000Z' }],
  results: [
    { id: 7, kind: 'photo', filePath: 'results/r-old.jpg', designRef: 'user:4', occasion: 'eid', drawnOn: 'hand', date: '2026-10-03', createdAt: '2026-10-03T10:00:00.000Z', updatedAt: '2026-10-03T10:00:00.000Z' },
    { id: 9, kind: 'video', filePath: 'results/r-old.mp4', durationMs: 21000, designRef: null, person: 'Aisha', date: '2026-10-04', note: 'x', createdAt: '2026-10-04T10:00:00.000Z', updatedAt: '2026-10-04T10:00:00.000Z' },
  ],
  trace_state: [{ designRef: 'user:4', mode: 'paper', x: 150, y: 300, scale: 1.2, rotation: 0, flipH: false, opacity: 75, lineColor: 'black', updatedAt: '2026-10-03T10:00:00.000Z' }],
  settings: [
    { key: 'drawingHand', value: '"left"' },
    { key: 'oldOnlySetting', value: '42' },
  ],
};

describe('restore of a backup made by an older app', () => {
  it('opens, keeps every row, fills new columns with their defaults', async () => {
    const files: Record<string, Uint8Array> = { 'designs/d-old.png': bytes('png'), 'results/r-old.jpg': bytes('jpg'), 'results/r-old.mp4': bytes('mp4') };
    const out = memOutputs();
    const o = out.output('old.hennabackup');
    await writeBackupStream({
      sink: o.sink,
      header: writeHeader(null, testRng),
      key: null,
      manifest: {
        createdAt: '2026-10-05T10:00:00.000+07:00',
        appVersion: '1.0.0',
        includesVideos: true,
        counts: { designs: 1, results: 2, favorites: 1, files: 3 },
        files: Object.entries(files).map(([path, b]) => ({ path, size: b.length })),
      },
      data: bytes(JSON.stringify(OLD_DATA)),
      openFile: (p) => memSource(files[p]!),
    });
    const file = out.store.get(o.uri)!;
    const deps = makeTestDeps({ now: '2026-12-08T10:00:00' });
    const io = backupFilesOf(deps.files);
    await restoreBackup({ db: deps.db, files: io, rng: testRng, now: () => deps.clock.now() }, await openBackup({ db: deps.db, files: io }, memSource(file), null));

    expect(listResults(deps.db)).toHaveLength(2);
    expect(getResult(deps.db, 7)).toMatchObject({ person: '', note: '', thumbPath: null, savedToPhotos: false, durationMs: null });
    expect(getResult(deps.db, 9)).toMatchObject({ occasion: null, drawnOn: null, savedToPhotos: false, durationMs: 21000 });
    expect(getUserDesign(deps.db, 4)).toMatchObject({ detail: 5, inverted: false });
    expect(getTraceState(deps.db, 'user:4', 'paper')).toMatchObject({ stepIndex: 0, showAll: false, showGrid: false, strokeWidth: 'normal' });
    expect(openOverlay(deps, { designRef: 'user:4', mode: 'paper', view: { width: 360, height: 640 }, stepCount: 1 })).toMatchObject({ remembered: true, state: { x: 150, scale: 1.2 } });
    expect(getSettings(deps.db).drawingHand).toBe('left');
    expect(deps.files.exists('results/r-old.mp4')).toBe(true);
    expect(getSettings(deps.db).lastBackupAt).toBe('2026-10-05T10:00:00.000+07:00');
    // A new imported design / result never takes an id a restored row already has.
    const d = await saveImportedDesign(deps, { imageUri: deps.files.temp('n.png'), width: 1, height: 1, mode: 'lines', detail: 5, inverted: false, name: 'New' });
    expect(d.ok && d.id).toBe(5);
  });
});
