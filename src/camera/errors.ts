/** "Camera busy" (another app holds it / max cameras / disabled by policy) vs any other failure (S-05 states). */
export function classifyCameraError(message: string): 'busy' | 'error' {
  return /in use|in_use|max_cameras|maxcameras|camera_disabled|disabled|another app|busy|interrupted/i.test(message)
    ? 'busy'
    : 'error';
}

/** Errors that don't mean the camera failed (operation cancelled because the session isn't running yet / anymore). */
export function isBenignCameraError(message: string): boolean {
  return /OperationCanceledException|Camera is not active/i.test(message);
}
