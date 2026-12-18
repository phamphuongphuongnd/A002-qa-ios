/**
 * S-09 Timelapse preview (product.md §3.8, §5 S-09; mockup S09Timelapse): the finished MP4 plays on a loop (tap =
 * play / pause, "0:21"), the result fields (as S-08, with Note and all 6 occasions — product.md wins), "Save" ·
 * "Save & add to Photos" · "Share" · "Discard". Making the video and its error happen on S-05 (the recorder lives
 * there); this screen gets the file. Leaving without saving asks first, then deletes the temporary video.
 */
import { useEvent } from 'expo';
import { File } from 'expo-file-system';
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { localDate } from '@/domain/dates';
import { formatDuration, newDraft, type ResultDraft } from '@/domain/results';
import { t } from '@/i18n';
import { parseDesignRef } from '@/routes';
import { ResultForm } from '@/features/results/ResultForm';
import { useForSuggestions, useSettings } from '@/services/app';
import { shareFile } from '@/share/native';
import { useTheme } from '@/theme';
import { Button, ConfirmDialog, EmptyState, haptics, Icon, IconButton, showToast, Txt } from '@/ui';

import { dropVideoFiles } from '@/timelapse/leftover';

import { saveCapture } from './saveFlow';
import { lastTraceMode } from './session';

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The thumbnail S-05 left next to the video (same name, .jpg), when there is one. */
function thumbFor(video: string): string | null {
  const uri = video.replace(/\.mp4$/i, '.jpg');
  try {
    return uri !== video && new File(uri).exists ? uri : null;
  } catch {
    return null;
  }
}

export function TimelapsePreviewScreen() {
  const params = useLocalSearchParams<{ video?: string; design?: string }>();
  const video = first(params.video) ?? '';
  const designRef = parseDesignRef(params.design);
  const exists = useMemo(() => {
    try {
      return /^file:\/\//.test(video) && new File(video).exists;
    } catch {
      return false;
    }
  }, [video]);

  if (!exists) {
    return (
      <Frame>
        <EmptyState icon="alert" title={t('trace:s09.missing')} actionLabel={t('trace:s05.goBack')} onAction={() => router.back()} />
      </Frame>
    );
  }
  return <Preview video={video} designRef={designRef} />;
}

function Frame({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, styles.center, { backgroundColor: colors.paper, padding: 24 }]}>
      <Stack.Screen options={{ headerShown: false }} />
      {children}
    </View>
  );
}

function Preview({ video, designRef }: { video: string; designRef: ReturnType<typeof parseDesignRef> }) {
  const { colors, radius, space } = useTheme();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const settings = useSettings();
  const people = useForSuggestions('');
  const [today] = useState(() => localDate(new Date()));
  const [draft, setDraft] = useState<ResultDraft>(() => newDraft(today, lastTraceMode()));
  const [busy, setBusy] = useState<null | 'save' | 'photos'>(null);
  const saving = useRef(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The video's file is lost (A003 B-21): there is nothing to save.
  const [gone, setGone] = useState(false);
  const navigation = useNavigation();
  // Leaving: null = stay; 'back' = router.back(); otherwise the navigation action that was blocked.
  const [exit, setExit] = useState<null | { action: Parameters<typeof navigation.dispatch>[0] | 'back' }>(null);
  const [blocked, setBlocked] = useState<Parameters<typeof navigation.dispatch>[0] | null>(null);

  const player = useVideoPlayer(video, (p) => {
    p.loop = true;
    p.muted = true;
    p.timeUpdateEventInterval = 0.25;
    p.play();
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const time = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const [durationMs, setDurationMs] = useState(0);
  useEffect(() => {
    const sub = player.addListener('sourceLoad', (e) => setDurationMs(Math.round((e.duration ?? 0) * 1000)));
    return () => sub.remove();
  }, [player]);
  const frac = durationMs > 0 ? Math.min(1, (time.currentTime * 1000) / durationMs) : 0;

  // Leaving without saving (✕, Back, swipe) = Discard: ask, then delete the temporary video.
  usePreventRemove(exit == null, ({ data }) => {
    setBlocked(data.action);
    setAsking(true);
  });
  useEffect(() => {
    if (!exit) return;
    if (exit.action === 'back') router.back();
    else navigation.dispatch(exit.action);
  }, [exit, navigation]);

  const leave = () => setExit({ action: 'back' });

  const save = async (toPhotos: boolean) => {
    // A double tap must not save twice (A006 B-70): the ref flips before React re-renders.
    if (saving.current) return;
    saving.current = true;
    setBusy(toPhotos ? 'photos' : 'save');
    setError(null);
    player.pause();
    const { outcome, message } = await saveCapture(
      { kind: 'video', fileUri: video, thumbUri: thumbFor(video), durationMs, designRef, draft },
      toPhotos || settings.autoSaveToPhotos,
    );
    setBusy(null);
    if (!outcome.ok) {
      saving.current = false;
      setError(message.text);
      if (message.gone) setGone(true);
      return;
    }
    void haptics.success();
    showToast({ message: message.text, action: message.action });
    // The copy in My henna is what counts now: the temporary video, its thumbnail and its note go (A003 B-10).
    dropVideoFiles(video);
    leave();
  };

  // Short screen or big text: the buttons scroll after the fields instead of taking half the screen.
  const inlineButtons = win.height < 700 || win.fontScale >= 1.6;
  const buttons = (
    <>
      {error ? (
        <Txt variant="bodySm" color="dangerText">
          {error}
        </Txt>
      ) : null}
      <Button testID="timelapse-save" label={t('trace:s09.save')} onPress={() => void save(false)} loading={busy === 'save'} disabled={!!busy || gone} block />
      <View style={styles.row}>
        <Button
          testID="timelapse-photos"
          label={t('trace:s09.saveAndPhotos')}
          icon="download"
          variant="secondary"
          size="sm"
          onPress={() => void save(true)}
          loading={busy === 'photos'}
          disabled={!!busy || gone}
          style={{ flexGrow: 1, flexShrink: 0 }}
        />
        <Button
          testID="timelapse-share"
          label={t('trace:s09.share')}
          icon="share"
          variant="ghost"
          size="sm"
          disabled={!!busy || gone}
          onPress={() => void shareFile(video, { mimeType: 'video/mp4', UTI: 'public.mpeg-4' }).catch(() => undefined)}
        />
        <Button testID="timelapse-discard" label={t('trace:s09.discard')} variant="ghost" size="sm" disabled={!!busy} onPress={() => setAsking(true)} />
      </View>
    </>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top }]} testID="timelapse-screen">
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.appbar}>
        <IconButton icon="close" accessibilityLabel={t('common:ui.close')} onPress={() => router.back()} testID="timelapse-close" />
        <Txt accessibilityRole="header" variant="heading" style={{ flex: 1 }}>
          {t('trace:s09.title')}
        </Txt>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space[4], paddingBottom: space[4], gap: 14 }} keyboardShouldPersistTaps="handled">
        <Pressable
          testID="video-toggle"
          onPress={() => (isPlaying ? player.pause() : player.play())}
          accessibilityRole="button"
          accessibilityLabel={t(isPlaying ? 'trace:s09.pause' : 'trace:s09.play')}
          style={[styles.video, { borderRadius: radius.lg, backgroundColor: '#1A1410' }]}
        >
          <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} pointerEvents="none" />
          {!isPlaying ? (
            <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
              <View style={styles.playDisc}>
                <Icon name="play" size={28} color="#FFFFFF" />
              </View>
            </View>
          ) : null}
          <View style={styles.progress} pointerEvents="none">
            <View style={[styles.progressFill, { width: `${frac * 100}%` }]} />
          </View>
          <View style={styles.badge} pointerEvents="none">
            <Txt variant="caption" maxFontSizeMultiplier={1.3} style={{ color: '#FFFFFF' }} testID="video-duration">
              {formatDuration(durationMs)}
            </Txt>
          </View>
        </Pressable>
        <ResultForm draft={draft} onChange={setDraft} people={people} today={today} />
        {inlineButtons ? <View style={{ gap: 8, paddingBottom: insets.bottom }}>{buttons}</View> : null}
      </ScrollView>
      {inlineButtons ? null : <View style={[styles.footer, { borderTopColor: colors.line, paddingBottom: insets.bottom + 8 }]}>{buttons}</View>}
      <ConfirmDialog
        visible={asking}
        title={t('trace:s09.discardTitle')}
        body={t('trace:s09.discardBody')}
        cancelLabel={t('common:actions.cancel')}
        confirmLabel={t('trace:s09.discard')}
        destructive
        onCancel={() => {
          setBlocked(null);
          setAsking(false);
        }}
        onConfirm={() => {
          setAsking(false);
          player.pause();
          dropVideoFiles(video);
          setExit({ action: blocked ?? 'back' });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  appbar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  video: { height: 300, overflow: 'hidden' },
  playDisc: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(16,10,6,0.55)', alignItems: 'center', justifyContent: 'center' },
  progress: { position: 'absolute', left: 12, right: 12, bottom: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.4)' },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: '#FFFFFF' },
  badge: { position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(16,10,6,0.62)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  footer: { paddingTop: 10, paddingHorizontal: 16, gap: 8, borderTopWidth: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'flex-end' },
});
