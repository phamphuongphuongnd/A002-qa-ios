/**
 * Budgets for the work a Library keystroke / chip tap does (PLAN "Hiệu năng & ổn định": every action < 1 s on the
 * A13). Jest runs dev React on a desktop CPU, so the budgets are loose ceilings that catch an accidental O(n²) or a
 * re-parse — the A13 release build is measured at the end of Step 3.
 */
import { CATALOG } from '@/catalog';
import { EMPTY_FILTER } from '@/domain/catalogQuery';

import { patternAst } from '../art';
import { metaLine } from '../labels';
import { favoriteItems, libraryModel } from '../model';

const time = (n: number, fn: (i: number) => void) => {
  const t0 = performance.now();
  for (let i = 0; i < n; i++) fn(i);
  return (performance.now() - t0) / n;
};

describe('browse performance budgets', () => {
  it('search + filter + sort of the 48 designs: < 2 ms per keystroke', () => {
    const words = ['l', 'lo', 'lot', 'lotu', 'lotus', 'p', 'pa', 'pai', 'peacock gold', ''];
    const per = time(500, (i) =>
      libraryModel(CATALOG, i % 2 ? EMPTY_FILTER : { ...EMPTY_FILTER, placements: ['palm', 'wrist'], difficulties: ['easy'] }, i % 3 ? 'featured' : 'quickest', words[i % words.length]!),
    );
    expect(per).toBeLessThan(2);
  });

  it('favorites of 500 ids (many unknown): < 2 ms', () => {
    const ids = Array.from({ length: 500 }, (_, i) => (i % 5 ? `gone-${i}` : CATALOG[i % 48]!.id));
    expect(time(200, () => favoriteItems(CATALOG, ids))).toBeLessThan(2);
  });

  it('card art is parsed once per design + colour (cache), meta lines cached', () => {
    const first = time(1, () => CATALOG.forEach((p) => patternAst(p.id, '#7A3B12')));
    const again = time(20, () => CATALOG.forEach((p) => patternAst(p.id, '#7A3B12')));
    expect(patternAst('palm-bridal-01', '#7A3B12')).toBe(patternAst('palm-bridal-01', '#7A3B12'));
    expect(again).toBeLessThan(Math.max(1, first / 10));
    expect(metaLine(CATALOG[0]!)).toBe(metaLine(CATALOG[0]!));
  });
});
