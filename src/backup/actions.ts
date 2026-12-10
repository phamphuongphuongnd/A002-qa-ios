/**
 * S-14 buttons as one object per environment: `makeBackupActions(env)` — the phone's instance is `backupActions` in
 * ./index.ts, tests pass fakes. "Last backup" changes only when the file surely got saved. Files go through streams
 * (format 2): nothing here holds a whole backup in memory.
 */
import { updateSettings } from '@/db/repos/settings';

import {
  buildBackup,
  discardOpened,
  inspectBackup,
  openBackup,
  recordBackup,
  restoreBackup,
  type BackupDeps,
  type BackupOptions,
  type BackupOutput,
  type MadeBackup,
  type OnStep,
  type OpenedBackup,
} from './service';
import type { ByteSource, OnProgress } from './stream';

/** A folder the user picked (Android SAF / iOS Files) for this one backup. */
export interface PickedFolder {
  /** Copies the made file in, piece by piece; resolves once completely written. */
  write(name: string, from: ByteSource): Promise<void>;
}

/** A picked backup file (a cache copy the picker made), opened as many times as needed. */
export interface PickedFile {
  uri: string;
  size: number;
}

export interface BackupEnv extends BackupDeps {
  /** Folder picker; null = cancelled. */
  pickFolder: () => Promise<PickedFolder | null>;
  /** System file picker; null = cancelled. */
  pickFile: () => Promise<PickedFile | null>;
  /** Reads a file outside the app (the picked backup, the made backup) piece by piece. */
  openInput: (uri: string) => ByteSource;
  /** A new file in the cache for the backup being made (older exported ones removed). */
  output: (fileName: string) => BackupOutput;
  /** Share sheet; false when the phone has none. */
  share: (uri: string) => Promise<boolean>;
  /** One line per backup / restore read (size, time, MB/s) — the phone logs it so a slow path shows in logcat. */
  log?: (line: string) => void;
}

/**
 * 'folder' = written and recorded. 'shared' = the share sheet closed, but Android / iOS don't say whether the file was
 * saved or the sheet cancelled (A008 B-68) → nothing recorded: S-14 asks "Did you save the backup?" → `confirmShared`.
 */
export type BackUpResult = { where: 'folder' | 'shared'; made: MadeBackup } | { where: 'cancelled' | 'not_shared' };

/** `src`, reporting the bytes read so far after every read. */
function countedSource(src: ByteSource, onRead: (bytes: number) => void): ByteSource {
  let got = 0;
  return {
    size: src.size,
    async read(max) {
      const b = await src.read(max);
      got += b.length;
      onRead(got);
      return b;
    },
    close: () => src.close(),
  };
}

export function makeBackupActions(env: BackupEnv) {
  const timed = async <T>(what: string, bytes: (r: T) => number, run: () => Promise<T>): Promise<T> => {
    const t0 = Date.now();
    const r = await run();
    if (env.log) {
      const s = Math.max(1, Date.now() - t0) / 1000;
      const mb = bytes(r) / 1048576;
      env.log(`${what}: ${mb.toFixed(1)} MB in ${s.toFixed(1)} s (${(mb / s).toFixed(1)} MB/s)`);
    }
    return r;
  };
  const build = (opts: BackupOptions, onStep?: OnStep, onProgress?: OnProgress) =>
    timed(`backup made${opts.password ? ' (password)' : ''}`, (m: MadeBackup) => m.size, () => buildBackup(env, env.output, opts, onStep, onProgress));
  return {
    /**
     * "Back up now" → "Save to a folder". The folder is picked first, then the file is made and copied in: one
     * progress over both (making = first half, copying = second half, ends at exactly 100 %).
     */
    async backUpToFolder(opts: BackupOptions, onStep?: OnStep, onProgress?: OnProgress): Promise<BackUpResult> {
      updateSettings(env.db, { backupIncludeVideos: opts.includeVideos });
      const folder = await env.pickFolder();
      if (!folder) return { where: 'cancelled' };
      const made = await build(opts, onStep, onProgress && ((done, total) => onProgress(done, 2 * total)));
      try {
        const copy = env.openInput(made.uri);
        await folder.write(made.fileName, onProgress ? countedSource(copy, (n) => onProgress(made.size + n, 2 * made.size)) : copy);
        onProgress?.(2 * made.size, 2 * made.size);
      } finally {
        made.discard();
      }
      recordBackup(env.db, made);
      env.tablesChanged?.(['settings']);
      return { where: 'folder', made };
    },

    /** "Back up now" → "Share…" (Drive, Files, email). The cache file stays for the receiving app; the next backup clears it. */
    async backUpAndShare(opts: BackupOptions, onStep?: OnStep, onProgress?: OnProgress): Promise<BackUpResult> {
      updateSettings(env.db, { backupIncludeVideos: opts.includeVideos });
      const made = await build(opts, onStep, onProgress);
      if (!(await env.share(made.uri))) {
        made.discard();
        return { where: 'not_shared' };
      }
      return { where: 'shared', made };
    },

    /** The user said the shared file was saved: now it counts as "Last backup". */
    confirmShared(made: Pick<MadeBackup, 'createdAt' | 'size'>): void {
      recordBackup(env.db, made);
      env.tablesChanged?.(['settings']);
    },

    /**
     * "Restore from file" step 1: pick it and read its 64-byte header (throws BackupError not_backup / newer_version /
     * corrupt before asking for a password). null = cancelled.
     */
    async pickRestoreFile(): Promise<(PickedFile & { needsPassword: boolean }) | null> {
      const file = await env.pickFile();
      if (!file) return null;
      return { ...file, ...(await inspectBackup(env.openInput(file.uri))) };
    },

    /** Step 2 (password when needed): read + fully checked, files staged; the phone's data not touched yet. */
    open: (file: PickedFile, password: string | null, onStep?: OnStep, onProgress?: OnProgress): Promise<OpenedBackup> =>
      timed(`backup read${password ? ' (password)' : ''}`, (o: OpenedBackup) => o.bytes, () => openBackup(env, env.openInput(file.uri), password, onStep, onProgress)),

    /** "Replace everything on this phone?" → No. */
    cancelRestore: () => discardOpened(env),

    /** Step 3, after "Replace everything on this phone?". */
    restore: (opened: OpenedBackup, onStep?: OnStep): Promise<void> => restoreBackup(env, opened, onStep),
  };
}

export type BackupActions = ReturnType<typeof makeBackupActions>;
