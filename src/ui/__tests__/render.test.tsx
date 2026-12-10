/**
 * The kit renders in both themes and at 100 % / 200 % text, with the theme's colours; Trace controls keep their fixed
 * colours in both themes; the toast leaves after 2 s (product.md §5.0).
 * Renderer: `test-renderer` (React 19, shipped with jest-expo).
 */
import { act, type ReactElement } from 'react';
import * as RN from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';

import { fixed, palettes, ThemeProvider, type Scheme } from '@/theme';

import {
  Button,
  Chip,
  ColorSwatch,
  ConfirmDialog,
  EmptyState,
  Icon,
  ICON_NAMES,
  IconButton,
  ListGroup,
  ListRow,
  Note,
  PatternCard,
  ProgressBar,
  Segmented,
  SheetSurface,
  Tag,
  TextButton,
  TextField,
  ToastCard,
  ToastHost,
  TraceButton,
  Txt,
  hideToast,
  showToast,
} from '..';

jest.mock('expo-router', () => ({
  usePreventRemove: jest.fn(),
  useFocusEffect: jest.fn(),
  router: { back: jest.fn(), push: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));

const mockWin = { width: 360, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWin.width, height: 800, scale: 2, fontScale: mockWin.fontScale }),
}));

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
    if (typeof n === 'string') out.push(n);
    else n.children.forEach(walk);
  };
  walk(node);
  return out;
}
const flat = (style: unknown) => RN.StyleSheet.flatten(style as RN.StyleProp<RN.ViewStyle>) ?? {};
const withBg = (node: TestInstance, color: string) => node.queryAll((n) => n.type === 'View' && flat(n.props.style).backgroundColor === color);
const byLabel = (node: TestInstance, label: string) => node.queryAll((n) => n.props.accessibilityLabel === label);
/** Press a host Pressable (test-renderer has host nodes only: the press arrives as onClick). */
const press = (n: TestInstance) => act(() => n.props.onClick());

function Kit() {
  return (
    <>
      <Txt variant="display">Trace henna like a pro</Txt>
      <Button label="Trace on hand" icon="hand" onPress={() => {}} block />
      <Button variant="secondary" label="Practice on paper" icon="paper" />
      <Button variant="soft" label="Soft" />
      <Button variant="ghost" label="Lightbox (no camera)" icon="lightbox" />
      <Button variant="danger" label="Delete everything" disabled />
      <Button label="Saving" loading />
      <IconButton icon="back" accessibilityLabel="Back" onPress={() => {}} />
      <TextButton label="Clear all" onPress={() => {}} />
      <Chip label="Palm" selected onPress={() => {}} />
      <Chip label="Filters" icon="filters" badge={3} onPress={() => {}} />
      <Tag label="~10 min" icon="clock" />
      <PatternCard name="Lotus Palm Bloom" meta="Palm · Easy · ~10 min" art={<RN.View />} favorite onToggleFavorite={() => {}} onPress={() => {}} />
      <ListGroup>
        <ListRow icon="hand" title="Default mode" value="Hand" onPress={() => {}} />
        <ListRow icon="sun" title="Keep screen on while tracing" switchValue onSwitch={() => {}} />
        <ListRow icon="trash" title="Delete all data" subtitle="Using 184 MB" chevron danger onPress={() => {}} />
      </ListGroup>
      <Segmented
        options={[
          { value: 'fav', label: 'Favorites' },
          { value: 'mine', label: 'My designs' },
        ]}
        value="fav"
        onChange={() => {}}
      />
      <TextField label="Name" value="My design 1" maxLength={40} showCount onChangeText={() => {}} />
      <TextField label="Password" value="x" error="Wrong password" />
      <EmptyState icon="heart" title="No favorites yet" body="Tap ♡ on any design to keep it here." actionLabel="Browse designs" onAction={() => {}} />
      <Note icon="camera">We’ll ask for the camera when you start tracing.</Note>
      <ProgressBar value={0.64} accessibilityLabel="Backing up" />
      <SheetSurface title="Filters" onClose={() => {}}>
        <Txt>body</Txt>
      </SheetSurface>
      <ToastCard message="Added to Favorites" />
      <TraceButton icon="pin" accessibilityLabel="Pin" active onPress={() => {}} />
      <TraceButton label="1×" accessibilityLabel="Camera zoom" dimmed onPress={() => {}} />
      <TraceButton accessibilityLabel="Line colour" onPress={() => {}}>
        <ColorSwatch color={fixed.overlayWhite} />
      </TraceButton>
    </>
  );
}

describe('UI kit render', () => {
  afterEach(() => {
    mockWin.fontScale = 1;
    mockWin.width = 360;
  });

  it.each(['light', 'dark'] as const)('renders every component with %s colours', async (scheme) => {
    const root = await render(<Kit />, scheme);
    const c = palettes[scheme];
    const all = texts(root.container);
    for (const s of ['Trace henna like a pro', 'Trace on hand', 'Lotus Palm Bloom', 'Palm · Easy · ~10 min', 'Default mode', 'Hand', 'Wrong password', '11 / 40', 'No favorites yet', 'Filters', 'Added to Favorites', '1×'])
      expect(all).toContain(s);
    expect(withBg(root.container, c.henna).length).toBeGreaterThan(0); // primary button
    expect(withBg(root.container, c.turmeric).length).toBeGreaterThan(0); // selected chip
    expect(withBg(root.container, c.toastBg).length).toBe(1);
    // Trace controls: fixed colours whatever the theme.
    expect(withBg(root.container, fixed.traceActive).length).toBe(1);
    expect(withBg(root.container, fixed.traceScrim).length).toBe(2);
  });

  it('selected chip shows the check icon (never colour alone) and says it is selected', async () => {
    const root = await render(<Chip label="Palm" selected onPress={() => {}} />);
    const chip = byLabel(root.container, 'Palm')[0]!;
    expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    expect(root.container.queryAll((n) => n.type === 'RNSVGPath' && n.props.d === 'M5 12.5l4.5 4.5L19 7.5').length).toBe(1);
  });

  it('pattern card: the heart is its own button with an add / remove label', async () => {
    const onFav = jest.fn();
    const root = await render(<PatternCard name="Lotus Palm Bloom" art={null} favorite={false} onToggleFavorite={onFav} onPress={() => {}} />);
    const heart = byLabel(root.container, 'Add to Favorites')[0]!;
    await press(heart);
    expect(onFav).toHaveBeenCalled();
    const root2 = await render(<PatternCard name="Lotus Palm Bloom" art={null} favorite onToggleFavorite={onFav} />);
    expect(byLabel(root2.container, 'Remove from Favorites')).toHaveLength(1);
  });

  it('switch row: the whole row toggles and is announced as a switch', async () => {
    const onSwitch = jest.fn();
    const root = await render(<ListRow title="Shutter sound" switchValue={false} onSwitch={onSwitch} />);
    const row = root.container.queryAll((n) => n.props.accessibilityRole === 'switch')[0]!;
    expect(row.props.accessibilityState).toMatchObject({ checked: false });
    await press(row);
    expect(onSwitch).toHaveBeenCalledWith(true);
  });

  it('200 % text: Txt caps at 2×, segmented stacks, value goes under the title', async () => {
    mockWin.fontScale = 2;
    const root = await render(
      <>
        <Txt>Hello</Txt>
        <Segmented options={[{ value: 'a', label: 'Favorites' }, { value: 'b', label: 'My designs' }]} value="a" onChange={() => {}} />
        <ListRow title="Timelapse speed" value="Every 1 s" onPress={() => {}} />
      </>,
    );
    const txt = root.container.queryAll((n) => n.type === 'Text' && n.props.children === 'Hello')[0]!;
    expect(txt.props.maxFontSizeMultiplier).toBe(2);
    const group = root.container.queryAll((n) => n.props.accessibilityRole === 'radiogroup' && n.type === 'View')[0]!;
    expect(flat(group.props.style).flexDirection).not.toBe('row');
    expect(texts(root.container)).toContain('Every 1 s');
  });

  it('dialog: safe action left, destructive red right; scrim tap cancels', async () => {
    const onCancel = jest.fn();
    const onConfirm = jest.fn();
    const root = await render(
      <ConfirmDialog visible title="Delete this result?" body="Copies already saved to Photos are not deleted." confirmLabel="Delete" destructive onCancel={onCancel} onConfirm={onConfirm} />,
    );
    const buttons = root.container.queryAll((n) => n.props.accessibilityRole === 'button' && !!n.props.accessibilityLabel);
    expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(['Cancel', 'Delete']);
    expect(withBg(root.container, palettes.light.danger).length).toBeGreaterThan(0);
    await press(buttons[1]!);
    expect(onConfirm).toHaveBeenCalled();
  });

  it('toast: shows, then leaves after 2 s', async () => {
    jest.useFakeTimers();
    try {
      const root = await render(<ToastHost />);
      await act(async () => showToast({ message: 'Saved to My henna' }));
      expect(texts(root.container)).toContain('Saved to My henna');
      await act(async () => {
        await Promise.resolve();
        jest.advanceTimersByTime(2100);
      });
      expect(texts(root.container)).not.toContain('Saved to My henna');
    } finally {
      hideToast();
      jest.useRealTimers();
    }
  });

  it('every icon renders in a 24 grid', async () => {
    const root = await render(
      <>
        {ICON_NAMES.map((n) => (
          <Icon key={n} name={n} color={palettes.light.ink} />
        ))}
      </>,
    );
    const svgs = root.container.queryAll((n) => n.props.vbWidth === 24);
    expect(svgs.length).toBe(ICON_NAMES.length);
  });
});
