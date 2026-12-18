/** @jest-environment node */
/**
 * Regression (2026-12-09, found by lanes 2D and 3D): expo-file-system 58's File.write / move / copy and Directory.move are
 * Promises. Called without await they return before the bytes are on disk (2D: 7 of 3,600 frames "do not exist").
 * The fakes here complete writes / moves only after a real timer, and can reject at any call (the app killed
 * half-way): every service must resolve only once its files are in place, and a failure must leave the old data.
 */
import { dumpAll } from '@/db/repos/data';
import { getUserDesign, listUserDesigns } from '@/db/repos/designs';
import { getResult, listResults } from '@/db/repos/results';
import { getSettings, updateSettings } from '@/db/repos/settings';
import { saveImportedDesign, renameDesign } from '@/services/designs';
import { saveResult } from '@/services/results';
import { makeTestDeps, sleep, type TestDeps } from '@/services/testing/fakes';
import { loadTestSample } from '@/sample/testing';
import { SAMPLE_NOW } from '@/sample/sampleData';

import { makeBackupActions, type PickedFolder } from '../actions';
import { buildBackup, openBackup, restoreBackup } from '../service';
import { backupFilesOf, memOutputs, memSource, testRng } from '../testing/fakes';

const draft = { person: '', occasion: null, drawnOn: null, date: '2026-12-08', note: '' } as const;

describe('services: resolve only after the file is in place; a failed move writes no row', () => {
  it('saveResult (photo + thumb, video + thumb) with slow moves', async () => {
    const deps = makeTestDeps();
    deps.files.delayMs = 25;
    const pending = saveResult(deps, { ...draft, kind: 'video', fileUri: deps.files.temp('v.mp4'), thumbUri: deps.files.temp('v.jpg'), durationMs: 1000, designRef: null });
    expect(listResults(deps.db)).toHaveLength(0); // no row while the files are still moving
    const r = await pending;
    if (!r.ok) throw new Error('save');
    const row = getResult(deps.db, r.id)!;
    expect(deps.files.exists(row.filePath)).toBe(true);
    expect(deps.files.exists(row.thumbPath!)).toBe(true);
  });

  it('saveResult: the move of the photo is killed → rejects, no row, no file', async () => {
    const deps = makeTestDeps();
    deps.files.failImports = 1;
    await expect(saveResult(deps, { ...draft, kind: 'photo', fileUri: deps.files.temp('a.jpg'), designRef: null })).rejects.toThrow('killed');
    expect(listResults(deps.db)).toHaveLength(0);
    expect(deps.files.files.size).toBe(0);
  });

  it('saveResult: the thumb move fails after the video landed → the video is removed again, no row', async () => {
    const deps = makeTestDeps();
    await expect(saveResult(deps, { ...draft, kind: 'video', fileUri: deps.files.temp('v.mp4'), thumbUri: 'file:///cache/gone.jpg', durationMs: 1, designRef: null })).rejects.toThrow();
    expect(listResults(deps.db)).toHaveLength(0);
    expect(deps.files.files.size).toBe(0);
  });

  it('saveImportedDesign: slow move awaited; killed move → no row, no file; rename touches no file', async () => {
    const deps = makeTestDeps();
    deps.files.delayMs = 25;
    const pending = saveImportedDesign(deps, { imageUri: deps.files.temp('d.png'), width: 10, height: 10, mode: 'lines', detail: 5, inverted: false, name: 'A' });
    expect(listUserDesigns(deps.db)).toHaveLength(0);
    const ok = await pending;
    if (!ok.ok) throw new Error('save');
    expect(deps.files.exists(getUserDesign(deps.db, ok.id)!.filePath)).toBe(true);

    deps.files.failImports = 1;
    await expect(saveImportedDesign(deps, { imageUri: deps.files.temp('e.png'), width: 10, height: 10, mode: 'lines', detail: 5, inverted: false, name: 'B' })).rejects.toThrow();
    expect(listUserDesigns(deps.db)).toHaveLength(1);
    expect([...deps.files.files.keys()]).toHaveLength(1);

    const before = new Map(deps.files.files);
    expect(renameDesign(deps, ok.id, 'Renamed')).toMatchObject({ ok: true, name: 'Renamed' });
    expect(deps.files.files).toEqual(before);
  });
});

async function phone(): Promise<TestDeps> {
  const deps = makeTestDeps({ now: SAMPLE_NOW });
  await loadTestSample(deps);
  updateSettings(deps.db, { lastBackupAt: '2026-12-01T09:00:00.000Z' });
  return deps;
}

const backupDeps = (deps: TestDeps, files = backupFilesOf(deps.files)) => ({ db: deps.db, files, rng: testRng, now: () => deps.clock.now(), kdfIterations: 1000 });

async function made(deps: TestDeps) {
  const out = memOutputs();
  const m = await buildBackup(backupDeps(deps), out.output, { password: null, includeVideos: true });
  return out.store.get(m.uri)!;
}

describe('backup: the file is written before it counts', () => {
  it('to a folder: "Last backup" only after the slow copy finished; a failed copy records nothing', async () => {
    const deps = await phone();
    const written: string[] = [];
    const slowFolder: PickedFolder = {
      async write(name, from) {
        while ((await from.read(1 << 20)).length) await sleep(10);
        from.close();
        written.push(name);
        return name;
      },
    };
    const out = memOutputs();
    const env = { ...backupDeps(deps), openInput: out.openInput, output: out.output, pickFile: async () => null, share: async () => true };
    const r = await makeBackupActions({ ...env, pickFolder: async () => slowFolder }).backUpToFolder({ password: null, includeVideos: true });
    expect(written).toEqual(['HennaTrace-2026-12-08.hennabackup']);
    if (r.where !== 'folder') throw new Error(r.where);
    expect(getSettings(deps.db).lastBackupAt).toBe(r.made.createdAt);

    updateSettings(deps.db, { lastBackupAt: '2026-12-01T09:00:00.000Z' });
    const broken = makeBackupActions({ ...env, pickFolder: async () => ({ write: async () => (await sleep(5), Promise.reject(new Error('provider gone'))) }) });
    await expect(broken.backUpToFolder({ password: null, includeVideos: true })).rejects.toThrow('provider gone');
    expect(getSettings(deps.db).lastBackupAt).toBe('2026-12-01T09:00:00.000Z');
  });

  it('share: the share sheet opens only after the backup file is completely written', async () => {
    const deps = await phone();
    const out = memOutputs();
    let sizeWhenShared = -1;
    const actions = makeBackupActions({
      ...backupDeps(deps),
      pickFolder: async () => null,
      pickFile: async () => null,
      openInput: out.openInput,
      output: out.output,
      share: async (uri) => ((sizeWhenShared = out.store.get(uri)!.length), true),
    });
    const r = await actions.backUpAndShare({ password: null, includeVideos: true });
    if (r.where !== 'shared') throw new Error(r.where);
    expect(sizeWhenShared).toBe(r.made.size);
  });
});

describe('3D (emulator 2026-12-09): a folder move not awaited, then restore-staging deleted → files lost', () => {
  it('restore never deletes a folder while a move is still running; every file is in place when it resolves', async () => {
    const file = await made(await phone());
    const t = makeTestDeps({ now: '2026-12-09T10:00:00' });
    t.files.delayMs = 30; // moves land 30 ms after being started
    const io = backupFilesOf(t.files);
    const opened = await openBackup({ db: t.db, files: io }, memSource(file), null);
    await restoreBackup(backupDeps(t, io), opened);
    expect(io.deletesDuringMove).toEqual([]);
    expect(listResults(t.db)).toHaveLength(6);
    for (const r of listResults(t.db)) {
      expect(t.files.exists(r.filePath)).toBe(true);
      expect(t.files.exists(r.thumbPath!)).toBe(true);
    }
    expect([...t.files.files.keys()].some((k) => k.startsWith('restore-'))).toBe(false);
  });
});

describe('restore killed at ANY write or move → the phone keeps its rows and files', () => {
  it('every call number in turn (staging writes while opening, folder moves while replacing)', async () => {
    const file = await made(await phone());

    // A phone with different data of its own.
    const mkTarget = async () => {
      const deps = makeTestDeps({ now: '2026-12-09T10:00:00' });
      const r = await saveResult(deps, { ...draft, kind: 'photo', fileUri: deps.files.temp('mine.jpg'), designRef: null, person: 'Mine' });
      if (!r.ok) throw new Error('save');
      await saveImportedDesign(deps, { imageUri: deps.files.temp('mine.png'), width: 1, height: 1, mode: 'lines', detail: 5, inverted: false, name: 'Mine' });
      return deps;
    };

    // How many writes / moves a full open + restore makes.
    const probe = await mkTarget();
    const probeFiles = backupFilesOf(probe.files);
    await restoreBackup(backupDeps(probe, probeFiles), await openBackup({ db: probe.db, files: probeFiles }, memSource(file), null));
    const total = probeFiles.calls;
    expect(total).toBeGreaterThan(13); // every staged piece + the folder moves
    expect(listResults(probe.db)).toHaveLength(6);

    for (let n = 1; n <= total; n++) {
      const t = await mkTarget();
      const rows = dumpAll(t.db);
      const files = new Map(t.files.files);
      const io = backupFilesOf(t.files);
      io.failAtCall = n;
      await expect(
        (async () => {
          const opened = await openBackup({ db: t.db, files: io }, memSource(file), null);
          await restoreBackup(backupDeps(t, io), opened);
        })(),
      ).rejects.toThrow('killed');
      expect(dumpAll(t.db)).toEqual(rows);
      expect(t.files.files).toEqual(files);
    }
  });
});
