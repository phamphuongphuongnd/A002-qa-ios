/** Camera prewarm: once, when the JS thread is idle, never throws, never opens the camera (only loads modules). */
const mockRun = jest.fn((fn: () => void) => fn());
(globalThis as { requestIdleCallback?: unknown }).requestIdleCallback = (fn: () => void) => mockRun(fn);
const mockLoaded = jest.fn();
jest.mock('react-native-vision-camera', () => {
  mockLoaded('vision-camera');
  return {};
});
jest.mock('../HennaCamera', () => {
  mockLoaded('henna-camera');
  return {};
});

/* eslint-disable import/first -- after the mocks */
import { prewarmCamera, prewarmedAt, resetPrewarm } from '../prewarm';
/* eslint-enable import/first */

beforeEach(() => {
  resetPrewarm();
  mockRun.mockClear();
});

test('loads the camera library + HennaCamera once, when idle', () => {
  prewarmCamera();
  prewarmCamera();
  expect(mockRun).toHaveBeenCalledTimes(1);
  expect(mockLoaded).toHaveBeenCalledWith('vision-camera');
  expect(mockLoaded).toHaveBeenCalledWith('henna-camera');
});

test('records when it ran (bench log)', () => {
  const before = Date.now();
  prewarmCamera();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const at = (require('../prewarm') as { prewarmedAt: number | null }).prewarmedAt;
  expect(at).not.toBeNull();
  expect(at!).toBeGreaterThanOrEqual(before);
  expect(prewarmedAt === null || typeof prewarmedAt === 'number').toBe(true);
});

test('waits for the JS thread to be idle (nothing runs before)', () => {
  mockRun.mockImplementationOnce(() => undefined);
  prewarmCamera();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  expect((require('../prewarm') as { prewarmedAt: number | null }).prewarmedAt).toBeNull();
});
