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

/** An error this soon after the torch changed is the torch's (VisionCamera reports torch failures through onError). */
export const TORCH_ERROR_WINDOW_MS = 1500;

/**
 * A torch failure, not a camera failure: the flash refused (Samsung blocks it in power saving / low battery — seen on
 * a Galaxy A13 at 14 %), or no flash unit. The camera keeps running; only the torch goes off.
 */
export function isTorchError(message: string, msSinceTorchChange: number | null): boolean {
  if (/torch|flash/i.test(message)) return true;
  return msSinceTorchChange != null && msSinceTorchChange >= 0 && msSinceTorchChange <= TORCH_ERROR_WINDOW_MS;
}

/** Errors that don't mean the camera failed (operation cancelled because the session isn't running yet / anymore). */
export function isBenignCameraError(message: string): boolean {
  return /OperationCanceledException|Camera is not active/i.test(message);
}
