/**
 * Files in `incoming/` that a screen is still using (a photo waiting for Save, services/native/keepFile.ts): the start-up
 * clean-up leaves them alone while this app runs; what an earlier run left there is deleted (housekeeping.ts).
 * Pure (no Expo import).
 */
const held = new Set<string>();

const nameOf = (path: string) => path.split('/').pop() ?? path;

/** A file (by its name, which is never used twice) that must survive the clean-up of this run. */
export const holdFromCleanup = (path: string): void => void held.add(nameOf(path));

export const isHeld = (path: string): boolean => held.has(nameOf(path));
