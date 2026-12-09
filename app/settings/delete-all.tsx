import { Stack } from 'expo-router';

import { DeleteAllScreen } from '@/features/settings/DeleteAllScreen';

/** S-19 Delete all data (product.md §5) — mockup app bar, no native header. */
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <DeleteAllScreen />
    </>
  );
}
