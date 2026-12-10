/**
 * Remembered overlay per design + mode (§3.4 "Nhớ theo mẫu + chế độ"): opening the same design in the same mode
 * restores its transform, opacity, colour and step. The Trace / Lightbox screens save on gesture end and when leaving
 * (cheap upsert; no need to debounce more than per gesture).
 */
import { getSettings } from '@/db/repos/settings';
import { getTraceState, upsertTraceState } from '@/db/repos/results';
import { centerFromStored, centerToStored, defaultOverlay, sanitizeOverlay, type OverlayState, type Size } from '@/domain/overlay';
import type { OverlayMode } from '@/domain/types';
import type { DesignRef } from '@/routes';

import type { AppDeps } from './ports';

export interface OpenOverlayInput {
  designRef: DesignRef;
  mode: OverlayMode;
  /** The viewing area (dp). */
  view: Size;
  /** Number of steps of the design (1 for an imported one). */
  stepCount: number;
}

/** The overlay to show: the remembered one (made safe for this screen) or the mode's defaults. */
export function openOverlay(deps: Pick<AppDeps, 'db'>, input: OpenOverlayInput): { state: OverlayState; remembered: boolean } {
  const row = getTraceState(deps.db, input.designRef, input.mode);
  if (row) {
    const { designRef: _r, mode: _m, updatedAt: _u, ...saved } = row;
    return { state: sanitizeOverlay({ ...saved, ...centerFromStored(saved, input.view) }, input.view, input.stepCount), remembered: true };
  }
  const s = getSettings(deps.db);
  return { state: defaultOverlay(input.mode, input.view, { drawingHand: s.drawingHand, defaultLineColor: s.defaultLineColor }), remembered: false };
}

/** `view` = the viewing area the state's dp centre is in (stored as fractions of it, domain centerToStored). */
export function saveOverlay(deps: Pick<AppDeps, 'db' | 'clock'>, designRef: DesignRef, mode: OverlayMode, state: OverlayState, view: Size): void {
  const c = centerToStored(state, view);
  upsertTraceState(deps.db, {
    designRef,
    mode,
    x: c.x,
    y: c.y,
    scale: state.scale,
    rotation: state.rotation,
    flipH: state.flipH,
    opacity: state.opacity,
    lineColor: state.lineColor,
    stepIndex: state.stepIndex,
    showAll: state.showAll,
    showGrid: state.showGrid,
    strokeWidth: state.strokeWidth,
    updatedAt: deps.clock.now().toISOString(),
  });
}

/** "Drawing on: Left hand" changed from S-05's menu: the hand overlay flips at once (other values kept). */
export function withDrawingHand(state: OverlayState, mode: OverlayMode, hand: 'right' | 'left'): OverlayState {
  return mode === 'hand' ? { ...state, flipH: hand === 'left' } : state;
}
