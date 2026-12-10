/**
 * My henna results (product.md §3.10, S-08 / S-09 / S-11 / S-12). Pure rules: field limits, the date, "For"
 * suggestions, month groups, filter chips.
 */
import { isIsoDate, monthOf, type IsoDate } from './dates';
import type { DrawnOn, OverlayMode, ResultKind, ResultOccasion } from './types';

export type { DrawnOn, ResultKind, ResultOccasion };

export const MAX_PERSON_LENGTH = 40;
export const MAX_NOTE_LENGTH = 500;
export const RESULT_OCCASIONS: readonly ResultOccasion[] = ['wedding', 'eid', 'diwali', 'karva_chauth', 'everyday', 'other'];
export const DRAWN_ON: readonly DrawnOn[] = ['hand', 'paper', 'other'];
/** The "For" chip always offered first. */
export const ME = 'Me';
export const MAX_PERSON_SUGGESTIONS = 8;

/** S-08 / S-09 / S-12 Edit form. */
export interface ResultDraft {
  person: string;
  occasion: ResultOccasion | null;
  drawnOn: DrawnOn | null;
  date: IsoDate;
  note: string;
}

export type ResultFieldError = { field: 'person' | 'note'; code: 'too_long' } | { field: 'date'; code: 'future' | 'invalid' } | { field: 'occasion' | 'drawnOn'; code: 'invalid' };

/** Characters as the user sees them (an emoji counts once). */
export const charCount = (s: string) => [...s].length;

/** Trims the free-text fields. */
export function cleanDraft(d: ResultDraft): ResultDraft {
  return { ...d, person: d.person.trim().replace(/\s+/g, ' '), note: d.note.trim() };
}

/** [] when the draft can be saved. `today` = the phone's local day. */
export function validateResult(d: ResultDraft, today: IsoDate): ResultFieldError[] {
  const c = cleanDraft(d);
  const errors: ResultFieldError[] = [];
  if (charCount(c.person) > MAX_PERSON_LENGTH) errors.push({ field: 'person', code: 'too_long' });
  if (charCount(c.note) > MAX_NOTE_LENGTH) errors.push({ field: 'note', code: 'too_long' });
  if (!isIsoDate(c.date)) errors.push({ field: 'date', code: 'invalid' });
  else if (c.date > today) errors.push({ field: 'date', code: 'future' });
  if (c.occasion !== null && !RESULT_OCCASIONS.includes(c.occasion)) errors.push({ field: 'occasion', code: 'invalid' });
  if (c.drawnOn !== null && !DRAWN_ON.includes(c.drawnOn)) errors.push({ field: 'drawnOn', code: 'invalid' });
  return errors;
}

/** S-08 "Drawn on" default follows the trace mode (lightbox = paper). */
export function defaultDrawnOn(mode: OverlayMode | null | undefined): DrawnOn | null {
  if (mode === 'hand') return 'hand';
  if (mode === 'paper' || mode === 'lightbox') return 'paper';
  return null;
}

/** A new draft: today, Drawn on by mode, everything else empty. */
export function newDraft(today: IsoDate, mode?: OverlayMode | null): ResultDraft {
  return { person: '', occasion: null, drawnOn: defaultDrawnOn(mode), date: today, note: '' };
}

/** Swipe-to-close asks "Discard photo?" only when something was typed or chosen. */
export function draftChanged(d: ResultDraft, initial: ResultDraft): boolean {
  const a = cleanDraft(d);
  const b = cleanDraft(initial);
  return a.person !== b.person || a.note !== b.note || a.occasion !== b.occasion || a.drawnOn !== b.drawnOn || a.date !== b.date;
}

/**
 * "For" chips: "Me" first, then names used before (most recent first, case-insensitive unique), narrowed to those
 * starting with what is typed. `used` = person values newest first (repos give them in that order).
 */
export function personSuggestions(usedNewestFirst: readonly string[], typed = '', max = MAX_PERSON_SUGGESTIONS): string[] {
  const t = typed.trim().toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [ME, ...usedNewestFirst]) {
    const n = name.trim();
    const k = n.toLowerCase();
    if (!n || seen.has(k)) continue;
    seen.add(k);
    if (t && (!k.startsWith(t) || k === t)) continue;
    out.push(n);
    if (out.length >= max) break;
  }
  return out;
}

export interface ResultLike {
  id: number;
  date: IsoDate;
  createdAt: string;
  occasion: ResultOccasion | null;
  person: string;
}

/** Newest first: by day, then by when it was saved. */
export function sortNewestFirst<T extends ResultLike>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
}

export interface MonthGroup<T> {
  /** `YYYY-MM` ("December 2026" is the screen's formatting). */
  month: string;
  items: T[];
}

/** S-11 grid sections, newest month first. */
export function groupByMonth<T extends ResultLike>(list: readonly T[]): MonthGroup<T>[] {
  const groups: MonthGroup<T>[] = [];
  for (const r of sortNewestFirst(list)) {
    const m = monthOf(r.date);
    const last = groups[groups.length - 1];
    if (last && last.month === m) last.items.push(r);
    else groups.push({ month: m, items: [r] });
  }
  return groups;
}

/** S-11 chips: Occasion (null = All) and "For" (null = Anyone; matched case-insensitively). */
export interface ResultFilter {
  occasion: ResultOccasion | null;
  person: string | null;
}

export const NO_RESULT_FILTER: ResultFilter = { occasion: null, person: null };

export function filterResults<T extends ResultLike>(list: readonly T[], f: ResultFilter): T[] {
  const p = f.person?.trim().toLowerCase() || null;
  return list.filter((r) => (!f.occasion || r.occasion === f.occasion) && (!p || r.person.trim().toLowerCase() === p));
}

/** "For: Anyone ▾" menu: every distinct person (first spelling seen, newest first), without the empty one. */
export function peopleOf(list: readonly ResultLike[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of sortNewestFirst(list)) {
    const n = r.person.trim();
    const k = n.toLowerCase();
    if (n && !seen.has(k)) {
      seen.add(k);
      out.push(n);
    }
  }
  return out;
}

/**
 * S-09 / S-11 / S-12 / S-04 length of a video that exists "0:21". Never "0:00": a video has at least one frame, and a
 * one-frame MP4 reports a duration of 0 (stopped after 0.6 s at 1 frame/s) — it says "0:01", as does any unknown length.
 */
export function formatDuration(ms: number): string {
  const total = Math.max(1, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
