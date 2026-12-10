import { useEffect } from 'react';

/**
 * Camera prewarm (S-04 → S-05 ≈ 0.8 s, first time 1.9 s on a Galaxy A13).
 *
 * The camera library is only loaded the first time the Trace screen opens: loading it starts the CameraX provider
 * (native init + camera list, ~0.5–1 s on a weak phone) and the device factory that `useCameraDevice` waits for.
 * prewarmCamera() does that earlier — when the design screen (S-04) opens — once the JS thread is idle
 * (requestIdleCallback, at most PREWARM_MAX_WAIT_MS later), so it never delays S-04 itself. It does NOT open the camera: no camera light, no battery
 * use, no permission prompt. It also loads the camera + overlay JS modules so S-05's first render doesn't pay for
 * them. Idempotent and never throws.
 */
let state: 'idle' | 'scheduled' | 'done' = 'idle';

/** Run the prewarm by then even if the JS thread never goes idle (animations). */
export const PREWARM_MAX_WAIT_MS = 300;

function whenIdle(fn: () => void): void {
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => unknown }).requestIdleCallback;
  if (typeof ric === 'function') ric(fn, { timeout: PREWARM_MAX_WAIT_MS });
  else setTimeout(fn, 0);
}

/** For the bench log: when the prewarm ran (Date.now()), null = not yet. */
export let prewarmedAt: number | null = null;

export function prewarmCamera(): void {
  if (state !== 'idle') return;
  state = 'scheduled';
  whenIdle(() => {
    try {
      // Loading the module creates the CameraX provider and the device factory (VisionCamera hooks/internal/
      // useCameraDeviceFactory runs createDeviceFactory() at module scope).
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('react-native-vision-camera');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./HennaCamera');
      prewarmedAt = Date.now();
    } catch {
      // A missing native module (old dev build): S-05 shows its own error.
    } finally {
      state = 'done';
    }
  });
}

/** One line for S-04 (and any screen that leads to the camera): prewarm once it is on screen. */
export function usePrewarmCamera(enabled = true): void {
  useEffect(() => {
    if (enabled) prewarmCamera();
  }, [enabled]);
}

/** Tests only. */
export function resetPrewarm(): void {
  state = 'idle';
  prewarmedAt = null;
}
