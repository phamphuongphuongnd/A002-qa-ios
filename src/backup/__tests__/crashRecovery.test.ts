/** @jest-environment node */
/**
 * The app KILLED in the middle of a restore (coordinator 2026-12-09): at every file operation of open + "Replace" in
 * turn, nothing more runs (no clean-up), then the next start runs `recoverInterruptedRestore`. The phone must end in
 * exactly the old state or exactly the restored one — rows and files matching — with no restore folders / journal
 * left. Killed again during the recovery itself, the following start must still get there.
 */
import { dumpAll } from '@/db/repos/data';
import { saveImportedDesign } from '@/services/designs';
import { saveResult } from '@/services/results';
import { makeTestDeps, type TestDeps } from '@/services/testing/fakes';
import { cleanUpOnStart } from '@/services/housekeeping';
import { DEVICE_LOCAL_SETTINGS } from '@/db/repos/settings';
import { loadTestSample } from '@/sample/testing';
import { SAMPLE_NOW } from '@/sample/sampleData';

import { recoverInterruptedRestore } from '../recovery';
import { buildBackup, openBackup, restoreBackup } from '../service';
import { backupFilesOf, memOutputs, memSource, testRng } from '../testing/fakes';

const LOCAL: readonly string[] = DEVICE_LOCAL_SETTINGS;
const appRows = (db: TestDeps['db']) => {
  const d = dumpAll(db);
  return { ...d, settings: d.settings.filter((s) => !LOCAL.includes(s.key)) };
};
const appFiles = (deps: TestDeps) => new Map([...deps.files.files].filter(([p]) => /^(designs|results)\//.test(p)));
const leftovers = (deps: TestDeps) => [...deps.files.files.keys()].filter((p) => /^restore-/.test(p));

async function setup() {
  const src = makeTestDeps({ now: SAMPLE_NOW });
  src.files.delayMs = 0;
  await loadTestSample(src);
  const out = memOutputs();
  const made = await buildBackup({ db: src.db, files: backupFilesOf(src.files), rng: testRng, now: () => src.clock.now() }, out.output, { password: null, includeVideos: true });
  return { file: out.store.get(made.uri)!, newRows: appRows(src.db), newFiles: appFiles(src) };
}

/** A phone with data of its own (one photo + one imported design). */
async function target() {
  const t = makeTestDeps({ now: '2026-12-09T10:00:00' });
  t.files.delayMs = 0; // hundreds of runs: no timer per operation
  const r = await saveResult(t, { kind: 'photo', fileUri: t.files.temp('mine.jpg'), designRef: null, person: 'Mine', occasion: null, drawnOn: null, date: '2026-12-09', note: '' });
  if (!r.ok) throw new Error('save');
  await saveImportedDesign(t, { imageUri: t.files.temp('mine.png'), width: 1, height: 1, mode: 'lines', detail: 5, inverted: false, name: 'Mine' });
  return { t, oldRows: dumpAll(t.db), oldFiles: appFiles(t) };
}

async function restoreKilledAt(t: TestDeps, file: Uint8Array, op: number | undefined) {
  const io = backupFilesOf(t.files);
  io.crashAtOp = op;
  try {
    const opened = await openBackup({ db: t.db, files: io }, memSource(file), null);
    await restoreBackup({ db: t.db, files: io, rng: testRng }, opened);
    return { io, crashed: false };
  } catch {
    return { io, crashed: true };
  }
}

describe('restore killed at any step → the next start makes the phone consistent', () => {
  jest.setTimeout(120_000);
  it('every operation in turn; then also the recovery killed at each of its own steps', async () => {
    const { file, newRows, newFiles } = await setup();

    // Operations of a full open + restore (writes, moves, deletes).
    const probe = await target();
    const full = await restoreKilledAt(probe.t, file, undefined);
    expect(full.crashed).toBe(false);
    const total = full.io.ops;
    expect(total).toBeGreaterThan(15);

    const outcomes = new Set<string>();
    for (let n = 1; n <= total; n++) {
      const { t, oldRows, oldFiles } = await target();
      const run = await restoreKilledAt(t, file, n);
      expect(run.crashed).toBe(true);

      // Killed again during the recovery, at each of its operations, until one recovery completes.
      for (let m = 1; m < 50; m++) {
        const io = backupFilesOf(t.files);
        io.crashAtOp = m;
        await recoverInterruptedRestore({ db: t.db, files: io });
        if (io.ops < m) break; // this recovery finished without reaching its crash point
      }
      const outcome = await recoverInterruptedRestore({ db: t.db, files: backupFilesOf(t.files) });
      expect(outcome).toBe('nothing'); // already consistent

      expect(leftovers(t)).toEqual([]);
      const isOld = JSON.stringify(dumpAll(t.db)) === JSON.stringify(oldRows);
      if (isOld) {
        expect(appFiles(t)).toEqual(oldFiles);
        outcomes.add('old');
      } else {
        expect(appRows(t.db)).toEqual(newRows);
        expect(appFiles(t)).toEqual(newFiles);
        outcomes.add('new');
      }
      // The orphan clean-up after recovery deletes nothing that a row points at.
      const before = appFiles(t);
      cleanUpOnStart({ db: t.db, files: t.files });
      expect(appFiles(t)).toEqual(before);
    }
    // Both kinds of crash happen: before the rows were committed (old) and after (finished).
    expect([...outcomes].sort()).toEqual(['new', 'old']);
  });

  it('killed while only staging (opening the file): the staged files are removed, nothing else changed', async () => {
    const { file } = await setup();
    const { t, oldRows, oldFiles } = await target();
    const run = await restoreKilledAt(t, file, 4); // a few staged pieces written
    expect(run.crashed).toBe(true);
    expect(leftovers(t).length).toBeGreaterThan(0);
    expect(await recoverInterruptedRestore({ db: t.db, files: backupFilesOf(t.files) })).toBe('staging_removed');
    expect(leftovers(t)).toEqual([]);
    expect(dumpAll(t.db)).toEqual(oldRows);
    expect(appFiles(t)).toEqual(oldFiles);
  });

  it('the orphan clean-up never deletes restore files when the recovery could not run', async () => {
    const { file } = await setup();
    const { t } = await target();
    const probe = await restoreKilledAt(t, file, undefined);
    expect(probe.crashed).toBe(false);
    // Make a half-done "Replace" by hand: journal present, old folder aside.
    t.files.files.set('restore-journal.json', new TextEncoder().encode('{"v":1,"token":"x","roots":[]}'));
    t.files.files.set('restore-old/results/r-mine.jpg', new Uint8Array([1]));
    t.files.files.set('results/r-stray.jpg', new Uint8Array([1]));
    expect(cleanUpOnStart({ db: t.db, files: t.files }).orphans).toBe(0);
    expect(t.files.exists('results/r-stray.jpg')).toBe(true);
  });
});
