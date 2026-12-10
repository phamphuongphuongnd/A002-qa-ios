import { useRootNavigationState, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { routes } from '@/routes';

import { hasPendingPhoto } from './imageOps';

/**
 * Root (app/_layout.tsx): when Android stopped the app while the photo picker or the camera was open, the chosen
 * image comes back on the next start — open S-07 so it lands in Crop instead of being lost on the Library tab.
 * Waits for the navigator and for onboarding (S-07 is behind the S-01 gate).
 */
export function usePendingImport(enabled: boolean) {
  const router = useRouter();
  const navReady = useRootNavigationState()?.key != null;
  const ready = enabled && navReady;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    void hasPendingPhoto().then((has) => {
      if (live && has) router.push(routes.importImage());
    });
    return () => {
      live = false;
    };
  }, [ready, router]);
}
