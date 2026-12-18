/**
 * B4-60 (Phương 11/12): the torch goes off when S-08 (the save sheet) opens and comes back when it closes — it stays on
 * while the photo is still being taken (the shot needs the light), and a torch that was OFF stays OFF. The user's own
 * switch is never changed. Screen-level: the camera is a stub that records the `torch` prop it is given.
 */
import { act } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { ThemeProvider } from '@/theme';

import { torchShining } from '../model';
import { TraceScreen } from '../TraceScreen';

const cam: { torch: boolean[]; shot: ((v: { uri: string; path: string; width: number; height: number }) => void) | null; fail: (() => void) | null } = {
  torch: [],
  shot: null,
  fail: null,
};

jest.mock('@/camera/HennaCamera', () => {
  const R = jest.requireActual<typeof import('react')>('react');
  return {
    HennaCamera: R.forwardRef(function FakeCamera(
      props: { torch: boolean; onStatus?: (s: string) => void; onCapabilities?: (c: unknown) => void },
      ref: React.Ref<unknown>,
    ) {
      cam.torch.push(props.torch);
      R.useEffect(() => {
        props.onStatus?.('running');
        props.onCapabilities?.({ hasTorch: true, zoomPresets: [{ zoom: 1, label: '1×' }], canFocus: false, canLockAeAf: false, frameSource: 'photo' });
      }, []);
      R.useImperativeHandle(ref, () => ({
        takePhoto: () =>
          new Promise((resolve, reject) => {
            cam.shot = resolve as never;
            cam.fail = () => reject(new Error('capture failed'));
          }),
        takeFrame: async () => ({ uri: 'file:///f.jpg', path: '/f.jpg', width: 1, height: 1, timing: { method: 'js', totalMs: 1 } }),
        focusAt: async () => false,
        lockAeAf: async () => false,
        unlockAeAf: async () => {},
      }));
      return null;
    }),
  };
});
// the save sheet: only what Trace gives it matters here
jest.mock('../SaveResultSheet', () => ({
  dropTempFile: () => {},
  SaveResultSheet: ({ photo, onClose }: { photo: string | null; onClose: () => void }) => {
    const { View, Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
    return (
      <View testID="save-sheet" accessibilityLabel={photo ?? 'pending'}>
        <Pressable testID="sheet-close" onPress={onClose} />
      </View>
    );
  },
}));
jest.mock('../useTraceDesign', () => ({
  useTraceDesign: () => ({
    status: 'ready',
    design: { ref: 'catalog:palm-lotus-01', name: 'Lotus', stepNames: ['a'], stepCount: 1, size: { width: 100, height: 100 }, kind: 'catalog', keepsPhoto: false, catalogId: 'palm-lotus-01' },
    image: null,
  }),
  designSource: () => null,
}));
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
jest.mock('../traceLog', () => ({ traceLog: () => {} }));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: () => ({ design: 'catalog:palm-lotus-01', mode: 'hand' }),
  useNavigation: () => ({ setOptions: () => {}, dispatch: () => {} }),
  useIsFocused: () => true,
  usePreventRemove: () => {},
  useFocusEffect: () => {},
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-file-system', () => ({
  Directory: class {
    exists = true;
    uri = 'file:///cache/';
    create() {}
  },
  File: class {
    exists = false;
    uri = '';
    delete() {}
    move() {}
  },
  Paths: { cache: 'file:///cache/' },
}));
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: ({ children }: { children?: unknown }) => children ?? null,
  Path: () => null,
  Skia: { Path: { MakeFromSVGString: () => ({}) } },
}));
jest.mock('react-native-gesture-handler', () => ({ GestureDetector: ({ children }: { children: unknown }) => children, usePanGesture: () => ({}) }));
jest.mock('react-native-reanimated', () => ({
  useSharedValue: (v: unknown) => ({ value: v, get: () => v, set: () => {} }),
  withTiming: (v: unknown) => v,
  cancelAnimation: () => {},
  Easing: { linear: (x: number) => x },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));
jest.mock('@/overlay/useOverlayGestures', () => ({ useOverlayGestures: () => ({ gesture: {}, displayRotation: { get: () => 0 } }) }));
jest.mock('@/overlay/DesignOverlay', () => ({ DesignOverlay: () => null }));
jest.mock('@/camera/useCameraAccess', () => ({ useCameraAccess: () => ({ access: 'granted', request: async () => {}, openSettings: () => {} }) }));
jest.mock('@/db', () => ({ db: {}, useLive: () => ({ data: [] }) }));
jest.mock('@/services/app', () => ({
  appDeps: {},
  useSettings: () => ({
    defaultMode: 'hand',
    seenTips: ['trace.safety', 'trace.gestures', 'trace.pin', 'trace.lock'],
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
jest.mock('@/services/native/keepFile', () => ({ keepUntilSaved: async (uri: string) => uri }));
jest.mock('@/services/trace', () => ({ withDrawingHand: (s: unknown) => s }));
jest.mock('@/timelapse/useTimelapse', () => {
  const { TimelapseRecorder: R } = jest.requireActual<typeof import('@/timelapse/recorder')>('@/timelapse/recorder');
  return { useTimelapse: () => ({ snapshot: R.initial(1000), recorder: null, available: false }), canStartTimelapse: () => true };
});

describe('torchShining (pure rule)', () => {
  it('on while the photo is being taken, off while the sheet shows it, back after; OFF stays OFF', () => {
    expect(torchShining(true, false)).toBe(true); // before the shot / during it
    expect(torchShining(true, true)).toBe(false); // S-08 showing the photo
    expect(torchShining(true, false)).toBe(true); // sheet closed
    expect(torchShining(false, false)).toBe(false);
    expect(torchShining(false, true)).toBe(false);
  });
});

const mounted: { unmount: () => void }[] = [];
afterEach(async () => {
  // unmount: clears the screen's hint timers before the test environment goes
  await act(async () => {
    for (const r of mounted.splice(0)) r.unmount();
  });
});

async function open() {
  cam.torch = [];
  cam.shot = null;
  cam.fail = null;
  const root = createRoot();
  await act(async () => {
    root.render(
      <ThemeProvider mode="light">
        <TraceScreen />
      </ThemeProvider>,
    );
  });
  mounted.push(root);
  return root;
}
type Root = Awaited<ReturnType<typeof open>>;
const byId = (root: Root, id: string): TestInstance[] => root.container.queryAll((n: TestInstance) => n.props.testID === id);
const press = async (root: Root, id: string) => {
  const n = byId(root, id)[0];
  if (!n) throw new Error(`no ${id}`);
  await act(async () => {
    (n.props.onClick ?? n.props.onPress)();
  });
};
const lastTorch = () => cam.torch[cam.torch.length - 1];
const PHOTO = { uri: 'file:///p.jpg', path: '/p.jpg', width: 100, height: 100 };

describe('S-05 torch around the save sheet (B4-60)', () => {
  it('torch ON → shoot → still on while taking → off when S-08 shows the photo → ✕ → on again', async () => {
    const root = await open();
    await press(root, 'trace-torch');
    expect(lastTorch()).toBe(true);
    await press(root, 'trace-shutter');
    expect(byId(root, 'save-sheet').length).toBe(1); // S-08 is open, photo still on its way
    expect(lastTorch()).toBe(true);
    await act(async () => {
      cam.shot!(PHOTO);
    });
    expect(byId(root, 'save-sheet')[0]!.props.accessibilityLabel).toBe('file:///p.jpg');
    expect(lastTorch()).toBe(false); // sheet shows the photo: light off
    await press(root, 'sheet-close');
    expect(byId(root, 'save-sheet').length).toBe(0);
    expect(lastTorch()).toBe(true); // back on S-05: restored
  });

  it('torch OFF before the shot stays OFF all through', async () => {
    const root = await open();
    expect(lastTorch()).toBe(false);
    await press(root, 'trace-shutter');
    await act(async () => {
      cam.shot!(PHOTO);
    });
    expect(cam.torch.every((v) => v === false)).toBe(true);
    await press(root, 'sheet-close');
    expect(lastTorch()).toBe(false);
  });

  it('a failed shot keeps the torch as it was (sheet closes, hint)', async () => {
    const root = await open();
    await press(root, 'trace-torch');
    await press(root, 'trace-shutter');
    await act(async () => {
      cam.fail!();
    });
    expect(byId(root, 'save-sheet').length).toBe(0);
    expect(lastTorch()).toBe(true);
  });
});
