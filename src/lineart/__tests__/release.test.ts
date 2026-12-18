/**
 * A002 B5-05 (A003 B-12): every native Skia object makeLineArt makes is freed when it returns. A shader keeps its own
 * reference to the snapshot's pixels, so disposing only the snapshots left ~25 MB per full-size design in memory.
 */
import type { SkImage } from '@shopify/react-native-skia';

import { makeLineArt } from '../lineart';

const made: { kind: string; disposed: boolean }[] = [];

function track<T extends object>(kind: string, extra: T): T & { dispose(): void } {
  const rec = { kind, disposed: false };
  made.push(rec);
  return {
    ...extra,
    dispose() {
      rec.disposed = true;
    },
  };
}

function fakeSurface() {
  return track('surface', {
    getCanvas: () => ({ clear: () => {}, drawImageRect: () => {}, drawRect: () => {} }),
    flush: () => {},
    makeImageSnapshot: () =>
      track('snapshot', {
        makeShaderOptions: () => track('shader', {}),
        makeNonTextureImage: () => track('cpuImage', {}),
      }),
  });
}

jest.mock('@shopify/react-native-skia', () => ({
  ImageFormat: { PNG: 4 },
  FilterMode: {},
  MipmapMode: {},
  TileMode: {},
  Skia: {
    RuntimeEffect: { Make: () => ({ makeShaderWithChildren: () => mockTrack('shader', {}) }) },
    Surface: { MakeOffscreen: () => mockSurface(), Make: () => mockSurface() },
    Paint: () => mockTrack('paint', { setColorFilter: () => {}, setImageFilter: () => {}, setShader: () => {} }),
    ColorFilter: { MakeMatrix: () => ({}) },
    ImageFilter: { MakeBlur: () => ({}) },
    Color: () => 0,
    XYWHRect: () => ({}),
  },
}));

const mockTrack = (kind: string, extra: object) => track(kind, extra);
const mockSurface = () => fakeSurface();

jest.mock('../../../modules/henna-timelapse', () => ({ HennaTimelapse: null }));
jest.mock('expo-file-system', () => ({ Paths: { cache: 'file:///cache/' }, File: class {} }));

it('frees the shaders, snapshots, surfaces and paints it made, keeping only the result', () => {
  const src = { width: () => 2048, height: () => 1536 } as unknown as SkImage;
  const out = makeLineArt(src, { detail: 5, maxLongSide: 2048 }) as unknown as { dispose(): void };

  const live = made.filter((m) => !m.disposed).map((m) => m.kind);
  expect(live).toEqual(['cpuImage']);
  expect(typeof out.dispose).toBe('function');
  expect(made.filter((m) => m.kind === 'shader').length).toBe(3);
});
