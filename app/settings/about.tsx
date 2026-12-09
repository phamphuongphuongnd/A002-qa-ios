import { Stack } from 'expo-router';

import { AboutScreen } from '@/features/settings/AboutScreen';

/** S-18 Privacy & about (product.md §5) — mockup app bar, no native header. */
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <AboutScreen />
    </>
  );
}
