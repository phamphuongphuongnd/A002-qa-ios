/** My henna results: save (S-08 / S-09), edit (S-12), delete, "Saved to Photos". */
import { deleteResultRow, getResult, insertResult, updateResultRow, usedPersons } from '@/db/repos/results';
import { localDate } from '@/domain/dates';
import { cleanDraft, personSuggestions, validateResult, type ResultDraft, type ResultFieldError } from '@/domain/results';
import type { ResultKind, StoredDesignRef } from '@/domain/types';

import { THUMB_EDGE, resultPath, thumbPathFor } from './paths';
import type { AppDeps } from './ports';

export interface SaveResultInput extends ResultDraft {
  kind: ResultKind;
  /** The captured photo / finished MP4, outside the app's folders (temporary until saved). */
  fileUri: string;
  /** A ready thumbnail; when missing one is made here (photo: downsampled; video: its last frame). */
  thumbUri?: string | null;
  durationMs?: number | null;
  designRef: StoredDesignRef | null;
  /** "Save & add to Photos" already done by the caller. */
  savedToPhotos?: boolean;
}

export type SaveResultOutcome = { ok: true; id: number } | { ok: false; errors: ResultFieldError[] };

/**
 * "Save": file + thumb copied into results/ (each awaited), then the row — never a row pointing at a file still being
 * written. Any failure removes the copies and writes no row; the captured file itself is deleted only after the row is in,
 * so "Save" can be tried again (A003 B-08). Toast "Saved to My henna" is the screen's.
 */
export async function saveResult(deps: AppDeps, input: SaveResultInput): Promise<SaveResultOutcome> {
  const at = deps.clock.now();
  const errors = validateResult(input, localDate(at));
  if (errors.length) return { ok: false, errors };
  const d = cleanDraft(input);
  const path = resultPath(at, deps.token(), input.kind);
  const thumb = thumbPathFor(path);
  let thumbPath: string | null = null;
  const originals: (() => void)[] = [];
  try {
    originals.push(await deps.files.importFile(input.fileUri, path));
    if (input.thumbUri) {
      originals.push(await deps.files.importFile(input.thumbUri, thumb));
      thumbPath = thumb;
    } else if (input.kind === 'photo' && (await deps.images.makeThumb(path, thumb, THUMB_EDGE).catch(() => false))) {
      thumbPath = thumb;
    } else if (
      input.kind === 'video' &&
      deps.images.makeVideoThumb &&
      (await deps.images.makeVideoThumb(path, thumb, THUMB_EDGE, Math.max(0, input.durationMs ?? 0)).catch(() => false))
    ) {
      thumbPath = thumb;
    }
    const iso = at.toISOString();
    const id = insertResult(deps.db, {
      kind: input.kind,
      filePath: path,
      thumbPath,
      durationMs: input.kind === 'video' ? Math.max(0, Math.round(input.durationMs ?? 0)) : null,
      designRef: input.designRef,
      person: d.person,
      occasion: d.occasion,
      drawnOn: d.drawnOn,
      date: d.date,
      note: d.note,
      savedToPhotos: !!input.savedToPhotos,
      createdAt: iso,
      updatedAt: iso,
    });
    originals.forEach((drop) => drop());
    return { ok: true, id };
  } catch (e) {
    deps.files.deleteFile(path);
    deps.files.deleteFile(thumb);
    throw e;
  }
}

/** S-12 "Edit". */
export function updateResult(deps: Pick<AppDeps, 'db' | 'clock'>, id: number, draft: ResultDraft): SaveResultOutcome {
  const now = deps.clock.now();
  // The phone's clock was set back after the save (or a backup from another time zone): the stored day may now be
  // "tomorrow". Keeping that day is not choosing a future one — editing the note must still work.
  const stored = getResult(deps.db, id)?.date;
  const today = localDate(now);
  const errors = validateResult(draft, stored && draft.date === stored && stored > today ? stored : today);
  if (errors.length) return { ok: false, errors };
  const d = cleanDraft(draft);
  updateResultRow(deps.db, id, { person: d.person, occasion: d.occasion, drawnOn: d.drawnOn, date: d.date, note: d.note, updatedAt: now.toISOString() });
  return { ok: true, id };
}

/** S-12 "Save to Photos" done → "Saved ✓". */
export function markSavedToPhotos(deps: Pick<AppDeps, 'db' | 'clock'>, id: number): void {
  updateResultRow(deps.db, id, { savedToPhotos: true, updatedAt: deps.clock.now().toISOString() });
}

/** "Delete" (after asking): row + files in the app. Copies already saved to Photos stay (the dialog says so). */
export function deleteResult(deps: Pick<AppDeps, 'db' | 'files'>, id: number): void {
  const row = getResult(deps.db, id);
  if (!row) return;
  deleteResultRow(deps.db, id);
  deps.files.deleteFile(row.filePath);
  if (row.thumbPath) deps.files.deleteFile(row.thumbPath);
}

/** S-08 "For" chips ("Me" + names used, narrowed by what is typed). */
export function forSuggestions(deps: Pick<AppDeps, 'db'>, typed = ''): string[] {
  return personSuggestions(usedPersons(deps.db), typed);
}
