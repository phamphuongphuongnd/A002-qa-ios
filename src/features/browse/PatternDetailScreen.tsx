import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { getPatternMeta } from '@/catalog';
import type { PatternMeta } from '@/catalog/types';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { useIsFavorite } from '@/services/app';
import { FONT_FAMILY, useTheme } from '@/theme';
import { Icon, IconButton, Tag, Txt } from '@/ui';

import { PatternArt } from './art';
import { DetailFrame, DetailNotFound, heroHeight } from './detailFrame';
import { Dots, DrawingHandRow, NumberedList, TraceActions, YourResults } from './detailParts';
import { difficultyLabel, minutesLabel, placementLabel, stepsLabel, styleOccasionLine } from './labels';
import { parseDetailId } from './model';
import { MyDesignDetail } from './MyDesignDetailScreen';
import { catalogRef, push } from './nav';
import { onToggleFavorite } from './parts';

/** /pattern/[id]: S-04 for a catalog id, S-04b for `user:<n>` (an imported design). */
export function PatternRouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const parsed = parseDetailId(id);
  if (parsed?.kind === 'user') return <MyDesignDetail id={parsed.id} />;
  const meta = parsed ? getPatternMeta(parsed.id) : undefined;
  if (!meta) return <DetailNotFound />;
  return <PatternDetail p={meta} />;
}

/** S-04 Pattern detail. */
function PatternDetail({ p }: { p: PatternMeta }) {
  const { colors, radius, space } = useTheme();
  const { height, width, fontScale } = useWindowDimensions();
  const h = heroHeight(height, fontScale);
  const favorite = useIsFavorite(p.id);
  const [step, setStep] = useState<number | null>(null);
  const n = p.steps.length;
  const ref = catalogRef(p.id);
  const difficulty = p.difficulty;

  const hero = (
    <View style={[styles.hero, { backgroundColor: colors.paperSunken }]}>
      {step == null ? (
        <View style={styles.art} accessible accessibilityRole="image" accessibilityLabel={p.name}>
          <PatternArt id={p.id} color={colors.patternInk} scale={0.82} />
        </View>
      ) : (
        <ScrollView
          testID="steps-pager"
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: step * width, y: 0 }}
          onMomentumScrollEnd={(e) => setStep(Math.max(0, Math.min(n - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}
        >
          {p.steps.map((name, i) => (
            <View key={i} style={[styles.art, { width }]} accessible accessibilityLabel={t('library:s04.stepOf', { n: i + 1, total: n, name })}>
              <PatternArt id={p.id} color={colors.patternInk} step={i + 1} prevOpacity={0.5} scale={0.82} />
            </View>
          ))}
        </ScrollView>
      )}
      {step == null ? (
        <Pressable
          testID="steps"
          onPress={() => setStep(0)}
          accessibilityRole="button"
          accessibilityLabel={t('library:s04.steps')}
          style={({ pressed }) => [styles.stepsBtn, { backgroundColor: colors.paperRaised, borderRadius: radius.pill, opacity: pressed ? 0.8 : 1 }]}
        >
          <Icon name="steps" size={18} color={colors.ink} />
          <Txt variant="bodySm" maxFontSizeMultiplier={1.5} style={{ fontFamily: FONT_FAMILY[600] }}>
            {t('library:s04.steps')}
          </Txt>
        </Pressable>
      ) : (
        <View style={styles.stepRow}>
          <Pressable
            testID="steps-close"
            onPress={() => setStep(null)}
            accessibilityRole="button"
            accessibilityHint={t('library:s04.showAllSteps')}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => setStep((s) => Math.max(0, Math.min(n - 1, (s ?? 0) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
            style={[styles.stepTag, { backgroundColor: colors.paperRaised, borderRadius: radius.pill }]}
          >
            <Txt variant="bodySm" numberOfLines={2} maxFontSizeMultiplier={1.5} style={styles.shrink}>
              {t('library:s04.stepOf', { n: step + 1, total: n, name: p.steps[step] })}
            </Txt>
            <Icon name="close" size={16} color={colors.inkMuted} />
          </Pressable>
          <Dots count={n} index={step} />
        </View>
      )}
    </View>
  );

  return (
    <DetailFrame
      title={p.name}
      hero={hero}
      heroHeight={h}
      actions={
        <IconButton
          testID="detail-fav"
          icon={favorite ? 'heartFill' : 'heart'}
          tone="accent"
          selected={favorite}
          accessibilityLabel={favorite ? t('common:ui.favoriteRemove') : t('common:ui.favoriteAdd')}
          onPress={() => onToggleFavorite(p.id)}
        />
      }
    >
      <View style={{ paddingHorizontal: space[4], paddingTop: space[4], gap: space[2] }}>
        <Txt variant="title" accessibilityRole="header">
          {p.name}
        </Txt>
        <View style={styles.tags}>
          <Tag icon="hand" label={placementLabel(p.placement)} />
          <Tag label={difficultyLabel(difficulty)} />
          <Tag icon="clock" label={minutesLabel(p.estMinutes)} />
          <Tag icon="steps" label={stepsLabel(n)} />
        </View>
        <Txt color="inkMuted">{styleOccasionLine(p)}</Txt>
      </View>
      <TraceActions design={ref} />
      <DrawingHandRow />
      <View style={{ paddingHorizontal: space[4], gap: space[3], marginTop: space[5] }}>
        <Txt variant="heading" accessibilityRole="header">
          {t('library:s04.tipsTitle')}
        </Txt>
        <NumberedList items={[t(`library:s04.tips.${difficulty}.1`), t(`library:s04.tips.${difficulty}.2`), t(`library:s04.tips.${difficulty}.3`)]} />
      </View>
      <YourResults design={ref} />
      <Pressable testID="credit" onPress={() => push(routes.credits())} accessibilityRole="link" style={{ paddingHorizontal: space[4], marginTop: space[5], minHeight: 48, justifyContent: 'center' }}>
        <Txt variant="bodySm" color="inkMuted">
          {t('library:s04.credit', { source: p.source })}
          <Txt variant="bodySm" style={{ color: colors.hennaText, fontFamily: FONT_FAMILY[600] }}>
            {t('library:s04.licence')}
          </Txt>
        </Txt>
      </Pressable>
    </DetailFrame>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, overflow: 'hidden' },
  art: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 40 },
  stepsBtn: { position: 'absolute', right: 16, bottom: 12, minHeight: 40, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepRow: { position: 'absolute', left: 16, right: 16, bottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stepTag: { flexShrink: 1, minHeight: 40, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
