/**
 * S-13 Settings (tab 4, product.md §5 S-13, mockup `screens.settings`): Tracing · Photos & timelapse · Your data
 * ("Last backup: 3 Dec 2026", "Using 184 MB" under Delete all data) · Help · "Henna Trace 1.0.0 (1)". Every row writes
 * through services/appSettings; pickers are bottom sheets of radio rows (mockup "Default line colour").
 */
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { lastBackupDay } from '@/backup/lastBackup';
import type { AppSettings, DefaultLineColor } from '@/db/repos/settings';
import { TIMELAPSE_INTERVALS_MS, type TimelapseInterval } from '@/domain/timelapsePlan';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { appDeps, useSettings } from '@/services/app';
import { changeSettings, showTipsAgain } from '@/services/appSettings';
import { formatBytes } from '@/services/housekeeping';
import { lineColorHex, useTheme } from '@/theme';
import { GroupLabel, ListGroup, ListRow, RadioRow, Sheet, Txt, showToast } from '@/ui';

import { dayLabel } from '../results/labels';
import { openAppSettings, requestPhotosAccess } from '../results/photosNative';
import { BigTitle, COLUMN_MAX, TabPage } from './AppBar';
import { usedBytes } from './storageNative';

type Picker = 'mode' | 'hand' | 'colour' | 'speed' | null;

const LINE_COLOURS: DefaultLineColor[] = ['auto', 'black', 'white', 'henna', 'red'];

export const appVersion = () => ({
  version: Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '1.0.0',
  build: Application.nativeBuildVersion ?? '1',
});

export function SettingsScreen() {
  const s = useSettings();
  const router = useRouter();
  const [picker, setPicker] = useState<Picker>(null);
  const [using, setUsing] = useState<string | null>(null);

  // File sizes: read when the tab shows (never per render).
  useFocusEffect(
    useCallback(() => {
      try {
        setUsing(formatBytes(usedBytes()));
      } catch {
        setUsing(null);
      }
    }, []),
  );

  const set = (patch: Partial<AppSettings>) => changeSettings(appDeps, patch);
  const last = lastBackupDay(s.lastBackupAt, new Date());
  const v = appVersion();

  const autoSave = async (on: boolean) => {
    if (!on) return set({ autoSaveToPhotos: false });
    if (await requestPhotosAccess()) return set({ autoSaveToPhotos: true });
    showToast({ message: t('results:s12.photosDenied'), icon: 'alert', duration: 4000, action: { label: t('results:s12.openSettings'), onPress: openAppSettings } });
  };

  return (
    <TabPage>
      <ScrollView contentContainerStyle={styles.body}>
        <BigTitle title={t('settings:s13.title')} />

        <GroupLabel>{t('settings:s13.tracing')}</GroupLabel>
        <ListGroup>
          <ListRow icon="hand" title={t('settings:s13.defaultMode')} value={t(`settings:s13.mode.${s.defaultMode}`)} onPress={() => setPicker('mode')} testID="row-mode" />
          <ListRow icon="flip" title={t('settings:s13.drawingHand')} value={t(`settings:s13.hand.${s.drawingHand}`)} onPress={() => setPicker('hand')} testID="row-hand" />
          <ListRow icon="drop" title={t('settings:s13.lineColour')} value={t(`settings:s13.colour.${s.defaultLineColor}`)} onPress={() => setPicker('colour')} testID="row-colour" />
          <ListRow icon="sun" title={t('settings:s13.keepScreenOn')} switchValue={s.keepScreenOn} onSwitch={(keepScreenOn) => set({ keepScreenOn })} testID="row-keep-on" />
          <ListRow
            icon="sparkle"
            title={t('settings:s13.showTips')}
            subtitle={t('settings:s13.showTipsHint')}
            chevron
            onPress={() => {
              showTipsAgain(appDeps);
              showToast({ message: t('settings:s13.tipsReset') });
            }}
            testID="row-tips"
          />
        </ListGroup>

        <GroupLabel>{t('settings:s13.photos')}</GroupLabel>
        <ListGroup>
          <ListRow icon="layers" title={t('settings:s13.designInPhotos')} switchValue={s.includeDesignInPhotos} onSwitch={(includeDesignInPhotos) => set({ includeDesignInPhotos })} />
          <ListRow icon="timelapse" title={t('settings:s13.designInTimelapse')} switchValue={s.includeDesignInTimelapse} onSwitch={(includeDesignInTimelapse) => set({ includeDesignInTimelapse })} />
          <ListRow icon="clock" title={t('settings:s13.timelapseSpeed')} value={t(`settings:s13.speed.${s.timelapseIntervalMs}`)} onPress={() => setPicker('speed')} testID="row-speed" />
          <ListRow icon="download" title={t('settings:s13.autoSave')} switchValue={s.autoSaveToPhotos} onSwitch={(on) => void autoSave(on)} testID="row-autosave" />
          <ListRow icon="camera" title={t('settings:s13.shutter')} switchValue={s.shutterSound} onSwitch={(shutterSound) => set({ shutterSound })} />
        </ListGroup>

        <GroupLabel>{t('settings:s13.data')}</GroupLabel>
        <ListGroup>
          <ListRow
            icon="archive"
            title={t('settings:s13.backup')}
            subtitle={t('settings:s13.lastBackup', { date: last ? dayLabel(last) : t('settings:s13.never') })}
            chevron
            onPress={() => router.push(routes.backup())}
            testID="row-backup"
          />
          <ListRow
            icon="trash"
            title={t('settings:s13.deleteAll')}
            subtitle={using ? t('settings:s13.using', { size: using }) : undefined}
            danger
            chevron
            onPress={() => router.push(routes.deleteAll())}
            testID="row-delete-all"
          />
        </ListGroup>

        <GroupLabel>{t('settings:s13.help')}</GroupLabel>
        <ListGroup>
          <ListRow icon="help" title={t('settings:s13.howTo')} chevron onPress={() => router.push(routes.howToTrace())} testID="row-how-to" />
          <ListRow icon="shield" title={t('settings:s13.safety')} chevron onPress={() => router.push(routes.safety())} testID="row-safety" />
          <ListRow icon="tag" title={t('settings:s13.credits')} chevron onPress={() => router.push(routes.credits())} testID="row-credits" />
          <ListRow icon="info" title={t('settings:s13.about')} chevron onPress={() => router.push(routes.about())} testID="row-about" />
        </ListGroup>

        <Txt variant="bodySm" color="inkMuted" align="center" style={styles.version}>
          {t('settings:s13.version', v)}
        </Txt>
      </ScrollView>

      <PickerSheet visible={picker === 'mode'} title={t('settings:s13.defaultMode')} onClose={() => setPicker(null)}>
        {(['hand', 'paper'] as const).map((m) => (
          <RadioRow key={m} label={t(`settings:s13.mode.${m}`)} selected={s.defaultMode === m} onPress={() => (set({ defaultMode: m }), setPicker(null))} />
        ))}
      </PickerSheet>
      <PickerSheet visible={picker === 'hand'} title={t('settings:s13.drawingHand')} onClose={() => setPicker(null)}>
        {(['right', 'left'] as const).map((h) => (
          <RadioRow key={h} label={t(`settings:s13.hand.${h}`)} selected={s.drawingHand === h} onPress={() => (set({ drawingHand: h }), setPicker(null))} />
        ))}
      </PickerSheet>
      <PickerSheet visible={picker === 'colour'} title={t('settings:s13.lineColour')} onClose={() => setPicker(null)}>
        {LINE_COLOURS.map((c) => (
          <RadioRow
            key={c}
            label={t(`settings:s13.colour.${c}`)}
            detail={c === 'auto' ? t('settings:s13.colour.autoHint') : undefined}
            selected={s.defaultLineColor === c}
            right={c === 'auto' ? undefined : <Swatch hex={lineColorHex(c)} />}
            onPress={() => (set({ defaultLineColor: c }), setPicker(null))}
          />
        ))}
      </PickerSheet>
      <PickerSheet visible={picker === 'speed'} title={t('settings:s13.timelapseSpeed')} onClose={() => setPicker(null)}>
        {TIMELAPSE_INTERVALS_MS.map((ms: TimelapseInterval) => (
          <RadioRow key={ms} label={t(`settings:s13.speed.${ms}`)} selected={s.timelapseIntervalMs === ms} onPress={() => (set({ timelapseIntervalMs: ms }), setPicker(null))} />
        ))}
      </PickerSheet>
    </TabPage>
  );
}

function PickerSheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View>{children}</View>
    </Sheet>
  );
}

function Swatch({ hex }: { hex: string }) {
  const { colors } = useTheme();
  return <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: hex, borderWidth: 1, borderColor: colors.lineStrong }} />;
}

const styles = StyleSheet.create({
  body: { paddingBottom: 24, width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' },
  version: { marginVertical: 18 },
});
