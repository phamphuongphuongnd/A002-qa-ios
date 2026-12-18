/** Favorites (catalog ids) and imported designs (`user_designs`). Raw SQL (A010 perf: lists never go through the builder). */
import { mapperOf, rawAll, rawGet, rawInsert, rawRows, rawRun, rawValue } from '../raw';
import { userDesigns } from '../schema';
import type { AppDb, UserDesignRow } from '../types';

// ---------------------------------------------------------------- favorites

/** Favourite catalog ids, newest first. */
export function listFavoriteIds(db: AppDb): string[] {
  return rawRows<{ id: string }>(db, 'select "design_id" as "id" from "favorites" order by "created_at" desc, rowid desc').map((r) => r.id);
}

export function isFavorite(db: AppDb, designId: string): boolean {
  return rawValue<number>(db, 'select count(*) from "favorites" where "design_id" = ?', [designId]) === 1;
}

export function addFavorite(db: AppDb, designId: string, at: string): void {
  rawRun(db, 'insert into "favorites" ("design_id", "created_at") values (?, ?) on conflict do nothing', [designId, at]);
}

export function removeFavorite(db: AppDb, designId: string): void {
  rawRun(db, 'delete from "favorites" where "design_id" = ?', [designId]);
}

// ---------------------------------------------------------------- user designs

const mapDesign = mapperOf(userDesigns);

/** S-10 My designs, newest first. */
export function listUserDesigns(db: AppDb): UserDesignRow[] {
  return rawAll(db, 'select * from "user_designs" order by "created_at" desc, "id" desc', [], mapDesign);
}

export function getUserDesign(db: AppDb, id: number): UserDesignRow | null {
  return rawGet(db, 'select * from "user_designs" where "id" = ?', [id], mapDesign);
}

export function userDesignNames(db: AppDb, exceptId?: number): string[] {
  return rawRows<{ name: string }>(db, 'select "name" from "user_designs" where "id" <> ?', [exceptId ?? -1]).map((r) => r.name);
}

export function insertUserDesign(db: AppDb, row: Omit<UserDesignRow, 'id'>): number {
  return rawInsert(db, userDesigns, row);
}

export function renameUserDesign(db: AppDb, id: number, name: string): void {
  rawRun(db, 'update "user_designs" set "name" = ? where "id" = ?', [name, id]);
}

/**
 * Points a design at its new file only if it still points at `from` (deleted / restored over meanwhile → false).
 * Check and write in one synchronous call: nothing else can run between them.
 */
export function replaceUserDesignFile(db: AppDb, id: number, from: string, to: string): boolean {
  if (rawValue<number>(db, 'select count(*) from "user_designs" where "id" = ? and "file_path" = ?', [id, from]) !== 1) return false;
  rawRun(db, 'update "user_designs" set "file_path" = ? where "id" = ?', [to, id]);
  return true;
}

/** Deletes the row, its remembered overlays, and points its results at "Deleted design" (they keep their photo). */
export function deleteUserDesignRow(db: AppDb, id: number): void {
  const ref = `user:${id}`;
  db.transaction((tx) => {
    const t = tx as unknown as AppDb;
    rawRun(t, 'update "results" set "design_ref" = \'deleted\' where "design_ref" = ?', [ref]);
    rawRun(t, 'delete from "trace_state" where "design_ref" = ?', [ref]);
    rawRun(t, 'delete from "user_designs" where "id" = ?', [id]);
  });
}
