/**
 * In-memory hand-over between the trace screens (no route param exists for it): the mode the last Trace / Lightbox
 * ran in, so S-09's "Drawn on" starts right (§S-08: default by mode).
 */
import type { OverlayMode } from '@/domain/types';

let mode: OverlayMode | null = null;

export const setLastTraceMode = (m: OverlayMode) => {
  mode = m;
};
export const lastTraceMode = () => mode;
