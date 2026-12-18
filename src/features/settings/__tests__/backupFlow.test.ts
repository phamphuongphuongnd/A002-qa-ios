/** @jest-environment node */
/**
 * S-14 + S-19 through the services, as the screens call them: Back up now (folder, password) → Delete all data →
 * Restore from file (wrong password first) → everything back. Errors map to the S-14 toast texts.
 */
import { makeBackupActions } from '@/backup/actions';
import { BackupError } from '@/backup/format';
import { backupFilesOf, makeFakeFolder, memOutputs, testRng } from '@/backup/testing/fakes';
import { dumpAll } from '@/db/repos/data';
import { DEVICE_LOCAL_SETTINGS, getSettings } from '@/db/repos/settings';
import { completeOnboarding, needsOnboarding } from '@/services/appSettings';
import { deleteAllData, deleteConfirmed } from '@/services/housekeeping';
import { makeTestDeps } from '@/services/testing/fakes';
import { SAMPLE_NOW } from '@/sample/sampleData';
import { loadTestSample } from '@/sample/testing';

import { aboutText, backupErrorText, isWrongPassword, keepOpenText, progressOf, STEP_PROGRESS, stepText } from '../backupText';

const PHONE_ONLY: readonly string[] = DEVICE_LOCAL_SETTINGS;
const appRows = (db: Parameters<typeof dumpAll>[0]) => {
  const d = dumpAll(db);
  return { ...d, settings: d.settings.filter((s) => !PHONE_ONLY.includes(s.key)) };
};

describe('S-14 → S-19 → S-14 on one phone (format 2 streams)', () => {
  function phone() {
    const deps = makeTestDeps({ now: SAMPLE_NOW });
    const folder = makeFakeFolder();
    const io = memOutputs();
    let picked: { uri: string; size: number } | null = null;
    const pick = (bytes: Uint8Array) => {
      io.store.set('file:///picked.hennabackup', bytes);
      picked = { uri: 'file:///picked.hennabackup', size: bytes.length };
    };
    const actions = makeBackupActions({
      db: deps.db,
      files: backupFilesOf(deps.files),
      rng: testRng,
      now: () => deps.clock.now(),
      kdfIterations: 1000,
      pickFolder: async () => folder,
      pickFile: async () => picked,
      openInput: io.openInput,
      output: io.output,
      share: async () => true,
    });
    return { deps, folder, pick, actions };
  }
  const mediaOf = (deps: ReturnType<typeof makeTestDeps>) => new Map([...deps.files.files].filter(([p]) => /^(designs|results)\//.test(p)));

  it('backs up to a folder (password, real progress), deletes everything, restores it all', async () => {
    const { deps, folder, pick, actions } = phone();
    await loadTestSample(deps);
    completeOnboarding(deps);
    const filesBefore = mediaOf(deps);
    expect(filesBefore.size).toBeGreaterThan(0);

    const steps: string[] = [];
    const progress: number[] = [];
    const out = await actions.backUpToFolder({ includeVideos: true, password: 'henna' }, (s) => steps.push(s), (d, t) => progress.push(progressOf(d, t) ?? -1));
    expect(out.where).toBe('folder');
    // Taken after the backup: "Back up now" remembers the Include videos switch first.
    const before = appRows(deps.db);
    expect(steps[0]).toBe('packing');
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.every((p, i) => p >= 0 && p <= 1 && (i === 0 || p >= progress[i - 1]!))).toBe(true);
    expect(progress.at(-1)).toBeGreaterThan(0.95); // total = 2C's estimate; the screen closes the bar when done
    expect([...folder.files.keys()]).toEqual(['HennaTrace-2026-12-08.hennabackup']);
    expect(getSettings(deps.db).lastBackupAt).not.toBeNull();

    // S-19: only "DELETE" enables the button.
    expect(deleteConfirmed('delete')).toBe(false);
    expect(deleteConfirmed(' DELETE ')).toBe(true);
    deleteAllData(deps);
    expect(dumpAll(deps.db).results).toEqual([]);
    expect(mediaOf(deps).size).toBe(0);
    expect(needsOnboarding(deps)).toBe(true);

    // S-14 Restore: cancelled picker, then the file; wrong password first.
    expect(await actions.pickRestoreFile()).toBeNull();
    pick(folder.files.get('HennaTrace-2026-12-08.hennabackup')!);
    const p = await actions.pickRestoreFile();
    expect(p?.needsPassword).toBe(true);
    const wrong = await actions.open(p!, 'nope').catch((e: unknown) => e);
    expect(wrong).toBeInstanceOf(BackupError);
    expect(isWrongPassword(wrong)).toBe(true);
    expect(backupErrorText(wrong, 'restore')).toBe('Wrong password');

    const opened = await actions.open(p!, 'henna');
    expect(opened.counts).toEqual({ designs: 1, results: 6, favorites: 3 });
    await actions.restore(opened);
    expect(appRows(deps.db)).toEqual(before);
    expect(mediaOf(deps)).toEqual(filesBefore);
  });

  it('"Replace everything?" → No: the phone keeps its own data, the staged files go', async () => {
    const a = phone();
    await loadTestSample(a.deps);
    await a.actions.backUpToFolder({ includeVideos: true, password: null });
    const file = a.folder.files.get('HennaTrace-2026-12-08.hennabackup')!;

    const b = phone(); // another phone with its own (different) data
    await loadTestSample(b.deps);
    b.deps.files.files.set('results/mine.jpg', new Uint8Array([1, 2, 3]));
    const rowsBefore = appRows(b.deps.db);
    const filesBefore = new Map(b.deps.files.files);
    b.pick(file);
    const p = await b.actions.pickRestoreFile();
    expect(p?.needsPassword).toBe(false);
    await b.actions.open(p!, null);
    expect([...b.deps.files.files.keys()].some((k) => k.startsWith('restore-staging/'))).toBe(true);
    b.actions.cancelRestore();
    expect(appRows(b.deps.db)).toEqual(rowsBefore);
    expect(new Map(b.deps.files.files)).toEqual(filesBefore);
  });

  it('a file that is not a backup changes nothing and says so', async () => {
    const { deps, pick, actions } = phone();
    await loadTestSample(deps);
    const before = appRows(deps.db);
    pick(new TextEncoder().encode('just a text file, not a backup at all……………………………………………………………'));
    const e = await actions.pickRestoreFile().catch((x: unknown) => x);
    expect(backupErrorText(e, 'restore')).toBe('This file isn’t a Henna Trace backup');
    expect(appRows(deps.db)).toEqual(before);
  });
});

describe('S-14 texts', () => {
  it('maps every error code, and unknown errors to "nothing was changed"', () => {
    expect(backupErrorText(new BackupError('no_space'), 'backup')).toBe('Not enough storage to create the backup');
    expect(backupErrorText(new BackupError('no_space'), 'restore')).toBe('Not enough storage to restore this backup');
    expect(backupErrorText(new BackupError('newer_version'), 'restore')).toBe('This backup is from a newer version — update the app first');
    expect(backupErrorText(new BackupError('corrupt'), 'restore')).toMatch(/damaged/);
    expect(backupErrorText(new Error('boom'), 'backup')).toBe('Something went wrong — nothing was changed');
    expect(backupErrorText(null, 'backup')).toBe('Something went wrong — nothing was changed');
  });
  it('B4-45: while backing up, the line under the bar says to keep the app open until it finishes', () => {
    expect(keepOpenText('backup')).toBe('Keep the app open until the backup finishes');
    expect(keepOpenText('restore')).toBe('Keep this screen open.');
  });
  it('steps and size', () => {
    expect(stepText('packing')).toBe('Backing up…');
    expect(Object.values(STEP_PROGRESS).every((v) => v > 0 && v < 1)).toBe(true);
    expect(aboutText(152_000_000)).toBe('About 152 MB');
    expect(progressOf(5, 10)).toBe(0.5);
    expect(progressOf(12, 10)).toBe(1);
    expect(progressOf(1, 0)).toBeNull();
  });
});
