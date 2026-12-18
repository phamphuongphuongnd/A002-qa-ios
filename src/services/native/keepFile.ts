/**
 * A photo the person has taken but not saved yet (S-08) must not wait in the cache: when the phone is nearly full Android
 * empties the caches of running apps too, and "Save" then failed for good although there was room again (A003 B-21).
 * It waits in files/incoming, which only this app empties (at its next start, services/housekeeping.ts).
 * Phone only (Jest passes a mock of expo-file-system).
 */
import { Directory, File, Paths } from 'expo-file-system';

import { holdFromCleanup } from '../heldFiles';
import { INCOMING_DIR } from '../paths';

/**
 * Moves a file of the cache to files/incoming under its own name (a rename: at once, and it needs no free space);
 * resolves with its new uri, or the old one when it cannot be moved. Saving copies it on into its place, so it does not
 * end up counted as cache (services/adoptFile.ts).
 */
export async function keepUntilSaved(uri: string): Promise<string> {
  try {
    const name = uri.split('/').pop()!;
    const dir = new Directory(Paths.document, INCOMING_DIR);
    dir.create({ idempotent: true, intermediates: true });
    const to = new File(dir, name);
    holdFromCleanup(name);
    await new File(uri).move(to, { overwrite: true });
    return to.uri;
  } catch {
    return uri;
  }
}

/** False when there is nothing (left) to save in it. A file that cannot be asked is taken as there: saving will tell. */
export function fileThere(uri: string): boolean {
  try {
    const f = new File(uri);
    return f.exists && f.size !== 0;
  } catch {
    return true;
  }
}
