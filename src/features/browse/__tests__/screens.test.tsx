/**
 * Browse screens render with real catalog / domain / i18n and faked live hooks: the texts of the mockup, the
 * product.md business rules a screen owns (S-03 count, S-04 no "⋯", S-04b "⋯", empty states), 2 themes, 200 % text.
 * Renderer: test-renderer (as src/ui/__tests__/render.test.tsx). Devices: qa/shots (emulator) + iOS CI.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { EMPTY_FILTER, type LibraryFilter } from '@/domain/catalogQuery';
import { ThemeProvider, type Scheme } from '@/theme';

const mockState = {
  filter: { placements: [], difficulties: [], styles: [], occasions: [] } as LibraryFilter,
  favorites: [] as string[],
  designs: [] as { id: number; name: string; filePath: string; createdAt: string }[],
  results: [] as { id: number; kind: 'photo' | 'video'; filePath: string; thumbPath: string | null; durationMs: number | null }[],
  onboarded: true,
  params: {} as Record<string, string>,
};
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn() };
const mockSaveFilter = jest.fn();

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockState.params,
  useFocusEffect: jest.fn(),
  usePreventRemove: jest.fn(),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
// FlashList ships ESM outside jest's transform list: a plain list with the same props (header, items, empty, footer).
jest.mock('@shopify/flash-list', () => {
  const { View } = jest.requireActual('react-native');
  const el = (x: unknown) => (typeof x === 'function' ? (x as () => unknown)() : x);
  return {
    FlashList: ({ data, renderItem, keyExtractor, ListHeaderComponent, ListEmptyComponent, ListFooterComponent, testID }: Record<string, any>) => (
      <View testID={testID}>
        {el(ListHeaderComponent)}
        {data.length ? data.map((item: unknown, index: number) => <View key={keyExtractor(item)}>{renderItem({ item, index })}</View>) : el(ListEmptyComponent)}
        {el(ListFooterComponent)}
      </View>
    ),
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));
jest.mock('@/services/app', () => ({
  appDeps: { files: { uri: (p: string) => `file:///docs/${p}` } },
  useSettings: () => ({ libraryFilter: mockState.filter, librarySort: 'featured', drawingHand: 'right' }),
  useFavoriteIds: () => mockState.favorites,
  useIsFavorite: (id: string) => mockState.favorites.includes(id),
  useUserDesigns: () => mockState.designs,
  useUserDesign: (id: number | null) => mockState.designs.find((d) => d.id === id) ?? null,
  useResultsForDesign: () => mockState.results,
}));
jest.mock('@/services/appSettings', () => ({
  saveLibraryFilter: (...a: unknown[]) => mockSaveFilter(...a),
  clearLibraryFilter: jest.fn(),
  changeSettings: jest.fn(),
  completeOnboarding: jest.fn(),
}));
jest.mock('@/services/designs', () => ({ toggleFavorite: jest.fn(() => true), renameDesign: jest.fn(), deleteDesign: jest.fn() }));
jest.mock('@/services/startupGate', () => ({ firstScreenSettled: jest.fn() }));
jest.mock('../useOnboarded', () => ({ useOnboarded: () => mockState.onboarded }));

const mockWin = { width: 360, height: 800, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWin.width, height: mockWin.height, scale: 2, fontScale: mockWin.fontScale }),
}));

/* eslint-disable import/first -- after the mocks */
import { FavoritesScreen } from '../FavoritesScreen';
import { FiltersScreen } from '../FiltersScreen';
import { HowToTraceScreen, SafetyScreen } from '../HelpScreens';
import { LibraryScreen } from '../LibraryScreen';
import { OnboardingScreen } from '../OnboardingScreen';
import { PatternRouteScreen } from '../PatternDetailScreen';
import { CollectionScreen } from '../CollectionScreen';
import { setQuery } from '../libraryStore';
import { push, resetPushGuard } from '../nav';
/* eslint-enable import/first */

async function render(el: ReactElement, scheme: Scheme = 'light') {
  const root = createRoot();
  await act(async () => {
    root.render(<ThemeProvider mode={scheme}>{el}</ThemeProvider>);
  });
  return root;
}
function texts(node: TestInstance): string[] {
  const out: string[] = [];
  const walk = (n: TestInstance | string) => {
    if (typeof n === 'string') return void out.push(n);
    if (n.type === 'Text') {
      const s = flat(n);
      if (s) out.push(s);
      return;
    }
    n.children.forEach(walk);
  };
  walk(node);
  return out;
}
const flat = (n: TestInstance | string): string => (typeof n === 'string' ? n : n.children.map(flat).join(''));
const labels = (node: TestInstance) => node.queryAll((n) => typeof n.props.accessibilityLabel === 'string').map((n) => n.props.accessibilityLabel as string);
const byTestId = (node: TestInstance, id: string) => node.queryAll((n) => n.props.testID === id && typeof n.props.onClick === 'function')[0]!;

beforeEach(() => {
  mockState.filter = { ...EMPTY_FILTER };
  mockState.favorites = [];
  mockState.designs = [];
  mockState.results = [];
  mockState.onboarded = true;
  mockState.params = {};
  mockWin.fontScale = 1;
  mockWin.width = 360;
  setQuery('');
  resetPushGuard();
  jest.clearAllMocks();
});

describe('S-01 Onboarding', () => {
  it('3 pages of the mockup, Skip, Next', async () => {
    const root = await render(<OnboardingScreen />);
    const all = texts(root.container).join('\n');
    for (const s of ['Trace henna like a pro', 'Set up in 10 seconds', 'Natural henna only', 'Skip', 'Next', 'More safety tips', 'We\'ll ask for the camera when you start tracing.'])
      expect(all).toContain(s);
  });
  it('first open: Skip marks onboarding done (the gate then opens the tabs)', async () => {
    mockState.onboarded = false;
    const { completeOnboarding } = jest.requireMock('@/services/appSettings');
    const root = await render(<OnboardingScreen />);
    await act(async () => byTestId(root.container, 'onb-skip').props.onClick());
    expect(completeOnboarding).toHaveBeenCalledTimes(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
  it('replay (already onboarded): Skip goes back', async () => {
    const root = await render(<OnboardingScreen />);
    await act(async () => byTestId(root.container, 'onb-skip').props.onClick());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe('S-02 Library', () => {
  it('top: title, search, Filters + placement chips, occasion card, own image, collections, count', async () => {
    const root = await render(<LibraryScreen />);
    const all = texts(root.container).join('\n');
    for (const s of ['Henna Trace', 'Filters', 'All', 'Palm', 'Back of hand', 'Finger', 'Wrist', 'Foot', 'Trace your own image', 'Collections', 'Wedding', 'Karva Chauth', 'All designs · 48', 'Featured'])
      expect(all).toContain(s);
  });
  it('narrowed by S-03 filters: lit chips, "8 designs", Clear all; no top blocks', async () => {
    mockState.filter = { ...EMPTY_FILTER, placements: ['palm', 'wrist'], difficulties: ['easy'] };
    const root = await render(<LibraryScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('8 designs');
    expect(all).toContain('Clear all');
    expect(all).not.toContain('Trace your own image');
    expect(labels(root.container)).toContain('Filters, 3');
  });
  it('no match: empty state with Clear all', async () => {
    setQuery('peacock gold zzz');
    const root = await render(<LibraryScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('No designs match');
    expect(all).toContain('Try fewer filters or a different word.');
  });
});

describe('S-02a Collection', () => {
  it('title, description, count', async () => {
    mockState.params = { occasion: 'diwali' };
    const root = await render(<CollectionScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('Diwali');
    expect(all).toMatch(/\d+ designs/);
  });
  it('unknown occasion → not found, no crash', async () => {
    mockState.params = { occasion: 'bridal' };
    const root = await render(<CollectionScreen />);
    expect(texts(root.container).join('\n')).toContain("This collection doesn't exist");
  });
});

describe('S-03 Filters', () => {
  it('4 groups; "Show N designs" counts filter + search live', async () => {
    mockState.filter = { ...EMPTY_FILTER, placements: ['palm', 'wrist'], difficulties: ['easy'] };
    const root = await render(<FiltersScreen />);
    const all = texts(root.container).join('\n');
    for (const s of ['Placement', 'Difficulty', 'Style', 'Occasion', 'Clear all', 'Show 8 designs']) expect(all).toContain(s);
  });
  it('a chip tap saves the filter at once (every close applies)', async () => {
    const root = await render(<FiltersScreen />);
    await act(async () => byTestId(root.container, 'f-foot').props.onClick());
    expect(mockSaveFilter).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ placements: ['foot'] }));
  });
  it('0 results still shows an enabled button', async () => {
    setQuery('zzzz');
    const root = await render(<FiltersScreen />);
    expect(texts(root.container).join('\n')).toContain('Show 0 designs');
    expect(byTestId(root.container, 'filters-show').props.disabled).toBeFalsy();
  });
});

describe('S-04 Pattern detail / S-04b My design', () => {
  it('catalog design: tags, 3 buttons, Drawing on, tips, credit; no "⋯"', async () => {
    mockState.params = { id: 'palm-lotus-01' };
    const root = await render(<PatternRouteScreen />);
    const all = texts(root.container).join('\n');
    for (const s of ['Lotus Palm Bloom', 'Palm', 'Easy', '~10 min', '3 steps', 'Indian · Wedding, Diwali', 'Trace on hand', 'Practice on paper', 'Lightbox (no camera)', 'Drawing on', 'Right hand', 'Tips for this design', 'Free for personal henna'])
      expect(all).toContain(s);
    expect(labels(root.container)).not.toContain('More options');
    expect(all).not.toContain('Your results');
  });
  it('buttons route to S-05 / S-06 with the design ref', async () => {
    mockState.params = { id: 'palm-lotus-01' };
    const root = await render(<PatternRouteScreen />);
    for (const id of ['trace-hand', 'trace-paper', 'lightbox']) {
      resetPushGuard();
      await act(async () => byTestId(root.container, id).props.onClick());
    }
    expect(mockRouter.push.mock.calls.map((c) => c[0])).toEqual([
      '/trace?design=catalog%3Apalm-lotus-01&mode=hand',
      '/trace?design=catalog%3Apalm-lotus-01&mode=paper',
      '/lightbox?design=catalog%3Apalm-lotus-01',
    ]);
  });
  it('"Your results (2)" when the design has results; a tap opens S-12', async () => {
    mockState.params = { id: 'palm-lotus-01' };
    mockState.results = [
      { id: 7, kind: 'photo', filePath: 'results/a.jpg', thumbPath: 'results/a.thumb.jpg', durationMs: null },
      { id: 8, kind: 'video', filePath: 'results/b.mp4', thumbPath: null, durationMs: 21000 },
    ];
    const root = await render(<PatternRouteScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('Your results (2)');
    expect(all).toContain('0:21');
    await act(async () => byTestId(root.container, 'result-8').props.onClick());
    expect(mockRouter.push).toHaveBeenCalledWith('/result/8');
  });
  it('unknown id → not found', async () => {
    mockState.params = { id: 'nope-01' };
    const root = await render(<PatternRouteScreen />);
    expect(texts(root.container).join('\n')).toContain("This design isn't available");
  });
  it('S-04b: name, import date, "⋯", no chips / tips / credit; traces user:<id>', async () => {
    mockState.params = { id: 'user:4' };
    mockState.designs = [{ id: 4, name: 'Nani’s jaal', filePath: 'designs/d-1.png', createdAt: '2026-11-28T09:00:00' }];
    const root = await render(<PatternRouteScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('Nani’s jaal');
    expect(all).toContain('Imported 28 Nov 2026');
    expect(all).not.toContain('Tips for this design');
    expect(all).not.toContain('Free for personal henna');
    expect(labels(root.container)).toContain('More options');
    await act(async () => byTestId(root.container, 'trace-hand').props.onClick());
    expect(mockRouter.push).toHaveBeenCalledWith('/trace?design=user%3A4&mode=hand');
  });
  it('S-04b of a deleted design → not found', async () => {
    mockState.params = { id: 'user:99' };
    const root = await render(<PatternRouteScreen />);
    expect(texts(root.container).join('\n')).toContain("This design isn't available");
  });
});

describe('S-10 Favorites', () => {
  it('empty favorites', async () => {
    const root = await render(<FavoritesScreen />);
    const all = texts(root.container).join('\n');
    for (const s of ['Favorites', 'My designs', 'No favorites yet', 'Tap ♡ on any design to keep it here.', 'Browse designs']) expect(all).toContain(s);
  });
  it('favorites grid shows the catalog cards', async () => {
    mockState.favorites = ['wrist-peacock-01', 'palm-lotus-01'];
    const root = await render(<FavoritesScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('Peacock Wrist Band');
    expect(all).toContain('Lotus Palm Bloom');
  });
  it('My designs (segment param): empty, then "+ Import image" + cards', async () => {
    mockState.params = { segment: 'designs' };
    let root = await render(<FavoritesScreen />);
    expect(texts(root.container).join('\n')).toContain('Trace any picture');
    mockState.designs = [{ id: 1, name: 'My design 1', filePath: 'designs/d-1.png', createdAt: '2026-11-02T09:00:00' }];
    root = await render(<FavoritesScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('Import image');
    expect(all).toContain('My design 1');
    expect(all).toContain('2 Nov 2026');
    expect(labels(root.container)).toContain('More options for My design 1');
  });
});

describe('S-15 / S-16', () => {
  it('How to trace: 6 cards + Replay onboarding', async () => {
    const root = await render(<HowToTraceScreen />);
    const all = texts(root.container).join('\n');
    for (const s of ['Prop your phone', 'Light it well', 'Line up the design', 'Lock the screen', 'Other hand?', 'Paper first, skin later', 'Replay onboarding']) expect(all).toContain(s);
  });
  it('Safety: 6 tips + not medical advice', async () => {
    const root = await render(<SafetyScreen />);
    const all = texts(root.container).join('\n');
    expect(all).toContain('This is general information, not medical advice.');
    expect(all).toMatch(/black henna/);
    expect(all).toContain('Children: ask an adult first.');
  });
});

describe('themes and large text', () => {
  it.each(['light', 'dark'] as const)('screens render in %s', async (scheme) => {
    mockState.params = { id: 'palm-bridal-01' };
    for (const el of [<LibraryScreen key="l" />, <PatternRouteScreen key="p" />, <OnboardingScreen key="o" />, <FiltersScreen key="f" />]) {
      const root = await render(el, scheme);
      expect(texts(root.container).length).toBeGreaterThan(3);
    }
  });
  it('200 % text on 320 dp: Drawing on value stacks under the title', async () => {
    mockWin.fontScale = 2;
    mockWin.width = 320;
    mockState.params = { id: 'palm-lotus-01' };
    const root = await render(<PatternRouteScreen />);
    const row = byTestId(root.container, 'drawing-hand');
    expect(texts(row).join('|')).toBe('Drawing on|Flips the design for your left hand|Right hand');
  });
});

describe('push guard', () => {
  it('a double tap opens one screen', () => {
    expect(push('/pattern/a', 1000)).toBe(true);
    expect(push('/pattern/a', 1300)).toBe(false);
    expect(push('/pattern/b', 1700)).toBe(true);
    expect(mockRouter.push.mock.calls.map((c) => c[0])).toEqual(['/pattern/a', '/pattern/b']);
  });
});

describe('iOS accessibility: buttons are never inside another button', () => {
  // A pressable card is ONE element for VoiceOver on iOS: a ♡ / ⋯ inside it can't be reached (3B iOS run 48214256114).
  const insideButton = (n: TestInstance) => {
    for (let p = n.parent; p; p = p.parent) if (p.props.accessibilityRole === 'button' && p.props.accessible !== false) return true;
    return false;
  };
  it('♡ on Library cards and ⋯ on My designs cards', async () => {
    mockState.favorites = ['palm-lotus-01'];
    let root = await render(<LibraryScreen />);
    const hearts = root.container.queryAll((n) => /^(Add to|Remove from) Favorites$/.test(String(n.props.accessibilityLabel)) && n.props.accessibilityRole === 'button');
    expect(hearts.length).toBeGreaterThan(40);
    expect(hearts.filter(insideButton)).toEqual([]);
    mockState.params = { segment: 'designs' };
    mockState.designs = [{ id: 1, name: 'My design 1', filePath: 'designs/d-1.png', createdAt: '2026-11-02T09:00:00' }];
    root = await render(<FavoritesScreen />);
    const more = root.container.queryAll((n) => n.props.accessibilityLabel === 'More options for My design 1' && n.props.accessibilityRole === 'button');
    expect(more).toHaveLength(1);
    expect(insideButton(more[0]!)).toBe(false);
  });
});
