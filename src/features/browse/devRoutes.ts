import type { Href } from 'expo-router';

import { routes } from '@/routes';

/**
 * app/dev/* (route list, 2D camera / timelapse bench, iOS QA entry points dev/qa3c + dev/sample) exist only in
 * development builds and QA release builds made with EXPO_PUBLIC_DEV_BENCH=1 (qa-ios.yml). In a store build they are
 * not routes at all (RootStack guard), so a fresh install can never land on one (A13 df41b5a: blank "dev/qa3c" loop).
 */
export const DEV_ROUTES = __DEV__ || process.env.EXPO_PUBLIC_DEV_BENCH === '1';

/** Where a closed route sends the user: Library once S-01 is done, else S-01 (product.md §4 first-open gate). */
export const homeHref = (onboarded: boolean): Href => (onboarded ? routes.library() : routes.onboarding());
