/**
 * S-06 Lightbox (product.md §5 S-06, §3.4–3.5; mockup S06Lightbox): white screen at full brightness (put back on
 * leaving), the design black 100 % in the middle with the same gestures as S-05, steps (with "All"), Flip, Grid,
 * line thickness Thin / Normal / Bold, screen lock. No camera, photo, timelapse, torch or colour.
 */
import * as Brightness from 'expo-brightness';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fitTransform, nextStep, prevStep, type Size, type StrokeWidth } from '@/domain/overlay';
import { UNLOCK_HINT_MS } from '@/domain/traceRules';
import { t } from '@/i18n';
import { DesignOverlay } from '@/overlay/DesignOverlay';
import { useOverlayGestures } from '@/overlay/useOverlayGestures';
import { parseDesignRef, routes } from '@/routes';
import { appDeps, useSettings } from '@/services/app';
import { markTipSeen } from '@/services/appSettings';
import { ForcedSystemBars, ThemeProvider, useTheme } from '@/theme';
import { Button, EmptyState, haptics, Icon, Txt, type IconName } from '@/ui';

import { stepLabelParts } from './model';
import { TraceMenu, type MenuItem } from './TracePanels';
import { LockLayer, StepRow, TRACE_TEXT_MAX, TraceHint } from './TraceControls';
import { designSource, useTraceDesign } from './useTraceDesign';
import { useRememberedOverlay } from './useRememberedOverlay';

const INK = '#2A1A10';
const KEEP_AWAKE_TAG = 'henna-lightbox';
const WEIGHTS: StrokeWidth[] = ['thin', 'normal', 'bold'];

/** Full brightness while the Lightbox is on screen and the app is in front; the phone's own level back otherwise. */
function useMaxBrightness(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let saved: number | null = null;
    let alive = true;
    const raise = async () => {
      try {
        if (Platform.OS === 'ios' && saved == null) saved = await Brightness.getBrightnessAsync();
        if (alive) await Brightness.setBrightnessAsync(1);
      } catch {
        // brightness is a nicety — never block the screen
      }
    };
    const restore = async () => {
      try {
        // Android: the window override goes, the system level was never touched. iOS: the level read on entry.
        if (Platform.OS === 'android') await Brightness.restoreSystemBrightnessAsync();
        else if (saved != null) await Brightness.setBrightnessAsync(saved);
      } catch {
        // ignore
      }
    };
    void raise();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void raise();
      else void restore();
    });
    return () => {
      alive = false;
      sub.remove();
      void restore();
    };
  }, [on]);
}

export function LightboxScreen() {
  const params = useLocalSearchParams<{ design?: string }>();
  const ref = parseDesignRef(params.design);
  const settings = useSettings();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const navigation = useNavigation();
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useMaxBrightness(focused);
  useEffect(() => {
    if (!focused || !settings.keepScreenOn) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => void deactivateKeepAwake(KEEP_AWAKE_TAG);
  }, [focused, settings.keepScreenOn]);

  const design = useTraceDesign(ref);
  const stepCount = design.status === 'missing' ? 1 : design.design.stepCount;
  // First guess of the drawing area (between the bars); onLayout gives the real one.
  const guess = useMemo<Size>(
    () => ({
      width: win.width,
      height: Math.max(200, win.height - insets.top - insets.bottom - 56 - 140),
    }),
    [win, insets],
  );
  const overlay = useRememberedOverlay(ref, 'lightbox', guess, stepCount);
  const { look, transform } = overlay;
  const view = useSharedValue<Size>(guess);

  const [screenLocked, setScreenLocked] = useState(false);
  const [menu, setMenu] = useState(false);
  const [intro, setIntro] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const showHint = useCallback((text: string) => {
    setHint(text);
    setTimeout(() => setHint((h) => (h === text ? null : h)), UNLOCK_HINT_MS);
  }, []);
  const introSeen = settings.seenTips.includes('lightbox.intro');

  const locked = useSharedValue(false);
  useEffect(() => {
    locked.set(screenLocked);
  }, [screenLocked, locked]);
  const { gesture, displayRotation } = useOverlayGestures({
    transform,
    view,
    locked,
    onTap: () => {
      if (screenLocked) showHint(t('trace:s05.unlockHint'));
    },
    onSnap: () => void haptics.tick(),
    onChangeEnd: () => overlay.save(),
  });

  usePreventRemove(screenLocked, () => showHint(t('trace:s05.unlockHint')));
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !screenLocked });
  }, [navigation, screenLocked]);

  const source = useMemo(
    () =>
      designSource(design, {
        lineColor: 'black',
        stepIndex: look.stepIndex,
        showAll: look.showAll,
        strokeWidth: look.strokeWidth,
      }),
    [design, look.stepIndex, look.showAll, look.strokeWidth],
  );

  if (design.status === 'missing') {
    return (
      <View style={[styles.root, styles.center, { padding: 24, backgroundColor: colors.paper }]}>
        <EmptyState
          icon="alert"
          title={t('trace:s05.designNotFound')}
          body={t('trace:s05.designNotFoundBody')}
          actionLabel={t('trace:s05.goBack')}
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const labels = stepLabelParts(design.design.stepNames, look.stepIndex);
  const stepLabel = labels.name ? t('trace:s05.step', labels) : t('trace:s05.stepShort', labels);
  const showWeight = design.design.kind === 'catalog';
  // 320 dp or big text: Thin / Normal / Bold gets its own row (in the button row it cut to "Th… No… Bo…").
  const weightRow = win.width < 360 || win.fontScale >= 1.3;
  const weightSeg = (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('trace:s06.stroke')} style={styles.lseg}>
      {WEIGHTS.map((w) => {
        const on = look.strokeWidth === w;
        return (
          <Pressable
            key={w}
            testID={`weight-${w}`}
            onPress={() => overlay.setLook({ strokeWidth: w })}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[styles.lsegItem, on ? { backgroundColor: INK } : null]}
          >
            <Txt variant="caption" numberOfLines={1} maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: on ? '#FFFFFF' : INK, fontSize: 13 }}>
              {t(`trace:s06.${w}`)}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
  const menuItems: MenuItem[] = [
    {
      key: 'reset',
      label: t('trace:s05.menu.reset'),
      icon: 'rotate',
      onPress: () => overlay.setTransform(fitTransform(view.get(), transform.get().flipH)),
    },
    {
      key: 'tips',
      label: t('trace:s05.menu.tips'),
      icon: 'help',
      onPress: () => setIntro(true),
    },
    ...(design.design.catalogId
      ? [
          {
            key: 'info',
            label: t('trace:s05.menu.designInfo'),
            icon: 'info' as const,
            onPress: () => router.push(routes.credits()),
          },
        ]
      : []),
  ];
  const showIntro = !screenLocked && (intro || !introSeen);
  const closeIntro = (lock: boolean) => {
    markTipSeen(appDeps, 'lightbox.intro');
    setIntro(false);
    if (lock) {
      setScreenLocked(true);
      showHint(t('trace:s05.unlockHint'));
    }
  };
  const barsHidden = screenLocked ? { opacity: 0 } : null;

  return (
    <ThemeProvider mode="light">
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]} testID="lightbox-screen">
        <ForcedSystemBars surface="light" />
        <View style={[styles.lbar, barsHidden]} pointerEvents={screenLocked ? 'none' : 'auto'}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t('trace:s05.back')}
            style={styles.iconBtn}
            testID="lightbox-back"
          >
            <Icon name="back" size={24} color={INK} />
          </Pressable>
          <Txt variant="label" numberOfLines={1} maxFontSizeMultiplier={TRACE_TEXT_MAX} style={styles.name}>
            {design.design.name}
          </Txt>
          <Pressable
            onPress={() => setMenu(true)}
            accessibilityRole="button"
            accessibilityLabel={t('trace:s05.more')}
            style={styles.iconBtn}
            testID="lightbox-more"
          >
            <Icon name="more" size={24} color={INK} />
          </Pressable>
        </View>

        <GestureDetector gesture={gesture}>
          <View
            style={styles.area}
            collapsable={false}
            onLayout={(e) =>
              view.set({
                width: e.nativeEvent.layout.width,
                height: e.nativeEvent.layout.height,
              })
            }
          >
            {source && design.status === 'ready' ? (
              <DesignOverlay
                source={source}
                design={design.design.size}
                view={view}
                transform={transform}
                displayRotation={displayRotation}
                opacity={look.opacity / 100}
                showGrid={look.showGrid}
                lineColor="#1A1A1A"
              />
            ) : null}
          </View>
        </GestureDetector>

        <View style={[styles.lbottom, barsHidden]} pointerEvents={screenLocked ? 'none' : 'box-none'}>
          {stepCount > 1 ? (
            <StepRow
              tone="light"
              label={stepLabel}
              showAll={look.showAll}
              canPrev={look.showAll || look.stepIndex > 0}
              canNext={look.showAll || look.stepIndex < stepCount - 1}
              onPrev={() => overlay.setLook(prevStep(look, stepCount))}
              onNext={() => overlay.setLook(nextStep(look, stepCount))}
              onAll={() => overlay.setLook({ showAll: !look.showAll })}
            />
          ) : null}
          {showWeight && weightRow ? weightSeg : null}
          <View style={styles.tools}>
            <LbButton
              testID="lightbox-flip"
              icon="flip"
              label={t('trace:s05.flip')}
              on={overlay.flipH}
              onPress={() =>
                overlay.setTransform({
                  ...transform.get(),
                  flipH: !transform.get().flipH,
                })
              }
            />
            <LbButton
              testID="lightbox-grid"
              icon="grid"
              label={t('trace:s05.grid')}
              on={look.showGrid}
              onPress={() => overlay.setLook({ showGrid: !look.showGrid })}
            />
            {showWeight && !weightRow ? weightSeg : <View style={{ flex: 1 }} />}
            <LbButton
              testID="lightbox-lock"
              icon="lock"
              label={t('trace:s05.lockScreen')}
              onPress={() => {
                setScreenLocked(true);
                showHint(t('trace:s05.unlockHint'));
              }}
            />
          </View>
        </View>

        {screenLocked ? (
          <LockLayer
            tone="light"
            bottom={insets.bottom + 34}
            onUnlock={() => setScreenLocked(false)}
            onTouchElsewhere={() => showHint(t('trace:s05.unlockHint'))}
          />
        ) : null}
        {hint ? <TraceHint text={hint} style={{ bottom: insets.bottom + 110 }} /> : null}

        {showIntro ? <IntroDialog onLock={() => closeIntro(true)} onOk={() => closeIntro(false)} /> : null}
        <TraceMenu visible={menu} items={menuItems} top={insets.top + 48} onClose={() => setMenu(false)} />
      </View>
    </ThemeProvider>
  );
}

/** Mockup `ht-lbtn`: #F2ECE4 disc, ink icon; on = ink disc, white icon. */
function LbButton({ icon, label, on, onPress, testID }: { icon: IconName; label: string; on?: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole={on != null ? 'switch' : 'button'}
      accessibilityLabel={label}
      accessibilityState={on != null ? { checked: on } : undefined}
      style={({ pressed }) => [styles.lbtn, { backgroundColor: on ? INK : '#F2ECE4', opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon name={icon} size={22} color={on ? '#FFFFFF' : INK} />
    </Pressable>
  );
}

/** First time (or "Tips"): how to trace through paper — lock first (§S-06). Always light (the Lightbox is white). */
function IntroDialog({ onLock, onOk }: { onLock: () => void; onOk: () => void }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]} testID="lightbox-intro">
      <View style={styles.dialog} accessibilityViewIsModal>
        <View style={styles.introArt}>
          <Icon name="paper" size={34} color="#9A4A1C" />
        </View>
        <Txt accessibilityRole="header" variant="title" align="center" style={{ color: INK }}>
          {t('trace:s06.introTitle')}
        </Txt>
        <Txt align="center" style={{ color: '#6E5646' }}>
          {t('trace:s06.introBody')}
        </Txt>
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button testID="intro-lock" label={t('trace:s06.introLock')} icon="lock" onPress={onLock} block />
          <Button testID="intro-ok" label={t('trace:s06.introOk')} variant="ghost" onPress={onOk} block />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { alignItems: 'center', justifyContent: 'center' },
  lbar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  iconBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { flex: 1, color: INK, fontSize: 15 },
  area: { flex: 1, overflow: 'hidden' },
  lbottom: { paddingTop: 8, paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lbtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lseg: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    backgroundColor: '#F2ECE4',
    borderRadius: 999,
    padding: 3,
  },
  lsegItem: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  scrim: {
    backgroundColor: 'rgba(42,26,16,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 24,
    gap: 10,
    boxShadow: '0 -8px 32px rgba(42,26,16,0.16)',
  },
  introArt: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F3E0D0',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
});
