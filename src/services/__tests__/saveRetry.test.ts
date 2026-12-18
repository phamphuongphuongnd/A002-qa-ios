/** @jest-environment node */
/**
 * From A003 B-08 / TC-001 / TC-002: the database fails after the file was brought in (a full phone) — "Save" again must
 * still work. Before: the captured photo / video / picture was deleted from the cache before the row was written, so the
 * second try found nothing.
 */
import { sql } from 'drizzle-orm';

import { listUserDesigns } from '@/db/repos/designs';
import { listResults } from '@/db/repos/results';

import { saveDesignQuickly } from '../designJobs';
import { saveImportedDesign } from '../designs';
import { saveResult } from '../results';
import { makeTestDeps, type TestDeps } from '../testing/fakes';

/** Every insert into `table` fails, like SQLITE_FULL, until the returned function is called. */
function fullPhone(deps: TestDeps, table: 'results' | 'user_designs') {
  deps.db.run(sql.raw(`create trigger phone_full before insert on ${table} begin select raise(abort, 'database or disk is full'); end`));
  return () => void deps.db.run(sql.raw('drop trigger phone_full'));
}

const draft = { person: '', occasion: null, drawnOn: 'hand' as const, date: '2026-12-08', note: '' };

it('a photo: saved at the second try, one row, its picture there, nothing left over', async () => {
  const deps = makeTestDeps();
  const fileUri = deps.files.temp('photo.jpg', new Uint8Array([1, 2, 3, 4]));
  const input = { kind: 'photo' as const, fileUri, designRef: null, ...draft };
  const freed = fullPhone(deps, 'results');
  await expect(saveResult(deps, input)).rejects.toThrow('full');
  expect(deps.files.files.size).toBe(0);
  expect(deps.files.outside.has(fileUri)).toBe(true);
  freed();
  await expect(saveResult(deps, input)).resolves.toMatchObject({ ok: true });
  const rows = listResults(deps.db);
  expect(rows).toHaveLength(1);
  expect(deps.files.files.get(rows[0]!.filePath)).toEqual(new Uint8Array([1, 2, 3, 4]));
  expect(deps.files.outside.size).toBe(0);
});

it('a video with its thumbnail: the same', async () => {
  const deps = makeTestDeps();
  const fileUri = deps.files.temp('t.mp4', new Uint8Array([5, 6]));
  const thumbUri = deps.files.temp('t.jpg', new Uint8Array([7]));
  const input = { kind: 'video' as const, fileUri, thumbUri, durationMs: 21_000, designRef: null, ...draft };
  const freed = fullPhone(deps, 'results');
  await expect(saveResult(deps, input)).rejects.toThrow('full');
  expect([...deps.files.outside.keys()].sort()).toEqual([thumbUri, fileUri].sort());
  freed();
  await expect(saveResult(deps, input)).resolves.toMatchObject({ ok: true });
  expect(listResults(deps.db)).toHaveLength(1);
  expect(deps.files.files.size).toBe(2);
  expect(deps.files.outside.size).toBe(0);
});

it('an imported design: the same', async () => {
  const deps = makeTestDeps();
  const imageUri = deps.files.temp('lines.png', new Uint8Array([7]));
  const input = { imageUri, width: 900, height: 1200, mode: 'lines' as const, detail: 5, inverted: false, name: 'Mochi' };
  const freed = fullPhone(deps, 'user_designs');
  await expect(saveImportedDesign(deps, input)).rejects.toThrow('full');
  expect(deps.files.files.size).toBe(0);
  freed();
  await expect(saveImportedDesign(deps, input)).resolves.toMatchObject({ ok: true });
  const [d] = listUserDesigns(deps.db);
  expect(deps.files.exists(d!.filePath)).toBe(true);
  expect(deps.files.outside.size).toBe(0);
});

it('a quick design save (preview now, full-size later): kept at the first failure, gone once the row is in', async () => {
  const deps = makeTestDeps();
  const previewUri = deps.files.temp('preview.png', new Uint8Array([1]));
  const sourceUri = deps.files.temp('crop.jpg', new Uint8Array([2]));
  const input = { previewUri, sourceUri, width: 900, height: 1200, detail: 5, inverted: false, name: 'Mochi' };
  const freed = fullPhone(deps, 'user_designs');
  await expect(saveDesignQuickly(deps, input)).rejects.toThrow('full');
  expect(deps.files.files.size).toBe(0);
  expect(deps.files.outside.size).toBe(2);
  freed();
  await expect(saveDesignQuickly(deps, input)).resolves.toMatchObject({ ok: true });
  expect(deps.files.outside.size).toBe(0);
});
