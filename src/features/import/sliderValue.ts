import { DETAIL_MAX, DETAIL_MIN } from '@/domain/userDesigns';

/** S-07 Detail slider: finger x on a track `width` wide → 1…10. */
export function sliderValue(x: number, width: number): number {
  if (!(width > 0)) return DETAIL_MIN;
  const f = Math.min(1, Math.max(0, x / width));
  return Math.round(DETAIL_MIN + f * (DETAIL_MAX - DETAIL_MIN));
}
