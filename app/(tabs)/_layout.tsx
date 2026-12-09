import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { Text, useWindowDimensions } from 'react-native';

import { t } from '@/i18n';
import { perfMark } from '@/perf/marks';
import { TAB_ICONS, TabIcon, useTabBarOptions } from '@/ui';

/**
 * product.md §4: four tabs — Library (S-02) · Favorites (S-10) · My henna (S-11) · Settings (S-13).
 * Owner: 2A / coordinator. Look from the mockup (3A kit: `useTabBarOptions`, `TabIcon`).
 */

/** Label growth cap: the 4 labels must fit a quarter of the width ("Favorites" is the widest). */
const tabLabelMaxScale = (width: number) => (width >= 360 ? 1.3 : 1.1);

/** The Library tab is the `(library)` stack (S-02 + S-02a); the kit's icon table names it `index`. */
const tabKey = (name: string) => (name === '(library)' ? 'index' : name) as keyof typeof TAB_ICONS;

export default function TabsLayout() {
  perfMark('tabs');
  useEffect(() => perfMark('tabsCommit'), []);
  const opts = useTabBarOptions();
  const labelScale = tabLabelMaxScale(useWindowDimensions().width);
  return (
    <Tabs
      screenOptions={({ route }) => ({
        ...opts,
        tabBarIcon: ({ focused }) => <TabIcon name={TAB_ICONS[tabKey(route.name)]} focused={focused} />,
        // Tab labels grow with the phone's text only to 130 %, 110 % under 360 dp (fact android-edge-to-edge-forms-sheets): at 200 % on
        // a 320 dp phone "Library" / "Favorites" were cut to "Libra…".
        tabBarLabel: ({ children, color }) => (
          <Text numberOfLines={1} maxFontSizeMultiplier={labelScale} style={[opts.tabBarLabelStyle, { color }]}>
            {children}
          </Text>
        ),
      })}
    >
      <Tabs.Screen name="(library)" options={{ title: t('common:tabs.library') }} />
      <Tabs.Screen name="favorites" options={{ title: t('common:tabs.favorites') }} />
      <Tabs.Screen name="my-henna" options={{ title: t('common:tabs.myHenna') }} />
      <Tabs.Screen name="settings" options={{ title: t('common:tabs.settings') }} />
    </Tabs>
  );
}
