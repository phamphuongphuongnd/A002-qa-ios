/**
 * S-07 "Take a photo" (F-15, product.md §6): the camera is asked only after an explanation; "Not now" asks nothing;
 * once allowed it opens straight away; refused → toast with Settings, and refused for good → the button is hidden.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import { ThemeProvider } from '@/theme';

import { ImportScreen } from '../ImportScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn(), push: jest.fn() }),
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
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' } }));
const mockToast = jest.fn();
jest.mock('@/ui/Toast', () => ({ ...jest.requireActual('@/ui/Toast'), showToast: (o: unknown) => mockToast(o) }));

async function open() {
  const root = createRoot();
  await act(async () => {
    root.render(
      <ThemeProvider mode="light">
        <ImportScreen />
      </ThemeProvider>,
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
