/**
 * S-13 "Using N MB" on the phone: one native call per folder (`Directory.size` walks it natively), so 1,000 result
 * files cost a few ms instead of ~2 s of JS calls per file (`storageUse` lists + sizes each file; measured on the
 * emulator with 500 results). Same folders as `storageUse().total`.
 */
import { Directory, Paths } from 'expo-file-system';

import { BACKUP_ROOTS, TIMELAPSE_TMP_DIR } from '@/services/paths';

export function usedBytes(): number {
  let total = 0;
  for (const root of [...BACKUP_ROOTS, TIMELAPSE_TMP_DIR]) {
    const d = new Directory(Paths.document, root);
    if (d.exists) total += d.size ?? 0;
  }
  return total;
}
