/**
 * Android stopped the app while the S-07 photo picker / camera was open: the image comes back on the next start.
 * The root reads it once (`hasPendingPhoto`) and opens S-07, which then takes the kept image (`pendingPhoto`).
 */
import { act } from 'react';
import { createRoot } from 'test-renderer';

import * as ops from '../imageOps';
import { usePendingImport } from '../usePendingImport';

const mockPending = jest.fn();
jest.mock('expo-image-picker', () => ({ getPendingResultAsync: () => mockPending() }));
jest.mock('expo-image-manipulator', () => {
  const ctx = {
    release: () => {},
    renderAsync: async () => ({ release: () => {}, saveAsync: async () => ({ uri: 'file:///cache/norm.jpg', width: 1200, height: 900 }) }),
    resize: () => ctx,
  };
  const preview = { release: () => {}, renderAsync: async () => ({ release: () => {}, saveAsync: async () => ({ uri: 'file:///cache/prev.jpg', width: 999, height: 749 }) }) };
  // ≤ 1,024 px bound = the quick Crop preview; else the ≤ 2,048 px normalised copy.
  const pick = (_uri: string, o?: { maxWidth?: number }) => (o?.maxWidth && o.maxWidth <= 1024 ? preview : ctx);
  return { ImageManipulator: { manipulate: pick }, SaveFormat: { JPEG: 'jpeg' } };
});
const mockPush = jest.fn();
const mockNav = { key: 'root' as string | undefined };
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useRootNavigationState: () => (mockNav.key ? { key: mockNav.key } : undefined),
}));

const photo = { canceled: false, assets: [{ uri: 'file:///picker/p.jpg', width: 4000, height: 3000 }] };

beforeEach(async () => {
  // Drop an image a previous test left kept.
  mockPending.mockReset().mockResolvedValue(null);
  await ops.pendingPhoto();
  mockPending.mockReset();
  mockPush.mockReset();
  mockNav.key = 'root';
});

test('start-up read keeps the image for S-07; the picker is asked only once', async () => {
  mockPending.mockResolvedValueOnce(photo).mockResolvedValue(null);
  expect(await ops.hasPendingPhoto()).toBe(true);
  const got = await ops.pendingPhoto();
  // Shown at once: the quick preview with the picture's own size; the normalised JPEG comes with `ready`.
  expect(got).toMatchObject({ ok: true, image: { uri: 'file:///cache/prev.jpg', width: 4000, height: 3000 } });
  expect(got?.ok && (await got.ready)).toEqual({ uri: 'file:///cache/norm.jpg', width: 1200, height: 900 });
  expect(mockPending).toHaveBeenCalledTimes(1);
  // Taken: a later S-07 finds nothing.
  expect(await ops.pendingPhoto()).toBeNull();
});

test('nothing pending, cancelled, or an error code → no image', async () => {
  mockPending.mockResolvedValueOnce(null);
  expect(await ops.hasPendingPhoto()).toBe(false);
  await ops.pendingPhoto();
  mockPending.mockResolvedValueOnce({ canceled: true, assets: null });
  expect(await ops.hasPendingPhoto()).toBe(false);
  await ops.pendingPhoto();
  mockPending.mockResolvedValueOnce({ code: 'ERR', message: 'x' });
  expect(await ops.pendingPhoto()).toBeNull();
});

function Probe({ enabled }: { enabled: boolean }) {
  usePendingImport(enabled);
  return null;
}
async function mount(enabled: boolean) {
  const root = createRoot();
  await act(async () => {
    root.render(<Probe enabled={enabled} />);
  });
  await act(async () => {});
  return root;
}

test('root opens S-07 when an image came back', async () => {
  mockPending.mockResolvedValueOnce(photo);
  await mount(true);
  expect(mockPush).toHaveBeenCalledWith('/import');
});

test('no image → stays put; before onboarding or before the navigator is ready → nothing is read', async () => {
  mockPending.mockResolvedValueOnce(null);
  await mount(true);
  expect(mockPush).not.toHaveBeenCalled();

  await ops.pendingPhoto();
  mockPending.mockReset();
  await mount(false);
  mockNav.key = undefined;
  await mount(true);
  expect(mockPending).not.toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
});
