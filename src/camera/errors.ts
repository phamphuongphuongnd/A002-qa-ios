/** "Camera busy" (another app holds it / max cameras / disabled by policy) vs any other failure (S-05 states). */
export function classifyCameraError(message: string): 'busy' | 'error' {
  return /in use|in_use|max_cameras|maxcameras|camera_disabled|disabled|another app|busy|interrupted/i.test(message)
    ? 'busy'
    : 'error';
}

/**
 * Camera busy / failed: CameraX would retry opening about twice a second forever (another app holds the camera). The
 * session rests instead and tries again after 1 s, 2 s, 4 s … at most 30 s — and at once when the app comes back to
 * the foreground or the user taps "Try again" (remount).
 */
export const RETRY_FIRST_MS = 1000;
export const RETRY_MAX_MS = 30_000;

export function retryDelayMs(attempt: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** Math.max(0, Math.floor(attempt)));
}

/**
 * A failure of the torch command itself (HennaCamera calls `setTorchMode` and catches it), not of the camera: the flash
 * refused (Samsung blocks it in power saving / low battery), no flash unit. Camera errors stay camera errors — an
 * unrelated error right after switching the torch on must not switch it off again (A13 10/12: "the torch never turns on").
 */
export function isTorchError(message: string): boolean {
  return /torch|flash/i.test(message);
}

/** Torch command dropped because the session isn't running (yet / any more) — re-applied when it starts. */
export function isTorchNotApplied(message: string): boolean {
  return /OperationCanceledException|Camera is not active|Cancelled by another|not yet ready|camera is closed|new enableTorch being set/i.test(message);
}

/** Errors that don't mean the camera failed (operation cancelled because the session isn't running yet / anymore). */
export function isBenignCameraError(message: string): boolean {
  return /OperationCanceledException|Camera is not active/i.test(message);
}
