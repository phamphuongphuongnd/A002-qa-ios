import { Stack } from 'expo-router';

import { BackupScreen } from '@/features/settings/BackupScreen';

/** S-14 Backup & restore (product.md §5) — mockup app bar, no native header. */
export default function BackupRoute() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BackupScreen />
    </>
  );
}
