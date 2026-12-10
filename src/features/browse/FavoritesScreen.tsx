import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef, type ReactElement } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATALOG } from '@/catalog';
import type { UserDesignRow } from '@/db/types';
import { t } from '@/i18n';
import { routes, type FavoritesSegment } from '@/routes';
import { useFavoriteIds, useUserDesigns } from '@/services/app';
import { fixed, FONT_FAMILY, gridColumns, useTheme } from '@/theme';
import { EmptyState, Icon, IconButton, Segmented, TAB_TOAST_OFFSET, Txt, useToastOffset } from '@/ui';

import { PatternArt } from './art';
import { UserDesignImage } from './userArt';
import { DesignDialogs, type DesignDialog } from './designDialogs';
import { formatDay } from './labels';
import { favoriteItems } from './model';
import { myDesignHref, push, userRef } from './nav';
import { BigTitle, cellPadding, PatternGrid, StatusBarScrim } from './parts';
import { useMenu } from './PopupMenu';

/** S-10 Favorites (tab 2): "Favorites | My designs". */
export function FavoritesScreen() {
  const insets = useSafeAreaInsets();
  const { space } = useTheme();
  const params = useLocalSearchParams<{ segment?: string }>();
  const [segment, setSegment] = useState<FavoritesSegment>(params.segment === 'designs' ? 'designs' : 'favorites');
  // S-07 "Save" opens this tab on My designs (routes.favorites({ segment: 'designs' })).
  const [seenParam, setSeenParam] = useState(params.segment);
  if (params.segment !== seenParam) {
    setSeenParam(params.segment);
    if (params.segment === 'designs' || params.segment === 'favorites') setSegment(params.segment);
  }
  useToastOffset(TAB_TOAST_OFFSET);

  const top = (
    <View style={{ paddingTop: insets.top + 6 }}>
      <BigTitle title={t('library:s10.title')} />
      <View style={{ paddingHorizontal: space[4], paddingBottom: space[3] }}>
        <Segmented
          value={segment}
          onChange={setSegment}
          options={[
            { value: 'favorites', label: t('library:s10.segFavorites') },
            { value: 'designs', label: t('library:s10.segDesigns') },
          ]}
        />
      </View>
    </View>
  );
  return (
    <View style={styles.root}>
      {segment === 'favorites' ? <FavoritesGrid top={top} /> : <MyDesignsGrid top={top} />}
      <StatusBarScrim />
    </View>
  );
}

function FavoritesGrid({ top }: { top: ReactElement }) {
  const { colors } = useTheme();
  const ids = useFavoriteIds();
  const items = useMemo(() => favoriteItems(CATALOG, ids), [ids]);
  const favorites = useMemo(() => new Set(ids), [ids]);
  return (
    <PatternGrid
      testID="favorites-grid"
      items={items}
      favorites={favorites}
      header={top}
      empty={
        <EmptyState
          art={<Icon name="heart" size={56} color={colors.hennaText} />}
          title={t('library:s10.emptyFavTitle')}
          body={t('library:s10.emptyFavBody')}
          actionLabel={t('library:s10.browse')}
          onAction={() => router.navigate(routes.library())}
        />
      }
    />
  );
}

type Cell = { kind: 'add' } | { kind: 'design'; row: UserDesignRow };

function MyDesignsGrid({ top }: { top: ReactElement }) {
  const { colors } = useTheme();
  const rows = useUserDesigns();
  const columns = gridColumns(useWindowDimensions().fontScale);
  const data = useMemo<Cell[]>(() => (rows.length ? [{ kind: 'add' }, ...rows.map((row) => ({ kind: 'design' as const, row }))] : []), [rows]);
  const menu = useMenu();
  const [dialog, setDialog] = useState<DesignDialog>(null);
  const anchors = useRef(new Map<number, ComponentRef<typeof View>>());
  const openMenu = (row: UserDesignRow) =>
    menu.open(
      [
        { key: 'paper', label: t('library:s04b.tracePaper'), icon: 'paper', onPress: () => push(routes.trace(userRef(row.id), { mode: 'paper' })) },
        { key: 'rename', label: t('library:s04b.rename'), icon: 'edit', onPress: () => setDialog({ kind: 'rename', id: row.id, name: row.name }) },
        { key: 'delete', label: t('library:s04b.delete'), icon: 'trash', danger: true, onPress: () => setDialog({ kind: 'delete', id: row.id, name: row.name }) },
      ],
      anchors.current.get(row.id),
    );
  return (
    <>
      <FlashList
        testID="designs-grid"
        key={columns}
        data={data}
        numColumns={columns}
        keyExtractor={(c) => (c.kind === 'add' ? 'add' : String(c.row.id))}
        extraData={colors}
        ListHeaderComponent={top}
        ListFooterComponent={<View style={{ height: 24 }} />}
        ListEmptyComponent={
          <EmptyState
            art={<PatternArt id="back-leaf-01" color={colors.patternInk} scale={0.62} />}
            title={t('library:s10.emptyMineTitle')}
            body={t('library:s10.emptyMineBody')}
            actionLabel={t('library:s10.import')}
            actionIcon="imagePlus"
            onAction={() => push(routes.importImage())}
          />
        }
        renderItem={({ item, index }) => (
          <View style={cellPadding(index, columns)}>
            {item.kind === 'add' ? (
              <AddCard />
            ) : (
              <DesignCard
                row={item.row}
                onMore={() => openMenu(item.row)}
                anchorRef={(n) => {
                  if (n) anchors.current.set(item.row.id, n);
                  else anchors.current.delete(item.row.id);
                }}
              />
            )}
          </View>
        )}
      />
      {menu.element}
      <DesignDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </>
  );
}

/** First cell "+ Import image" (mockup: 2 px line inset, henna-soft disc). */
function AddCard() {
  const { colors, radius } = useTheme();
  // Same height as a design card next to it: 3:4 image + the name / date block.
  const [h, setH] = useState<number | undefined>(undefined);
  const { fontScale } = useWindowDimensions();
  return (
    <Pressable
      testID="import-card"
      onPress={() => push(routes.importImage())}
      accessibilityRole="button"
      accessibilityLabel={t('library:s10.import')}
      onLayout={(e) => setH(Math.round((e.nativeEvent.layout.width * 4) / 3 + 24 + 42 * Math.min(fontScale, 2)))}
      style={({ pressed }) => [styles.add, { height: h, borderRadius: radius.lg, borderColor: colors.line, opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.addDisc, { backgroundColor: colors.hennaSoft }]}>
        <Icon name="plus" size={28} color={colors.hennaText} />
      </View>
      <Txt variant="label" align="center" style={{ color: colors.hennaText, fontFamily: FONT_FAMILY[600] }}>
        {t('library:s10.import')}
      </Txt>
    </Pressable>
  );
}

/**
 * Imported design card: lines on white, name, date; "⋯" (and long press) → Trace on paper / Rename / Delete. The ⋯ is a
 * sibling over the card (on iOS a pressable card hides buttons inside it from VoiceOver).
 */
function DesignCard({ row, onMore, anchorRef }: { row: UserDesignRow; onMore: () => void; anchorRef: (n: ComponentRef<typeof View> | null) => void }) {
  const { colors, radius, shadows, space } = useTheme();
  const date = formatDay(row.createdAt);
  return (
    <View>
      <Pressable
        testID={`design-${row.id}`}
        onPress={() => push(myDesignHref(row.id))}
        onLongPress={onMore}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={`${row.name}, ${date}`}
        accessibilityActions={[{ name: 'longpress', label: t('library:s10.designMore', { name: row.name }) }]}
        onAccessibilityAction={onMore}
        style={({ pressed }) => [{ backgroundColor: colors.paperRaised, borderRadius: radius.lg, boxShadow: shadows.card, opacity: pressed ? 0.85 : 1 }]}
      >
        <View style={[styles.thumb, { backgroundColor: fixed.lightboxBg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }]}>
          <UserDesignImage filePath={row.filePath} />
        </View>
        <View style={{ padding: space[3], gap: 2 }}>
          <Txt variant="label" numberOfLines={2}>
            {row.name}
          </Txt>
          <Txt variant="bodySm" color="inkMuted">
            {date}
          </Txt>
        </View>
      </Pressable>
      <View ref={anchorRef} collapsable={false} style={styles.more}>
        <IconButton icon="more" tone="raised" accessibilityLabel={t('library:s10.designMore', { name: row.name })} onPress={onMore} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  add: { minHeight: 200, borderWidth: 2, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 12 },
  addDisc: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  thumb: { aspectRatio: 3 / 4, overflow: 'hidden' },
  more: { position: 'absolute', top: 4, right: 4 },
});
