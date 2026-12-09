/**
 * S-18 Privacy & about (mockup `screens.help` › privacy): app icon, name, "Version 1.0.0 (1)", No account · No ads ·
 * No internet, the privacy promise, how the camera / photos are used. No contact row (Phương 9/12: no email in the app,
 * as A006–A010).
 */
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { ChipRow, Tag, Txt } from '@/ui';

import { AppBar, COLUMN_MAX, Page } from './AppBar';
import { appVersion } from './SettingsScreen';

const ICON = require('../../../assets/images/icon.png');

export function AboutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const v = appVersion();
  return (
    <Page>
      <AppBar title={t('settings:s18.title')} onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.head}>
          <Image source={ICON} style={styles.icon} accessible={false} />
          <View style={{ flex: 1 }}>
            <Txt variant="title">{t('settings:s18.appName')}</Txt>
            <Txt variant="bodySm" color="inkMuted">
              {t('settings:s18.version', v)}
            </Txt>
          </View>
        </View>
        <ChipRow wrap>
          <Tag icon="user" label={t('settings:s18.noAccount')} />
          <Tag icon="close" label={t('settings:s18.noAds')} />
          <Tag icon="shield" label={t('settings:s18.noInternet')} />
        </ChipRow>
        <Txt>{t('settings:s18.lead')}</Txt>
        <Txt color="inkMuted">{t('settings:s18.camera')}</Txt>
      </ScrollView>
    </Page>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, gap: 16, width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 64, height: 64, borderRadius: 16 },
});
