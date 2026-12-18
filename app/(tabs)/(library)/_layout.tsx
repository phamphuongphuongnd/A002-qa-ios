import { Stack } from 'expo-router';

import { useTheme } from '@/theme';

/**
 * Library tab (S-02) with S-02a Collection pushed INSIDE the tab, so the tab bar stays and Library stays lit (mockup
 * S-02a; Phương 9/12). The group keeps the paths: `/` and `/collection/<occasion>`.
 */
export const unstable_settings = { anchor: 'index' };

export default function LibraryStack() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }} />;
}
