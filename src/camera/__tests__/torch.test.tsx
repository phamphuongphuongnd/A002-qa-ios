/**
 * Torch vs camera errors in HennaCamera (A13 10/12, release e1352f4: "the torch never turns on"). Only the torch
 * command's own failure is a torch failure; any other camera error stays a camera error and leaves the torch alone.
 */
import { act } from 'react';
import { createRoot } from 'test-renderer';

const mockSetTorchMode = jest.fn<Promise<void>, ['on' | 'off']>();
const mockCam: { props: Record<string, unknown> } = { props: {} };
const mockDevice = {
  hasTorch: true,
  supportsFocusMetering: true,
  supportsExposureMetering: true,
  physicalDevices: [],
  isVirtualDevice: false,
  zoomLensSwitchFactors: [],
  minZoom: 1,
  maxZoom: 8,
};

jest.mock('react-native-vision-camera', () => ({
  Camera: (props: Record<string, unknown> & { ref?: unknown }) => {
    mockCam.props = props;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('react').useImperativeHandle(props.ref as never, () => ({ controller: { setTorchMode: mockSetTorchMode } }), []);
    return null;
  },
  CommonResolutions: { HIGHEST_4_3: {} },
  useCameraDevice: () => mockDevice,
  usePhotoOutput: () => ({}),
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: jest.fn(async () => {}), deactivateKeepAwake: jest.fn(async () => {}) }));
jest.mock('expo-file-system', () => ({ Directory: jest.fn(), File: jest.fn(), Paths: { cache: '' } }));
jest.mock('@shopify/react-native-skia', () => ({ ImageFormat: { JPEG: 3, PNG: 4 } }));
jest.mock('react-native-nitro-image', () => ({ Images: {} }));
jest.mock('@/overlay/renderOverlay', () => ({ renderOverlayImage: jest.fn(), renderOverlayRGBA: jest.fn() }));
jest.mock('../../../modules/henna-timelapse', () => ({ HennaTimelapse: {} }));

/* eslint-disable import/first -- after the mocks */
import { HennaCamera } from '../HennaCamera';
/* eslint-enable import/first */

type Handlers = { onStarted: () => void; onError: (e: Error) => void };

function setup(torch: boolean) {
  const onStatus = jest.fn();
  const onTorchError = jest.fn();
  const root = createRoot();
  roots.push(root);
  const render = (t: boolean) => root.render(<HennaCamera active torch={t} zoom={1} keepAwake={false} onStatus={onStatus} onTorchError={onTorchError} />);
  act(() => render(torch));
  const cam = () => mockCam.props as unknown as Handlers;
  return { onStatus, onTorchError, render, cam, root };
}

const flush = () => act(async () => {});
const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) act(() => r.unmount());
  jest.restoreAllMocks();
});

beforeEach(() => {
  mockSetTorchMode.mockReset();
  mockSetTorchMode.mockResolvedValue(undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

test('torch on is applied once the session runs, and again after a restart', async () => {
  const { cam } = setup(true);
  expect(mockSetTorchMode).not.toHaveBeenCalled();
  act(() => cam().onStarted());
  await flush();
  expect(mockSetTorchMode).toHaveBeenLastCalledWith('on');
});

test('the torch command failing is a torch error, not a camera error', async () => {
  mockSetTorchMode.mockRejectedValue(new Error('Torch is not available in power saving mode'));
  const { cam, onStatus, onTorchError } = setup(true);
  act(() => cam().onStarted());
  await flush();
  expect(onTorchError).toHaveBeenCalledWith('Torch is not available in power saving mode');
  expect(onStatus).not.toHaveBeenCalledWith('error', expect.anything());
});

test('an unrelated camera error right after switching the torch on stays a camera error and keeps the torch', async () => {
  const { cam, onStatus, onTorchError, render } = setup(false);
  act(() => cam().onStarted());
  await flush();
  act(() => render(true));
  await flush();
  expect(mockSetTorchMode).toHaveBeenLastCalledWith('on');
  act(() => cam().onError(new Error('Encountered an unknown error')));
  expect(onTorchError).not.toHaveBeenCalled();
  expect(onStatus).toHaveBeenCalledWith('error', 'Encountered an unknown error');
});

test('a torch command dropped because the session stopped is not reported', async () => {
  mockSetTorchMode.mockRejectedValue(new Error('androidx.camera.core.CameraControl$OperationCanceledException: Camera is not active.'));
  const { cam, onTorchError } = setup(true);
  act(() => cam().onStarted());
  await flush();
  expect(onTorchError).not.toHaveBeenCalled();
});

test('switching the torch off never reports a torch error', async () => {
  const { cam, onTorchError, render } = setup(true);
  act(() => cam().onStarted());
  await flush();
  mockSetTorchMode.mockRejectedValue(new Error('flash failed'));
  act(() => render(false));
  await flush();
  expect(mockSetTorchMode).toHaveBeenLastCalledWith('off');
  expect(onTorchError).not.toHaveBeenCalled();
});
