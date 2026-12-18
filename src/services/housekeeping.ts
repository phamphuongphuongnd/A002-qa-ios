/**
 * App-start clean-up, storage numbers (S-13 "Using 184 MB", S-14 "About 152 MB") and S-19 Delete all data.
 */
import { deleteAllRows } from '@/db/repos/data';
import { listUserDesigns } from '@/db/repos/designs';
import { resultFilePaths } from '@/db/repos/results';

import { isHeld } from './heldFiles';
import { APP_ROOTS, BACKUP_ROOTS, INCOMING_DIR, RESTORE_JOURNAL, RESTORE_OLD, RESTORE_STAGING, TIMELAPSE_TMP_DIR, isVideoPath } from './paths';
import type { AppDeps, FileStore } from './ports';

/**
 * Run once per app start, after the first screen (startupGate `afterFirstScreen`): copies cut off by a kill, and files in
 * designs/ / results/ no row points at (a save interrupted between moving the file and writing its row). Never throws.
 * Not timelapse-tmp/: a recording the app was closed on is offered to the user first (A003 B-10), src/features/trace/
 * cleanup.ts sweeps what is left when Trace opens.
 */
export function cleanUpOnStart(deps: Pick<AppDeps, 'db' | 'files'>): { orphans: number } {
  let orphans = 0;
  // A copy from the cache cut off by a crash (services/adoptFile.ts): nothing points at it.
  try {
    // Not a photo this run is holding for Save (services/native/keepFile.ts).
    for (const p of deps.files.list(INCOMING_DIR)) if (!isHeld(p)) deps.files.deleteFile(p);
  } catch {
    // Next start.
  }
  try {
    const used = new Set([...resultFilePaths(deps.db), ...listUserDesigns(deps.db).map((d) => d.filePath)]);
    // No row at all but files on disk is not "an interrupted save" (a database that failed to open, a restore that
    // stopped half-way): keep the files — losing someone's photos is worse than a few stray MB.
    if (used.size === 0) return { orphans };
    // A restore left unfinished (recoverInterruptedRestore runs first; if it could not finish, keep everything).
    if (deps.files.exists(RESTORE_JOURNAL) || deps.files.list(RESTORE_OLD).length || deps.files.list(RESTORE_STAGING).length) return { orphans };
    for (const root of BACKUP_ROOTS) {
      for (const p of deps.files.list(root)) {
        if (!used.has(p)) {
          deps.files.deleteFile(p);
          orphans++;
        }
      }
    }
  } catch {
    // Next start.
  }
  return { orphans };
}

export interface StorageUse {
  photosAndDesigns: number;
  videos: number;
  /** Frames of a recording in progress / not cleaned yet. */
  temp: number;
  total: number;
}

/** S-13 "Using 184 MB" (files only; the database is tiny next to them). */
export function storageUse(files: FileStore): StorageUse {
  let photosAndDesigns = 0;
  let videos = 0;
  for (const root of BACKUP_ROOTS) {
    for (const p of files.list(root)) {
      const n = files.size(p);
      if (isVideoPath(p)) videos += n;
      else photosAndDesigns += n;
    }
  }
  let temp = 0;
  for (const p of files.list(TIMELAPSE_TMP_DIR)) temp += files.size(p);
  return { photosAndDesigns, videos, temp, total: photosAndDesigns + videos + temp };
}

/** S-19 "Delete everything": every row (settings too → Onboarding next), every file of the app. */
export function deleteAllData(deps: Pick<AppDeps, 'db' | 'files'>): void {
  deleteAllRows(deps.db);
  for (const root of APP_ROOTS) deps.files.deleteDir(root);
  deps.files.deleteFile(RESTORE_JOURNAL);
}

/** S-19: the Delete button is enabled once "DELETE" is typed (case-sensitive, spaces around ignored). */
export const deleteConfirmed = (typed: string) => typed.trim() === 'DELETE';

/** "184 MB" · "85 KB" (decimal units, like the phone's Files app). */
export function formatBytes(n: number): string {
  if (n < 1000) return `${n} B`;
  if (n < 1_000_000) return `${Math.round(n / 1000)} KB`;
  if (n < 1_000_000_000) return `${Math.round(n / 1_000_000)} MB`;
  return `${(n / 1_000_000_000).toFixed(1)} GB`;
}
