/**
 * S-11 My henna (tab 3, product.md §3.10 / §5 S-11, mockup `screens.myhenna`): "My henna" + "12 results", occasion
 * chips (All + 6), "For: Anyone ▾" sheet, 3-column square grid grouped by month (newest first), video cells with ▶ and
 * the length. Empty: hand + lotus art, "Your henna gallery", "Start tracing" → Library. Real rows via useResults.
 */
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { filterResults, formatDuration, groupByMonth, peopleOf, RESULT_OCCASIONS, type ResultFilter } from '@/domain/results';
import type { ResultOccasion } from '@/domain/types';
import type { ResultRow } from '@/db/types';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { useResults } from '@/services/app';
import { expoFileStore } from '@/services/native/expoFiles';
import { fixed, useTheme } from '@/theme';
import { Chip, ChipRow, EmptyState, Icon, RadioRow, Sheet, Txt } from '@/ui';

import { BigTitle, COLUMN_MAX, TabPage } from '../settings/AppBar';
import { CatalogArt } from './DesignArt';
import { dayLabel, monthLabel, occasionLabel } from './labels';
import { markResultTap } from './openTiming';

const GAP = 3;
const PAD = 16;

type Row = { type: 'month'; key: string; label: string } | { type: 'cells'; key: string; items: ResultRow[] };

/** Month headers + rows of 3 (pure; tested). */
export function galleryRows(list: readonly ResultRow[], columns = 3): Row[] {
  const rows: Row[] = [];
  for (const g of groupByMonth(list)) {
    rows.push({ type: 'month', key: `m-${g.month}`, label: monthLabel(g.month) });
    for (let i = 0; i < g.items.length; i += columns) rows.push({ type: 'cells', key: `r-${g.month}-${i}`, items: g.items.slice(i, i + columns) });
  }
  return rows;
}

export function MyHennaScreen() {
  const all = useResults();
  return <MyHennaView results={all} />;
}

/** The screen without the database (render tests pass rows). */
export function MyHennaView({ results }: { results: ResultRow[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<ResultFilter>({ occasion: null, person: null });
  const [forOpen, setForOpen] = useState(false);
  const { width } = useWindowDimensions();
  const col = Math.min(width, COLUMN_MAX);
  const cell = Math.floor((col - PAD * 2 - GAP * 2) / 3);

  const shown = useMemo(() => filterResults(results, filter), [results, filter]);
  const rows = useMemo(() => galleryRows(shown), [shown]);
  const people = useMemo(() => peopleOf(results), [results]);

  if (!results.length) {
    return (
      <TabPage>
        <BigTitle title={t('results:s11.title')} />
        <EmptyState
          style={styles.empty}
          art={<CatalogArt id="palm-lotus-01" size={120} />}
          title={t('results:s11.emptyTitle')}
          body={t('results:s11.emptyBody')}
          actionLabel={t('results:s11.emptyAction')}
          actionIcon="camera"
          onAction={() => router.navigate(routes.library())}
        />
      </TabPage>
    );
  }

  const header = (
    <View>
      <BigTitle title={t('results:s11.title')} small={t('results:s11.count', { count: results.length })} />
      <View accessibilityRole="tablist" accessibilityLabel={t('results:s11.filterLabel')}>
        <ChipRow>
          <Chip label={t('results:occasion.all')} selected={!filter.occasion} onPress={() => setFilter({ ...filter, occasion: null })} testID="occ-all" />
          {RESULT_OCCASIONS.map((o) => (
            <Chip key={o} label={occasionLabel(o)} selected={filter.occasion === o} onPress={() => setFilter({ ...filter, occasion: filter.occasion === o ? null : (o as ResultOccasion) })} testID={`occ-${o}`} />
          ))}
        </ChipRow>
      </View>
      <View style={styles.forRow}>
        <ForButton label={filter.person ? t('results:s11.forPerson', { name: filter.person }) : t('results:s11.forAnyone')} active={!!filter.person} onPress={() => setForOpen(true)} />
      </View>
    </View>
  );

  return (
    <TabPage>
      <FlashList
        data={rows}
        keyExtractor={(r) => r.key}
        getItemType={(r) => r.type}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        renderItem={({ item }) =>
          item.type === 'month' ? (
            <Txt variant="overline" color="inkMuted" style={styles.month} accessibilityRole="header">
              {item.label}
            </Txt>
          ) : (
            <View style={[styles.cells, { gap: GAP, marginBottom: GAP }]}>
              {item.items.map((r) => (
                <Cell key={r.id} r={r} size={cell} onPress={() => {
                    markResultTap();
                    router.push(routes.result(r.id));
                  }} />
              ))}
            </View>
          )
        }
        ListEmptyComponent={
          <EmptyState
            style={styles.noMatch}
            icon="filters"
            title={t('results:s11.noMatchTitle')}
            body={t('results:s11.noMatchBody')}
            actionLabel={t('results:s11.clearFilters')}
            actionVariant="secondary"
            onAction={() => setFilter({ occasion: null, person: null })}
          />
        }
      />
      <Sheet visible={forOpen} onClose={() => setForOpen(false)} title={t('results:s11.forSheet')}>
        <View>
          {[null, ...people].map((p) => (
            <RadioRow
              key={p ?? '-'}
              label={p ?? t('results:s11.anyone')}
              selected={(filter.person ?? null)?.toLowerCase() === p?.toLowerCase() || (!filter.person && !p)}
              right={
                <Txt color="inkMuted" variant="bodySm">
                  {String(p ? filterResults(results, { occasion: null, person: p }).length : results.length)}
                </Txt>
              }
              onPress={() => {
                setFilter({ ...filter, person: p });
                setForOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </TabPage>
  );
}

function ForButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.forHit} testID="for-button">
      <View style={[styles.forPill, { borderRadius: radius.pill, borderColor: active ? colors.turmeric : colors.lineStrong, backgroundColor: active ? colors.turmericSoft : 'transparent' }]}>
        <Icon name="user" size={16} color={colors.ink} />
        <Txt variant="label" style={styles.forText} numberOfLines={1}>
          {label}
        </Txt>
        <Icon name="chevD" size={16} color={colors.ink} />
      </View>
    </Pressable>
  );
}

const Cell = memo(function Cell({ r, size, onPress }: { r: ResultRow; size: number; onPress: () => void }) {
  const { colors } = useTheme();
  const path = r.thumbPath ?? (r.kind === 'photo' ? r.filePath : null);
  const uri = path ? expoFileStore.uri(path) : null;
  const what = r.kind === 'video' ? t('results:s11.video', { duration: formatDuration(r.durationMs ?? 0) }) : t('results:s11.photo');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('results:s11.cell', { kind: what, date: dayLabel(r.date) })}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.paperSunken, opacity: pressed ? 0.8 : 1 }]}
      testID={`cell-${r.id}`}
    >
      {uri ? (
        <Image source={{ uri }} recyclingKey={uri} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} cachePolicy="memory-disk" />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Icon name="timelapse" size={28} color={colors.inkMuted} />
        </View>
      )}
      {r.kind === 'video' ? (
        <View style={[styles.badge, { backgroundColor: fixed.traceScrim }]}>
          <Icon name="play" size={10} color={fixed.traceInk} />
          <Txt variant="caption" maxFontSizeMultiplier={1.3} style={{ color: fixed.traceInk }}>
            {formatDuration(r.durationMs ?? 0)}
          </Txt>
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  list: { paddingBottom: 24 },
  forRow: { paddingHorizontal: PAD, paddingTop: 4, flexDirection: 'row' },
  forHit: { minHeight: 48, justifyContent: 'center', maxWidth: '100%' },
  forPill: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  forText: { flexShrink: 1 },
  month: { marginTop: 20, marginBottom: 8, marginHorizontal: PAD },
  cells: { flexDirection: 'row', paddingHorizontal: PAD },
  badge: { position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
  center: { alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, paddingHorizontal: 32 },
  noMatch: { paddingVertical: 48, paddingHorizontal: 32 },
});
