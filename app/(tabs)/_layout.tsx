import { Tabs } from 'expo-router';
import { useEffect } from 'react';

import { t } from '@/i18n';
import { perfMark } from '@/perf/marks';
import { TAB_ICONS, TabIcon, useTabBarOptions } from '@/ui';

/**
 * product.md §4: four tabs — Library (S-02) · Favorites (S-10) · My henna (S-11) · Settings (S-13).
 * Owner: 2A / coordinator. Unthemed, no icons until the mockup (3A: tab bar look, icons, a11y labels "Library, tab 1 of 4").
 */
export default function TabsLayout() {
  perfMark('tabs');
  const opts = useTabBarOptions();
  useEffect(() => perfMark('tabsCommit'), []);
  return (
    <Tabs screenOptions={({ route }) => ({ ...opts, tabBarIcon: ({ focused }) => <TabIcon name={TAB_ICONS[route.name as keyof typeof TAB_ICONS]} focused={focused} /> })}>
      <Tabs.Screen name="index" options={{ title: t('common:tabs.library') }} />
      <Tabs.Screen name="favorites" options={{ title: t('common:tabs.favorites') }} />
      <Tabs.Screen name="my-henna" options={{ title: t('common:tabs.myHenna') }} />
      <Tabs.Screen name="settings" options={{ title: t('common:tabs.settings') }} />
    </Tabs>
  );
}
