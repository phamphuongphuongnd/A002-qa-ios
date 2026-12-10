import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { router } from 'expo-router';
import { memo, useCallback, useMemo, type ReactElement, type ReactNode, type Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Occasion, PatternMeta } from '@/catalog/types';
import type { SortKey } from '@/domain/catalogQuery';
import { COLLECTIONS, type ComingUp } from '@/domain/occasions';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { appDeps } from '@/services/app';
import { toggleFavorite } from '@/services/designs';
import { FONT_FAMILY, gridColumns, MAX_FONT_SCALE, useTheme } from '@/theme';
import { haptics, Icon, IconButton, PatternCard, showToast, Txt, type IconName } from '@/ui';

import { PatternArt } from './art';
import { comingUpTexts, isUrgent, metaLine, occasionLabel, sortLabel } from './labels';
import { OCCASION_ART } from './model';
import type { MenuItem } from './PopupMenu';
import { push } from './nav';

// ---------------------------------------------------------------- bars and headings

/** Plain app bar (mockup `ht-appbar`, 56 dp): ← back, title (heading, one line), optional right side. */
export function AppBar({ title, right, onBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  const { space } = useTheme();
  return (
    <View style={[styles.appbar, { paddingHorizontal: space[1] }]}>
      <IconButton icon="back" accessibilityLabel={t('library:s04.back')} onPress={onBack ?? (() => router.back())} />
      <Txt variant="heading" numberOfLines={1} accessibilityRole="header" style={styles.appbarTitle} maxFontSizeMultiplier={1.6}>
        {title ?? ''}
      </Txt>
      {right}
    </View>
  );
}

/** Big Fraunces title of a tab / collection (mockup `ht-bigtitle`) with an optional line under it. */
export function BigTitle({ title, sub, style }: { title: string; sub?: string; style?: StyleProp<ViewStyle> }) {
  const { space } = useTheme();
  return (
    <View style={[{ marginHorizontal: space[4], marginBottom: space[3], gap: 2 }, style]}>
      <Txt variant="titleLg" accessibilityRole="header">
        {title}
      </Txt>
      {sub ? (
        <Txt variant="bodySm" color="inkMuted">
          {sub}
        </Txt>
      ) : null}
    </View>
  );
}

/** Section row (mockup `ht-sec`): heading left, links right; wraps under each other when the text is large. */
export function SectionHeader({ title, children, style }: { title: string; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { space } = useTheme();
  return (
    <View style={[styles.sec, { paddingHorizontal: space[4], marginTop: space[5], marginBottom: space[1] }, style]}>
      <Txt variant="heading" accessibilityRole="header" style={styles.secTitle}>
        {title}
      </Txt>
      {children ? <View style={styles.secLinks}>{children}</View> : null}
    </View>
  );
}

/** Link-styled button with an optional trailing icon ("Featured ▾", "Clear all", "More safety tips ›"). */
export function LinkButton({ label, icon, onPress, accessibilityLabel, testID }: { label: string; icon?: IconName; onPress: () => void; accessibilityLabel?: string; testID?: string }) {
  const { colors, space } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [styles.link, { paddingHorizontal: space[2], opacity: pressed ? 0.6 : 1 }]}
    >
      <Txt variant="bodySm" style={{ color: colors.hennaText, fontFamily: FONT_FAMILY[600] }}>
        {label}
      </Txt>
      {icon ? <Icon name={icon} size={16} color={colors.hennaText} /> : null}
    </Pressable>
  );
}

/** Sort menu items (S-02 / S-02a "Featured ▾": Featured · Easiest first · Quickest). */
export function sortItems(current: SortKey, onPick: (s: SortKey) => void): MenuItem[] {
  return (['featured', 'easiest', 'quickest'] as const).map((s) => ({ key: s, label: sortLabel(s), selected: s === current, onPress: () => onPick(s) }));
}

/** Paper strip under the transparent status bar so a scrolled grid never shows through it (edge-to-edge). */
export function StatusBarScrim() {
  const { colors } = useTheme();
  const top = useSafeAreaInsets().top;
  return <View pointerEvents="none" style={[styles.scrim, { height: top, backgroundColor: colors.paper }]} />;
}

// ---------------------------------------------------------------- pattern grid

/** ♡ tap: toggle, light tick, toast "Added to Favorites" / "Removed from Favorites". */
export function onToggleFavorite(id: string) {
  const added = toggleFavorite(appDeps, id);
  haptics.tick();
  showToast({ message: added ? t('library:toast.favoriteAdded') : t('library:toast.favoriteRemoved'), icon: added ? 'heartFill' : 'heart' });
}

const CatalogCell = memo(function CatalogCell({ p, favorite, color }: { p: PatternMeta; favorite: boolean; color: string }) {
  return (
    <PatternCard
      testID={`card-${p.id}`}
      name={p.name}
      meta={metaLine(p)}
      art={<PatternArt id={p.id} color={color} />}
      favorite={favorite}
      onToggleFavorite={() => onToggleFavorite(p.id)}
      onPress={() => push(routes.pattern(p.id))}
    />
  );
});

/** Padding of a grid cell so two columns sit 16 dp from the screen edges with a 12 dp gap (mockup `ht-grid`). */
export function cellPadding(index: number, columns: number): ViewStyle {
  if (columns === 1) return { paddingHorizontal: 16, paddingBottom: 12 };
  return index % 2 === 0 ? { paddingLeft: 16, paddingRight: 6, paddingBottom: 12 } : { paddingLeft: 6, paddingRight: 16, paddingBottom: 12 };
}

/**
 * The 2-column grid of catalog designs (S-02, S-02a, S-10) — one column from 160 % text (product.md §5.0). FlashList:
 * the 48 cards recycle; the header (search, chips, occasion card…) and the empty state scroll with it.
 */
export function PatternGrid({
  items,
  favorites,
  header,
  empty,
  footer,
  listRef,
  testID,
  onLoad,
}: {
  items: readonly PatternMeta[];
  favorites: ReadonlySet<string>;
  header?: ReactElement;
  empty?: ReactElement;
  footer?: ReactElement;
  listRef?: Ref<FlashListRef<PatternMeta>>;
  testID?: string;
  /**
   * The first cards are on screen (Library hides the splash then): the first cell's layout, or FlashList onLoad —
   * whichever comes first. onLoad alone waits for every visible cell of FlashList v2's progressive first render
   * (A13 / API 37 release: content only after the 1.5 s splash fallback). Called more than once; callers ignore repeats.
   */
  onLoad?: () => void;
}) {
  const { colors } = useTheme();
  const columns = gridColumns(useWindowDimensions().fontScale);
  const render = useCallback(
    ({ item, index }: { item: PatternMeta; index: number }) => (
      <View style={cellPadding(index, columns)} onLayout={index === 0 ? onLoad : undefined}>
        <CatalogCell p={item} favorite={favorites.has(item.id)} color={colors.patternInk} />
      </View>
    ),
    [columns, favorites, colors.patternInk, onLoad],
  );
  // FlashList v2 re-renders a cell only when item / extraData / renderItem change — NOT its index. A design that
  // moves (sort, filter) kept its old column's padding (API 37 release: rows shifted 10 dp left / right). A new
  // list → new extraData → every cell re-renders with its index.
  const extra = useMemo(() => ({ favorites, items }), [favorites, items]);
  return (
    <FlashList
      ref={listRef}
      testID={testID}
      key={columns}
      data={items}
      numColumns={columns}
      keyExtractor={keyOf}
      renderItem={render}
      extraData={extra}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={footer ?? <View style={{ height: 24 }} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onLoad={onLoad}
    />
  );
}
const keyOf = (p: PatternMeta) => p.id;

// ---------------------------------------------------------------- Library blocks

/** Occasion card (§3.3, mockup `ht-occ`): overline + title, "See N designs ›"; turmeric when ≤ 3 days away. */
export function OccasionCard({ coming, count, onPress }: { coming: ComingUp; count: number; onPress: () => void }) {
  const { colors, radius, shadows, space } = useTheme();
  const { overline, title } = comingUpTexts(coming);
  const urgent = isUrgent(coming);
  const bg = urgent ? colors.turmeric : colors.henna;
  const fg = urgent ? colors.onTurmeric : colors.onHenna;
  const cta = t('library:s02.seeDesigns', { count });
  return (
    <Pressable
      testID="occasion-card"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${overline}: ${title}. ${cta}`}
      style={({ pressed }) => [styles.occ, { marginHorizontal: space[4], borderRadius: radius.lg, backgroundColor: bg, boxShadow: shadows.card, opacity: pressed ? 0.9 : 1 }]}
    >
      <View style={[styles.occArt, { opacity: urgent ? 0.3 : 0.42 }]} importantForAccessibility="no-hide-descendants">
        <PatternArt id={OCCASION_ART[coming.occasion]} color={fg} scale={1} />
      </View>
      <View style={styles.occText}>
        <Txt variant="overline" style={{ color: fg, opacity: 0.9 }}>
          {overline}
        </Txt>
        <Txt variant="title" style={{ color: fg, marginTop: 6 }}>
          {title}
        </Txt>
      </View>
      <View style={[styles.occGo, { backgroundColor: fg, borderRadius: radius.pill }]}>
        <Txt variant="bodySm" style={{ color: bg, fontFamily: FONT_FAMILY[700] }}>
          {cta}
        </Txt>
        <Icon name="chevR" size={16} color={bg} />
      </View>
    </Pressable>
  );
}

/** Row card (mockup `ht-rowcard`): icon tile, title + line, chevron — "Trace your own image". */
export function RowCard({ icon, title, body, onPress, testID }: { icon: IconName; title: string; body: string; onPress: () => void; testID?: string }) {
  const { colors, radius, shadows, space } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      style={({ pressed }) => [styles.rowcard, { marginHorizontal: space[4], borderRadius: radius.lg, backgroundColor: colors.paperRaised, boxShadow: shadows.card, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[styles.tile, { backgroundColor: colors.hennaSoft }]}>
        <Icon name={icon} size={24} color={colors.hennaText} />
      </View>
      <View style={styles.flex}>
        <Txt variant="label">{title}</Txt>
        <Txt variant="bodySm" color="inkMuted">
          {body}
        </Txt>
      </View>
      <Icon name="chevR" size={20} color={colors.inkMuted} />
    </Pressable>
  );
}

/** "Collections" row (mockup `ht-colls`): Wedding · Eid · Diwali · Karva Chauth; 4 across, scrolls when text is large. */
export function CollectionsRow({ onOpen }: { onOpen: (o: Occasion) => void }) {
  const { colors, radius, shadows, space } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const fit = (width - 32 - 30) / 4;
  const cardW = Math.max(fit, 76 * Math.min(fontScale, MAX_FONT_SCALE));
  const scrolls = cardW > fit + 0.5;
  const cards = COLLECTIONS.map((o) => (
    <Pressable
      key={o}
      testID={`collection-${o}`}
      onPress={() => onOpen(o)}
      accessibilityRole="button"
      accessibilityLabel={occasionLabel(o)}
      style={({ pressed }) => [{ width: cardW, borderRadius: radius.lg, backgroundColor: colors.paperRaised, boxShadow: shadows.card, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[styles.collThumb, { backgroundColor: colors.paperSunken, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }]}>
        <PatternArt id={OCCASION_ART[o]} color={colors.patternInk} scale={0.92} />
      </View>
      <Txt variant="caption" align="center" numberOfLines={2} style={styles.collName}>
        {occasionLabel(o)}
      </Txt>
    </Pressable>
  ));
  if (scrolls)
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space[4], gap: 10, paddingVertical: 4 }}>
        {cards}
      </ScrollView>
    );
  return <View style={[styles.colls, { paddingHorizontal: space[4], paddingVertical: 4 }]}>{cards}</View>;
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', left: 0, right: 0, top: 0 },
  appbar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 2 },
  appbarTitle: { flex: 1, marginHorizontal: 6 },
  sec: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8 },
  secTitle: { flexShrink: 1 },
  secLinks: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginRight: -8 },
  link: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 2 },
  occ: { minHeight: 148, padding: 18, paddingBottom: 16, overflow: 'hidden', justifyContent: 'space-between' },
  occArt: { position: 'absolute', right: -24, top: -16, width: 190, height: 200 },
  occText: { maxWidth: 210 },
  occGo: { alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 14, paddingVertical: 6, marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowcard: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingLeft: 12, paddingRight: 10, minHeight: 72 },
  tile: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  colls: { flexDirection: 'row', gap: 10 },
  collThumb: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  collName: { paddingHorizontal: 4, paddingTop: 7, paddingBottom: 8, fontFamily: FONT_FAMILY[600] },
});
