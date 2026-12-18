/**
 * S-07 "Take a photo" (F-15, product.md §6): the camera is asked only after an explanation; "Not now" asks nothing;
 * once allowed it opens straight away; refused → toast with Settings, and refused for good → the button is hidden.
 */
import 'react-native-gesture-handler/jestSetup';

import { Image } from 'expo-image';
import { act } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createRoot, type TestInstance } from 'test-renderer';

import { ThemeProvider } from '@/theme';

import { OPEN_LIMIT_MS } from '../imageOps';
import { ImportScreen } from '../ImportScreen';

const mockRouter = { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePreventRemove: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));
jest.mock('@/services/app', () => ({ appDeps: {} }));
jest.mock('@/services/designs', () => ({ defaultDesignName: () => 'My design 1', saveImportedDesign: jest.fn() }));
jest.mock('@/features/results/photosNative', () => ({ openAppSettings: jest.fn() }));
jest.mock('../lineArt', () => ({ forgetLineArtSource: jest.fn(), toLineArt: jest.fn() }));

const mockPerm = { granted: false, canAskAgain: true };
const mockRequest = jest.fn(async () => ({ granted: false, canAskAgain: true }));
const mockLaunch = jest.fn(async () => ({ canceled: true, assets: null }));
jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: async () => ({ ...mockPerm }),
  requestCameraPermissionsAsync: () => mockRequest(),
  launchCameraAsync: () => mockLaunch(),
  launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: async () => null,
}));
const mockManip = jest.fn();
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: (...a: unknown[]) => mockManip(...a) }, SaveFormat: { JPEG: 'jpeg' } }));
// The picked file's bytes (B4-21 check); null = cannot be opened → left to the decoder.
let mockFileBytes: Uint8Array | null = null;
const mockDeleted: string[] = [];
jest.mock('expo-file-system', () => ({
  FileMode: { ReadOnly: 'r' },
  File: class {
    mockUri: string;
    constructor(u: string) {
      this.mockUri = u;
    }
    open() {
      const bytes = mockFileBytes;
      if (!bytes) throw new Error('no file');
      const h = { size: bytes.length, offset: 0, readBytes: async (n: number) => bytes.slice(h.offset, h.offset + n), close: () => {} };
      return h;
    }
    delete() {
      mockDeleted.push(this.mockUri);
    }
  },
}));
const mockToast = jest.fn();
jest.mock('@/ui/Toast', () => ({ ...jest.requireActual('@/ui/Toast'), showToast: (o: unknown) => mockToast(o) }));

async function open() {
  const root = createRoot();
  await act(async () => {
    root.render(
      <GestureHandlerRootView>
        <ThemeProvider mode="light">
          <ImportScreen />
        </ThemeProvider>
      </GestureHandlerRootView>,
    );
  });
  return root.container;
}
function texts(node: TestInstance): string[] {
  const out: string[] = [];
  const walk = (n: TestInstance | string) => (typeof n === 'string' ? out.push(n) : n.children.forEach(walk));
  walk(node);
  return out;
}
const pressable = (node: TestInstance, pred: (n: TestInstance) => boolean) => node.queryAll((n) => pred(n) && typeof n.props.onClick === 'function')[0];
const takeButton = (node: TestInstance) => pressable(node, (n) => n.props.testID === 'take-photo');
const button = (node: TestInstance, label: string) => pressable(node, (n) => n.props.accessibilityLabel === label || texts(n).join('') === label);
const press = async (n: TestInstance | undefined) => {
  expect(n).toBeDefined();
  await act(async () => {
    await n!.props.onClick();
  });
};

beforeEach(() => {
  Object.assign(mockPerm, { granted: false, canAskAgain: true });
  mockRequest.mockClear();
  mockLaunch.mockClear();
  mockToast.mockClear();
  mockFileBytes = null;
  mockDeleted.length = 0;
});

test('first time: explanation first; "Not now" asks nothing', async () => {
  const root = await open();
  await press(takeButton(root));
  expect(texts(root)).toContain('Use your camera?');
  expect(mockRequest).not.toHaveBeenCalled();
  await press(button(root, 'Not now'));
  expect(mockRequest).not.toHaveBeenCalled();
  expect(mockLaunch).not.toHaveBeenCalled();
});

test('"Allow camera" → system prompt → camera opens', async () => {
  mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  const root = await open();
  await press(takeButton(root));
  await press(button(root, 'Allow camera'));
  expect(mockRequest).toHaveBeenCalledTimes(1);
  expect(mockLaunch).toHaveBeenCalledTimes(1);
});

test('already allowed: the camera opens with no explanation', async () => {
  mockPerm.granted = true;
  mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  const root = await open();
  await press(takeButton(root));
  expect(texts(root)).not.toContain('Use your camera?');
  expect(mockLaunch).toHaveBeenCalledTimes(1);
});

test('refused for good: toast with Settings and "Take a photo" is hidden', async () => {
  mockRequest.mockImplementationOnce(async () => {
    Object.assign(mockPerm, { granted: false, canAskAgain: false });
    return { granted: false, canAskAgain: false };
  });
  const root = await open();
  await press(takeButton(root));
  await press(button(root, 'Allow camera'));
  expect(mockLaunch).not.toHaveBeenCalled();
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Camera is off — allow it in Settings' }));
  await act(async () => {});
  expect(takeButton(root)).toBeUndefined();
  expect(texts(root)).toContain('Choose from photos');
});

test('refused for good before opening S-07: only "Choose from photos" is shown', async () => {
  Object.assign(mockPerm, { granted: false, canAskAgain: false });
  const root = await open();
  expect(takeButton(root)).toBeUndefined();
});

const showing = (root: TestInstance, uri: string) =>
  root.queryAll((n) => Array.isArray(n.props.source) && n.props.source.some((x: { uri?: string }) => x?.uri === uri)).length > 0;

const photo = { canceled: false, assets: [{ uri: 'file:///cam/p.jpg', width: 3000, height: 4000 }] };
const PREVIEW = 'file:///cache/prev.jpg';
const NORMALISED = 'file:///cache/norm.jpg';
const rendered = (uri: string, width: number, height: number) => ({ release: () => {}, renderAsync: async () => ({ release: () => {}, saveAsync: async () => ({ uri, width, height }) }) });
/** The quick preview (bound ≤ 1,024) is made; the ≤ 2,048 px copy finishes when `finish` is called (or never). */
function previewThenNormalised() {
  let finish = () => {};
  const later = new Promise<void>((r) => (finish = r));
  mockManip.mockImplementation((_uri: string, o?: { maxWidth?: number }) =>
    o?.maxWidth && o.maxWidth <= 1024
      ? rendered(PREVIEW, 767, 1023)
      : { release: () => {}, renderAsync: async () => later.then(() => ({ release: () => {}, saveAsync: async () => ({ uri: NORMALISED, width: 1535, height: 2047 }) })) },
  );
  return () => finish();
}

test('camera photo: Crop shows a quick small preview at once — never the 50 MP original', async () => {
  mockPerm.granted = true;
  mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  mockLaunch.mockResolvedValueOnce(photo as never);
  previewThenNormalised(); // normalising never finishes here
  const root = await open();
  await press(takeButton(root));
  expect(texts(root)).toContain('Next');
  expect(showing(root, PREVIEW)).toBe(true);
  expect(showing(root, 'file:///cam/p.jpg')).toBe(false);
  const preview = mockManip.mock.calls.find((c) => (c[1] as { maxWidth?: number } | undefined)?.maxWidth! <= 1024);
  expect(preview?.[1]).toEqual({ maxWidth: 999, maxHeight: 999 }); // 4000 / 4 − 1: decoded at 1/4
});

test('the sharper ≤ 2,048 px copy replaces the preview once it is ready', async () => {
  mockPerm.granted = true;
  mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  mockLaunch.mockResolvedValueOnce(photo as never);
  const finish = previewThenNormalised();
  const root = await open();
  await press(takeButton(root));
  expect(showing(root, PREVIEW)).toBe(true);
  await act(async () => {
    finish();
  });
  expect(showing(root, NORMALISED)).toBe(true);
  expect(showing(root, PREVIEW)).toBe(false);
});

test('photo that cannot be normalised: back to Choose with the error', async () => {
  mockPerm.granted = true;
  mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  mockLaunch.mockResolvedValueOnce(photo as never);
  mockManip.mockImplementation(() => {
    throw new Error('bad file');
  });
  const root = await open();
  await press(takeButton(root));
  await act(async () => {});
  expect(texts(root)).toContain('Couldn’t open this image');
  expect(showing(root, 'file:///cam/p.jpg')).toBe(false);
});

describe('B-26 (from A003): the phone never finishes decoding (12 MP HEIC on the iPhone simulator)', () => {
  afterEach(() => {
    jest.useRealTimers();
  });
  const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

  test('no preview and no normalised copy: after 30 s "Couldn’t open this image" instead of waiting for ever, and the next picture opens', async () => {
    mockPerm.granted = true;
    mockRequest.mockResolvedValue({ granted: true, canAskAgain: true });
    mockLaunch.mockResolvedValueOnce(photo as never);
    mockManip.mockImplementation(() => ({ release: () => {}, renderAsync: () => new Promise(() => {}) }));
    jest.useFakeTimers();
    const root = await open();
    await press(takeButton(root));
    await pass(OPEN_LIMIT_MS - 1000);
    expect(texts(root)).not.toContain('Couldn’t open this image');
    expect(texts(root)).not.toContain('Next');
    await pass(2000);
    expect(texts(root)).toContain('Couldn’t open this image');
    expect(texts(root)).not.toContain('Next');

    // Another picture is chosen: it opens as usual.
    mockLaunch.mockResolvedValueOnce(photo as never);
    previewThenNormalised();
    await press(takeButton(root));
    await pass(100);
    expect(texts(root)).toContain('Next');
  });

  test('a picture that comes after the limit is not shown and its file is deleted', async () => {
    mockPerm.granted = true;
    mockRequest.mockResolvedValue({ granted: true, canAskAgain: true });
    mockLaunch.mockResolvedValueOnce(photo as never);
    let release = () => {};
    const late = new Promise<void>((r) => (release = r));
    mockManip.mockImplementation(() => ({
      release: () => {},
      renderAsync: async () => late.then(() => ({ release: () => {}, saveAsync: async () => ({ uri: NORMALISED, width: 1535, height: 2047 }) })),
    }));
    jest.useFakeTimers();
    const root = await open();
    await press(takeButton(root));
    await pass(OPEN_LIMIT_MS + 1000);
    expect(texts(root)).toContain('Couldn’t open this image');
    mockDeleted.length = 0;
    await act(async () => release());
    await pass(100);
    expect(texts(root)).not.toContain('Next');
    expect(mockDeleted).toContain(NORMALISED);
  });
});

test('B4-21: a JPEG cut short never reaches Crop — Couldn’t open this image, and the copies made are deleted', async () => {
  const whole = new Uint8Array(jest.requireActual<typeof import('fs')>('fs').readFileSync(`${__dirname}/fixtures/small.jpg`));
  mockFileBytes = whole.slice(0, Math.floor(whole.length / 3));
  mockPerm.granted = true;
  mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  mockLaunch.mockResolvedValueOnce(photo as never);
  const finish = previewThenNormalised();
  const root = await open();
  await press(takeButton(root));
  await act(async () => {
    finish();
  });
  expect(texts(root)).toContain('Couldn’t open this image');
  expect(texts(root)).not.toContain('Next');
  expect(showing(root, PREVIEW)).toBe(false);
  expect(mockDeleted.sort()).toEqual([NORMALISED, PREVIEW].sort());

  // the same file whole: Crop as usual
  mockFileBytes = whole;
  mockDeleted.length = 0;
  mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
  mockLaunch.mockResolvedValueOnce(photo as never);
  previewThenNormalised();
  const again = await open();
  await press(takeButton(again));
  expect(texts(again)).toContain('Next');
  expect(mockDeleted).toEqual([]);
});

describe('memory before the system camera, Back inside S-07', () => {
  const order: string[] = [];
  beforeEach(() => {
    order.length = 0;
    jest.spyOn(Image, 'clearMemoryCache').mockImplementation(async () => {
      order.push('clear');
      return true;
    });
    mockRouter.back.mockClear();
    mockRouter.replace.mockClear();
    mockRouter.canGoBack.mockReturnValue(true);
    mockPerm.granted = true;
    previewThenNormalised();
  });

  test('image caches are cleared before the camera opens', async () => {
    mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
    mockLaunch.mockImplementationOnce(async () => {
      order.push('camera');
      return { canceled: true, assets: null };
    });
    const root = await open();
    await press(takeButton(root));
    expect(order).toEqual(['clear', 'camera']);
  });

  test('Back on Crop asks, then goes to Choose — S-07 stays open', async () => {
    mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
    mockLaunch.mockResolvedValueOnce(photo as never);
    const root = await open();
    await press(takeButton(root));
    expect(texts(root)).toContain('Next');
    await press(button(root, 'Back'));
    expect(texts(root)).toContain('Discard this image?');
    await press(button(root, 'Discard'));
    expect(texts(root)).toContain('Take a photo');
    expect(showing(root, PREVIEW)).toBe(false);
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test('Keep editing leaves the photo in Crop', async () => {
    mockRequest.mockResolvedValueOnce({ granted: true, canAskAgain: true });
    mockLaunch.mockResolvedValueOnce(photo as never);
    const root = await open();
    await press(takeButton(root));
    await press(button(root, 'Back'));
    await press(button(root, 'Keep editing'));
    expect(texts(root)).not.toContain('Discard this image?');
    expect(showing(root, PREVIEW)).toBe(true);
  });

  test('Back on Choose leaves S-07; if it is the only screen, to Library (never out of the app)', async () => {
    const root = await open();
    await press(button(root, 'Back'));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.canGoBack.mockReturnValue(false);
    await press(button(root, 'Back'));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
