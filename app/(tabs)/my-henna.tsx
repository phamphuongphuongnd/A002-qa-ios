import { Tabs } from 'expo-router';

import { MyHennaScreen } from '@/features/results/MyHennaScreen';

/** S-11 My henna (product.md §5) — the mockup draws its own big title, no tab header. */
export default function MyHennaRoute() {
  return (
    <>
      <Tabs.Screen options={{ headerShown: false }} />
      <MyHennaScreen />
    </>
  );
}
