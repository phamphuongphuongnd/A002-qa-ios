/** @jest-environment node */
import { sha256 } from '@noble/hashes/sha2.js';

import * as dataRepo from '@/db/repos/data';
import { dumpAll } from '@/db/repos/data';
import { listResults } from '@/db/repos/results';
import { DEVICE_LOCAL_SETTINGS, getSettings, updateSettings } from '@/db/repos/settings';
import { completeOnboarding, markTipSeen } from '@/services/appSettings';
import { BACKUP_ROOTS, isVideoPath } from '@/services/paths';
import { makeTestDeps, type TestDeps } from '@/services/testing/fakes';
import { loadTestSample } from '@/sample/testing';
import { SAMPLE_NOW } from '@/sample/sampleData';

import { makeBackupActions, type PickedFolder } from '../actions';
import { installCodec, makeCodec, resetCodec } from '../codec';
import { BackupError, CHUNK, FORMAT_VERSION, FRAME_HEAD, HEADER_LENGTH, MAGIC, writeHeader } from '../format';
import { clampToNow, lastBackupDay } from '../lastBackup';
import { backupFileName, buildBackup, discardOpened, estimateBackup, inspectBackup, openBackup, restoreBackup, type BackupDeps, type BackupOptions } from '../service';
import { APP_ID, SCHEMA_VERSION, writeBackupStream } from '../stream';
import { backupFilesOf, bytes, makeFakeFolder, memOutputs, memSource, readStats, testRng, type FakeBackupFiles } from '../testing/fakes';
import { nodeNativeCodec } from '../testing/nodeCodec';

const KDF = 1000; // small PBKDF2 cost in tests (the app uses BACKUP_KDF)

type Phone = { deps: TestDeps; backup: BackupDeps & { files: FakeBackupFiles }; tables: string[][] };

function wrap(deps: TestDeps): Phone {
  const tables: string[][] = [];
  return {
    deps,
    tables,
    backup: { db: deps.db, files: backupFilesOf(deps.files), rng: testRng, now: () => deps.clock.now(), kdfIterations: KDF, appVersion: '1.0.0', tablesChanged: (t) => tables.push([...t]) },
  };
}

async function phoneWithSample(): Promise<Phone> {
  const deps = makeTestDeps({ now: SAMPLE_NOW });
  await loadTestSample(deps);
  completeOnboarding(deps);
  markTipSeen(deps, 'trace.pin');
  updateSettings(deps.db, { drawingHand: 'left', lastBackupAt: '2026-12-01T09:00:00.000+07:00' });
  return wrap(deps);
}

const emptyPhone = (now = '2026-12-10T08:00:00') => wrap(makeTestDeps({ now }));

/** Makes a backup and returns its bytes. */
async function make(p: Phone, opts: BackupOptions) {
  const out = memOutputs();
  const made = await buildBackup(p.backup, out.output, opts);
  return { made, file: out.store.get(made.uri)! };
}

const open = (p: Phone, file: Uint8Array, password: string | null) => openBackup(p.backup, memSource(file), password);

const LOCAL: readonly string[] = DEVICE_LOCAL_SETTINGS;
const appRows = (db: TestDeps['db']) => {
  const d = dumpAll(db);
  return { ...d, settings: d.settings.filter((s) => !LOCAL.includes(s.key)) };
};
const appFiles = (deps: TestDeps) => new Map([...deps.files.files].filter(([p]) => p.startsWith('designs/') || p.startsWith('results/')));

afterEach(() => resetCodec());

describe('§3.11 back up → restore on another phone (format 2, streamed)', () => {
  it.each([
    ['no password', null],
    ['with a password', 'mehndi night 2026'],
  ])('%s: every row and every file come back; nothing of the other phone is left', async (_, password) => {
    const src = await phoneWithSample();
    const { made, file } = await make(src, { password, includeVideos: true });
    expect(made.fileName).toBe('HennaTrace-2026-12-08.hennabackup');
    expect(made.size).toBe(file.length);
    expect(made.encrypted).toBe(!!password);
    expect(made.counts).toEqual({ designs: 1, results: 6, favorites: 3, files: 13 });
    expect(await inspectBackup(memSource(file))).toEqual({ needsPassword: !!password });

    const dst = emptyPhone();
    dst.deps.files.files.set('results/r-old.jpg', bytes('old phone photo'));
    updateSettings(dst.deps.db, { onboarded: true, drawingHand: 'right' });
    const opened = await open(dst, file, password);
    expect(opened.counts).toEqual({ designs: 1, results: 6, favorites: 3 });
    // Opening staged the files, the phone's own data is untouched until "Replace".
    expect(dst.deps.files.exists('results/r-old.jpg')).toBe(true);
    await restoreBackup(dst.backup, opened);

    expect(appRows(dst.deps.db)).toEqual(appRows(src.deps.db));
    expect(appFiles(dst.deps)).toEqual(appFiles(src.deps));
    expect([...dst.deps.files.files.keys()].some((k) => k.startsWith('restore-'))).toBe(false);
    expect(getSettings(dst.deps.db).drawingHand).toBe('left'); // user settings travel
    expect(dst.tables.at(-1)).toEqual(expect.arrayContaining(['results', 'settings', 'favorites', 'user_designs', 'trace_state']));
  });

  it('files bigger than one frame stream through in ≤ 1 MiB pieces (no whole-file read)', async () => {
    const src = await phoneWithSample();
    const big = new Uint8Array(CHUNK * 2 + 12345).map((_, i) => (i * 7) & 0xff);
    src.deps.files.files.set('results/r-big.mp4', big);
    readStats.reset();
    const { made, file } = await make(src, { password: 'pw', includeVideos: true });
    expect(readStats.maxRead).toBeLessThanOrEqual(CHUNK);
    const dst = emptyPhone();
    readStats.reset();
    await restoreBackup(dst.backup, await open(dst, file, 'pw'));
    expect(readStats.maxRead).toBeLessThanOrEqual(CHUNK + 16);
    expect(dst.deps.files.files.get('results/r-big.mp4')).toEqual(big);
    expect(made.counts.files).toBe(14);
  });

  it("this phone's own settings stay (onboarding, tips, last backup); the file's newer date becomes Last backup", async () => {
    const src = await phoneWithSample();
    const { made, file } = await make(src, { password: null, includeVideos: true });
    const dst = emptyPhone();
    updateSettings(dst.deps.db, { onboarded: true, seenTips: ['trace.lock'], lastBackupAt: '2026-11-01T10:00:00.000Z' });
    await restoreBackup(dst.backup, await open(dst, file, null));
    const s = getSettings(dst.deps.db);
    expect(s.onboarded).toBe(true);
    expect(s.seenTips).toEqual(['trace.lock']);
    expect(s.sampleLoaded).toBe(false);
    expect(s.lastBackupAt).toBe(made.createdAt);
    expect(s.lastBackupBytes).toBe(file.length);
  });

  it('B-09 (from A003): the estimate asks the phone for whole folders, one size per VIDEO only — not one question per file', async () => {
    const src = await phoneWithSample();
    const files = src.backup.files;
    let asked = 0;
    const counted = { list: files.list, dirSize: files.dirSize, size: (p: string) => (asked++, files.size(p)) };
    const est = estimateBackup(counted, true);
    expect(est.bytes).toBe(estimateBackup(files, true).bytes);
    expect(asked).toBe(BACKUP_ROOTS.flatMap((r) => files.list(r)).filter(isVideoPath).length);
  });

  it('"Include videos" off: videos, their thumbnails and their results are left out; file is smaller', async () => {
    const src = await phoneWithSample();
    const est = estimateBackup(src.backup.files, false);
    const withVideos = estimateBackup(src.backup.files, true);
    expect(withVideos.bytes - est.bytes).toBe(withVideos.videoBytes);
    expect(withVideos.videoBytes).toBe(2048);

    const all = await make(src, { password: null, includeVideos: true });
    const small = await make(src, { password: null, includeVideos: false });
    expect(small.file.length).toBeLessThan(all.file.length);
    expect(small.made.counts).toMatchObject({ results: 5, files: 11 });
    const dst = emptyPhone();
    await restoreBackup(dst.backup, await open(dst, small.file, null));
    expect(listResults(dst.deps.db).every((r) => r.kind === 'photo')).toBe(true);
    expect([...dst.deps.files.files.keys()].some((p) => p.endsWith('.mp4'))).toBe(false);
    expect(listResults(dst.deps.db)).toHaveLength(5);
  });

  it('a file made with the native codec opens with JS, and the other way round', async () => {
    const src = await phoneWithSample();
    installCodec(makeCodec(nodeNativeCodec));
    const nativeMade = await make(src, { password: 'pw', includeVideos: true });
    resetCodec();
    const jsMade = await make(src, { password: 'pw', includeVideos: true });
    const dst = emptyPhone();
    await restoreBackup(dst.backup, await open(dst, nativeMade.file, 'pw'));
    expect(appRows(dst.deps.db)).toEqual(appRows(src.deps.db));
    installCodec(makeCodec(nodeNativeCodec));
    await expect(open(dst, jsMade.file, 'pw')).resolves.toMatchObject({ counts: { results: 6 } });
    discardOpened(dst.backup);
  });
});

describe('§3.11 a bad file never touches the data on the phone', () => {
  async function phoneAndFile(password: string | null) {
    const src = await phoneWithSample();
    const { made, file } = await make(src, { password, includeVideos: true });
    const dst = await phoneWithSample(); // a phone with its own data
    const before = { rows: dumpAll(dst.deps.db), files: new Map(dst.deps.files.files) };
    const untouched = () => {
      expect(dumpAll(dst.deps.db)).toEqual(before.rows);
      expect(dst.deps.files.files).toEqual(before.files); // staging removed too
    };
    return { made, file, dst, untouched };
  }

  const code = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return e instanceof BackupError ? e.code : `other: ${(e as Error).message}`;
    }
    return 'no error';
  };

  it('wrong password / no password given', async () => {
    const { file, dst, untouched } = await phoneAndFile('right one');
    expect(await code(open(dst, file, 'wrong one'))).toBe('wrong_password');
    expect(await code(open(dst, file, null))).toBe('password_needed');
    untouched();
  });

  it('not a backup (a photo, an empty file, a format-1 file of a dev build)', async () => {
    const { file, dst, untouched } = await phoneAndFile(null);
    expect(await code(inspectBackup(memSource(bytes('\xff\xd8 a JPEG'))))).toBe('not_backup');
    expect(await code(inspectBackup(memSource(new Uint8Array(0))))).toBe('not_backup');
    expect(await code(inspectBackup(memSource(bytes('TRPBAK' + 'x'.repeat(200)))))).toBe('not_backup');
    const v1 = file.slice();
    v1[6] = 1;
    v1.set(sha256(v1.subarray(0, 56)).subarray(0, 8), 56);
    expect(await code(open(dst, v1, null))).toBe('corrupt');
    untouched();
  });

  it('damaged anywhere: header, a frame head, a payload byte, the last tag — with and without a password', async () => {
    for (const pw of ['pw', null]) {
      const { file, dst, untouched } = await phoneAndFile(pw);
      for (const at of [8, 50, HEADER_LENGTH + 2, HEADER_LENGTH + 30, Math.floor(file.length / 2), file.length - 3]) {
        const bad = file.slice();
        bad[at]! ^= 0x40;
        expect(await code(open(dst, bad, pw))).toMatch(/corrupt|wrong_password|not_backup/);
      }
      untouched();
    }
  });

  it('cut off, bytes appended, a frame dropped or swapped → corrupt', async () => {
    const { file, dst, untouched } = await phoneAndFile(null);
    expect(await code(open(dst, file.slice(0, file.length - 40), null))).toBe('corrupt');
    expect(await code(open(dst, file.slice(0, HEADER_LENGTH + 3), null))).toBe('corrupt');
    const longer = new Uint8Array(file.length + 1);
    longer.set(file);
    expect(await code(open(dst, longer, null))).toBe('corrupt');
    // Split into frames and drop / swap two FILE frames: the index in every check catches it.
    const frames: [number, number][] = [];
    for (let at = HEADER_LENGTH; at < file.length; ) {
      const len = new DataView(file.buffer, file.byteOffset + at + 1, 4).getUint32(0, false);
      frames.push([at, at + FRAME_HEAD + len]);
      at += FRAME_HEAD + len;
    }
    const join = (list: [number, number][]) => {
      const parts = [file.subarray(0, HEADER_LENGTH), ...list.map(([a, b]) => file.subarray(a, b))];
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let o = 0;
      for (const p of parts) out.set(p, (o += p.length) - p.length);
      return out;
    };
    expect(join(frames)).toEqual(file);
    const swapped = [...frames];
    [swapped[3], swapped[4]] = [swapped[4]!, swapped[3]!];
    expect(await code(open(dst, join(swapped), null))).toBe('corrupt');
    expect(await code(open(dst, join(frames.filter((_, i) => i !== 5)), null))).toBe('corrupt');
    untouched();
  });

  it('an oversized frame is refused before it is read (a crafted file can’t make us allocate GBs)', async () => {
    const { file, dst, untouched } = await phoneAndFile(null);
    const bad = file.slice();
    new DataView(bad.buffer).setUint32(HEADER_LENGTH + 1, 0x7fffffff, false);
    expect(await code(open(dst, bad, null))).toBe('corrupt');
    untouched();
  });

  /** A valid stream (right checks) with a chosen app id / schema. */
  async function streamAs(as: { app?: string; schema?: number }) {
    const out = memOutputs();
    const o = out.output('x');
    await writeBackupStream({
      sink: o.sink,
      header: writeHeader(null, testRng),
      key: null,
      manifest: { createdAt: 'x', appVersion: null, includesVideos: true, counts: { designs: 0, results: 0, favorites: 0, files: 0 }, files: [] },
      data: bytes('{"results":[]}'),
      openFile: () => memSource(new Uint8Array(0)),
      as,
    });
    return out.store.get(o.uri)!;
  }

  it('made by a newer app (envelope version, or database schema)', async () => {
    const { file, dst, untouched } = await phoneAndFile(null);
    const v3 = file.slice();
    v3[6] = FORMAT_VERSION + 1;
    v3.set(sha256(v3.subarray(0, 56)).subarray(0, 8), 56);
    expect(await code(open(dst, v3, null))).toBe('newer_version');
    expect(await code(open(dst, await streamAs({ schema: SCHEMA_VERSION + 1 }), null))).toBe('newer_version');
    expect(await code(open(dst, await streamAs({}), null))).toBe('no error');
    discardOpened(dst.backup);
    untouched();
  });

  it('another app’s stream (valid checks, wrong app id) → not_backup', async () => {
    const { dst, untouched } = await phoneAndFile(null);
    expect(await code(open(dst, await streamAs({ app: 'terpbook' }), null))).toBe('not_backup');
    untouched();
  });

  it('rows that fail on restore roll back; files go back; staging removed', async () => {
    const { dst, untouched } = await phoneAndFile(null);
    const out = memOutputs();
    const o = out.output('x');
    await writeBackupStream({
      sink: o.sink,
      header: writeHeader(null, testRng),
      key: null,
      manifest: { createdAt: '2026-12-01T00:00:00Z', appVersion: null, includesVideos: true, counts: { designs: 0, results: 1, favorites: 0, files: 1 }, files: [{ path: 'results/x.jpg', size: 1 }] },
      data: bytes(JSON.stringify({ results: [{ id: 1, kind: 'photo' }], user_designs: [], favorites: [], trace_state: [], settings: [] })),
      openFile: () => memSource(bytes('x')),
    });
    const opened = await open(dst, out.store.get(o.uri)!, null);
    expect(await code(restoreBackup(dst.backup, opened))).toBe('corrupt');
    untouched();
  });

  it('not enough space: refused before anything is written', async () => {
    const { file, dst, untouched } = await phoneAndFile(null);
    dst.deps.files.free = 1000;
    expect(await code(open(dst, file, null))).toBe('no_space');
    expect(await code(buildBackup(dst.backup, memOutputs().output, { password: null, includeVideos: true }))).toBe('no_space');
    untouched();
  });

  it('a failing staging write cleans its staging', async () => {
    const { file, dst, untouched } = await phoneAndFile(null);
    dst.backup.files.failWrites = true;
    expect(await code(open(dst, file, null))).toMatch(/other: disk/);
    untouched();
  });

  it('a path escaping the app folders is refused (writer and reader)', async () => {
    const out = memOutputs();
    await expect(
      writeBackupStream({
        sink: out.output('x').sink,
        header: writeHeader(null, testRng),
        key: null,
        manifest: { createdAt: 'x', appVersion: null, includesVideos: true, counts: { designs: 0, results: 0, favorites: 0, files: 1 }, files: [{ path: '../hennatrace.db', size: 1 }] },
        data: bytes('{}'),
        openFile: () => memSource(bytes('x')),
      }),
    ).rejects.toThrow();
  });
});

describe('S-14 actions', () => {
  function env(p: Phone, over: Partial<Parameters<typeof makeBackupActions>[0]> = {}) {
    const folder = makeFakeFolder();
    const shared: string[] = [];
    const out = memOutputs();
    const actions = makeBackupActions({
      ...p.backup,
      pickFolder: async () => folder,
      pickFile: async () => null,
      openInput: out.openInput,
      output: out.output,
      share: async (uri) => (shared.push(uri), true),
      ...over,
    });
    return { actions, folder, shared, out };
  }

  it('to a folder: copied in, cache file removed, Last backup recorded, Include videos remembered', async () => {
    const p = await phoneWithSample();
    const { actions, folder, out } = env(p);
    const r = await actions.backUpToFolder({ password: null, includeVideos: false });
    expect(r.where).toBe('folder');
    expect([...folder.files.keys()]).toEqual(['HennaTrace-2026-12-08.hennabackup']);
    expect(out.store.size).toBe(0);
    const s = getSettings(p.deps.db);
    expect(s.backupIncludeVideos).toBe(false);
    if (r.where !== 'folder') throw new Error(r.where);
    expect(s.lastBackupAt).toBe(r.made.createdAt);
    expect(s.lastBackupBytes).toBe(folder.files.get(r.made.fileName)!.length);
  });

  it('twice on the same day into the same folder, the second without videos: both files stay, each opens', async () => {
    const p = await phoneWithSample();
    const { actions, folder } = env(p);
    const a = await actions.backUpToFolder({ password: null, includeVideos: true });
    const first = folder.files.get('HennaTrace-2026-12-08.hennabackup')!;
    const b = await actions.backUpToFolder({ password: null, includeVideos: false });
    expect([a, b].map((r) => r.where === 'folder' && r.savedAs)).toEqual(['HennaTrace-2026-12-08.hennabackup', 'HennaTrace-2026-12-08 (2).hennabackup']);
    expect(folder.files.get('HennaTrace-2026-12-08.hennabackup')).toBe(first);
    expect(folder.files.get('HennaTrace-2026-12-08 (2).hennabackup')!.length).toBeLessThan(first.length);
    for (const file of folder.files.values()) expect(await inspectBackup(memSource(file))).toEqual({ needsPassword: false });
  });

  it('folder picker cancelled → nothing made, nothing recorded', async () => {
    const p = await phoneWithSample();
    const { actions, out } = env(p, { pickFolder: async () => null });
    expect(await actions.backUpToFolder({ password: null, includeVideos: true })).toEqual({ where: 'cancelled' });
    expect(out.store.size).toBe(0);
    expect(getSettings(p.deps.db).lastBackupAt).toBe('2026-12-01T09:00:00.000+07:00');
  });

  it('share: recorded only after the user confirms it was saved', async () => {
    const p = await phoneWithSample();
    const { actions, shared } = env(p);
    const r = await actions.backUpAndShare({ password: 'pw', includeVideos: true });
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatch(/HennaTrace-2026-12-08\.hennabackup$/);
    expect(getSettings(p.deps.db).lastBackupAt).toBe('2026-12-01T09:00:00.000+07:00');
    if (r.where !== 'shared') throw new Error(r.where);
    actions.confirmShared(r.made);
    expect(getSettings(p.deps.db).lastBackupAt).toBe(r.made.createdAt);
    expect((await env(p, { share: async () => false }).actions.backUpAndShare({ password: null, includeVideos: true })).where).toBe('not_shared');
  });

  it('restore flow: pick → needs password? → open (staged) → replace; cancel removes staging', async () => {
    const src = await phoneWithSample();
    const { file } = await make(src, { password: 'pw', includeVideos: true });
    const dst = emptyPhone();
    const inputs = memOutputs();
    inputs.store.set('file:///picked.hennabackup', file);
    const { actions } = env(dst, { pickFile: async () => ({ uri: 'file:///picked.hennabackup', size: file.length }), openInput: inputs.openInput });
    const picked = await actions.pickRestoreFile();
    expect(picked?.needsPassword).toBe(true);
    const opened = await actions.open(picked!, 'pw');
    expect([...dst.deps.files.files.keys()].every((k) => k.startsWith('restore-staging/'))).toBe(true);
    actions.cancelRestore();
    expect(dst.deps.files.files.size).toBe(0);
    await actions.restore(await actions.open(picked!, 'pw'));
    expect(listResults(dst.deps.db)).toHaveLength(6);
    expect(opened.counts.results).toBe(6);
    expect(await env(dst).actions.pickRestoreFile()).toBeNull();
  });

  it('B4-44: a restore that fails on a full phone says "not enough storage", not "something went wrong"; nothing changed', async () => {
    const src = await phoneWithSample();
    const { file } = await make(src, { password: null, includeVideos: true });
    const dst = await phoneWithSample();
    const before = JSON.stringify(dumpAll(dst.deps.db));
    const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code ?? 'other');
    // the picker's cache copy fails (13 MB free, a bigger backup)
    dst.deps.files.free = 13 * 1024 * 1024;
    const copyFails = env(dst, { pickFile: () => Promise.reject(new Error('copy failed')) }).actions;
    expect(await code(copyFails.pickRestoreFile())).toBe('no_space');
    // …or says so itself, with room to spare
    dst.deps.files.free = 10_000 * 1024 * 1024;
    const enospc = env(dst, { pickFile: () => Promise.reject(new Error('write failed: ENOSPC (No space left on device)')) }).actions;
    expect(await code(enospc.pickRestoreFile())).toBe('no_space');
    // other failures with room to spare stay what they are
    const other = env(dst, { pickFile: () => Promise.reject(new Error('provider gone')) }).actions;
    expect(await code(other.pickRestoreFile())).toBe('other');
    // the database full while replacing: no_space (was "corrupt"), old data kept
    const inputs = memOutputs();
    inputs.store.set('file:///picked.hennabackup', file);
    const { actions } = env(dst, { pickFile: async () => ({ uri: 'file:///picked.hennabackup', size: file.length }), openInput: inputs.openInput });
    const opened = await actions.open((await actions.pickRestoreFile())!, null);
    const spy = jest.spyOn(dataRepo, 'replaceAllDataJson').mockRejectedValueOnce(new Error('SQLITE_FULL: database or disk is full'));
    expect(await code(actions.restore(opened))).toBe('no_space');
    spy.mockRestore();
    expect(JSON.stringify(dumpAll(dst.deps.db))).toBe(before);
  });

  it('a folder write that fails removes the cache file and records nothing', async () => {
    const p = await phoneWithSample();
    const failing: PickedFolder = { write: async () => Promise.reject(new Error('provider gone')) };
    const { actions, out } = env(p, { pickFolder: async () => failing });
    await expect(actions.backUpToFolder({ password: null, includeVideos: true })).rejects.toThrow('provider gone');
    expect(out.store.size).toBe(0);
    expect(getSettings(p.deps.db).lastBackupAt).toBe('2026-12-01T09:00:00.000+07:00');
  });
});

describe('"Last backup" with a clock that went back (A010 B-02)', () => {
  it('a future time shows as today, never a future day; bad values = Never', () => {
    const now = new Date('2026-12-08T10:00:00');
    expect(lastBackupDay('2026-12-03T09:00:00.000+07:00', now)).toBe('2026-12-03');
    expect(lastBackupDay('2027-06-01T09:00:00.000Z', now)).toBe('2026-12-08');
    expect(lastBackupDay(null, now)).toBeNull();
    expect(lastBackupDay('garbage', now)).toBeNull();
    expect(clampToNow('2030-01-01T00:00:00Z', now)).toBe(now.toISOString());
  });

  it('restoring a file "from the future" does not set Last backup in the future', async () => {
    const src = await phoneWithSample();
    src.deps.clock.set('2027-03-01T10:00:00');
    const { file } = await make(src, { password: null, includeVideos: true });
    const dst = emptyPhone('2026-12-10T08:00:00');
    await restoreBackup(dst.backup, await open(dst, file, null));
    expect(new Date(getSettings(dst.deps.db).lastBackupAt!).getTime()).toBeLessThanOrEqual(new Date('2026-12-10T08:00:00').getTime());
  });
});

describe('format basics', () => {
  it('magic HNTBAK, version 2, file name, app id', () => {
    expect(new TextDecoder().decode(MAGIC)).toBe('HNTBAK');
    expect(FORMAT_VERSION).toBe(2);
    expect(backupFileName(new Date(2026, 11, 3, 23, 30))).toBe('HennaTrace-2026-12-03.hennabackup');
    expect(APP_ID).toBe('hennatrace');
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(1);
    expect(estimateBackup({ list: () => [], size: () => 0, dirSize: () => 0 }, true).bytes).toBeGreaterThan(0);
  });
});
