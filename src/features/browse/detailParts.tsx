import { Image } from 'expo-image';
import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { usePrewarmCamera } from '@/camera/prewarm';
import type { DrawingHand } from '@/db/repos/settings';
import type { ResultRow } from '@/db/types';
import { formatDuration } from '@/domain/results';
import { t } from '@/i18n';
import { routes, type DesignRef } from '@/routes';
import { appDeps, useResultsForDesign, useSettings } from '@/services/app';
import { changeSettings } from '@/services/appSettings';
import { fixed, FONT_FAMILY, useTheme, valueRowStacked } from '@/theme';
import { Button, Icon, Txt } from '@/ui';

import { useMenu, type MenuAnchor } from './PopupMenu';
import { SectionHeader } from './parts';
import { push } from './nav';
import { markResultTap } from '../results/openTiming';

/** The 3 ways to draw (S-04 / S-04b): Trace on hand (main) · Practice on paper · Lightbox (no camera). */
export function TraceActions({ design }: { design: DesignRef }) {
  const { space } = useTheme();
  usePrewarmCamera(); // 2D: start the camera library while S-04 is shown (no camera opened) → S-05 opens faster
  return (
    <View style={{ paddingHorizontal: space[4], paddingTop: space[5], gap: space[2] }}>
      <Button testID="trace-hand" label={t('library:s04.traceHand')} icon="hand" block onPress={() => push(routes.trace(design, { mode: 'hand' }))} />
      <Button testID="trace-paper" label={t('library:s04.tracePaper')} icon="paper" variant="secondary" block onPress={() => push(routes.trace(design, { mode: 'paper' }))} />
      <Button testID="lightbox" label={t('library:s04.lightbox')} icon="lightbox" variant="ghost" block onPress={() => push(routes.lightbox(design))} />
    </View>
  );
}

export const handLabel = (h: DrawingHand) => (h === 'left' ? t('library:s04.leftHand') : t('library:s04.rightHand'));

/** "Drawing on: Right hand ▾" (Settings › Drawing hand, remembered; flips the design in On-hand mode). */
export function DrawingHandRow() {
  const { colors, radius, space } = useTheme();
  const hand = useSettings().drawingHand;
  const menu = useMenu();
  const anchor = useRef<MenuAnchor>(null);
  const pick = (h: DrawingHand) => changeSettings(appDeps, { drawingHand: h });
  const open = () =>
    menu.open([
      { key: 'right', label: t('library:s04.rightHand'), selected: hand === 'right', onPress: () => pick('right') },
      { key: 'left', label: t('library:s04.leftHand'), selected: hand === 'left', onPress: () => pick('left') },
    ], anchor.current);
  // From 150 % text the value goes under the title (like ListRow), so "Drawing on" never breaks mid-word.
  const stacked = valueRowStacked(useWindowDimensions().fontScale);
  const value = (
    <View ref={anchor} collapsable={false} style={[styles.handValue, stacked ? styles.handValueStacked : null]}>
      <Txt variant="bodySm" color="inkMuted" style={{ fontFamily: FONT_FAMILY[500] }}>
        {handLabel(hand)}
      </Txt>
      <Icon name="chevD" size={18} color={colors.inkMuted} />
    </View>
  );
  return (
    <View style={{ marginHorizontal: space[4], marginTop: space[2] }}>
      <Pressable
        testID="drawing-hand"
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${t('library:s04.drawingOn')}, ${handLabel(hand)}. ${t('library:s04.drawingOnSub')}`}
        style={({ pressed }) => [styles.handRow, { borderColor: colors.line, gap: space[3], opacity: pressed ? 0.7 : 1 }]}
      >
        <View style={[styles.handTile, { backgroundColor: colors.hennaSoft, borderRadius: radius.md }]}>
          <Icon name="hand" size={20} color={colors.hennaText} />
        </View>
        <View style={styles.flex}>
          <Txt variant="label">{t('library:s04.drawingOn')}</Txt>
          <Txt variant="bodySm" color="inkMuted">
            {t('library:s04.drawingOnSub')}
          </Txt>
          {stacked ? value : null}
        </View>
        {stacked ? null : value}
      </Pressable>
      {menu.element}
    </View>
  );
}

/** "Your results (2)": small photos scrolling sideways, a tap opens S-12 (no "See all" — product.md S-04, Q3). */
export function YourResults({ design }: { design: string }) {
  const results = useResultsForDesign(design);
  const { space } = useTheme();
  if (!results.length) return null;
  return (
    <View>
      <SectionHeader title={t('library:s04.results', { count: results.length })} style={{ marginTop: space[6], minHeight: 32 }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space[4], gap: space[2], paddingTop: space[2] }}>
        {results.map((r) => (
          <ResultThumb key={r.id} r={r} />
        ))}
      </ScrollView>
    </View>
  );
}

function ResultThumb({ r }: { r: ResultRow }) {
  const { colors, radius } = useTheme();
  const video = r.kind === 'video';
  const src = r.thumbPath ?? (video ? null : r.filePath);
  const label = video ? t('library:s04.resultVideo', { duration: formatDuration(r.durationMs ?? 0) }) : t('library:s04.resultPhoto');
  return (
    <Pressable
      testID={`result-${r.id}`}
      onPress={() => {
        markResultTap();
        push(routes.result(r.id));
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.thumb, { borderRadius: radius.md, backgroundColor: colors.paperSunken, opacity: pressed ? 0.8 : 1 }]}
    >
      {src ? (
        <Image source={{ uri: appDeps.files.uri(src) }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={src} transition={0} />
      ) : (
        <Icon name={video ? 'timelapse' : 'image'} size={28} color={colors.inkMuted} />
      )}
      {video ? (
        <View style={styles.vbadge}>
          <Icon name="play" size={10} color={fixed.traceInk} />
          <Txt variant="caption" maxFontSizeMultiplier={1.3} style={{ color: fixed.traceInk, fontFamily: FONT_FAMILY[700], fontSize: 11, lineHeight: 13 }}>
            {formatDuration(r.durationMs ?? 0)}
          </Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Numbered tips (mockup `ht-bul` with `dotc` numbers). */
export function NumberedList({ items }: { items: string[] }) {
  const { colors, space } = useTheme();
  return (
    <View style={{ gap: space[3] }}>
      {items.map((s, i) => (
        <View key={i} style={styles.li}>
          <View style={[styles.dotc, { backgroundColor: colors.hennaSoft }]}>
            <Txt variant="label" maxFontSizeMultiplier={1.3} style={{ color: colors.hennaText }}>
              {String(i + 1)}
            </Txt>
          </View>
          <Txt style={styles.flex}>{s}</Txt>
        </View>
      ))}
    </View>
  );
}

/** Step dots (mockup `ht-dots`): the current one is a 24 dp henna pill. */
export function Dots({ count, index }: { count: number; index: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.dots} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.dot, i === index ? { width: 24, backgroundColor: colors.henna, opacity: 1 } : { backgroundColor: colors.lineStrong }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  handRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: 8 },
  handTile: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  handValue: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 48 },
  handValueStacked: { minHeight: 32, alignSelf: 'flex-start' },
  thumb: { width: 96, height: 96, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  vbadge: { position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(16,10,6,0.62)', paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
  li: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dotc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, opacity: 0.5 },
});
