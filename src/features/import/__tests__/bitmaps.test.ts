/** @jest-environment node */
/**
 * From A003 B-12: every image the manipulator makes is a native bitmap (up to 16 MB) that the JS garbage collector does not
 * see. Each one must be released as soon as it has been used, also when a step fails — or a few imports in a row fill a 3 GB phone.
 */
import { cropTo, normalize, rotate90 } from '../imageOps';

const mockPhone = { alive: 0, broken: new Set<string>(), n: 0 };

jest.mock('expo-image-manipulator', () => {
  const held = () => {
    mockPhone.alive++;
    let free = false;
    return () => {
      if (!free) mockPhone.alive--;
      free = true;
    };
  };
  return {
    SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
    ImageManipulator: {
      manipulate: (uri: string) => {
        let size = { width: 3000, height: 4000 };
        const ctx = {
          release: held(),
          resize: (s: typeof size) => ((size = s), ctx),
          rotate: () => ((size = { width: size.height, height: size.width }), ctx),
          crop: (r: typeof size) => ((size = { width: r.width, height: r.height }), ctx),
          renderAsync: async () => {
            if (mockPhone.broken.has(uri)) throw new Error('cannot decode');
            return {
              release: held(),
              saveAsync: async () => ({ uri: `file:///cache/out-${++mockPhone.n}.jpg`, ...size }),
            };
          },
        };
        return ctx;
      },
    },
  };
});
jest.mock('expo-file-system', () => ({ File: class {}, FileMode: {}, Paths: { cache: { uri: 'file:///cache/' }, document: { uri: 'file:///doc/' } } }));
jest.mock('expo-image', () => ({ Image: {} }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('@/features/browse/art', () => ({ clearArtCache: () => {} }));
jest.mock('@/services/native/keepFile', () => ({ keepUntilSaved: async (uri: string) => uri }));
jest.mock('@/diag/devLog', () => ({ devLog: () => {} }));

beforeEach(() => {
  mockPhone.alive = 0;
  mockPhone.broken.clear();
});

it('a big photo is normalised (two steps) and nothing native is left', async () => {
  await normalize({ uri: 'file:///cache/a.jpg', width: 3000, height: 4000 });
  expect(mockPhone.alive).toBe(0);
});

it('rotate and crop leave nothing either', async () => {
  const img = await normalize({ uri: 'file:///cache/a.jpg', width: 3000, height: 4000 });
  const turned = await rotate90(img);
  await cropTo(turned, { originX: 0, originY: 0, width: 100, height: 100 });
  expect(mockPhone.alive).toBe(0);
});

it('nor after a picture that cannot be decoded', async () => {
  mockPhone.broken.add('file:///cache/bad.jpg');
  await expect(rotate90({ uri: 'file:///cache/bad.jpg', width: 10, height: 10 })).rejects.toThrow();
  expect(mockPhone.alive).toBe(0);
});
