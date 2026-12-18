/**
 * §3.8 "orphan temporary frames (app killed) → cleaned", widened to everything 3C leaves when the app dies: timelapse
 * frames + half-written videos (src/timelapse cleanupOrphanFrames), finished but unsaved timelapse videos with their
 * thumbnails and notes (files/timelapse-tmp/out — S-09 was never closed), photos never saved (cache/camera — S-08 was
 * open). Safe only when no Trace / S-08 / S-09 is open: S-05 opening idle. NOT at app start: a recording the app was
 * closed on is offered to the user first (LeftoverTimelapse.tsx, A003 B-10) — the newest one that can still be finished stays.
 */
import { Directory, Paths } from 'expo-file-system';

import { outputDir } from '@/timelapse/folders';
import { findLeftover } from '@/timelapse/leftover';
import { cleanupOrphanFrames } from '@/timelapse/useTimelapse';

import { traceLog } from './traceLog';

const inCache = (name: string) => () => new Directory(Paths.cache, name);

/** `keepName`: the video (name without extension) whose .mp4 / .jpg / .json stay. */
function emptyDir(at: () => Directory, keepNewerThanMs?: number, keepName?: string): number {
  let n = 0;
  try {
    const dir = at();
    if (!dir.exists) return 0;
    const now = Date.now();
    for (const entry of dir.list()) {
      try {
        const m = /-(\d{13})\./.exec(entry.name);
        if (keepName && entry.name.replace(/\.[a-z0-9]+$/i, '') === keepName) continue;
        if (keepNewerThanMs != null && m && now - Number(m[1]) < keepNewerThanMs) continue;
        entry.delete();
        n++;
      } catch {
        // in use or already gone
      }
    }
  } catch {
    // nothing there
  }
  return n;
}

/** App start: only what can never come back — photos of a killed app. (Recordings: see the header.) */
export function cleanupTraceCache(): number {
  const n = emptyDir(inCache('camera'));
  if (n) traceLog(`cleanup ${n} temp entries`);
  return n;
}

/**
 * S-05 opening with an idle recorder: frames / .part of killed sessions, and leftovers older than an hour (a video or
 * photo of the last minutes may still be on its way to S-08 / S-09 in another screen of the stack). The newest recording
 * that can still be finished stays.
 */
export function cleanupOnTraceOpen(): number {
  const left = findLeftover();
  const keepName = left?.video ? left.video.split('/').pop()!.replace(/\.mp4$/i, '') : undefined;
  const n = cleanupOrphanFrames(left?.dir ?? undefined) + emptyDir(outputDir, 3_600_000, keepName) + emptyDir(inCache('camera'), 3_600_000);
  if (n) traceLog(`cleanup ${n} temp entries (trace open)`);
  return n;
}
