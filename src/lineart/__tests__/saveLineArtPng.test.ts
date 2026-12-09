/**
 * saveLineArtPng: static expo-file-system import (a lazy import() did not resolve in the dev bundle) and the
 * promise resolves only after the async write (expo-file-system 58 `write` returns a Promise).
 */
import type { SkImage } from '@shopify/react-native-skia';

import { saveLineArtPng } from '../lineart';

const mockCalls: string[] = [];
const mockState = { existing: true, release: () => {} };

jest.mock('@shopify/react-native-skia', () => ({
  ImageFormat: { PNG: 4 },
  FilterMode: {},
  MipmapMode: {},
  TileMode: {},
  Skia: { RuntimeEffect: { Make: () => null } },
}));

jest.mock('../../../modules/henna-timelapse', () => ({ HennaTimelapse: null }));

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache/' },
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return mockState.existing;
    }
    delete() {
      mockCalls.push('delete');
      mockState.existing = false;
    }
    create(o?: { intermediates?: boolean }) {
      mockCalls.push(`create intermediates=${String(o?.intermediates)}`);
    }
    write(bytes: Uint8Array) {
      mockCalls.push(`write ${bytes.length}`);
      return new Promise<void>((resolve) => {
        mockState.release = () => {
          mockCalls.push('written');
          resolve();
        };
      });
    }
  },
}));

const img = { encodeToBytes: jest.fn(() => new Uint8Array([137, 80, 78, 71])) } as unknown as SkImage;

beforeEach(() => {
  mockCalls.length = 0;
  mockState.existing = true;
});

test('replaces the file and resolves only after the write finished', async () => {
  let done = false;
  const p = saveLineArtPng(img, 'file:///doc/designs/a.png').then((uri) => {
    done = true;
    return uri;
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(mockCalls).toEqual(['delete', 'create intermediates=true', 'write 4']);
  expect(done).toBe(false);
  mockState.release();
  await expect(p).resolves.toBe('file:///doc/designs/a.png');
  expect(mockCalls[mockCalls.length - 1]).toBe('written');
  expect(img.encodeToBytes).toHaveBeenCalledWith(4, 100);
});

test('a new file is created without deleting', async () => {
  mockState.existing = false;
  const p = saveLineArtPng(img, 'file:///doc/b.png');
  await Promise.resolve();
  mockState.release();
  await p;
  expect(mockCalls).toEqual(['create intermediates=true', 'write 4', 'written']);
});
