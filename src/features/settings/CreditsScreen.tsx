/**
 * S-17 Design credits & licences (mockup `screens.help` › credits): the designs line (all catalog designs are Henna
 * Trace originals) + every open-source library in the app with its licence — generated at build time
 * (tools/licenses/build.ts → licences.generated.json).
 */
import { useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATALOG } from '@/catalog';
import { t } from '@/i18n';
import { GroupLabel, ListRow, Note, Txt } from '@/ui';
import { useTheme } from '@/theme';

import { AppBar, COLUMN_MAX, Page } from './AppBar';
import LICENCES from './licences.generated.json';

export function CreditsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, radius } = useTheme();
  return (
    <Page>
      <AppBar title={t('settings:s17.title')} onLeft={() => router.back()} />
      <FlatList
        data={LICENCES}
        keyExtractor={(l) => l.name}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
        ListHeaderComponent={
          <View>
            <Note icon="sparkle" style={styles.note}>
              <Txt variant="bodySm">{t('settings:s17.designs', { count: CATALOG.length })}</Txt>
            </Note>
            <GroupLabel>{t('settings:s17.libraries')}</GroupLabel>
          </View>
        }
        renderItem={({ item, index }) => (
          <View
            style={[
              { backgroundColor: colors.paperRaised, marginHorizontal: 16 },
              index === 0 && { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
              index === LICENCES.length - 1 && { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
              index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
            ]}
          >
            <ListRow title={item.version ? `${item.name} ${item.version}` : item.name} subtitle={item.licence} />
          </View>
        )}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  body: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' },
  note: { marginHorizontal: 16 },
});
