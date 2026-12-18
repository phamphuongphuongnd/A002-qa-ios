/**
 * S-19 Delete all data (mockup `screens.deleteAll`): what goes (results, imported designs, favorites, settings), "Copies
 * already saved to Photos are not deleted.", type DELETE to enable the red "Delete everything" → everything removed →
 * Onboarding (settings are gone too, so the app starts as on a new phone).
 */
import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { markTablesChanged } from '@/db';
import { TABLE_NAMES } from '@/db/repos/data';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { appDeps } from '@/services/app';
import { deleteAllData, deleteConfirmed } from '@/services/housekeeping';
import { useTheme } from '@/theme';
import { Button, Icon, Note, TextField, Txt, showToast, type IconName } from '@/ui';

import { AppBar, COLUMN_MAX, Page } from './AppBar';
import { useRevealFocused } from '@/ui/keyboard';
import { useAndroidKeyboardRoom, useIosKeyboardFrame } from './keyboardRoom';

const ITEMS: [IconName, 'results' | 'designs' | 'favorites' | 'settings'][] = [
  ['image', 'results'],
  ['imagePlus', 'designs'],
  ['heart', 'favorites'],
  ['settings', 'settings'],
];

export function DeleteAllScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const kbRoom = useAndroidKeyboardRoom(scroll);
  const kbFrame = useIosKeyboardFrame();
  useRevealFocused(scroll, true);
  const { colors, space } = useTheme();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const once = useRef(false);
  const ok = deleteConfirmed(typed);

  const run = () => {
    if (!ok || once.current) return;
    once.current = true;
    setBusy(true);
    try {
      deleteAllData(appDeps);
    } catch {
      once.current = false;
      setBusy(false);
      return showToast({ message: t('settings:s19.failed'), tone: 'error', icon: 'alert' });
    }
    markTablesChanged(TABLE_NAMES);
    if (router.canDismiss()) router.dismissAll();
    router.replace(routes.onboarding());
  };

  return (
    <Page>
      <AppBar title={t('settings:s19.title')} onLeft={() => router.back()} />
      <View {...kbFrame}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: kbRoom + insets.bottom + 16, gap: space[4] }]}>
          <View style={[styles.disc, { backgroundColor: colors.paperSunken }]}>
            <Icon name="trash" size={30} color={colors.dangerText} />
          </View>
          <Txt variant="title" accessibilityRole="header">
            {t('settings:s19.heading')}
          </Txt>
          <View style={{ gap: 12 }}>
            {ITEMS.map(([icon, key]) => (
              <View key={key} style={styles.li}>
                <View style={[styles.dot, { backgroundColor: colors.paperSunken }]}>
                  <Icon name={icon} size={18} color={colors.inkMuted} />
                </View>
                <Txt style={{ flex: 1 }}>{t(`settings:s19.${key}`)}</Txt>
              </View>
            ))}
          </View>
          <Note icon="info" style={{ backgroundColor: colors.paperSunken }}>
            <Txt variant="bodySm">{t('settings:s19.photosKept')}</Txt>
          </Note>
          <TextField
            label={t('settings:s19.typeLabel')}
            value={typed}
            onChangeText={setTyped}
            placeholder="DELETE"
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            editable={!busy}
            returnKeyType="done"
            onSubmitEditing={run}
            testID="delete-confirm"
          />
          <View style={{ flexGrow: 1 }} />
          <Button label={busy ? t('settings:s19.deleting') : t('settings:s19.button')} variant="danger" block disabled={!ok || busy} loading={busy} onPress={run} testID="delete-everything" />
        </ScrollView>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, paddingHorizontal: 16, width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' },
  disc: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  li: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
