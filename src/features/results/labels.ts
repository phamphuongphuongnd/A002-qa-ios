/**
 * Display text for results (S-11 / S-12 / Edit form): occasion and "Drawn on" labels, month headers ("December 2026"),
 * dates ("6 Dec 2026"). Pure — English month names are fixed here so the app does not depend on the phone's Intl data
 * (Hermes on Android ships a small Intl; product is English-only in 1.0).
 */
import { t } from '@/i18n';
import type { DrawnOn, ResultOccasion } from '@/domain/types';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const occasionLabel = (o: ResultOccasion) => t(`results:occasion.${o}`);
export const drawnOnLabel = (d: DrawnOn) => t(`results:drawnOn.${d}`);

/** `2026-12` → "December 2026". */
export function monthLabel(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return month;
  const i = Number(m[2]) - 1;
  return MONTHS[i] ? `${MONTHS[i]} ${m[1]}` : month;
}

/** `2026-12-06` → "6 Dec 2026" (mockup S-12, S-14 "Last backup: 3 Dec 2026"). Anything else comes back as is. */
export function dayLabel(day: string | null | undefined): string {
  if (!day) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m) return day;
  const i = Number(m[2]) - 1;
  return MONTHS[i] ? `${Number(m[3])} ${MONTHS[i]!.slice(0, 3)} ${m[1]}` : day;
}

/** Calendar header "December 2026" for a year + 0-based month. */
export const calendarTitle = (year: number, month0: number) => `${MONTHS[month0]} ${year}`;
