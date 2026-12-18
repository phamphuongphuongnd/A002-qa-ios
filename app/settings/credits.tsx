import { Stack } from 'expo-router';

import { CreditsScreen } from '@/features/settings/CreditsScreen';

/** S-17 Design credits & licences (product.md §5) — mockup app bar, no native header. */
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <CreditsScreen />
    </>
  );
}
