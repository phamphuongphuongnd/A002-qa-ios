import { act } from 'react';
import { Appearance, Text } from 'react-native';
import { createRoot } from 'test-renderer';

import { THEMES, ThemeProvider, resolveScheme, useTheme, withAlpha } from '../ThemeProvider';
import { forceBars, resetForcedBars, useForcedBars } from '../systemBars';
import { firstContentShown, hideSplash, keepSplash, resetSplash } from '../splash';
import { atLeastScale, gridColumns, segmentedLayout, valueRowStacked } from '../textScale';

const mockSplash = { prevent: 0, hide: 0 };
const mockSplashOptions: unknown[] = [];
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: () => (mockSplash.prevent++, Promise.resolve()),
  hideAsync: () => (mockSplash.hide++, Promise.resolve()),
  setOptions: (o: unknown) => void mockSplashOptions.push(o),
}));
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn() }));

function Probe() {
  const t = useTheme();
  return <Text>{`${t.scheme} ${t.colors.paper}`}</Text>;
}
const shown = (root: ReturnType<typeof createRoot>) => root.container.queryAll((n) => n.type === 'Text')[0]!.children.join('');

describe('theme', () => {
  it('follows the phone; mode forces a subtree; fixed colours are the same in both themes', async () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    const root = createRoot();
    await act(async () => root.render(<ThemeProvider mode="dark"><Probe /></ThemeProvider>));
    expect(shown(root)).toBe('dark #17110D');
    expect(THEMES.light.fixed).toBe(THEMES.dark.fixed);
  });

  it('outside a provider: the phone scheme at render time', () => {
    jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
    const root = createRoot();
    act(() => root.render(<Probe />));
    expect(shown(root)).toBe('dark #17110D');
  });

  it('withAlpha', () => {
    expect(withAlpha('#9A4A1C', 0.5)).toBe('rgba(154,74,28,0.5)');
    expect(withAlpha('rgba(0,0,0,1)', 0.5)).toBe('rgba(0,0,0,1)');
  });
});

describe('text scale (product.md §5.0: 200 %)', () => {
  it('grids go to one column from 160 %, with Android float tolerance', () => {
    expect(gridColumns(1)).toBe(2);
    expect(gridColumns(1.5)).toBe(2);
    expect(gridColumns(1.5999999)).toBe(1);
    expect(gridColumns(2, 3)).toBe(1);
    expect(atLeastScale(1.2999999, 1.3)).toBe(true);
    expect(valueRowStacked(1.5)).toBe(true);
  });

  it('segmented: row, scroll on a narrow phone, stack at 200 %', () => {
    expect(segmentedLayout(360, 1, 2)).toBe('row');
    expect(segmentedLayout(320, 1.3, 3)).toBe('scroll');
    expect(segmentedLayout(412, 2, 2)).toBe('stack');
    expect(segmentedLayout(320, 2, 1)).toBe('row');
  });
});

describe('forced system bars (Trace dark, Lightbox light)', () => {
  afterEach(resetForcedBars);

  it('newest request wins, removing it restores the previous one', () => {
    const seen: (string | null)[] = [];
    function Probe2() {
      seen.push(useForcedBars());
      return null;
    }
    const root = createRoot();
    act(() => root.render(<Probe2 />));
    let offTrace = () => {};
    let offLight = () => {};
    act(() => {
      offTrace = forceBars('dark');
    });
    act(() => {
      offLight = forceBars('light');
    });
    act(() => offLight());
    act(() => offTrace());
    expect(seen.filter((v, i) => i === 0 || v !== seen[i - 1])).toEqual([null, 'dark', 'light', 'dark', null]);
  });
});

describe('splash', () => {
  it('keep / hide run once each', () => {
    resetSplash();
    keepSplash();
    keepSplash();
    hideSplash();
    hideSplash();
    expect(mockSplash).toEqual({ prevent: 1, hide: 1 });
    expect(mockSplashOptions).toEqual([{ duration: 200, fade: true }]);
  });

  it('first content hides the splash at once (no frame wait), once', () => {
    resetSplash();
    const before = mockSplash.hide;
    firstContentShown();
    expect(mockSplash.hide).toBe(before + 1);
    firstContentShown();
    hideSplash();
    expect(mockSplash.hide).toBe(before + 1);
  });
});
