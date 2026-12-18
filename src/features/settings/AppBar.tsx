import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { IconButton, Txt } from '@/ui';

/**
 * Mockup `ht-appbar` (56 dp: ‹ / ×, title 17/24 bold, icons on the right) for the 3D stack screens — S-07, S-12,
 * S-14, S-17, S-18, S-19 hide the native header and draw this one (the mockup's bar, not the platform's).
 * Pads the status bar itself.
 */
export function AppBar({
  title,
  left = 'back',
  onLeft,
  leftLabel,
  right,
  style,
}: {
  title?: string;
  left?: 'back' | 'close' | 'none';
  onLeft?: () => void;
  leftLabel?: string;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[{ paddingTop: insets.top }, style]}>
      <View style={styles.bar}>
        {left !== 'none' ? (
          <IconButton
            icon={left}
            onPress={onLeft}
            accessibilityLabel={leftLabel ?? (left === 'close' ? t('settings:common.close') : t('settings:common.back'))}
            testID="appbar-left"
          />
        ) : null}
        <Txt variant="heading" numberOfLines={1} accessibilityRole="header" style={[styles.title, left === 'none' && styles.titleAlone]} maxFontSizeMultiplier={1.6}>
          {title ?? ''}
        </Txt>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
    </View>
  );
}

/** Mockup `ht-bigtitle` (Fraunces 28/34) with the optional `small` line under it ("12 results"). Tab screens. */
export function BigTitle({ title, small }: { title: string; small?: string }) {
  return (
    <View style={styles.big}>
      <Txt variant="titleLg" accessibilityRole="header">
        {title}
      </Txt>
      {small ? (
        <Txt variant="bodySm" color="inkMuted" style={styles.small}>
          {small}
        </Txt>
      ) : null}
    </View>
  );
}

/** Full-screen page on the paper background (pushed screens draw their own AppBar). */
export function Page({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.page, { backgroundColor: colors.paper }, style]}>{children}</View>;
}

/** Tab screens: status bar pad + paper background (the tab bar pads the bottom). */
export function TabPage({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <Page style={{ paddingTop: insets.top }}>{children}</Page>;
}

/** Content column: never wider than 600 dp on a tablet (A010 B-10…B-13). */
export const COLUMN_MAX = 600;

const styles = StyleSheet.create({
  bar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  title: { flex: 1, marginHorizontal: 6 },
  titleAlone: { marginLeft: 12 },
  right: { flexDirection: 'row', alignItems: 'center' },
  big: { marginTop: 8, marginHorizontal: 16, marginBottom: 12 },
  small: { marginTop: 2 },
  page: { flex: 1 },
});
