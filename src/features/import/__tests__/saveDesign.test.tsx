/**
 * S-07 step 3 "Save" (Phương 10/12 speed work): leaves at once with the preview on screen as the design's file, the
 * full-size lines drawn afterwards (services/designJobs.ts). "Save & trace" still saves the full-size file first.
 */
import 'react-native-gesture-handler/jestSetup';

import { act } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createRoot, type TestInstance } from 'test-renderer';

import { routes } from '@/routes';
import { ThemeProvider } from '@/theme';

import { ImportScreen } from '../ImportScreen';

const mockRouter = { back: jest.fn(), replace: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePreventRemove: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));
jest.mock('@/services/app', () => ({ appDeps: { tag: 'deps' } }));
const mockSaveFull = jest.fn(async () => ({ ok: true, id: 7, name: 'My design 1' }));
jest.mock('@/services/designs', () => ({ defaultDesignName: () => 'My design 1', saveImportedDesign: (...a: unknown[]) => mockSaveFull(...(a as [])) }));
const mockQuick = jest.fn(async () => ({ ok: true, id: 8, name: 'My design 1' }));
const mockFinish = jest.fn(async () => undefined);
jest.mock('@/services/designJobs', () => ({ saveDesignQuickly: (...a: unknown[]) => mockQuick(...(a as [])), finishDesignJobs: (...a: unknown[]) => mockFinish(...(a as [])) }));
jest.mock('@/features/results/photosNative', () => ({ openAppSettings: jest.fn() }));
const PREVIEW_LINES = { uri: 'file:///cache/import-lines-preview.png', width: 540, height: 720, mode: 'lines' };
const FULL_LINES = { uri: 'file:///cache/import-lines-full.png', width: 1200, height: 1600, mode: 'lines' };
const mockToLineArt = jest.fn(async (_uri: string, _size: unknown, o: { preview?: boolean }) => (o.preview ? PREVIEW_LINES : FULL_LINES));
const mockDraw = jest.fn();
jest.mock('../lineArt', () => ({
  forgetLineArtSource: jest.fn(),
  toLineArt: (...a: unknown[]) => mockToLineArt(...(a as [string, unknown, { preview?: boolean }])),
  drawFullDesign: (...a: unknown[]) => mockDraw(...a),
}));
jest.mock('expo-image-picker', () => ({
  getCameraPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  requestCameraPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  launchCameraAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///cam/p.jpg', width: 1200, height: 1600 }] }),
  launchImageLibraryAsync: jest.fn(),
  getPendingResultAsync: async () => null,
}));
const CROPPED = { uri: 'file:///cache/crop.jpg', width: 1200, height: 1600 };
const mockCtx = { crop: () => mockCtx, release: () => {}, renderAsync: async () => ({ release: () => {}, saveAsync: async () => CROPPED }) };
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: { manipulate: () => mockCtx }, SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('@/ui/Toast', () => ({ ...jest.requireActual('@/ui/Toast'), showToast: jest.fn() }));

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
const byId = (node: TestInstance, id: string) => node.queryAll((n) => n.props.testID === id && typeof n.props.onClick === 'function')[0];
const press = async (n: TestInstance | undefined) => {
  expect(n).toBeDefined();
  await act(async () => {
    await n!.props.onClick();
  });
};
async function toMakeLines() {
  const root = await open();
  await press(byId(root, 'take-photo'));
  await act(async () => {});
  await press(byId(root, 'next'));
  await act(async () => {});
  return root;
}

beforeEach(() => {
  jest.clearAllMocks();
});

test('Save: the design is written with the preview at once, the full-size file is drawn after the screen change', async () => {
  const root = await toMakeLines();
  await press(byId(root, 'save'));
  expect(mockQuick).toHaveBeenCalledWith(
    { tag: 'deps' },
    { previewUri: PREVIEW_LINES.uri, sourceUri: CROPPED.uri, width: 1200, height: 1600, detail: 5, inverted: false, name: 'My design 1' },
  );
  expect(mockSaveFull).not.toHaveBeenCalled();
  expect(mockToLineArt).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.not.objectContaining({ preview: true }));
  await act(async () => {});
  // Back to the My designs underneath, not a second copy of the tabs on top (A002 B5-05).
  expect(mockRouter.dismissTo).toHaveBeenCalledWith(routes.favorites({ segment: 'designs' }));
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(mockFinish).not.toHaveBeenCalled();
  await act(() => new Promise((r) => setTimeout(r, 800)));
  expect(mockFinish).toHaveBeenCalledTimes(1);
});

test('Save & trace: the full-size file first (Trace needs it), no background job', async () => {
  const root = await toMakeLines();
  await press(byId(root, 'save-trace'));
  expect(mockQuick).not.toHaveBeenCalled();
  expect(mockSaveFull).toHaveBeenCalledWith({ tag: 'deps' }, expect.objectContaining({ imageUri: FULL_LINES.uri, width: 1200, height: 1600, mode: 'lines' }));
  await act(() => new Promise((r) => setTimeout(r, 800)));
  expect(mockFinish).not.toHaveBeenCalled();
});
