/** @jest-environment node */
/** From A003 B-21: a photo / video whose file is lost says so (and only taking it again helps) instead of "free up space". */
import { saveCapture } from '../saveFlow';

const mockThere = { value: true };
const mockSave = jest.fn(async () => ({ ok: true as const, id: 1 }));

jest.mock('@/services/native/keepFile', () => ({ fileThere: () => mockThere.value }));
jest.mock('@/services/native/expoFiles', () => ({ expoFileStore: { uri: (p: string) => `file:///doc/${p}` } }));
jest.mock('@/features/results/photosNative', () => ({ openAppSettings: () => {}, saveToPhotos: async () => 'saved' }));
jest.mock('@/services/app', () => ({ appDeps: { db: {} } }));
jest.mock('@/db/repos/results', () => ({ getResult: () => null }));
jest.mock('@/services/results', () => ({ saveResult: (...a: unknown[]) => mockSave(...(a as [])), markSavedToPhotos: () => {} }));

const draft = { person: '', occasion: null, drawnOn: 'hand' as const, date: '2026-12-08', note: '' };

beforeEach(() => {
  mockThere.value = true;
  mockSave.mockClear();
});

it('the photo file is gone: nothing is tried, the message says to take it again', async () => {
  mockThere.value = false;
  const { outcome, message } = await saveCapture({ kind: 'photo', fileUri: 'file:///doc/incoming/p.jpg', designRef: null, draft }, false);
  expect(outcome.ok).toBe(false);
  expect(message).toMatchObject({ gone: true, error: true, text: 'This photo is no longer on your phone. Take it again.' });
  expect(mockSave).not.toHaveBeenCalled();
});

it('the video file is gone: its own message', async () => {
  mockThere.value = false;
  const { message } = await saveCapture({ kind: 'video', fileUri: 'file:///doc/timelapse-tmp/v.mp4', designRef: null, draft }, false);
  expect(message).toMatchObject({ gone: true, text: 'This video is no longer on your phone. Record it again.' });
});

it('the file is there but saving fails (phone full): the ordinary message, Save stays possible', async () => {
  mockSave.mockRejectedValueOnce(new Error('disk full'));
  const { outcome, message } = await saveCapture({ kind: 'photo', fileUri: 'file:///doc/incoming/p.jpg', designRef: null, draft }, false);
  expect(outcome.ok).toBe(false);
  expect(message.gone).toBeUndefined();
  expect(message.text).toBe("Couldn't save. Try again.");
});

it('the file is lost while saving: it says so', async () => {
  mockSave.mockImplementationOnce(async () => {
    mockThere.value = false;
    throw new Error('missing');
  });
  const { message } = await saveCapture({ kind: 'photo', fileUri: 'file:///doc/incoming/p.jpg', designRef: null, draft }, false);
  expect(message.gone).toBe(true);
});
