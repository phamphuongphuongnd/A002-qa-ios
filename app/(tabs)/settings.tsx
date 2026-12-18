import { Tabs } from 'expo-router';

import { SettingsScreen } from '@/features/settings/SettingsScreen';

/** S-13 Settings (product.md §5) — the mockup draws its own big title, no tab header. */
export default function SettingsRoute() {
  return (
    <>
      <Tabs.Screen options={{ headerShown: false }} />
      <SettingsScreen />
    </>
  );
}
