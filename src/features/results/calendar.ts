/**
 * Month grid for the "Date" picker of the result form (no native date picker in this app: one in-app calendar that
 * looks the same on Android and iOS and never offers a day after today, product.md §3.10). Pure.
 */
import type { IsoDate } from '@/domain/dates';

const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (y: number, m0: number, d: number): IsoDate => `${y}-${pad(m0 + 1)}-${pad(d)}`;

export interface CalendarDay {
  day: number;
  iso: IsoDate;
  /** After `max` (today): shown, not selectable. */
  disabled: boolean;
}

/** Weeks (Sunday first) of `year`/`month0`; null = an empty cell before the 1st / after the last day. */
export function monthGrid(year: number, month0: number, max: IsoDate): (CalendarDay | null)[][] {
  const first = new Date(year, month0, 1).getDay();
  const days = new Date(year, month0 + 1, 0).getDate();
  const cells: (CalendarDay | null)[] = Array.from({ length: first }, () => null);
  for (let d = 1; d <= days; d++) {
    const iso = isoOf(year, month0, d);
    cells.push({ day: d, iso, disabled: iso > max });
  }
  while (cells.length % 7) cells.push(null);
  const weeks: (CalendarDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Month shown first: the selected day's month. */
export function monthOfIso(iso: IsoDate): { year: number; month0: number } {
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  if (!m) {
    const now = new Date();
    return { year: now.getFullYear(), month0: now.getMonth() };
  }
  return { year: Number(m[1]), month0: Number(m[2]) - 1 };
}

export function shiftMonth(v: { year: number; month0: number }, by: number): { year: number; month0: number } {
  const total = v.year * 12 + v.month0 + by;
  return { year: Math.floor(total / 12), month0: ((total % 12) + 12) % 12 };
}

/** "Next month" is off once the month shown holds `max` (nothing later can be picked). */
export const canGoNext = (v: { year: number; month0: number }, max: IsoDate) => isoOf(v.year, v.month0, 1).slice(0, 7) < max.slice(0, 7);

export const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
