import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATALOG } from '@/catalog';
import type { Occasion } from '@/catalog/types';
import type { SortKey } from '@/domain/catalogQuery';
import { isCollection } from '@/domain/occasions';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { useFavoriteIds } from '@/services/app';
import { EmptyState, IconButton, TAB_TOAST_OFFSET, useToastOffset } from '@/ui';

import { occasionLabel, sortLabel } from './labels';
import { collectionItems } from './model';
import { AppBar, BigTitle, LinkButton, PatternGrid, SectionHeader, sortItems } from './parts';
import { useMenu, type MenuAnchor } from './PopupMenu';

/** S-02a Collection: one occasion, its own sort (not saved), grid like S-02. Pushed inside the Library tab (tab bar stays). */
export function CollectionScreen() {
  const insets = useSafeAreaInsets();
  const { occasion } = useLocalSearchParams<{ occasion: string }>();
  const [sort, setSort] = useState<SortKey>('featured');
  const favIds = useFavoriteIds();
  const favorites = useMemo(() => new Set(favIds), [favIds]);
  const valid = typeof occasion === 'string' && isCollection(occasion);
  const items = useMemo(() => (valid ? collectionItems(CATALOG, occasion, sort) : []), [valid, occasion, sort]);
  const menu = useMenu();
  const anchor = useRef<MenuAnchor>(null);
  useToastOffset(TAB_TOAST_OFFSET);
  const openSort = () => menu.open(sortItems(sort, setSort), anchor.current);

  if (!valid)
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <AppBar />
        <EmptyState icon="alert" title={t('library:s02a.notFound')} actionLabel={t('library:s04.backToLibrary')} onAction={() => router.dismissTo(routes.library())} />
      </View>
    );

  const header = (
    <View>
      <BigTitle title={occasionLabel(occasion)} sub={t(`library:s02a.desc.${occasion as Exclude<Occasion, 'everyday'>}`)} />
      <SectionHeader title={t('library:s02.designs', { count: items.length })} style={{ marginTop: 6 }}>
        <LinkButton testID="sort" label={sortLabel(sort)} icon="chevD" accessibilityLabel={t('library:s02.sortBy', { sort: sortLabel(sort) })} onPress={openSort} />
      </SectionHeader>
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AppBar
        right={
          <View ref={anchor} collapsable={false}>
            <IconButton icon="sort" accessibilityLabel={t('library:s02.sortBy', { sort: sortLabel(sort) })} onPress={openSort} />
          </View>
        }
      />
      <PatternGrid testID="collection-grid" items={items} favorites={favorites} header={header} footer={<View style={{ height: 24 }} />} />
      {menu.element}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
