/**
 * Where the app keeps its files (product.md §7), as paths RELATIVE to the document directory — the database stores
 * these; an iOS reinstall / a restore on another phone moves the container, absolute URIs would break (A010).
 *   designs/        imported designs (S-07)          → in backups
 *   results/        photos, videos, 512 px thumbs    → in backups (videos only with "Include videos")
 *   timelapse-tmp/  frames of a recording            → never backed up; cleaned when the app opens
 *   incoming/       a cache file being copied in (.part), a photo not saved yet → never backed up; cleaned when the app opens
 *   design-jobs/    a saved design's crop waiting for its full-size line art (services/designJobs.ts) → never backed up
 * Pure (no Expo import).
 */

export const DESIGNS_DIR = 'designs';
export const RESULTS_DIR = 'results';
export const TIMELAPSE_TMP_DIR = 'timelapse-tmp';
/** Copies from the cache land here before their rename into place (services/adoptFile.ts). */
export const INCOMING_DIR = 'incoming';
/** A design saved with its preview: the crop it is redrawn from at full size (services/designJobs.ts). */
export const DESIGN_JOBS_DIR = 'design-jobs';
/** Folders a backup carries and a restore replaces. */
export const BACKUP_ROOTS = [DESIGNS_DIR, RESULTS_DIR] as const;
/** Restore (src/backup): the backup's files are staged here while the file is checked… */
export const RESTORE_STAGING = 'restore-staging';
/** …the phone's folders wait here during "Replace", so a failure can put them back… */
export const RESTORE_OLD = 'restore-old';
/** …and this journal says a "Replace" is under way (crash recovery at the next start). */
export const RESTORE_JOURNAL = 'restore-journal.json';
/** Every folder the app owns (Delete all data empties them). */
export const APP_ROOTS = [DESIGNS_DIR, RESULTS_DIR, TIMELAPSE_TMP_DIR, INCOMING_DIR, DESIGN_JOBS_DIR, RESTORE_STAGING, RESTORE_OLD] as const;

export const THUMB_EDGE = 512;

const pad = (n: number) => String(n).padStart(2, '0');

/** `20261208-093015` (local time) — files sort by when they were made. */
export function stamp(at: Date): string {
  return `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
}

const safeToken = (t: string) => t.replace(/[^a-z0-9]/gi, '').slice(0, 12) || '0';

/** `designs/d-20261208-093015-ab12cd.png` (lines = PNG with transparency; Keep photo = JPEG). */
export function designPath(at: Date, token: string, ext: 'png' | 'jpg'): string {
  return `${DESIGNS_DIR}/d-${stamp(at)}-${safeToken(token)}.${ext}`;
}

/** `results/r-20261208-093015-ab12cd.jpg|mp4`. */
export function resultPath(at: Date, token: string, kind: 'photo' | 'video'): string {
  return `${RESULTS_DIR}/r-${stamp(at)}-${safeToken(token)}.${kind === 'video' ? 'mp4' : 'jpg'}`;
}

/** The thumbnail beside a result file: `results/r-….thumb.jpg`. */
export function thumbPathFor(resultFile: string): string {
  return resultFile.replace(/\.[a-z0-9]+$/i, '') + '.thumb.jpg';
}

/** A recording's frame folder: `timelapse-tmp/<session>/`. */
export function timelapseSessionDir(session: string): string {
  return `${TIMELAPSE_TMP_DIR}/${safeToken(session)}`;
}

export const isVideoPath = (p: string) => /\.mp4$/i.test(p);

/**
 * A safe relative path under one of the app's folders: no absolute path, no "..", no backslash, no empty segment.
 * Throws otherwise — a bad path (e.g. from a crafted backup) must never delete or overwrite something else.
 */
export function assertAppPath(path: string, roots: readonly string[] = BACKUP_ROOTS): string {
  const parts = path.split('/');
  if (
    !path ||
    path.startsWith('/') ||
    path.includes('\\') ||
    path.includes(':') ||
    parts.length < 2 ||
    parts.some((p) => p === '' || p === '.' || p === '..') ||
    !roots.includes(parts[0]!)
  ) {
    throw new Error('Invalid app file path');
  }
  return path;
}
