import type { Href } from 'expo-router';

import { routes } from '@/routes';

/**
 * Where an unknown path goes (a typed or shared deep link such as `hennatrace://library`): never a blank page that
 * Back closes. Known names land on their tab; anything else on Library. Real tab paths (/favorites, /my-henna,
 * /settings) never get here.
 */
const ALIASES: Record<string, () => Href> = {
  library: routes.library,
  home: routes.library,
  index: routes.library,
  browse: routes.library,
  designs: () => routes.favorites({ segment: 'designs' }),
  'my-designs': () => routes.favorites({ segment: 'designs' }),
  myhenna: routes.myHenna,
  henna: routes.myHenna,
};

export function notFoundTarget(pathname: string, onboarded: boolean): Href {
  if (!onboarded) return routes.onboarding();
  const first = pathname.replace(/^\/+/, '').split(/[/?#]/)[0]?.toLowerCase() ?? '';
  return (ALIASES[first] ?? routes.library)();
}
