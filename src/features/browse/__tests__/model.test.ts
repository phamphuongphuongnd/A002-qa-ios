/**
 * Browse selectors + labels (product.md §3.2, §3.3, §5 S-02 / S-02a / S-04 / S-10, §8 numbers).
 */
import { notFoundTarget } from '../notFound';
import { parse } from 'react-native-svg';

import { CATALOG } from '@/catalog';
import { EMPTY_FILTER, type LibraryFilter } from '@/domain/catalogQuery';

import { chipLabel, comingUpTexts, formatDay, isUrgent, metaLine, styleOccasionLine } from '../labels';
import { activeChips, collectionItems, favoriteItems, libraryModel, OCCASION_ART, occasionCard, onboardingBack, parseDetailId } from '../model';
import { leafRingArt, onboardingPhoneArt } from '../illustrations';

const f = (p: Partial<LibraryFilter>): LibraryFilter => ({ ...EMPTY_FILTER, ...p });

describe('libraryModel (S-02)', () => {
  it('shows all 48 with the top blocks when nothing is narrowed', () => {
    const m = libraryModel(CATALOG, EMPTY_FILTER, 'featured', '');
    expect(m.items).toHaveLength(48);
    expect(m.total).toBe(48);
    expect(m.narrowed).toBe(false);
    expect(m.badge).toBe(0);
    expect(m.quick).toBe('all');
    expect(m.activeChips).toEqual([]);
  });

  it('palm + wrist, easy = 8 (§8), narrowed, badge 3, lit chips in group order', () => {
    const m = libraryModel(CATALOG, f({ placements: ['palm', 'wrist'], difficulties: ['easy'] }), 'featured', '');
    expect(m.items).toHaveLength(8);
    expect(m.narrowed).toBe(true);
    expect(m.badge).toBe(3);
    expect(m.quick).toBeNull();
    expect(m.activeChips.map((c) => c.value)).toEqual(['palm', 'wrist', 'easy']);
  });

  it('one quick placement keeps the placement row (no lit-chip row)', () => {
    expect(activeChips(f({ placements: ['foot'] }))).toEqual([]);
    expect(libraryModel(CATALOG, f({ placements: ['foot'] }), 'featured', '').quick).toBe('foot');
    expect(activeChips(f({ placements: ['foot'], styles: ['arabic'] }))).toHaveLength(2);
  });

  it('search "lot" ⊇ every lotus-tagged design; blank search is not narrowing', () => {
    const m = libraryModel(CATALOG, EMPTY_FILTER, 'featured', 'lot');
    for (const p of CATALOG.filter((x) => x.tags.includes('lotus'))) expect(m.items).toContain(p);
    expect(libraryModel(CATALOG, EMPTY_FILTER, 'featured', '   ').narrowed).toBe(false);
    expect(libraryModel(CATALOG, EMPTY_FILTER, 'featured', 'peacock gold zzz').items).toEqual([]);
  });

  it('sort Quickest is by minutes', () => {
    const m = libraryModel(CATALOG, EMPTY_FILTER, 'quickest', '');
    const mins = m.items.map((p) => p.estMinutes);
    expect(mins).toEqual([...mins].sort((a, b) => a - b));
  });
});

describe('collections / occasion card (S-02a, §3.3)', () => {
  it('each collection has ≥ 8 designs, all of that occasion', () => {
    for (const o of ['wedding', 'eid', 'diwali', 'karva_chauth'] as const) {
      const items = collectionItems(CATALOG, o, 'featured');
      expect(items.length).toBeGreaterThanOrEqual(8);
      expect(items.every((p) => p.occasions.includes(o))).toBe(true);
    }
  });

  it('card texts at the §8 fixed clocks', () => {
    const a = occasionCard(CATALOG, '2026-12-08');
    expect(comingUpTexts(a.coming)).toEqual({ overline: 'Now in season', title: 'Wedding season is here' });
    expect(a.count).toBe(collectionItems(CATALOG, 'wedding', 'featured').length);
    const b = occasionCard(CATALOG, '2027-10-17');
    expect(comingUpTexts(b.coming)).toEqual({ overline: 'Coming up', title: 'Karva Chauth · in 1 day' });
    expect(isUrgent(b.coming)).toBe(true);
    const c = occasionCard(CATALOG, '2027-10-20');
    expect(comingUpTexts(c.coming).title).toBe('Diwali · in 9 days');
    expect(isUrgent(c.coming)).toBe(false);
    expect(comingUpTexts(occasionCard(CATALOG, '2027-07-01').coming)).toEqual({ overline: 'Collection', title: 'Wedding' });
  });

  it('every occasion art is a catalog design', () => {
    for (const id of Object.values(OCCASION_ART)) expect(CATALOG.some((p) => p.id === id)).toBe(true);
  });
});

describe('favorites (S-10)', () => {
  it('keeps newest-first order and hides ids the catalog no longer has', () => {
    expect(favoriteItems(CATALOG, ['wrist-peacock-01', 'gone-99', 'palm-lotus-01']).map((p) => p.id)).toEqual(['wrist-peacock-01', 'palm-lotus-01']);
  });
});

describe('detail route id (S-04 / S-04b)', () => {
  it.each([
    ['palm-lotus-01', { kind: 'catalog', id: 'palm-lotus-01' }],
    ['user:12', { kind: 'user', id: 12 }],
    [['user:3'], { kind: 'user', id: 3 }],
    ['user:0', null],
    ['user:-1', null],
    ['user:1e3', null],
    ['user:', null],
    ['../etc', null],
    ['', null],
    [undefined, null],
  ])('%p → %p', (raw, out) => {
    expect(parseDetailId(raw as string)).toEqual(out);
  });
});

describe('labels', () => {
  const lotus = CATALOG.find((p) => p.id === 'palm-lotus-01')!;
  it('card meta + style · occasion line', () => {
    expect(metaLine(lotus)).toBe('Palm · Easy · ~10 min');
    expect(metaLine(CATALOG.find((p) => p.placement === 'back_of_hand')!)).toMatch(/^Back of hand · /);
    expect(styleOccasionLine(lotus)).toBe('Indian · Wedding, Diwali');
    expect(styleOccasionLine({ ...lotus, occasions: [] })).toBe('Indian');
  });
  it('chip labels and dates', () => {
    expect(chipLabel({ group: 'occasions', value: 'karva_chauth' })).toBe('Karva Chauth');
    expect(chipLabel({ group: 'difficulties', value: 'hard' })).toBe('Hard');
    expect(formatDay('2026-12-06T10:00:00')).toBe('6 Dec 2026');
    expect(formatDay('not a date')).toBe('');
  });
});

describe('illustrations', () => {
  it('parse as SVG', () => {
    expect(parse(onboardingPhoneArt('#7A3B12', '#FFFFFF'))).not.toBeNull();
    expect(parse(leafRingArt('#5E6B3A'))).not.toBeNull();
  });
});

describe('notFoundTarget (unknown deep links)', () => {
  it('maps known names to their tab and everything else to Library', () => {
    expect(notFoundTarget('/library', true)).toBe('/');
    expect(notFoundTarget('/Library/', true)).toBe('/');
    expect(notFoundTarget('/my-designs', true)).toBe('/favorites?segment=designs');
    expect(notFoundTarget('/myhenna', true)).toBe('/my-henna');
    expect(notFoundTarget('/nope/deeper?x=1', true)).toBe('/');
    expect(notFoundTarget('', true)).toBe('/');
    expect(notFoundTarget('/library', false)).toBe('/onboarding');
    expect(notFoundTarget('/my-designs', false)).toBe('/onboarding');
  });
});

describe('onboardingBack (Android Back on S-01)', () => {
  it('pages back, then closes the app on the first open; a replay returns to S-15', () => {
    expect(onboardingBack(2, true)).toBe('previous');
    expect(onboardingBack(1, true)).toBe('previous');
    expect(onboardingBack(0, true)).toBe('exit');
    expect(onboardingBack(1, false)).toBe('previous');
    expect(onboardingBack(0, false)).toBe('stack');
  });
});
