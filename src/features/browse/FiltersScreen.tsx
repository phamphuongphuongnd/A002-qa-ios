import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CATALOG } from '@/catalog';
import { countMatches, DIFFICULTIES, OCCASIONS, PLACEMENTS, STYLES, toggleFilter, type FilterGroup, type LibraryFilter } from '@/domain/catalogQuery';
import { t } from '@/i18n';
import { appDeps, useSettings } from '@/services/app';
import { clearLibraryFilter, saveLibraryFilter } from '@/services/appSettings';
import { useTheme } from '@/theme';
import { Button, Chip, ChipRow, SheetFrame, TextButton, Txt } from '@/ui';

import { difficultyLabel, occasionLabel, placementLabel, styleLabel } from './labels';
import { setQuery, useQuery } from './libraryStore';

type Group = { [G in FilterGroup]: { group: G; title: string; values: readonly LibraryFilter[G][number][]; label: (v: LibraryFilter[G][number]) => string } }[FilterGroup];

const GROUPS: Group[] = [
  { group: 'placements', title: 'library:s03.placement', values: PLACEMENTS, label: placementLabel },
  { group: 'difficulties', title: 'library:s03.difficulty', values: DIFFICULTIES, label: difficultyLabel },
  { group: 'styles', title: 'library:s03.style', values: STYLES, label: styleLabel },
  { group: 'occasions', title: 'library:s03.occasion', values: OCCASIONS, label: occasionLabel },
];

/**
 * S-03 Filters (route presented as a native sheet over the Library). Every chip tap is saved at once (settings
 * `libraryFilter`), so ✕, swipe down, a tap outside and "Show N designs" all apply alike (product.md S-03) and N is
 * live. "Clear all" clears the filters and the search text (§3.2).
 */
export function FiltersScreen() {
  const { space } = useTheme();
  const filter = useSettings().libraryFilter;
  const query = useQuery();
  const n = countMatches(CATALOG, { filter, query: query.trim() });
  const toggle = <G extends FilterGroup>(g: G, v: LibraryFilter[G][number]) => saveLibraryFilter(appDeps, toggleFilter(filter, g, v));
  return (
    <SheetFrame
      title={t('library:s03.title')}
      footer={
        <View style={styles.foot}>
          <TextButton
            testID="filters-clear"
            label={t('library:s03.clearAll')}
            onPress={() => {
              clearLibraryFilter(appDeps);
              setQuery('');
            }}
          />
          <Button testID="filters-show" label={t('library:s03.show', { count: n })} onPress={() => router.back()} style={styles.show} />
        </View>
      }
    >
      {GROUPS.map((g) => (
        <View key={g.group} style={{ gap: space[1] }}>
          <Txt variant="heading" accessibilityRole="header">
            {t(g.title as 'library:s03.placement')}
          </Txt>
          <ChipRow wrap>
            {(g.values as string[]).map((v) => {
              const on = (filter[g.group] as string[]).includes(v);
              return (
                <Chip
                  key={v}
                  testID={`f-${v}`}
                  label={(g.label as (x: string) => string)(v)}
                  selected={on}
                  onPress={() => toggle(g.group, v as never)}
                />
              );
            })}
          </ChipRow>
        </View>
      ))}
    </SheetFrame>
  );
}

const styles = StyleSheet.create({
  foot: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  show: { flexGrow: 1, flexBasis: 180 },
});
