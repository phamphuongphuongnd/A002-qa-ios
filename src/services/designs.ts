/** Favorites (♡) and imported designs (S-07 save, S-10 / S-04b rename + delete). */
import { addFavorite, deleteUserDesignRow, getUserDesign, insertUserDesign, isFavorite, removeFavorite, renameUserDesign, userDesignNames } from '@/db/repos/designs';
import { clampDetail, cleanDesignName, nextDefaultName, uniqueDesignName, validateDesignName, type DesignNameError } from '@/domain/userDesigns';
import type { DesignMode } from '@/domain/types';

import { designPath } from './paths';
import type { AppDeps } from './ports';

/** ♡ tap → the new state (true = now a favourite; S-02 toast "Added to Favorites"). */
export function toggleFavorite(deps: Pick<AppDeps, 'db' | 'clock'>, designId: string): boolean {
  if (isFavorite(deps.db, designId)) {
    removeFavorite(deps.db, designId);
    return false;
  }
  addFavorite(deps.db, designId, deps.clock.now().toISOString());
  return true;
}

/** S-07 name field's initial value: "My design N". */
export const defaultDesignName = (deps: Pick<AppDeps, 'db'>) => nextDefaultName(userDesignNames(deps.db));

export interface ImportDesignInput {
  /** The finished image (lines PNG, or the cropped photo for "Keep photo"), outside the app's folders. */
  imageUri: string;
  width: number;
  height: number;
  mode: DesignMode;
  detail: number;
  inverted: boolean;
  name: string;
}

export type SaveDesignResult = { ok: true; id: number; name: string } | { ok: false; error: DesignNameError };

/**
 * S-07 "Save" / "Save & trace": file into designs/ (awaited: the row is written only once the file is there), then
 * the row with a unique name. A failure writes no row, leaves no copy, and keeps the picture given (A003 B-08).
 */
export async function saveImportedDesign(deps: AppDeps, input: ImportDesignInput): Promise<SaveDesignResult> {
  const error = validateDesignName(input.name);
  if (error) return { ok: false, error };
  const at = deps.clock.now();
  const name = uniqueDesignName(input.name, userDesignNames(deps.db));
  const path = designPath(at, deps.token(), input.mode === 'photo' ? 'jpg' : 'png');
  let drop: () => void;
  try {
    drop = await deps.files.importFile(input.imageUri, path);
  } catch (e) {
    deps.files.deleteFile(path);
    throw e;
  }
  try {
    const id = insertUserDesign(deps.db, {
      name,
      filePath: path,
      width: Math.round(input.width),
      height: Math.round(input.height),
      mode: input.mode,
      detail: clampDetail(input.detail),
      inverted: input.inverted,
      createdAt: at.toISOString(),
    });
    drop();
    return { ok: true, id, name };
  } catch (e) {
    deps.files.deleteFile(path);
    throw e;
  }
}

/** "Rename": same rules as a new name (unique among the OTHER designs; unchanged name stays as it is). */
export function renameDesign(deps: Pick<AppDeps, 'db'>, id: number, name: string): SaveDesignResult {
  const error = validateDesignName(name);
  if (error) return { ok: false, error };
  const current = getUserDesign(deps.db, id);
  if (!current) return { ok: false, error: 'empty' };
  const clean = cleanDesignName(name);
  const final = clean === current.name ? clean : uniqueDesignName(clean, userDesignNames(deps.db, id));
  renameUserDesign(deps.db, id, final);
  return { ok: true, id, name: final };
}

/** "Delete" (after asking): row, file, remembered overlays; its results keep their photo and read "Deleted design". */
export function deleteDesign(deps: Pick<AppDeps, 'db' | 'files'>, id: number): void {
  const row = getUserDesign(deps.db, id);
  if (!row) return;
  deleteUserDesignRow(deps.db, id);
  deps.files.deleteFile(row.filePath);
}
