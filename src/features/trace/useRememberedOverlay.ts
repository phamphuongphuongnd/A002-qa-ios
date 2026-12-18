/**
 * Overlay state of one design in one mode (§3.4 "remembered per design + mode", service trace_state): the transform
 * lives in a SharedValue (gestures run on the UI thread), the rest in React state. Saved after every change, when a
 * gesture ends, when the app goes to the background and when the screen closes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

import { fitTransform, type OverlayState, type OverlayTransform, type Size } from '@/domain/overlay';
import type { OverlayMode } from '@/domain/types';
import type { DesignRef } from '@/routes';
import { appDeps } from '@/services/app';
import { openOverlay, saveOverlay } from '@/services/trace';

import { remapCenter } from './model';
import { traceLog } from './traceLog';

export type OverlayLook = Omit<OverlayState, keyof OverlayTransform>;

export interface RememberedOverlay {
  transform: SharedValue<OverlayTransform>;
  look: OverlayLook;
  /** transform.flipH as React state (the Flip button's look). */
  flipH: boolean;
  /** Change opacity / colour / step / grid / stroke (saved at once). */
  setLook(patch: Partial<OverlayLook>): void;
  /** Flip / reset / drawing hand (saved at once). */
  setTransform(next: OverlayTransform): void;
  /** Gesture ended (useOverlayGestures onChangeEnd). */
  save(): void;
}

const FALLBACK_LOOK: OverlayLook = { opacity: 75, lineColor: 'black', showGrid: false, stepIndex: 0, showAll: false, strokeWidth: 'normal' };

interface Opened {
  key: string;
  ref: DesignRef | null;
  mode: OverlayMode;
  t: OverlayTransform;
  look: OverlayLook;
  flipH: boolean;
}

function open(key: string, ref: DesignRef | null, mode: OverlayMode, view: Size, stepCount: number): Opened {
  if (!ref) return { key, ref, mode, t: fitTransform(view), look: FALLBACK_LOOK, flipH: false };
  // Synchronous SQLite read: the first frame already shows the remembered position.
  const { x, y, scale, rotation, flipH, ...look } = openOverlay(appDeps, { designRef: ref, mode, view, stepCount }).state;
  return { key, ref, mode, t: { x, y, scale, rotation, flipH }, look, flipH };
}

/** Saves one (design, mode) — never throws (a failed write only loses the remembered position). */
function persist(ref: DesignRef | null, mode: OverlayMode, look: OverlayLook, t: OverlayTransform, view: Size): void {
  if (!ref) return;
  try {
    saveOverlay(appDeps, ref, mode, { ...look, ...t }, view);
  } catch (e) {
    // keep going — the screen never breaks over a remembered position
    traceLog(`saveOverlay failed ${String(e)}`);
  }
}

export function useRememberedOverlay(ref: DesignRef | null, mode: OverlayMode, view: Size, stepCount: number): RememberedOverlay {
  const key = `${ref ?? ''}|${mode}|${stepCount}`;
  const [st, setSt] = useState<Opened>(() => open(key, ref, mode, view, stepCount));
  const transform = useSharedValue<OverlayTransform>(st.t);
  // The view the transform's dp are in (saved as fractions of it); read by the save callbacks, never during render.
  const viewRef = useRef(view);
  const viewKey = useRef(key);
  useEffect(() => {
    const prev = viewRef.current;
    viewRef.current = view;
    // Rotated / resized (B4-42): the centre keeps its place relative to the view, not its old dp (portrait → landscape
    // left it low and to the left). Not when another (design, mode) just opened: that one starts from the new view.
    if (viewKey.current === st.key) {
      const t = transform.get();
      const next = remapCenter(t, prev, view);
      if (next !== t) transform.set(next);
    }
    viewKey.current = st.key;
  });
  // Hand ⇄ Paper (or the design's step count arrived): open that one (state adjusted during render, React docs).
  let cur = st;
  if (st.key !== key) {
    cur = open(key, ref, mode, view, stepCount);
    setSt(cur);
  }
  useEffect(() => {
    transform.set(st.t);
    // only when another (design, mode) was opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.key]);

  // Latest (design, mode, look) for save(): save keeps one identity, so the effects below never re-run (and never
  // write a stale look back) when the look changes.
  const stRef = useRef(st);
  useEffect(() => {
    stRef.current = st;
  });
  const save = useCallback(() => {
    const s = stRef.current;
    persist(s.ref, s.mode, s.look, transform.get(), viewRef.current);
  }, [transform]);

  const setLook = useCallback(
    (patch: Partial<OverlayLook>) => {
      setSt((prev) => {
        const next = { ...prev, look: { ...prev.look, ...patch } };
        persist(next.ref, next.mode, next.look, transform.get(), viewRef.current);
        return next;
      });
    },
    [transform],
  );

  const setTransform = useCallback(
    (next: OverlayTransform) => {
      transform.set(next);
      setSt((prev) => {
        persist(prev.ref, prev.mode, prev.look, next, viewRef.current);
        return { ...prev, flipH: next.flipH };
      });
    },
    [transform],
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') save();
    });
    return () => {
      sub.remove();
      save();
    };
  }, [save]);

  const look = cur.look;
  const flipH = cur.flipH;
  return useMemo(() => ({ transform, look, flipH, setLook, setTransform, save }), [transform, look, flipH, setLook, setTransform, save]);
}
