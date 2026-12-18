import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { atLeastScale, useTheme } from '@/theme';
import { EmptyState } from '@/ui';

import { AppBar, StatusBarScrim } from './parts';

export function DetailNotFound() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AppBar />
      <EmptyState icon="alert" title={t('library:s04.notFound')} body={t('library:s04.notFoundBody')} actionLabel={t('library:s04.backToLibrary')} onAction={() => router.dismissTo(routes.library())} />
    </View>
  );
}

/** Height of the image block: ~41 % of the window, 250 on a 640-high phone, 220 at large text (mockup). */
export function heroHeight(windowHeight: number, fontScale: number): number {
  if (atLeastScale(fontScale, 1.6)) return 220;
  return Math.round(Math.min(360, Math.max(240, windowHeight * 0.41)));
}

/** Scroll-aware detail frame: floating ← / actions over the image, an app bar with the title once scrolled past it. */
export function DetailFrame({ title, hero, heroHeight: h, actions, children }: { title: string; hero: ReactNode; heroHeight: number; actions: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [bar, setBar] = useState(false);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const past = e.nativeEvent.contentOffset.y > h - 48;
    if (past !== bar) setBar(past);
  };
  return (
    <View style={styles.root}>
      <ScrollView onScroll={onScroll} scrollEventThrottle={32} contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 24 }}>
        <View style={{ height: h }}>{hero}</View>
        {children}
      </ScrollView>
      <StatusBarScrim />
      <View style={[styles.bar, { paddingTop: insets.top, backgroundColor: bar ? colors.paper : 'transparent', borderBottomColor: bar ? colors.line : 'transparent' }]}>
        <AppBar title={bar ? title : ''} right={<View style={styles.row}>{actions}</View>} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: { position: 'absolute', left: 0, right: 0, top: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row' },
});
