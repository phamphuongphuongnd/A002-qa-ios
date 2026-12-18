/**
 * 3D screens render with real rows and the mockup texts: S-11 (empty, grouped grid, filters, 200 % text), S-13 (every
 * row), S-19 (button off until DELETE). Database hooks and native file / photo modules are replaced.
 */
import 'react-native-gesture-handler/jestSetup';

import { act, type ReactElement } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { DEFAULT_SETTINGS } from '@/db/repos/settings';
import type { ResultRow } from '@/db/types';
import { ThemeProvider } from '@/theme';

import { galleryRows, MyHennaView } from '../results/MyHennaScreen';
import { filterResults, peopleOf } from '@/domain/results';
import { AboutScreen } from '../settings/AboutScreen';
import { DeleteAllScreen } from '../settings/DeleteAllScreen';
import { SettingsScreen } from '../settings/SettingsScreen';

const mockRouter = { push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn(), canDismiss: () => false, dismissAll: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePreventRemove: jest.fn(),
  useFocusEffect: (f: () => void) => jest.requireActual('react').useEffect(f, []),
  router: { back: jest.fn(), push: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));
const mockWin = { width: 360, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWin.width, height: 800, scale: 2, fontScale: mockWin.fontScale }),
}));
jest.mock('@shopify/flash-list', () => {
  const { FlatList } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return { FlashList: (p: object) => createElement(FlatList, { ...p, initialNumToRender: 100 }) };
});
const mockSettings = { lastBackupAt: '2026-12-03T09:00:00.000+07:00' };
const mockChange = jest.fn();
jest.mock('@/services/app', () => ({
  appDeps: {},
  useResults: () => [],
  useSettings: () => ({ ...jest.requireActual('@/db/repos/settings').DEFAULT_SETTINGS, ...mockSettings }),
  useForSuggestions: () => ['Me'],
  useUserDesigns: () => [],
}));
jest.mock('@/services/appSettings', () => ({ changeSettings: (...a: unknown[]) => mockChange(...a), showTipsAgain: jest.fn() }));
const mockDeleteAll = jest.fn();
jest.mock('@/services/housekeeping', () => ({
  ...jest.requireActual('@/services/housekeeping'),
  storageUse: () => ({ total: 184_000_000 }),
  deleteAllData: (...a: unknown[]) => mockDeleteAll(...a),
}));
jest.mock('@/features/settings/storageNative', () => ({ usedBytes: () => 184_000_000 }));
jest.mock('@/services/native/expoFiles', () => ({ expoFileStore: { uri: (p: string) => `file:///doc/${p}`, exists: () => true } }));
jest.mock('@/features/results/photosNative', () => ({ saveToPhotos: jest.fn(), openAppSettings: jest.fn(), requestPhotosAccess: jest.fn() }));
jest.mock('@/db', () => ({ markTablesChanged: jest.fn() }));
jest.mock('expo-application', () => ({ nativeApplicationVersion: '1.0.0', nativeBuildVersion: '1' }));

async function render(el: ReactElement, scheme: 'light' | 'dark' = 'light') {
  const root = createRoot();
  await act(async () => {
    root.render(<ThemeProvider mode={scheme}>{el}</ThemeProvider>);
  });
  return root;
}
function texts(node: TestInstance): string[] {
  const out: string[] = [];
  const walk = (n: TestInstance | string) => (typeof n === 'string' ? out.push(n) : n.children.forEach(walk));
  walk(node);
  return out;
}
const byTestId = (node: TestInstance, id: string) => node.queryAll((n) => n.props.testID === id);
const pressable = (node: TestInstance, id: string) => byTestId(node, id).find((n) => typeof n.props.onClick === 'function')!;
const press = (n: TestInstance) => act(() => n.props.onClick());

let nextId = 1;
const row = (date: string, p: Partial<ResultRow> = {}): ResultRow => {
  const id = nextId++;
  return {
    id,
    kind: 'photo',
    filePath: `results/r-${id}.jpg`,
    thumbPath: `results/r-${id}.thumb.jpg`,
    durationMs: null,
    designRef: 'catalog:palm-lotus-01',
    person: 'Me',
    occasion: 'wedding',
    drawnOn: 'hand',
    date,
    note: '',
    savedToPhotos: false,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...p,
  };
};

afterEach(() => {
  mockWin.fontScale = 1;
  jest.clearAllMocks();
});

describe('S-11 My henna', () => {
  it('empty: gallery invitation → Library', async () => {
    const root = await render(<MyHennaView results={[]} />);
    expect(texts(root.container)).toEqual(expect.arrayContaining(['My henna', 'Your henna gallery', 'Snap a photo when you finish tracing — it’ll appear here.', 'Start tracing']));
    const btn = root.container.queryAll((n) => n.props.accessibilityLabel === 'Start tracing' && typeof n.props.onClick === 'function')[0]!;
    await press(btn);
    expect(mockRouter.navigate).toHaveBeenCalledWith('/');
  });

  it.each(['light', 'dark'] as const)('grid by month, newest first, video badge, chips filter (%s)', async (scheme) => {
    const list = [
      row('2026-12-06'),
      row('2026-12-02', { kind: 'video', durationMs: 21_000, occasion: 'eid', person: 'Aisha', filePath: 'results/v.mp4', thumbPath: 'results/v.thumb.jpg' }),
      row('2026-11-20', { occasion: 'diwali', person: 'Priya' }),
    ];
    const root = await render(<MyHennaView results={list} />, scheme);
    let all = texts(root.container);
    expect(all).toEqual(expect.arrayContaining(['3 results', 'December 2026', 'November 2026', '0:21', 'For: Anyone']));
    expect(all.indexOf('December 2026')).toBeLessThan(all.indexOf('November 2026'));

    await press(pressable(root.container, 'occ-eid'));
    all = texts(root.container);
    expect(all).not.toContain('November 2026');
    expect(byTestId(root.container, `cell-${list[1]!.id}`).length).toBeGreaterThan(0);
    expect(byTestId(root.container, `cell-${list[0]!.id}`).length).toBe(0);

    await press(pressable(root.container, `cell-${list[1]!.id}`));
    expect(mockRouter.push).toHaveBeenCalledWith(`/result/${list[1]!.id}`);
  });

  it('200 % text keeps everything', async () => {
    mockWin.fontScale = 2;
    const root = await render(<MyHennaView results={[row('2026-12-06')]} />);
    expect(texts(root.container)).toEqual(expect.arrayContaining(['My henna', '1 result', 'For: Anyone']));
  });
});

describe('S-11 perf (PLAN 9/12: each lane measures its part)', () => {
  it('filters + groups 500 results well under a frame', () => {
    const people = ['Me', 'Aisha', 'Priya', 'Sara', 'Noor'];
    const occ = ['wedding', 'eid', 'diwali', 'everyday'] as const;
    const many = Array.from({ length: 500 }, (_, i) =>
      row(`20${25 + Math.floor(i / 250)}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, { person: people[i % 5]!, occasion: occ[i % 4]! }),
    );
    const run = (f: { occasion: (typeof occ)[number] | null; person: string | null }) => galleryRows(filterResults(many, f)).length + peopleOf(many).length;
    run({ occasion: null, person: null }); // warm up
    const times: number[] = [];
    for (const f of [{ occasion: null, person: null }, { occasion: 'eid', person: null }, { occasion: null, person: 'aisha' }, { occasion: 'wedding', person: 'Me' }] as const) {
      const t0 = performance.now();
      for (let k = 0; k < 10; k++) run(f);
      times.push((performance.now() - t0) / 10);
    }
    const worst = Math.max(...times);
    console.log(`[perf] S-11 500 results: filter+group+people ${times.map((x) => x.toFixed(2)).join(' / ')} ms (worst ${worst.toFixed(2)})`);
    expect(galleryRows(many).filter((r) => r.type === 'month')).toHaveLength(24);
    expect(worst).toBeLessThan(16);
  });
});

describe('S-13 Settings', () => {
  it.each(['light', 'dark'] as const)('every row of the mockup (%s)', async (scheme) => {
    const root = await render(<SettingsScreen />, scheme);
    const all = texts(root.container);
    for (const s of [
      'Settings',
      'Tracing',
      'Default mode',
      'Hand',
      'Drawing hand',
      'Right',
      'Default line colour',
      'Auto by mode',
      'Keep screen on while tracing',
      'Show tips again',
      'Photos & timelapse',
      'Include design in photos',
      'Include design in timelapse',
      'Timelapse speed',
      'Every 1 s',
      'Auto-save to Photos',
      'Shutter sound',
      'Your data',
      'Backup & restore',
      'Last backup: 3 Dec 2026',
      'Delete all data',
      'Using 184 MB',
      'Help',
      'How to trace',
      'Henna safety tips',
      'Design credits & licences',
      'Privacy & about',
      'Henna Trace 1.0.0 (1)',
    ])
      expect(all).toContain(s);
  });

  it('a switch writes the setting; a row opens its screen', async () => {
    const root = await render(<SettingsScreen />);
    await press(pressable(root.container, 'row-keep-on'));
    expect(mockChange).toHaveBeenCalledWith({}, { keepScreenOn: false });
    await press(pressable(root.container, 'row-backup'));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/backup');
  });
});

describe('S-19 Delete all data', () => {
  it('the red button works only after DELETE', async () => {
    const root = await render(<DeleteAllScreen />);
    expect(texts(root.container)).toEqual(expect.arrayContaining(['This deletes everything in Henna Trace', 'Copies already saved to Photos are not deleted.', 'Delete everything']));
    const input = () => root.container.queryAll((n) => n.type === 'TextInput')[0]!;
    await act(() => input().props.onChangeText('delete'));
    expect(pressable(root.container, 'delete-everything').props.accessibilityState.disabled).toBe(true);
    await press(pressable(root.container, 'delete-everything'));
    expect(mockDeleteAll).not.toHaveBeenCalled();
    await act(() => input().props.onChangeText('DELETE'));
    await press(pressable(root.container, 'delete-everything'));
    expect(mockDeleteAll).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledWith('/onboarding');
  });
});

describe('S-18 Privacy & about', () => {
  it('shows the app, version and promises — no contact row (Phương 9/12)', async () => {
    const root = await render(<AboutScreen />);
    const all = texts(root.container);
    expect(all).toEqual(expect.arrayContaining(['Privacy & about', 'Henna Trace', 'Version 1.0.0 (1)', 'No account', 'No ads', 'No internet']));
    expect(all.join(' ')).not.toMatch(/Contact|M&A Global|@/);
  });
});

void DEFAULT_SETTINGS;
