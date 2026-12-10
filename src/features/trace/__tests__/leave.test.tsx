/**
 * S-05 / S-06 leave handling (A13 bug: torch went off 50 ms after it was turned on): the "leaving the screen" cleanup
 * (torch off + save the overlay) runs only when the screen loses focus — never when the torch or the overlay changes
 * and the screen re-renders — and a look change is saved once, never overwritten by the old look.
 */
import { act, useEffect, useState } from "react";
import { createRoot } from "test-renderer";

import type { OverlayLook, RememberedOverlay } from "../useRememberedOverlay";
import { useOnLeave } from "../useOnLeave";
import { useRememberedOverlay } from "../useRememberedOverlay";

// Like the real hook while focused: the effect re-runs (old cleanup first) whenever the callback identity changes.
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    useFocusEffect: (cb: () => void | (() => void)) => useEffect(cb, [cb]),
  };
});
jest.mock("react-native-reanimated", () => {
  const { useState } = jest.requireActual<typeof import("react")>("react");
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
jest.mock("@/services/app", () => ({ appDeps: {} }));
const LOOK: OverlayLook = {
  opacity: 75,
  lineColor: "black",
  showGrid: false,
  stepIndex: 0,
  showAll: false,
  strokeWidth: "normal",
};
const mockSave = jest.fn();
jest.mock("@/services/trace", () => ({
  openOverlay: () => ({
    state: {
      x: 100,
      y: 200,
      scale: 1,
      rotation: 0,
      flipH: false,
      opacity: 75,
      lineColor: "black",
      showGrid: false,
      stepIndex: 0,
      showAll: false,
      strokeWidth: "normal",
    },
  }),
  saveOverlay: (...a: unknown[]) => mockSave(...a),
}));

interface Probe {
  torch: boolean;
  setTorch(on: boolean): void;
  overlay: RememberedOverlay;
}
const VIEW = { width: 360, height: 800 };

function Screen({ out, leave }: { out: (p: Probe) => void; leave: jest.Mock }) {
  const [torch, setTorch] = useState(false);
  const overlay = useRememberedOverlay(
    "builtin:lotus" as never,
    "hand",
    VIEW,
    1,
  );
  useOnLeave(() => {
    leave();
    setTorch(false);
    overlay.save();
  });
  useEffect(() => {
    out({ torch, setTorch, overlay });
  }, [out, torch, overlay]);
  return null;
}

async function mount() {
  let last: Probe | undefined;
  const leave = jest.fn();
  const root = createRoot();
  await act(async () => {
    root.render(
      <Screen
        out={(p) => {
          last = p;
        }}
        leave={leave}
      />,
    );
  });
  return { root, leave, p: () => last! };
}

beforeEach(() => mockSave.mockClear());

describe("leaving S-05 / S-06", () => {
  it("turning the torch on keeps it on: no leave cleanup, no save", async () => {
    const { leave, p } = await mount();
    await act(async () => p().setTorch(true));
    await act(async () => p().setTorch(true));
    expect(p().torch).toBe(true);
    expect(leave).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("the overlay object keeps its identity across unrelated re-renders", async () => {
    const { p } = await mount();
    const first = p().overlay;
    await act(async () => p().setTorch(true));
    expect(p().overlay).toBe(first);
  });

  it("a look change is saved once with the new look; the old look is never written back", async () => {
    const { leave, p } = await mount();
    await act(async () => p().overlay.setLook({ opacity: 40 }));
    await act(async () => p().setTorch(true));
    expect(leave).not.toHaveBeenCalled();
    expect(p().torch).toBe(true);
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave.mock.calls[0][3]).toMatchObject({
      opacity: 40,
      x: 100,
      y: 200,
    });
  });

  it("leaving runs the cleanup once and saves the latest look", async () => {
    const { root, leave, p } = await mount();
    await act(async () => p().overlay.setLook({ lineColor: "white" }));
    mockSave.mockClear();
    await act(async () => root.unmount());
    expect(leave).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenCalled();
    for (const c of mockSave.mock.calls)
      expect(c[3]).toMatchObject({ ...LOOK, lineColor: "white" });
  });
});
