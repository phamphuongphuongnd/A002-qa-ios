import type { FlashListRef } from '@shopify/flash-list';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATALOG } from '@/catalog';
import type { PatternMeta, Placement } from '@/catalog/types';
import { PLACEMENTS, setQuickPlacement, toggleFilter } from '@/domain/catalogQuery';
import { localDate } from '@/domain/dates';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { appDeps, useFavoriteIds, useSettings } from '@/services/app';
import { clearLibraryFilter, saveLibraryFilter } from '@/services/appSettings';
import { perfMark } from '@/perf/marks';
import { firstScreenSettled } from '@/services/startupGate';
import { firstContentShown, useTheme } from '@/theme';
import { Chip, ChipRow, EmptyState, TAB_TOAST_OFFSET, useToastOffset } from '@/ui';

import { PatternArt } from './art';
import { chipLabel, placementLabel, sortLabel } from './labels';
import { setQuery, useQuery } from './libraryStore';
import { libraryModel, occasionCard } from './model';
import { BigTitle, CollectionsRow, StatusBarScrim, LinkButton, OccasionCard, PatternGrid, RowCard, SectionHeader, sortItems } from './parts';
import { useMenu, type MenuAnchor } from './PopupMenu';
import { SearchField } from './SearchField';
import { push } from './nav';

/** S-02 Library (tab 1): search, placement chips + Filters, occasion card, own image, collections, the grid. */
export function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { colors, space } = useTheme();
  const settings = useSettings();
  const favIds = useFavoriteIds();
  const favorites = useMemo(() => new Set(favIds), [favIds]);
  const query = useQuery();
  const filter = settings.libraryFilter;
  const sort = settings.librarySort;
  const model = useMemo(() => libraryModel(CATALOG, filter, sort, query), [filter, sort, query]);
  const today = localDate(new Date());
  const occ = useMemo(() => occasionCard(CATALOG, today), [today]);
  const menu = useMenu();
  const anchor = useRef<MenuAnchor>(null);
  useToastOffset(TAB_TOAST_OFFSET);

  // The Library is the usual first screen: work it doesn't need (housekeeping) may start once it is drawn.
  useEffect(() => {
    perfMark('library');
    const id = setTimeout(firstScreenSettled, 300);
    return () => clearTimeout(id);
  }, []);

  const list = useRef<FlashListRef<PatternMeta>>(null);
  const toTop = () => list.current?.scrollToOffset({ offset: 0, animated: false });
  const quick = (p: Placement | null) => {
    saveLibraryFilter(appDeps, setQuickPlacement(filter, p));
    toTop();
  };
  const clearAll = () => {
    clearLibraryFilter(appDeps);
    setQuery('');
    toTop();
  };
  const openSort = () => menu.open(sortItems(sort, (s) => saveLibraryFilter(appDeps, filter, s)), anchor.current);

  const header = (
    <View style={{ paddingTop: insets.top + 6 }}>
      <BigTitle title={t('library:s02.title')} />
      <SearchField value={query} onChange={setQuery} />
      <ChipRow style={{ marginTop: space[2] }}>
        <Chip testID="chip-filters" label={t('library:s02.filters')} icon="filters" badge={model.badge || undefined} onPress={() => push(routes.filters())} />
        {model.activeChips.length ? (
          // Mockup "filtered": the chips chosen in S-03 (turmeric); a tap removes one.
          model.activeChips.map((c) => (
            <Chip key={`${c.group}:${c.value}`} testID={`active-${c.value}`} label={chipLabel(c)} selected onPress={() => saveLibraryFilter(appDeps, toggleFilter(filter, c.group, c.value as never))} />
          ))
        ) : (
          <>
            <Chip testID="chip-all" label={t('library:s02.all')} selected={model.quick === 'all'} onPress={() => quick(null)} />
            {PLACEMENTS.map((p) => (
              <Chip key={p} testID={`chip-${p}`} label={placementLabel(p)} selected={model.quick === p} onPress={() => quick(model.quick === p ? null : p)} />
            ))}
          </>
        )}
      </ChipRow>
      {model.narrowed ? null : (
        <>
          <View style={{ height: space[3] }} />
          <OccasionCard coming={occ.coming} count={occ.count} onPress={() => push(routes.collection(occ.coming.occasion))} />
          <View style={{ height: space[3] }} />
          <RowCard testID="own-image" icon="imagePlus" title={t('library:s02.ownTitle')} body={t('library:s02.ownBody')} onPress={() => push(routes.importImage())} />
          <SectionHeader title={t('library:s02.collections')} />
          <CollectionsRow onOpen={(o) => push(routes.collection(o))} />
        </>
      )}
      <SectionHeader title={model.narrowed ? t('library:s02.designs', { count: model.items.length }) : t('library:s02.allDesigns', { count: model.total })}>
        {model.narrowed ? <LinkButton testID="clear-all" label={t('library:s02.clearAll')} onPress={clearAll} /> : null}
        {model.items.length > 1 ? (
          <View ref={anchor} collapsable={false}>
            <LinkButton testID="sort" label={sortLabel(sort)} icon="chevD" accessibilityLabel={t('library:s02.sortBy', { sort: sortLabel(sort) })} onPress={openSort} />
          </View>
        ) : null}
      </SectionHeader>
    </View>
  );

  const empty = (
    <EmptyState
      art={<PatternArt id="palm-lotus-01" color={colors.patternInk} scale={0.7} />}
      title={t('library:s02.emptyTitle')}
      body={t('library:s02.emptyBody')}
      actionLabel={t('library:s02.clearAll')}
      actionVariant="secondary"
      onAction={clearAll}
    />
  );

  return (
    <View style={styles.root}>
      <PatternGrid listRef={list} testID="library-grid" onLoad={firstContentShown} items={model.items} favorites={favorites} header={header} empty={empty} />
      <StatusBarScrim />
      {menu.element}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
