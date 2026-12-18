import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { useTheme } from '@/theme';

import { IconButton } from './Button';
import { Txt } from './Txt';

/** Raised surface (paper-raised, radius-lg, shadow-card); pressable when `onPress`. */
export function Card({
  children,
  onPress,
  accessibilityLabel,
  style,
  testID,
}: {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors, radius, shadows } = useTheme();
  const look = { backgroundColor: colors.paperRaised, borderRadius: radius.lg, boxShadow: shadows.card };
  if (!onPress)
    return (
      <View testID={testID} style={[look, style]}>
        {children}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [look, { opacity: pressed ? 0.85 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}

/**
 * Pattern card (mockup Cards › Pattern card; S-02 / S-02a / S-10 grids): 3:4 image of the last step — `art` is the
 * pattern drawing (pattern-ink on paper-sunken), the caller renders it — then the name (label) and the meta line
 * "Palm · Easy · ~10 min" (ink-muted). ♡ in the image's top-right corner when `onToggleFavorite` is given: a 40 dp white
 * disc inside a 48 dp touch frame, its own button ("Add to Favorites" / "Remove from Favorites").
 */
export function PatternCard({
  name,
  meta,
  art,
  favorite,
  onToggleFavorite,
  onPress,
  aspectRatio = 3 / 4,
  style,
  testID,
}: {
  name: string;
  meta?: string;
  art: ReactNode;
  favorite?: boolean;
  onToggleFavorite?: () => void;
  onPress?: () => void;
  /** Width / height of the image (3:4 for designs; 1 for a square imported design). */
  aspectRatio?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors, radius, space } = useTheme();
  // The ♡ is a SIBLING drawn over the card, not a child: on iOS a pressable card is one accessibility element and
  // hides the buttons inside it (VoiceOver / Maestro could not reach the heart — 3B iOS run 48214256114).
  return (
    <View style={style} testID={testID}>
      <Card onPress={onPress} accessibilityLabel={meta ? `${name}, ${meta}` : name}>
        <View style={[styles.img, { aspectRatio, backgroundColor: colors.paperSunken, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }]}>{art}</View>
        <View style={{ padding: space[3], gap: 2 }}>
          <Txt variant="label">{name}</Txt>
          {meta ? (
            <Txt variant="bodySm" color="inkMuted">
              {meta}
            </Txt>
          ) : null}
        </View>
      </Card>
      {onToggleFavorite ? (
        <IconButton
          icon={favorite ? 'heartFill' : 'heart'}
          tone="raised"
          color={colors.hennaText}
          selected={!!favorite}
          accessibilityLabel={favorite ? t('common:ui.favoriteRemove') : t('common:ui.favoriteAdd')}
          onPress={onToggleFavorite}
          style={styles.heart}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  img: { width: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  heart: { position: 'absolute', top: 4, right: 4 },
});
