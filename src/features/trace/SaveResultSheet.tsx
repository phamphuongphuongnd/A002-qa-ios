/**
 * S-08 Save result (mockup S08SaveResult): a sheet over Trace right after the photo — the camera and the design stay
 * where they are behind it. Photo (tap → full screen), For / Occasion / Drawn on / Date / Note, "Save" · "Save & add
 * to Photos" · "Retake". Closing it (swipe, ✕, Back, Retake) drops the photo; after typing it asks "Discard photo?".
 */
import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { localDate } from '@/domain/dates';
import { draftChanged, newDraft, type ResultDraft } from '@/domain/results';
import { t } from '@/i18n';
import type { DesignRef } from '@/routes';
import { ResultForm } from '@/features/results/ResultForm';
import { useForSuggestions, useSettings } from '@/services/app';
import { useTheme } from '@/theme';
import { Button, haptics, Icon, Sheet, Txt } from '@/ui';

import { saveButtonsLayout } from './model';
import { saveCapture, type SaveMessage } from './saveFlow';

export function dropTempFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // cache folder: the OS cleans it eventually
  }
}

export function SaveResultSheet({
  photo,
  preview = null,
  designRef,
  designName,
  mode,
  onClose,
  onSaved,
  onShown,
}: {
  /** null = still being taken: the sheet opens at once (shutter → S-08 ≤ 1 s), the photo drops in when ready. */
  photo: string | null;
  /** A small frame of the shot, shown until the full photo is there (Trace deletes it); Save still waits for `photo`. */
  preview?: string | null;
  designRef: DesignRef | null;
  designName: string | null;
  mode: 'hand' | 'paper' | 'lightbox';
  /** Dropped (photo deleted). */
  onClose: () => void;
  onSaved: (m: SaveMessage) => void;
  /** First frame on screen (timing log). */
  onShown?: () => void;
}) {
  const { colors, radius } = useTheme();
  const win = useWindowDimensions();
  const settings = useSettings();
  const people = useForSuggestions('');
  const [today] = useState(() => localDate(new Date()));
  const [initial] = useState<ResultDraft>(() => newDraft(today, mode));
  const [draft, setDraft] = useState<ResultDraft>(initial);
  const [busy, setBusy] = useState<null | 'save' | 'photos'>(null);
  const saving = useRef(false);
  const [zoom, setZoom] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The photo's file is lost (A003 B-21): only Retake is left.
  const [gone, setGone] = useState(false);
  const dirty = draftChanged(draft, initial);
  const [shownCb] = useState(() => onShown);
  useEffect(() => {
    requestAnimationFrame(() => shownCb?.());
  }, [shownCb]);

  const close = () => {
    // a photo still on its way is dropped by Trace when it arrives (the sheet is gone by then)
    if (photo) dropTempFile(photo);
    onClose();
  };

  const save = async (toPhotos: boolean) => {
    // A double tap must not save twice (A006 B-70): the ref flips before React re-renders.
    if (saving.current || !photo) return;
    saving.current = true;
    setBusy(toPhotos ? 'photos' : 'save');
    setError(null);
    const { outcome, message } = await saveCapture({ kind: 'photo', fileUri: photo, designRef, draft }, toPhotos || settings.autoSaveToPhotos);
    setBusy(null);
    if (!outcome.ok) {
      saving.current = false;
      setError(message.text);
      if (message.gone) setGone(true);
      return;
    }
    void haptics.success();
    onSaved(message);
  };

  // Short screen or big text: a sticky footer would leave the fields no room — the buttons scroll after them.
  // Landscape tablet: the footer is one row, so the Note input above it stays in view (B4-43).
  const layout = saveButtonsLayout(win);
  const inlineButtons = layout === 'inline';
  const oneRow = layout === 'footerRow';
  const buttons = (
    <View style={{ gap: 6 }}>
      {error ? (
        <Txt variant="bodySm" color="dangerText" accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
      {oneRow ? null : (
        <Button testID="save-result" label={t('trace:s08.save')} onPress={() => void save(false)} loading={busy === 'save'} disabled={!!busy || !photo || gone} block />
      )}
      <View style={oneRow ? styles.oneRow : styles.row}>
        {oneRow ? (
          <Button
            testID="save-result"
            label={t('trace:s08.save')}
            onPress={() => void save(false)}
            loading={busy === 'save'}
            disabled={!!busy || !photo || gone}
            style={{ flexGrow: 1, flexBasis: 120 }}
          />
        ) : null}
        <Button
          testID="save-photos"
          label={t('trace:s08.saveAndPhotos')}
          icon="download"
          variant="secondary"
          size={oneRow ? 'md' : 'sm'}
          onPress={() => void save(true)}
          loading={busy === 'photos'}
          disabled={!!busy || !photo || gone}
          style={{ flexGrow: 1, flexBasis: 200 }}
        />
        <Button testID="retake" label={t('trace:s08.retake')} variant="ghost" size="sm" onPress={close} disabled={!!busy} style={{ flexGrow: 0 }} />
      </View>
    </View>
  );

  return (
    <>
      <Sheet
        visible
        onClose={close}
        dirty={dirty && !busy}
        discard={{ title: t('trace:s08.discardTitle'), body: t('trace:s08.discardBody') }}
        footer={inlineButtons ? undefined : buttons}
      >
        <View style={styles.head}>
          <Pressable
            testID="photo-zoom"
            onPress={() => setZoom(true)}
            disabled={!photo}
            accessibilityState={{ busy: !photo }}
            accessibilityRole="imagebutton"
            accessibilityLabel={t('trace:s08.photoAlt')}
            style={[styles.thumb, oneRow && styles.thumbSmall, { borderRadius: radius.md, backgroundColor: colors.paperSunken }]}
          >
            {photo ? (
              <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
            ) : preview ? (
              <>
                <Image testID="photo-preview" source={{ uri: preview }} style={StyleSheet.absoluteFill} contentFit="cover" />
                <ActivityIndicator testID="photo-pending" color="#FFFFFF" style={styles.pendingSmall} />
              </>
            ) : (
              <ActivityIndicator testID="photo-pending" color={colors.inkMuted} style={StyleSheet.absoluteFill} />
            )}
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt accessibilityRole="header" variant="title" maxFontSizeMultiplier={1.3}>
              {t('trace:s08.title')}
            </Txt>
            <Txt variant="bodySm" color="inkMuted" maxFontSizeMultiplier={1.3}>
              {designName ? t('trace:s08.subtitle', { name: designName }) : t('trace:s08.subtitleNoDesign')}
            </Txt>
          </View>
        </View>
        <ResultForm draft={draft} onChange={setDraft} people={people} today={today} />
        {inlineButtons ? buttons : null}
      </Sheet>
      {photo ? <PhotoZoom uri={photo} visible={zoom} onClose={() => setZoom(false)} /> : null}
    </>
  );
}

function PhotoZoom({ uri, visible, onClose }: { uri: string; visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.zoomBg} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('trace:s08.closeZoom')}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" />
        <View style={[styles.zoomClose, { top: insets.top + 8 }]}>
          <Icon name="close" size={24} color="#FFFFFF" />
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  thumb: { width: 72, height: 72, overflow: 'hidden' },
  // landscape tablet (one-row footer): the form needs every dp to show the Note input above the buttons (B4-43)
  thumbSmall: { width: 56, height: 56 },
  pendingSmall: { position: 'absolute', right: 4, bottom: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  oneRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  zoomBg: { flex: 1, backgroundColor: '#000000' },
  zoomClose: { position: 'absolute', right: 12, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
