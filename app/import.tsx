import { Stack } from 'expo-router';

import { ImportScreen } from '@/features/import/ImportScreen';

/** S-07 Import your image (product.md §5) — mockup app bar + 1-2-3 stepper, no native header. */
export default function ImportRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ImportScreen />
    </>
  );
}
