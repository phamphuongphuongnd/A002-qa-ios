/**
 * The phone's instances: `appDeps` (real database, expo-file-system, clock) for every service call, plus the live
 * hooks the screens read with. Jest imports the service files directly with fakes (testing/fakes.ts) — never this one.
 * Hooks re-run their query on a write to the tables they name (useLive; 'use no memo', fact react-compiler-use-no-memo).
 */
import { getRandomBytes } from 'expo-crypto';

import { db, useLive } from '@/db';
import { isFavorite, listFavoriteIds, listUserDesigns, getUserDesign } from '@/db/repos/designs';
import { countResults, getResult, listResults, listResultsForDesign, usedPersons, type ResultQuery } from '@/db/repos/results';
import { getSettings, type AppSettings } from '@/db/repos/settings';
import type { ResultRow, UserDesignRow } from '@/db/types';
import { personSuggestions } from '@/domain/results';

import { recoverInterruptedRestore } from '@/backup/recovery';
import { expoBackupFiles } from '@/backup/native';
import { cleanupTraceCache } from '@/features/trace/cleanup';

import { cleanUpOnStart } from './housekeeping';
import { expoFileStore, expoImageTools } from './native/expoFiles';
import { makeVideoThumb } from './native/videoThumb';
import type { AppDeps } from './ports';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const appDeps: AppDeps = {
  db,
  files: expoFileStore,
  images: { ...expoImageTools, makeVideoThumb },
  clock: { now: () => new Date() },
  token: () => hex(getRandomBytes(4)),
};

/**
 * A restore killed half-way is finished or rolled back (src/backup/recovery.ts). app/_layout.tsx: await it after
 * `ensureMigrated()` and before the first screen (it only does work after such a crash; otherwise ~1 ms of checks).
 */
export function runStartupRecovery() {
  return recoverInterruptedRestore({ db, files: expoBackupFiles });
}

/**
 * Once the first screen settled (app/_layout.tsx: `afterFirstScreen(() => void runStartupHousekeeping())`):
 * the restore recovery first (a no-op when already done), then orphan frames / files.
 */
export async function runStartupHousekeeping(): Promise<void> {
  await runStartupRecovery();
  cleanUpOnStart(appDeps);
  // 3C: timelapse frames / unsaved videos and photos left by a killed app (§3.8) — src/timelapse keeps them in cache/.
  cleanupTraceCache();
}

// ---------------------------------------------------------------- live hooks

export function useSettings(): AppSettings {
  'use no memo';
  return useLive(() => getSettings(db), [], ['settings']);
}

/** Favourite catalog ids, newest first (S-10; S-02 hearts use a Set of them). */
export function useFavoriteIds(): string[] {
  'use no memo';
  return useLive(() => listFavoriteIds(db), [], ['favorites']);
}

export function useIsFavorite(designId: string): boolean {
  'use no memo';
  return useLive(() => isFavorite(db, designId), [designId], ['favorites']);
}

export function useUserDesigns(): UserDesignRow[] {
  'use no memo';
  return useLive(() => listUserDesigns(db), [], ['user_designs']);
}

export function useUserDesign(id: number | null): UserDesignRow | null {
  'use no memo';
  return useLive(() => (id == null ? null : getUserDesign(db, id)), [id], ['user_designs']);
}

/** S-11 grid (filtered by the chips). Group with `groupByMonth` from @/domain/results. */
export function useResults(q: ResultQuery = {}): ResultRow[] {
  'use no memo';
  return useLive(() => listResults(db, q), [q.occasion ?? null, q.person ?? null], ['results']);
}

export function useResultCount(): number {
  'use no memo';
  return useLive(() => countResults(db), [], ['results']);
}

export function useResult(id: number | null): ResultRow | null {
  'use no memo';
  return useLive(() => (id == null ? null : getResult(db, id)), [id], ['results']);
}

/** S-04 / S-04b "Your results (2)". */
export function useResultsForDesign(designRef: string | null): ResultRow[] {
  'use no memo';
  return useLive(() => (designRef ? listResultsForDesign(db, designRef) : []), [designRef], ['results']);
}

/** S-08 / S-09 "For" chips. */
export function useForSuggestions(typed: string): string[] {
  'use no memo';
  return useLive(() => personSuggestions(usedPersons(db), typed), [typed], ['results']);
}
