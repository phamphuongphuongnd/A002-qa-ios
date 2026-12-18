/**
 * S-05 Trace / S-06 Lightbox when the design cannot be drawn (3A, 10/12): `useTraceDesign` says "failed" (a My design
 * image deleted / damaged / not decodable) → the "Couldn't open this design" panel + Go back, never a bare camera or a
 * blank white page; "missing" keeps "This design isn't available". The screens render with their hooks stubbed.
 */
import { act } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { ThemeProvider } from '@/theme';

import { LightboxScreen } from '../LightboxScreen';
import { TraceScreen } from '../TraceScreen';

const mockDesign: { current: unknown } = { current: null };
const mockBack = jest.fn();

jest.mock('../useTraceDesign', () => ({ useTraceDesign: () => mockDesign.current, designSource: () => null }));
jest.mock('../useRememberedOverlay', () => ({
  useRememberedOverlay: () => ({
    transform: { get: () => ({ x: 0, y: 0, scale: 1, rotation: 0, flipH: false }), set: () => {} },
    look: { opacity: 75, lineColor: 'black', showGrid: false, stepIndex: 0, showAll: false, strokeWidth: 'normal' },
    flipH: false,
    setLook: () => {},
    setTransform: () => {},
    save: () => {},
  }),
}));
jest.mock('../cleanup', () => ({ cleanupOnTraceOpen: () => {} }));
jest.mock('expo-router', () => ({
  router: { back: () => mockBack(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: () => ({ design: 'user:7', mode: 'hand' }),
  useNavigation: () => ({ setOptions: () => {}, dispatch: () => {} }),
  useIsFocused: () => true,
  usePreventRemove: () => {},
  useFocusEffect: () => {},
}));
jest.mock('expo-brightness', () => ({ getBrightnessAsync: async () => 0.5, setBrightnessAsync: async () => {}, restoreSystemBrightnessAsync: async () => {} }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: () => {} }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: ({ children }: { children?: unknown }) => children ?? null,
  Path: () => null,
  Skia: { Path: { MakeFromSVGString: () => ({}) } },
}));
jest.mock('react-native-gesture-handler', () => ({ GestureDetector: ({ children }: { children: unknown }) => children }));
jest.mock('react-native-reanimated', () => ({
  useSharedValue: (v: unknown) => ({ value: v, get: () => v, set: () => {} }),
  withTiming: (v: unknown) => v,
  cancelAnimation: () => {},
  Easing: { linear: (x: number) => x },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));
jest.mock('@/overlay/useOverlayGestures', () => ({ useOverlayGestures: () => ({ gesture: {}, displayRotation: { get: () => 0 } }) }));
jest.mock('@/overlay/DesignOverlay', () => ({ DesignOverlay: () => null }));
jest.mock('@/camera/HennaCamera', () => ({ HennaCamera: () => null }));
jest.mock('@/camera/useCameraAccess', () => ({ useCameraAccess: () => ({ access: 'granted', request: async () => {}, openSettings: () => {} }) }));
jest.mock('@/db', () => ({ db: {}, useLive: () => ({ data: [] }) }));
jest.mock('@/services/app', () => ({
  appDeps: {},
  useSettings: () => ({
    defaultMode: 'hand',
    seenTips: ['lightbox.intro', 'trace.safety', 'trace.coach'],
    keepScreenOn: false,
    includeDesignInPhotos: false,
    includeDesignInTimelapse: false,
    timelapseIntervalMs: 1000,
    shutterSound: true,
    autoSaveToPhotos: false,
  }),
}));
jest.mock('@/services/appSettings', () => ({ changeSettings: () => {}, markTipSeen: () => {} }));
jest.mock('@/services/native/expoFiles', () => ({ expoFileStore: {} }));
jest.mock('@/services/trace', () => ({ withDrawingHand: (s: unknown) => s }));
jest.mock('@/timelapse/useTimelapse', () => {
  const { TimelapseRecorder: R } = jest.requireActual<typeof import('@/timelapse/recorder')>('@/timelapse/recorder');
  return { useTimelapse: () => ({ snapshot: R.initial(1000), recorder: null, available: false }), canStartTimelapse: () => true };
});

const DESIGN = { kind: 'user', stepCount: 1, stepNames: [], name: 'My design 1', size: { width: 100, height: 100 }, catalogId: null };

async function render(el: React.ReactElement) {
  const root = createRoot();
  await act(async () => {
    root.render(<ThemeProvider mode="light">{el}</ThemeProvider>);
  });
  return root;
}
type Root = Awaited<ReturnType<typeof render>>;
function texts(node: TestInstance): string[] {
  const out: string[] = [];
  const walk = (n: TestInstance | string) => {
    if (typeof n === 'string') out.push(n);
    else n.children.forEach(walk);
  };
  walk(node);
  return out;
}
const all = (root: Root) => texts(root.container).join('|');
const byId = (root: Root, id: string) => root.container.queryAll((n) => n.props.testID === id);

beforeEach(() => mockBack.mockClear());

describe.each([
  ['S-05 Trace', () => <TraceScreen />],
  ['S-06 Lightbox', () => <LightboxScreen />],
])('%s without a drawable design', (_name, screen) => {
  it('"failed" (image deleted / damaged) → "Couldn\'t open this design" + Go back', async () => {
    mockDesign.current = { status: 'failed', design: DESIGN };
    const root = await render(screen());
    expect(byId(root, 'design-failed').length).toBeGreaterThan(0);
    expect(all(root)).toContain("Couldn't open this design");
    expect(all(root)).toContain('It may have been deleted.');
    expect(all(root)).not.toContain("This design isn't available");
    const back = root.container.queryAll((n) => typeof n.props.onClick === 'function' && texts(n).join('').includes('Go back'))[0];
    expect(back).toBeTruthy();
    await act(async () => {
      back!.props.onClick();
    });
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('"missing" keeps "This design isn\'t available"', async () => {
    mockDesign.current = { status: 'missing' };
    const root = await render(screen());
    expect(byId(root, 'design-missing').length).toBeGreaterThan(0);
    expect(all(root)).toContain("This design isn't available");
  });
});

