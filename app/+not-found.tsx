import { Redirect, usePathname } from 'expo-router';

import { notFoundTarget } from '@/features/browse/notFound';
import { useOnboarded } from '@/features/browse/useOnboarded';

/**
 * Unknown path (e.g. hennatrace://library): straight to the matching tab, else Library — never a blank page. Before
 * S-01 is done every tab is closed, so S-01 (redirecting to a closed route would loop).
 */
export default function NotFoundScreen() {
  return <Redirect href={notFoundTarget(usePathname(), useOnboarded())} />;
}
