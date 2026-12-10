/**
 * §3.8 "orphan temporary frames (app killed) → cleaned at the next start", widened to everything 3C leaves in the
 * cache when the app dies: timelapse frames + half-written videos (src/timelapse cleanupOrphanFrames), finished but
 * unsaved timelapse videos and their thumbnails (cache/timelapse-out — S-09 was never closed), photos never saved
 * (cache/camera — S-08 was open). Safe only when no Trace / S-08 / S-09 is open: app start, or S-05 opening idle.
 */
import { Directory, Paths } from 'expo-file-system';

import { cleanupOrphanFrames } from '@/timelapse/useTimelapse';

import { traceLog } from './traceLog';

function emptyDir(name: string, keepNewerThanMs?: number): number {
  let n = 0;
  try {
    const dir = new Directory(Paths.cache, name);
    if (!dir.exists) return 0;
    const now = Date.now();
    for (const entry of dir.list()) {
      try {
        const m = /-(\d{13})\./.exec(entry.name);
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

/** App start: nothing of 3C is open yet. */
export function cleanupTraceCache(): number {
  const n = cleanupOrphanFrames() + emptyDir('timelapse-out') + emptyDir('camera');
  if (n) traceLog(`cleanup ${n} temp entries`);
  return n;
}

/**
 * S-05 opening with an idle recorder: frames / .part of killed sessions, and leftovers older than an hour (a video or
 * photo of the last minutes may still be on its way to S-08 / S-09 in another screen of the stack).
 */
export function cleanupOnTraceOpen(): number {
  const n = cleanupOrphanFrames() + emptyDir('timelapse-out', 3_600_000) + emptyDir('camera', 3_600_000);
  if (n) traceLog(`cleanup ${n} temp entries (trace open)`);
  return n;
}
