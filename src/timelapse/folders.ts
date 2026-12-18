/**
 * Where recordings live: files/timelapse-tmp/, one folder per recording (`frames/s-<time>/`) and the finished videos beside
 * them (`out/`). Not in the cache: Android empties that when the phone is nearly full, of running apps too, and an hour of
 * drawing was gone (A003 B-25). So nothing but this app frees the room: cleanup.ts when Trace opens, "Discard", and
 * Delete all data.
 */
import { Directory, Paths } from 'expo-file-system';

import { TIMELAPSE_TMP_DIR } from '@/services/paths';

import { IosFiles } from '../../modules/ios-files';

const FRAMES_DIR = 'frames';
const OUTPUT_DIR = 'out';

export function plain(uri: string): string {
  return uri.startsWith('file://') ? decodeURI(uri.slice('file://'.length)) : uri;
}

function made(name: string): Directory {
  const d = new Directory(Paths.document, TIMELAPSE_TMP_DIR, name);
  if (!d.exists) {
    d.create({ intermediates: true, idempotent: true });
    try {
      // The cache was never copied to iCloud; the document folder is, unless told otherwise.
      IosFiles?.excludeFromBackup(new Directory(Paths.document, TIMELAPSE_TMP_DIR).uri);
    } catch {
      // Recording matters more.
    }
  }
  return d;
}

export const framesRoot = () => made(FRAMES_DIR);
export const outputDir = () => made(OUTPUT_DIR);

/** A new `s-<time>` folder: the name orders the recordings. */
export function newSessionDir(): Directory {
  const d = new Directory(framesRoot(), `s-${Date.now()}`);
  d.create({ intermediates: true, idempotent: true });
  return d;
}
