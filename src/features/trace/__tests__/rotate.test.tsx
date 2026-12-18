/**
 * B4-42: S-05 / S-06 rotated portrait → landscape kept the design's centre at its old dp (low and to the left of the
 * landscape view). The centre now keeps its place relative to the view; opening another (design, mode) is untouched.
 */
import { act, useEffect } from 'react';
import { createRoot } from 'test-renderer';

import { remapCenter } from '../model';
import type { RememberedOverlay } from '../useRememberedOverlay';
import { useRememberedOverlay } from '../useRememberedOverlay';

jest.mock('react-native-reanimated', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  return {
    useSharedValue: <T,>(v: T) => {
      const [sv] = useState(() => {
        let cur = v;
        return { get: () => cur, set: (n: T) => void (cur = n) };
      });
      return sv;
    },
  };
});
jest.mock('@/services/app', () => ({ appDeps: {} }));
jest.mock('@/services/trace', () => ({
  // remembered centre: the middle of the view it is opened in
  openOverlay: (_d: unknown, input: { view: { width: number; height: number } }) => ({
    state: {
      x: input.view.width / 2,
      y: input.view.height / 2,
      scale: 1,
      rotation: 0,
      flipH: false,
      opacity: 75,
      lineColor: 'black',
      showGrid: false,
      stepIndex: 0,
      showAll: false,
      strokeWidth: 'normal',
    },
  }),
  saveOverlay: () => {},
}));

type View = { width: number; height: number };

function Probe({ design, view, out }: { design: string; view: View; out: (o: RememberedOverlay) => void }) {
  const o = useRememberedOverlay(design as never, 'hand', view, 1);
  useEffect(() => {
    out(o);
  });
  return null;
}

async function mount(view: View, design = 'catalog:palm-lotus-01') {
  let last: RememberedOverlay | undefined;
  const out = (o: RememberedOverlay) => {
    last = o;
  };
  const root = createRoot();
  await act(async () => {
    root.render(<Probe design={design} view={view} out={out} />);
  });
  const set = async (v: View, d = design) => {
    await act(async () => {
      root.render(<Probe design={d} view={v} out={out} />);
    });
  };
  return { o: () => last!, set };
}

const PORTRAIT = { width: 800, height: 1280 };
const LANDSCAPE = { width: 1280, height: 800 };

describe('B4-42 rotation', () => {
  it('remapCenter keeps the relative place; same size or an empty view changes nothing', () => {
    const t = { x: 400, y: 320, scale: 2, rotation: 30, flipH: true };
    expect(remapCenter(t, PORTRAIT, LANDSCAPE)).toEqual({ ...t, x: 640, y: 200 });
    expect(remapCenter(t, PORTRAIT, PORTRAIT)).toBe(t);
    expect(remapCenter(t, { width: 0, height: 0 }, LANDSCAPE)).toBe(t);
    expect(remapCenter(t, PORTRAIT, { width: 0, height: 800 })).toBe(t);
  });

  it('portrait → landscape: a centred design stays centred; and back again', async () => {
    const m = await mount(PORTRAIT);
    expect(m.o().transform.get()).toMatchObject({ x: 400, y: 640 });
    await m.set(LANDSCAPE);
    expect(m.o().transform.get()).toMatchObject({ x: 640, y: 400 });
    await m.set(PORTRAIT);
    expect(m.o().transform.get()).toMatchObject({ x: 400, y: 640 });
  });

  it('a moved design keeps its place relative to the view (a quarter in stays a quarter in)', async () => {
    const m = await mount(PORTRAIT);
    await act(async () => {
      m.o().setTransform({ ...m.o().transform.get(), x: 200, y: 320 });
    });
    await m.set(LANDSCAPE);
    expect(m.o().transform.get()).toMatchObject({ x: 320, y: 200, scale: 1 });
  });

  it('another design opened together with a new size starts from the new view, not remapped twice', async () => {
    const m = await mount(PORTRAIT);
    await m.set(LANDSCAPE, 'catalog:back-leaf-01');
    expect(m.o().transform.get()).toMatchObject({ x: 640, y: 400 });
  });
});
