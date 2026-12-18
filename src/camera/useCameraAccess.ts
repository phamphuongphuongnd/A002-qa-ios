import { useCallback } from 'react';
import { Linking } from 'react-native';
import { useCameraPermission, type PermissionStatus } from 'react-native-vision-camera';

/**
 * Camera permission states the Trace screen draws (S-05):
 * - 'not-determined' → explainer + "Allow camera"
 * - 'granted'        → camera
 * - 'denied'         → "Camera is off" + "Open settings" + "Use Lightbox instead"
 *   ('restricted' = parental controls / MDM on iOS — same screen, settings may not help)
 */
export type CameraAccess = 'not-determined' | 'granted' | 'denied' | 'restricted';

export function toCameraAccess(status: PermissionStatus): CameraAccess {
  switch (status) {
    case 'authorized':
      return 'granted';
    case 'not-determined':
      return 'not-determined';
    case 'restricted':
      return 'restricted';
    default:
      return 'denied';
  }
}

/** Re-reads the status when the app comes back from Settings (VisionCamera listens to AppState). */
export function useCameraAccess() {
  const { status, requestPermission } = useCameraPermission();
  const openSettings = useCallback(() => Linking.openSettings(), []);
  return { access: toCameraAccess(status), request: requestPermission, openSettings };
}
