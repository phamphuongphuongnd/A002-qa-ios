/**
 * From A003 B-10: "Finish your timelapse?" at the start after the app was closed on a recording. Make video → the video
 * is made (progress in the dialog) and S-09 opens on it; Discard deletes; a tap outside keeps it for the next start.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type TestInstance } from 'test-renderer';

import type { Leftover } from '@/timelapse/leftover';

import { LeftoverQuestion } from '../LeftoverQuestion';

const mockPush = jest.fn();
const mockDrop = jest.fn();
const mockSweep = jest.fn();
type Sub = (s: { state: string; progress: number; result?: { path: string } }) => void;
const mockRec: { sub: Sub | null; cancel: jest.Mock; discard: jest.Mock; retry: jest.Mock } = { sub: null, cancel: jest.fn(), discard: jest.fn(), retry: jest.fn() };

jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('@/timelapse/leftover', () => ({ dropVideoFiles: (...a: unknown[]) => mockDrop(...a) }));
jest.mock('@/timelapse/useTimelapse', () => ({
  cleanupOrphanFrames: () => mockSweep(),
  recoverTimelapse: () => ({
    subscribe: (fn: Sub) => void (mockRec.sub = fn),
    cancel: mockRec.cancel,
    discard: mockRec.discard,
    retry: mockRec.retry,
  }),
}));
jest.mock('@/ui', () => ({
  showToast: () => {},
  // Buttons and the dismiss, so the test can press them.
  ConfirmDialog: (p: { title: string; body?: string; onCancel: () => void; onConfirm: () => void; onDismiss?: () => void; single?: boolean }) => {
    const R = jest.requireActual<typeof import('react')>('react');
    return R.createElement('dialog', { testID: 'dlg', title: p.title, body: p.body, onClick: p.onDismiss ?? p.onCancel }, [
      p.single ? null : R.createElement('button', { key: 'c', testID: 'cancel', onClick: p.onCancel }),
      R.createElement('button', { key: 'o', testID: 'confirm', onClick: p.onConfirm }),
    ] as ReactNode[]);
  },
}));

const FRAMES: Leftover = { dir: '/d/s9', designRef: 'catalog:palm-lotus-01', frames: ['/d/s9/f-000000.jpg'], video: null, durationMs: 4_000 };
const VIDEO: Leftover = { dir: null, designRef: null, frames: [], video: '/d/out/timelapse-1.mp4', durationMs: 0 };

async function open(left: Leftover, onDone = jest.fn()) {
  const root = createRoot();
  await act(async () => {
    root.render(<LeftoverQuestion left={left} onDone={onDone} />);
  });
  return { root, onDone };
}
type Root = Awaited<ReturnType<typeof open>>['root'];
const byId = (root: Root, id: string): TestInstance[] => root.container.queryAll((n: TestInstance) => n.props.testID === id);
const press = async (root: Root, id: string) => {
  await act(async () => {
    byId(root, id)[0]!.props.onClick();
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRec.sub = null;
});

it('Make video: progress in the dialog, then S-09 opens on the new video with the design', async () => {
  const { root, onDone } = await open(FRAMES);
  expect(byId(root, 'dlg')[0]!.props.title).toBe('Finish your timelapse?');
  await press(root, 'confirm');
  expect(byId(root, 'dlg')[0]!.props.title).toBe('Making your video…');
  await act(async () => mockRec.sub!({ state: 'finishing', progress: 0.42 }));
  expect(byId(root, 'dlg')[0]!.props.body).toContain('42%');
  await act(async () => mockRec.sub!({ state: 'done', progress: 1, result: { path: '/d/out/timelapse-9.mp4' } }));
  expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('file%3A%2F%2F%2Fd%2Fout%2Ftimelapse-9.mp4'));
  expect(mockPush.mock.calls[0]![0]).toContain('palm-lotus-01');
  expect(onDone).toHaveBeenCalled();
});

it('Cancel while making: the recording is thrown away', async () => {
  const { root, onDone } = await open(FRAMES);
  await press(root, 'confirm');
  await press(root, 'confirm'); // the single "Cancel"
  expect(mockRec.cancel).toHaveBeenCalled();
  expect(mockSweep).toHaveBeenCalled();
  expect(onDone).toHaveBeenCalled();
  expect(mockPush).not.toHaveBeenCalled();
});

it('Discard deletes the frames; a tap outside keeps everything for the next start', async () => {
  const a = await open(FRAMES);
  await press(a.root, 'cancel');
  expect(mockSweep).toHaveBeenCalledTimes(1);
  expect(a.onDone).toHaveBeenCalled();
  jest.clearAllMocks();
  const b = await open(FRAMES);
  await press(b.root, 'dlg');
  expect(mockSweep).not.toHaveBeenCalled();
  expect(b.onDone).toHaveBeenCalled();
});

it('a made video nobody saved: Open video goes straight to S-09, Discard deletes its files', async () => {
  const a = await open(VIDEO);
  expect(byId(a.root, 'dlg')[0]!.props.body).toContain('still keep it');
  await press(a.root, 'confirm');
  expect(mockPush.mock.calls[0]![0]).toContain('timelapse-1.mp4');
  const b = await open(VIDEO);
  await press(b.root, 'cancel');
  expect(mockDrop).toHaveBeenCalledWith('/d/out/timelapse-1.mp4');
});

it('a failed video: Try again makes it again, Discard drops the frames', async () => {
  const { root, onDone } = await open(FRAMES);
  await press(root, 'confirm');
  await act(async () => mockRec.sub!({ state: 'failed', progress: 0 }));
  expect(byId(root, 'dlg')[0]!.props.title).toBe('Couldn’t make the video');
  await press(root, 'confirm');
  expect(mockRec.retry).toHaveBeenCalled();
  await act(async () => mockRec.sub!({ state: 'failed', progress: 0 }));
  await press(root, 'cancel');
  expect(mockRec.discard).toHaveBeenCalled();
  expect(onDone).toHaveBeenCalled();
});
