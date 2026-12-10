/** English labels of catalog values and the card meta line (product.md §5 S-02 "Palm · Easy · ~10 min"). */
import type { Difficulty, Occasion, PatternMeta, Placement, Style } from '@/catalog/types';
import type { ComingUp } from '@/domain/occasions';
import type { SortKey } from '@/domain/catalogQuery';
import { t } from '@/i18n';

export const placementLabel = (p: Placement) => t(`library:labels.placement.${p}`);
export const difficultyLabel = (d: Difficulty) => t(`library:labels.difficulty.${d}`);
export const styleLabel = (s: Style) => t(`library:labels.style.${s}`);
export const occasionLabel = (o: Occasion) => t(`library:labels.occasion.${o}`);
/** Label of a lit filter chip (S-02 filtered row). */
export function chipLabel(c: { group: 'placements' | 'difficulties' | 'styles' | 'occasions'; value: string }): string {
  if (c.group === 'placements') return placementLabel(c.value as Placement);
  if (c.group === 'difficulties') return difficultyLabel(c.value as Difficulty);
  if (c.group === 'styles') return styleLabel(c.value as Style);
  return occasionLabel(c.value as Occasion);
}
export const sortLabel = (s: SortKey) => t(`library:sort.${s}`);
export const minutesLabel = (m: number) => t('library:labels.minutes', { count: m });
export const stepsLabel = (n: number) => t('library:labels.steps', { count: n });

/** "Palm · Easy · ~10 min" — cached per design (the grid asks for it on every render). */
const metaCache = new WeakMap<PatternMeta, string>();
export function metaLine(p: PatternMeta): string {
  let s = metaCache.get(p);
  if (s === undefined) {
    s = t('library:labels.meta', { placement: placementLabel(p.placement), difficulty: difficultyLabel(p.difficulty), minutes: minutesLabel(p.estMinutes) });
    metaCache.set(p, s);
  }
  return s;
}

/** S-04 "Arabic · Wedding, Eid" (no occasion → only the styles). */
export function styleOccasionLine(p: PatternMeta): string {
  const styles = p.styles.map(styleLabel).join(', ');
  const occ = p.occasions.map(occasionLabel).join(', ');
  return occ ? `${styles} · ${occ}` : styles;
}

/** Occasion card texts (product.md §3.3; mockup: overline + title split, "See N designs"). */
export function comingUpTexts(c: ComingUp): { overline: string; title: string } {
  if (c.kind === 'wedding_season') return { overline: t('library:s02.inSeason'), title: t('library:s02.weddingSeason') };
  if (c.kind === 'wedding') return { overline: t('library:s02.collection'), title: occasionLabel('wedding') };
  const event = t(`library:labels.event.${c.event}`);
  return {
    overline: t('library:s02.comingUp'),
    title: c.inDays === 0 ? t('library:s02.eventToday', { event }) : t('library:s02.eventIn', { event, count: c.inDays }),
  };
}

/** Mockup S-02a variant: the card turns turmeric when the occasion is 3 days away or less. */
export const isUrgent = (c: ComingUp) => c.kind === 'dated' && c.inDays <= 3;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "6 Dec 2026" in the phone's local time (S-04b "Imported …", S-10 My designs cards). Bad input → ''. */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
