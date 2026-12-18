/**
 * S-12 Result detail (product.md §3.10 / §5 S-12, mockup `screens.result`): the photo / video full width (swipe to the
 * results next to it in My henna order, pinch / double-tap to zoom a photo), the design card (→ S-04, or "Deleted
 * design"), For / Occasion / Drawn on / Date / Note, and Save to Photos (→ "Saved ✓"), Trace again, Share, Delete.
 * Edit + Share also sit on the top bar (mockup). Delete asks first and never touches the copy in Photos.
 */
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getPatternMeta } from '@/catalog';
import type { ResultRow } from '@/db/types';
import { designLabel, type DesignLabel } from '@/domain/userDesigns';
import { t } from '@/i18n';
import { routes, type DesignRef } from '@/routes';
import { appDeps, useResults, useUserDesigns } from '@/services/app';
import { expoFileStore } from '@/services/native/expoFiles';
import { deleteResult, markSavedToPhotos } from '@/services/results';
import { shareFile } from '@/share/native';
import { font, useTheme } from '@/theme';
import { ConfirmDialog, EmptyState, Icon, IconButton, Txt, showToast, type IconName } from '@/ui';

import { AppBar, COLUMN_MAX, Page } from '../settings/AppBar';
import { CatalogArt, UserDesignArt } from './DesignArt';
import { draftOf, EditResultModal } from './EditResultModal';
import { dayLabel, drawnOnLabel, occasionLabel } from './labels';
import { openAppSettings, saveToPhotos } from './photosNative';
import { logSinceTap } from './openTiming';
import { ResultVideo } from './ResultVideo';
import { ZoomableImage } from './ZoomableImage';

export function ResultDetailScreen({ id }: { id: number | null }) {
  const list = useResults();
  const designs = useUserDesigns();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors, space } = useTheme();
  const width = Math.min(winW, COLUMN_MAX);
  const mediaH = Math.round(Math.min(width * 0.75, winH * 0.42)); // mockup: 270 dp on a 360 dp phone

  logSinceTap('screen rendered');
  const startIndex = Math.max(0, list.findIndex((r) => r.id === id));
  // The result on screen, by id: an Edit that changes its date re-sorts the list, the page must follow it.
  const [shownId, setShownId] = useState(id);
  const at = list.findIndex((r) => r.id === shownId);
  const [lastIndex, setLastIndex] = useState(startIndex);
  const index = at >= 0 ? at : Math.min(lastIndex, Math.max(0, list.length - 1));
  if (index !== lastIndex) setLastIndex(index);
  const [zoomed, setZoomed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<null | 'photos' | 'share'>(null);
  const pager = useRef<ComponentRef<typeof FlatList<ResultRow>>>(null);
  const [gone, setGone] = useState(false);
  // A bad id (or a result deleted while this screen opened): "This result was deleted". Once found, the screen keeps
  // the pager even when the result is deleted from here (router.back() is on its way).
  const found = list.some((r) => r.id === id);
  const [everFound, setEverFound] = useState(found);
  if (found && !everFound) setEverFound(true);

  const current: ResultRow | undefined = list[index];

  const label: DesignLabel = useMemo(
    () => designLabel(current?.designRef ?? null, { catalog: getPatternMeta, userName: (n) => designs.find((d) => d.id === n)?.name }),
    [current?.designRef, designs],
  );

  const onPage = useCallback(
    (e: { nativeEvent: { contentOffset: { x: number } } }) => {
      const r = list[Math.round(e.nativeEvent.contentOffset.x / width)];
      if (r) setShownId(r.id);
    },
    [list, width],
  );
  // Keep the pager on the shown result when the list re-sorts under it.
  useEffect(() => {
    if (at >= 0) pager.current?.scrollToIndex({ index: at, animated: false });
  }, [at]);

  if (!current || (!everFound && !gone)) {
    return (
      <Page>
        <AppBar onLeft={() => router.back()} />
        <EmptyState icon="image" title={t('results:s12.notFound')} actionLabel={t('results:s12.back')} actionVariant="secondary" onAction={() => router.back()} />
      </Page>
    );
  }

  const fileUri = expoFileStore.uri(current.filePath);
  const missing = !expoFileStore.exists(current.filePath);

  const share = async () => {
    if (busy) return;
    if (missing) return showToast({ message: t('results:s12.fileMissing'), tone: 'error', icon: 'alert' });
    setBusy('share');
    try {
      const ok = await shareFile(fileUri, { mimeType: current.kind === 'video' ? 'video/mp4' : 'image/jpeg', dialogTitle: t('results:s12.share') });
      if (!ok) showToast({ message: t('results:s12.shareFailed'), tone: 'error', icon: 'alert' });
    } catch {
      // Closed / not available: nothing to say.
    } finally {
      setBusy(null);
    }
  };

  const toPhotos = async () => {
    if (busy || current.savedToPhotos) return;
    if (missing) return showToast({ message: t('results:s12.fileMissing'), tone: 'error', icon: 'alert' });
    setBusy('photos');
    const out = await saveToPhotos(fileUri);
    setBusy(null);
    if (out === 'saved') {
      markSavedToPhotos(appDeps, current.id);
      showToast({ message: t('results:s12.photosSaved') });
    } else if (out === 'denied') {
      showToast({ message: t('results:s12.photosDenied'), icon: 'alert', duration: 4000, action: { label: t('results:s12.openSettings'), onPress: openAppSettings } });
    } else showToast({ message: t('results:s12.photosFailed'), tone: 'error', icon: 'alert' });
  };

  const traceRef: DesignRef | null = label.kind === 'catalog' ? `catalog:${label.id}` : label.kind === 'user' ? `user:${label.id}` : null;

  const remove = () => {
    setAsking(false);
    setGone(true);
    deleteResult(appDeps, current.id);
    showToast({ message: t('results:s12.deleted') });
    router.back();
  };

  return (
    <Page>
      <AppBar
        onLeft={() => router.back()}
        right={
          <>
            <IconButton icon="edit" accessibilityLabel={t('results:s12.edit')} onPress={() => setEditing(true)} testID="edit" />
            <IconButton icon="share" accessibilityLabel={t('results:s12.share')} onPress={share} disabled={busy === 'share'} />
          </>
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space[6] }}>
        <View style={{ width, height: mediaH, alignSelf: 'center', backgroundColor: colors.paperSunken }}>
          <FlatList
            ref={pager}
            data={list}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed && list.length > 1}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={startIndex}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={onPage}
            keyExtractor={(r) => String(r.id)}
            windowSize={3}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            accessibilityLabel={t('results:s12.position', { n: index + 1, total: list.length })}
            renderItem={({ item, index: i }) => (
              <Media r={item} active={i === index} width={width} height={mediaH} onZoomedChange={setZoomed} />
            )}
          />
          {list.length > 1 ? <Dots index={index} total={list.length} /> : null}
        </View>

        <View style={[styles.info, { padding: space[4], gap: space[4] }]}>
          <DesignCard label={label} onOpen={() => (label.kind === 'catalog' ? router.push(routes.pattern(label.id)) : label.kind === 'user' ? router.push(routes.favorites({ segment: 'designs' })) : undefined)} />
          <Meta r={current} />
          <View style={styles.actions}>
            <Action
              icon={current.savedToPhotos ? 'check' : 'download'}
              label={current.savedToPhotos ? t('results:s12.savedToPhotos') : t('results:s12.saveToPhotos')}
              dim={current.savedToPhotos}
              onPress={toPhotos}
              testID="save-photos"
            />
            <Action icon="camera" label={t('results:s12.traceAgain')} onPress={traceRef ? () => router.push(routes.trace(traceRef)) : undefined} testID="trace-again" />
            <Action icon="share" label={t('results:s12.share')} onPress={share} testID="share" />
            <Action icon="trash" label={t('results:s12.delete')} danger onPress={() => setAsking(true)} testID="delete" />
          </View>
        </View>
      </ScrollView>

      {editing ? <EditResultModal key={current.id} result={current} onClose={() => setEditing(false)} /> : null}
      <ConfirmDialog
        visible={asking}
        title={t('results:s12.deleteTitle')}
        body={t('results:s12.deleteBody')}
        confirmLabel={t('results:s12.delete')}
        destructive
        onCancel={() => setAsking(false)}
        onConfirm={remove}
      />
    </Page>
  );
}

function Media({ r, active, width, height, onZoomedChange }: { r: ResultRow; active: boolean; width: number; height: number; onZoomedChange: (z: boolean) => void }) {
  const { colors } = useTheme();
  const uri = expoFileStore.uri(r.filePath);
  if (!expoFileStore.exists(r.filePath)) {
    return (
      <View style={[{ width, height }, styles.center]}>
        <Icon name="alert" size={28} color={colors.inkMuted} />
        <Txt color="inkMuted">{t('results:s12.fileMissing')}</Txt>
      </View>
    );
  }
  if (r.kind === 'video') {
    if (active) return <ResultVideo uri={uri} width={width} height={height} durationMs={r.durationMs ?? 0} />;
    const thumb = r.thumbPath ? expoFileStore.uri(r.thumbPath) : null;
    return <View style={{ width, height }}>{thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}</View>;
  }
  const thumb = r.thumbPath ? expoFileStore.uri(r.thumbPath) : null;
  const painted = active ? (which: 'thumb' | 'photo') => logSinceTap(`${which} painted`) : undefined;
  return <ZoomableImage uri={uri} thumbUri={thumb} onPainted={painted} width={width} height={height} onZoomedChange={onZoomedChange} accessibilityLabel={`${t('results:s11.photo')}, ${dayLabel(r.date)}. ${t('results:s12.zoomHint')}`} />;
}

/** Mockup `ht-dots`: at most 5 dots, the current one long. */
export function dotWindow(index: number, total: number, max = 5): { from: number; to: number } {
  if (total <= max) return { from: 0, to: total - 1 };
  const from = Math.min(Math.max(0, index - Math.floor(max / 2)), total - max);
  return { from, to: from + max - 1 };
}

function Dots({ index, total }: { index: number; total: number }) {
  const { colors } = useTheme();
  const { from, to } = dotWindow(index, total);
  const dots = [];
  for (let i = from; i <= to; i++) {
    const on = i === index;
    dots.push(<View key={i} style={{ width: on ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: on ? colors.henna : colors.lineStrong, opacity: on ? 1 : 0.5 }} />);
  }
  return (
    <View style={styles.dots} pointerEvents="none" accessibilityLabel={t('results:s12.position', { n: index + 1, total })}>
      {dots}
    </View>
  );
}

function DesignCard({ label, onOpen }: { label: DesignLabel; onOpen: () => void }) {
  const { colors, radius, shadows } = useTheme();
  const designs = useUserDesigns();
  if (label.kind === 'none') return null;
  if (label.kind === 'deleted') {
    return (
      <View style={[styles.card, { borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line }]}>
        <View style={[styles.tile, { backgroundColor: colors.paperSunken }]}>
          <Icon name="trash" size={22} color={colors.inkMuted} />
        </View>
        <View style={styles.tx}>
          <Txt variant="label" color="inkMuted">
            {t('results:s12.deletedDesign')}
          </Txt>
          <Txt variant="bodySm" color="inkMuted">
            {t('results:s12.deletedDesignBody')}
          </Txt>
        </View>
      </View>
    );
  }
  const meta = label.kind === 'catalog' ? getPatternMeta(label.id) : null;
  const user = label.kind === 'user' ? designs.find((d) => d.id === label.id) : null;
  const sub = meta
    ? t('results:design.meta', { placement: t(`results:design.placement.${meta.placement}`), difficulty: t(`results:design.difficulty.${meta.difficulty}`), min: meta.estMinutes })
    : t('results:s12.myDesign');
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${label.name}, ${sub}`}
      style={({ pressed }) => [styles.card, { borderRadius: radius.lg, backgroundColor: colors.paperRaised, boxShadow: shadows.card, opacity: pressed ? 0.8 : 1 }]}
      testID="design-card"
    >
      <View style={[styles.tile, { backgroundColor: colors.paperSunken }]}>
        {label.kind === 'catalog' ? <CatalogArt id={label.id} size={40} /> : user ? <UserDesignArt uri={expoFileStore.uri(user.filePath)} size={40} /> : null}
      </View>
      <View style={styles.tx}>
        <Txt variant="label" numberOfLines={2}>
          {label.name}
        </Txt>
        <Txt variant="bodySm" color="inkMuted">
          {sub}
        </Txt>
      </View>
      <Icon name="chevR" size={20} color={colors.inkMuted} />
    </Pressable>
  );
}

function Meta({ r }: { r: ResultRow }) {
  const d = draftOf(r);
  const rows: [string, string, boolean?][] = [];
  if (d.person.trim()) rows.push([t('results:form.for'), d.person]);
  if (d.occasion) rows.push([t('results:form.occasion'), occasionLabel(d.occasion)]);
  if (d.drawnOn) rows.push([t('results:form.drawnOn'), drawnOnLabel(d.drawnOn)]);
  rows.push([t('results:form.date'), dayLabel(d.date)]);
  if (d.note.trim()) rows.push([t('results:form.note'), d.note, true]);
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= 1.5;
  return (
    <View style={{ gap: 12 }}>
      {rows.map(([k, v, plain]) => (
        <View key={k} style={stacked ? styles.metaStacked : styles.metaRow} accessible accessibilityLabel={`${k}: ${v}`}>
          <Txt color="inkMuted" style={[META_FONT, stacked ? undefined : styles.dt]}>
            {k}
          </Txt>
          <Txt variant="label" style={[plain ? META_FONT : undefined, styles.dd]}>
            {v}
          </Txt>
        </View>
      ))}
    </View>
  );
}

function Action({ icon, label, onPress, dim, danger, testID }: { icon: IconName; label: string; onPress?: () => void; dim?: boolean; danger?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const disabled = !onPress || dim;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.7 : !onPress ? 0.4 : 1 }]}
      testID={testID}
    >
      <View style={[styles.actionDisc, { backgroundColor: colors.paperSunken }]}>
        <Icon name={icon} size={22} color={danger ? colors.dangerText : dim ? colors.leaf : colors.hennaText} />
      </View>
      <Txt variant="caption" align="center" color={dim ? 'inkMuted' : 'ink'}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Mockup `ht-meta`: 15/20, labels ink-muted, values semibold (the note regular). */
const META_FONT = font(400, 15, 20);

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  dots: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  info: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingLeft: 12, paddingRight: 10, minHeight: 72 },
  tile: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tx: { flex: 1, minWidth: 0 },
  metaRow: { flexDirection: 'row', gap: 8 },
  metaStacked: { gap: 2 },
  dt: { width: 96 },
  dd: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  action: { flexGrow: 1, flexBasis: '25%', minWidth: 76, alignItems: 'center', gap: 6, paddingVertical: 8 },
  actionDisc: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
