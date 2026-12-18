/**
 * S-05 Trace (product.md §3.4–3.8, §5 S-05; mockup S05Trace / S05TraceStates / TraceControls / SmallScreen): the camera
 * full screen, the design over it (lane 2D core: HennaCamera, DesignOverlay, useOverlayGestures, useTimelapse), the
 * controls, every camera-permission state, screen lock, timelapse with pause / background / making the video, and the
 * S-08 sheet after a photo. Overlay state is remembered per (design, mode) through src/services/trace.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { router, useIsFocused, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HennaCamera, type CameraCapabilities, type CameraStatus, type HennaCameraHandle, type OverlayBurnIn } from '@/camera/HennaCamera';
import { useCameraAccess } from '@/camera/useCameraAccess';
import { nextZoomPreset } from '@/camera/zoom';
import { rawRows } from '@/db/raw';
import { db, useLive } from '@/db';
import { fitTransform, nextStep, prevStep, type LineColor, type Size } from '@/domain/overlay';
import { backAction, CAPTURE_FLASH_MS, controlEnabled, FOCUS_RING_MS, TOAST_MS, UNLOCK_HINT_MS, type TraceControl } from '@/domain/traceRules';
import { t } from '@/i18n';
import { DesignOverlay } from '@/overlay/DesignOverlay';
import { snapRotationW } from '@/overlay/math';
import { useOverlayGestures } from '@/overlay/useOverlayGestures';
import { parseDesignRef, parseTraceMode, routes, type DesignRef } from '@/routes';
import { appDeps, useSettings } from '@/services/app';
import { changeSettings, markTipSeen } from '@/services/appSettings';
import { expoFileStore } from '@/services/native/expoFiles';
import { keepUntilSaved } from '@/services/native/keepFile';
import { withDrawingHand } from '@/services/trace';
import { ForcedSystemBars, useTheme } from '@/theme';
import { outputDir } from '@/timelapse/folders';
import { VIDEO_LONG_EDGE } from '@/timelapse/recorder';
import { canStartTimelapse, useTimelapse } from '@/timelapse/useTimelapse';
import { ConfirmDialog, haptics, Icon, showToast, TraceButton } from '@/ui';

import {
  compactControls,
  isRecordingSession,
  lineColorHex,
  makingEstimate,
  makingLeftMs,
  makingPercent,
  recordingClock,
  recordingPhase,
  slowCaptureNote,
  stepLabelParts,
  stoppedTooShort,
  tipsToShow,
  torchFailed,
  torchShining,
} from './model';
import { dropTempFile, SaveResultSheet } from './SaveResultSheet';
import { captureWithPreview, PREVIEW_LONG_SIDE } from './capturePreview';
import { cleanupOnTraceOpen } from './cleanup';
import { CameraStatePanel, CoachMarks, DesignUnavailable, MakingFailed, MakingVideo, SafetyCard, TraceMenu, type CameraPanel, type MenuItem } from './TracePanels';
import { CaptureRow, FocusMark, LockLayer, OpacitySlider, Palette, PausedBanner, RecPill, RightColumn, StepRow, TopBar, TraceHint } from './TraceControls';
import { setLastTraceMode } from './session';
import { traceLog } from './traceLog';
import { designSource, useTraceDesign } from './useTraceDesign';
import { timelapseThumbFrame } from './timelapseThumb';
import { useRememberedOverlay } from './useRememberedOverlay';
import { useOnLeave } from './useOnLeave';

/** S-08 preview frames live with the photos (cache/camera): the startup cleanup sweeps both. */
function previewPath(id: number): string {
  const dir = new Directory(Paths.cache, 'camera');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return `${plain(dir.uri).replace(/\/$/, '')}/preview-${Date.now()}-${id}.jpg`;
}

type Dialog = null | 'storage' | 'leave' | 'cancelMaking' | 'discardFailed' | 'limit' | 'storageStopped';

const BTN = 56; // 48 dp button + 8 gap
const BTN_SIZE = 48;
/** The bottom controls' see-through fade on top (styles.bottom paddingTop): touches there go to what is under it. */
const BOTTOM_FADE = 40;
/** Bottom controls' height before onLayout measures it (slider + step row + capture row, phone). */
const BOTTOM_GUESS = 260;

function plain(uri: string) {
  return uri.startsWith('file://') ? decodeURI(uri.slice(7)) : uri;
}

/** Newest result's thumbnail for the little square next to the shutter (→ My henna). */
function useLatestThumb(): string | null {
  'use no memo';
  return useLive(
    () => {
      const r = rawRows<{ thumb_path: string | null; file_path: string; kind: string }>(
        db,
        'select "thumb_path", "file_path", "kind" from "results" order by "created_at" desc, "id" desc limit 1',
      )[0];
      if (!r) return null;
      const p = r.thumb_path ?? (r.kind === 'photo' ? r.file_path : null);
      return p ? expoFileStore.uri(p) : null;
    },
    [],
    ['results'],
  );
}

export function TraceScreen() {
  const params = useLocalSearchParams<{ design?: string; mode?: string }>();
  const ref = parseDesignRef(params.design);
  const settings = useSettings();
  const [mode, setMode] = useState<'hand' | 'paper'>(() => parseTraceMode(params.mode) ?? settings.defaultMode);
  // A deep link into an open S-05 swaps the params in place: follow its mode too, not only its design.
  const [linkMode, setLinkMode] = useState(params.mode);
  if (linkMode !== params.mode) {
    setLinkMode(params.mode);
    const m = parseTraceMode(params.mode);
    if (m) setMode(m);
  }
  const { fixed, scheme } = useTheme();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const [openedAt] = useState(() => Date.now());

  const design = useTraceDesign(ref);
  const stepCount = design.status === 'missing' ? 1 : design.design.stepCount;
  const winSize = useMemo<Size>(() => ({ width: win.width, height: win.height }), [win.width, win.height]);
  const overlay = useRememberedOverlay(ref, mode, winSize, stepCount);
  const { look, transform } = overlay;
  const opacity = look.opacity;
  // The slider drives this on the UI thread while dragging (no re-render of the screen per move).
  const opacitySV = useSharedValue(opacity / 100);
  useEffect(() => {
    opacitySV.set(opacity / 100);
  }, [opacity, opacitySV]);
  const view = useSharedValue<Size>(winSize);

  // ---------------------------------------------------------------- camera
  const { access, request, openSettings } = useCameraAccess();
  const camera = useRef<HennaCameraHandle>(null);
  const [camStatus, setCamStatus] = useState<CameraStatus>('starting');
  const [camKey, setCamKey] = useState(0);
  const [caps, setCaps] = useState<CameraCapabilities | null>(null);
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1);
  // Android can ask again after a first "Don't allow" (status stays not-determined): show "Camera is off" anyway (§6).
  const [refused, setRefused] = useState(false);

  // ---------------------------------------------------------------- ui state
  const [pinned, setPinned] = useState(false);
  const [screenLocked, setScreenLocked] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [bottomH, setBottomH] = useState<number | null>(null);
  const [focus, setFocus] = useState<{ x: number; y: number; locked: boolean } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  /** S-08 open: `uri` null while the photo is still being taken (the sheet opens on the shutter tap, §3.6 ≤ 1 s). */
  // uri: the full photo (null while it is being taken); preview: a small frame shown until it arrives (Android).
  const [capture, setCapture] = useState<{ id: number; uri: string | null; preview?: string } | null>(null);
  const captureId = useRef(0);
  /** Id of the S-08 sheet on screen (0 = none): a photo that arrives after it closed is deleted. */
  const openCapture = useRef(0);
  const closeCapture = () => {
    openCapture.current = 0;
    setCapture(null);
  };
  const [shooting, setShooting] = useState(false);
  const shotAt = useRef(0);
  const [coachForced, setCoachForced] = useState(false);
  const [tipsDone, setTipsDone] = useState<string[]>([]);
  const [flash] = useState(() => new Animated.Value(0));
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showHint = useCallback((text: string, ms: number = UNLOCK_HINT_MS) => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHint(text);
    hintTimer.current = setTimeout(() => setHint(null), ms);
  }, []);
  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
      if (focusTimer.current) clearTimeout(focusTimer.current);
    },
    [],
  );

  // ---------------------------------------------------------------- design source
  const source = useMemo(
    () => designSource(design, { lineColor: look.lineColor, stepIndex: look.stepIndex, showAll: look.showAll, strokeWidth: 'normal' }),
    [design, look.lineColor, look.stepIndex, look.showAll],
  );
  const designSize = design.status === 'ready' ? design.design.size : null;
  const changeAt = useRef<{ what: string; t0: number } | null>(null);
  useEffect(() => {
    const c = changeAt.current;
    if (c) {
      traceLog(`change ${c.what} ${Math.round(performance.now() - c.t0)}ms`);
      changeAt.current = null;
    }
  }, [source, opacity]);
  const mark = (what: string) => {
    changeAt.current = { what, t0: performance.now() };
  };

  const burnIn = useCallback(
    (): OverlayBurnIn | undefined =>
      source && designSize
        ? { source, design: designSize, transform: transform.get(), rotation: snapRotationW(transform.get().rotation).rotation, opacity: opacity / 100 }
        : undefined,
    [source, designSize, transform, opacity],
  );

  // ---------------------------------------------------------------- timelapse
  const tl = useTimelapse(
    {
      captureFrame: async (path) => {
        const c = camera.current;
        if (!c) throw new Error('camera not ready');
        await c.takeFrame({ path, longSide: VIDEO_LONG_EDGE, overlay: settings.includeDesignInTimelapse ? burnIn() : undefined });
      },
    },
    settings.timelapseIntervalMs,
  );
  const snap = tl.snapshot;
  const phase = recordingPhase(snap);
  // §3.8: 2D's ETA while making the video and the interval it really manages while recording.
  const makingLeft = phase === 'making' ? makingLeftMs(snap) : null;
  const slowEvery = phase === 'recording' ? slowCaptureNote(snap) : null;
  const recording = isRecordingSession(phase);
  const making = phase === 'making' || phase === 'failed';
  const thumbRef = useRef<string | null>(null);
  // Leftovers of a killed app (frames, unsaved video / photo) — only while nothing is recording.
  useEffect(() => {
    if (tl.recorder && tl.recorder.snapshot.state === 'idle') cleanupOnTraceOpen();
  }, [tl.recorder]);
  const leaveAfter = useRef(false);
  // "Stop & leave" with nothing recorded: go once the recorder is idle again (the leave guard is off by then).
  const [leaveNow, setLeaveNow] = useState(false);

  // Gestures blocked while pinned, screen-locked or a sheet / panel covers the design.
  const gestureLocked = useSharedValue(false);
  useEffect(() => {
    gestureLocked.set(pinned || screenLocked || !!capture);
  }, [pinned, screenLocked, capture, gestureLocked]);

  const { gesture, displayRotation } = useOverlayGestures({
    transform,
    view,
    locked: gestureLocked,
    onTap: (x, y) => {
      if (screenLocked) return showHint(t('trace:s05.unlockHint'));
      if (palette) return setPalette(false);
      if (focus?.locked) {
        void camera.current?.unlockAeAf();
        setFocus(null);
        return;
      }
      void camera.current?.focusAt(x, y).then((ok) => {
        if (!ok) return;
        setFocus({ x, y, locked: false });
        if (focusTimer.current) clearTimeout(focusTimer.current);
        focusTimer.current = setTimeout(() => setFocus((f) => (f && !f.locked ? null : f)), FOCUS_RING_MS);
      });
    },
    onLongPress: (x, y) => {
      if (screenLocked) return;
      // Unsupported → ignored silently (§3.6).
      void camera.current?.lockAeAf(x, y).then((ok) => {
        if (!ok) return;
        if (focusTimer.current) clearTimeout(focusTimer.current);
        void haptics.tick();
        setFocus({ x, y, locked: true });
      });
    },
    onSnap: () => void haptics.tick(),
    onChangeEnd: () => overlay.save(),
  });

  // ---------------------------------------------------------------- lifecycle
  // Leaving the screen (only then — not on a re-render): torch off (the camera session stops too), remember the overlay.
  useOnLeave(() => {
    setTorch(false);
    overlay.save();
  });

  const openLogged = useRef(false);
  const shownReady = camStatus === 'running' && design.status === 'ready';
  useEffect(() => {
    if (!shownReady || openLogged.current) return;
    openLogged.current = true;
    traceLog(`open ${Date.now() - openedAt}ms (camera+design)`);
  }, [shownReady, openedAt]);

  const storageShown = useRef(false);

  // Video made → S-09 (frames are already gone; the recorder keeps only the result).
  useEffect(() => {
    if (phase !== 'done' || !snap.result) return;
    const video = `file://${snap.result.path}`;
    const thumbTmp = thumbRef.current;
    thumbRef.current = null;
    void (async () => {
      if (thumbTmp) {
        try {
          // S-09 finds the thumbnail next to the video (same name, .jpg).
          await new File(`file://${thumbTmp}`).move(new File(video.replace(/\.mp4$/i, '.jpg')));
        } catch {
          // no thumbnail: My henna draws the video's first frame
        }
      }
      // The phone filled up (A003 B-23): the dialog on this screen would be hidden under S-09, so say it there.
      const stoppedFull = storageShown.current;
      tl.recorder?.discard();
      setPinned(false);
      setLastTraceMode(mode);
      if (stoppedFull) {
        setDialog((d) => (d === 'storageStopped' ? null : d));
        showToast({ message: t('trace:s05.storageStopped.body'), icon: 'alert', duration: 6000 });
      }
      const href = routes.timelapse(video, ref ?? undefined);
      if (leaveAfter.current) {
        leaveAfter.current = false;
        router.replace(href);
      } else router.push(href);
    })();
  }, [phase, snap.result, tl.recorder, ref, mode, t]);

  // The phone filled up (A003 B-23): the recording stopped by itself. With no frame yet there is nothing to make, and the
  // recorder must be idle again; with frames the video is being made from them.
  useEffect(() => {
    if (snap.storageLow && !storageShown.current) {
      storageShown.current = true;
      const tooShort = stoppedTooShort(snap);
      if (tooShort) tl.recorder?.discard();
      // After this render (the recorder is the external system here).
      queueMicrotask(() => {
        if (tooShort) setPinned(false);
        setDialog(tooShort ? 'storage' : 'storageStopped');
      });
    }
    if (phase === 'idle' && !snap.storageLow) storageShown.current = false;
  }, [snap, phase, tl.recorder]);

  const limitShown = useRef(false);
  useEffect(() => {
    if (snap.limitReached && phase === 'making' && !limitShown.current) {
      limitShown.current = true;
      setDialog('limit');
    }
    if (phase === 'idle') limitShown.current = false;
  }, [snap.limitReached, phase]);

  // Back / ← / iOS swipe: locked → hint only; recording → ask; making → ask to cancel (§4, §3.5).
  const blockLeave = screenLocked || recording || making;
  useEffect(() => {
    if (leaveNow && !blockLeave) router.back();
  }, [leaveNow, blockLeave]);
  usePreventRemove(blockLeave, () => {
    if (making) return setDialog(phase === 'failed' ? 'discardFailed' : 'cancelMaking');
    const a = backAction({ screenLocked, recording });
    if (a === 'unlock_hint') showHint(t('trace:s05.unlockHint'));
    else if (a === 'confirm_stop') setDialog('leave');
  });
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !blockLeave });
  }, [navigation, blockLeave]);

  // ---------------------------------------------------------------- actions
  const guarded = (c: TraceControl, fn: () => void) => {
    if (!controlEnabled(c, recording)) return showHint(t('trace:s05.stopToChange'), TOAST_MS);
    fn();
  };

  const startTimelapse = () => {
    if (!tl.available || !tl.recorder) return showHint(t('trace:s05.noTimelapse'), TOAST_MS);
    if (!canStartTimelapse()) return setDialog('storage');
    setPinned(true); // §3.5 recording pins the design
    try {
      // The design is written next to the frames: after a kill the next start can still make the video (A003 B-10).
      tl.recorder.start({ about: { designRef: ref ?? null } });
    } catch {
      showHint(t('trace:s05.noTimelapse'), TOAST_MS);
    }
  };

  const stopTimelapse = async () => {
    // The last view (the finished drawing) becomes the video's thumbnail.
    try {
      const dir = outputDir();
      const p = `${plain(dir.uri).replace(/\/$/, '')}/thumb-${Date.now()}.jpg`;
      await camera.current?.takeFrame(timelapseThumbFrame(p, settings.includeDesignInTimelapse, burnIn()));
      thumbRef.current = p;
    } catch {
      thumbRef.current = null;
    }
    const end = await tl.recorder?.stop();
    if (end && stoppedTooShort(end)) {
      // Stopped before the first frame: nothing to make or keep — say so and stay on S-05 (or leave, if asked to).
      tl.recorder?.discard();
      const thumb = thumbRef.current;
      thumbRef.current = null;
      if (thumb) dropTempFile(`file://${thumb}`);
      setPinned(false);
      if (leaveAfter.current) {
        leaveAfter.current = false;
        setLeaveNow(true);
      } else showHint(t('trace:s05.tooShort'), TOAST_MS);
    }
  };

  const shoot = async () => {
    const cam = camera.current;
    if (shooting || !cam) return;
    setShooting(true);
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: CAPTURE_FLASH_MS, useNativeDriver: true }).start();
    const t0 = Date.now();
    shotAt.current = t0;
    // S-08 opens now with a placeholder; the photo (design burnt in, file written) drops in when the camera is done.
    const id = ++captureId.current;
    openCapture.current = id;
    setCapture({ id, uri: null });
    const designIn = settings.includeDesignInPhotos ? burnIn() : undefined;
    try {
      await captureWithPreview({
        // Android: a preview frame (PixelCopy, the timelapse path) is on S-08 long before the full photo.
        preview:
          // not while a timelapse runs: its frames use the same grab
          caps?.frameSource === 'snapshot' && !recording
            ? async () => (await cam.takeFrame({ path: previewPath(id), longSide: PREVIEW_LONG_SIDE, overlay: designIn })).uri
            : undefined,
        full: async () => {
          const img = await cam.takePhoto({ overlay: designIn, shutterSound: settings.shutterSound });
          // Out of the cache, which Android empties when the phone is full (A003 B-21).
          return { ...img, uri: await keepUntilSaved(img.uri) };
        },
        // closed (Retake / ✕ / Back) before the photo was ready: nobody will save it
        isOpen: () => openCapture.current === id,
        showPreview: (uri) => setCapture((c) => (c && c.id === id && !c.uri ? { ...c, preview: uri } : c)),
        showFull: (img) => {
          traceLog(`capture ${Date.now() - t0}ms ${img.width}x${img.height}`);
          setCapture({ id, uri: img.uri });
        },
        drop: dropTempFile,
        log: (what, ms) => {
          if (what === 'preview') traceLog(`capture preview ${ms}ms`);
        },
      });
    } catch {
      if (openCapture.current === id) closeCapture();
      showHint(t('trace:s05.photoFailed'), TOAST_MS);
    } finally {
      setShooting(false);
    }
  };

  const switchMode = (m: 'hand' | 'paper') => {
    if (m === mode) return;
    overlay.save();
    setMode(m);
    setFocus(null);
  };

  const menuItems: MenuItem[] = [
    { key: 'reset', label: t('trace:s05.menu.reset'), icon: 'rotate', onPress: () => overlay.setTransform(fitTransform(view.get(), transform.get().flipH)) },
    {
      key: 'hand',
      label: t(settings.drawingHand === 'left' ? 'trace:s05.menu.drawingOnLeft' : 'trace:s05.menu.drawingOnRight'),
      icon: 'hand',
      onPress: () => {
        const hand = settings.drawingHand === 'left' ? 'right' : 'left';
        changeSettings(appDeps, { drawingHand: hand });
        if (!recording && mode === 'hand')
          overlay.setTransform({ ...transform.get(), flipH: withDrawingHand({ ...look, ...transform.get() }, 'hand', hand).flipH });
      },
    },
    { key: 'tips', label: t('trace:s05.menu.tips'), icon: 'help', onPress: () => setCoachForced(true) },
    ...(design.status !== 'missing' && design.design.catalogId
      ? [{ key: 'info', label: t('trace:s05.menu.designInfo'), icon: 'info' as const, onPress: () => router.push(routes.credits()) }]
      : []),
  ];

  // ---------------------------------------------------------------- tips
  const seen = [...settings.seenTips, ...tipsDone];
  const tip = coachForced ? 'coach' : tipsToShow({ mode, seen, cameraReady: camStatus === 'running', recording });
  const dismissSafety = () => {
    markTipSeen(appDeps, 'trace.handSafety');
    setTipsDone((d) => [...d, 'trace.handSafety']);
  };
  const dismissCoach = () => {
    for (const k of ['trace.gestures', 'trace.pin', 'trace.lock'] as const) markTipSeen(appDeps, k);
    setTipsDone((d) => [...d, 'trace.gestures', 'trace.pin', 'trace.lock']);
    setCoachForced(false);
  };

  // ---------------------------------------------------------------- layout
  const barBottom = insets.top + 62;
  const colTop = barBottom;
  // B4-40: the full column (torch + zoom + 5) must end above the bottom controls, or its last buttons sit under them
  // (landscape tablet 1280×800: the lock button half covered) — otherwise the compact column.
  const fullCount = (caps?.hasTorch ? 1 : 0) + (caps && caps.zoomPresets.length > 1 ? 1 : 0) + 5;
  const compact = compactControls(win.height, {
    columnBottom: colTop + BTN * fullCount + BTN_SIZE,
    bottomTop: win.height - (bottomH ?? BOTTOM_GUESS) + BOTTOM_FADE,
  });
  const colItems = [
    ...(compact ? ['hide'] : [...(caps?.hasTorch ? ['torch'] : []), ...(caps && caps.zoomPresets.length > 1 ? ['zoom'] : [])]),
    'flip',
    'grid',
    'color',
    'pin',
    'lock',
  ];
  const colStart = compact ? colTop : colTop + BTN;
  const colStep = compact ? 52 : BTN;
  const yOf = (k: string) => colStart + colItems.indexOf(k) * colStep;
  const zoomLabel = caps && caps.zoomPresets.length > 1 ? (caps.zoomPresets.find((p) => Math.abs(p.zoom - zoom) < 1e-3)?.label ?? '1×') : null;

  // ---------------------------------------------------------------- render
  // No design to draw (gone, or its image unreadable): say so — never a bare camera / white page (3A, 10/12).
  if (design.status === 'missing' || design.status === 'failed') {
    return <DesignUnavailable problem={design.status} onBack={() => router.back()} />;
  }

  const panel: CameraPanel | null =
    access === 'not-determined' && !refused
      ? 'ask'
      : access !== 'granted'
        ? 'off'
        : camStatus === 'unavailable'
          ? 'none'
          : camStatus === 'busy' || camStatus === 'error'
            ? 'busy'
            : null;
  const cameraActive = focused && access === 'granted' && !making;
  const name = design.design.name;
  const labels = stepLabelParts(design.design.stepNames, look.stepIndex);
  const stepLabel = labels.name ? t('trace:s05.step', labels) : t('trace:s05.stepShort', labels);
  const toLightbox = () => ref && router.replace(routes.lightbox(ref as DesignRef));

  return (
    <View style={styles.root} testID="trace-screen">
      <ForcedSystemBars surface="dark" />
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          {access === 'granted' ? (
            <HennaCamera
              key={camKey}
              ref={camera}
              active={cameraActive}
              torch={torchShining(torch, !!capture?.uri)}
              zoom={zoom}
              keepAwake={settings.keepScreenOn}
              onStatus={setCamStatus}
              onTorchError={() => torchFailed({ setTorch, hint: (m) => showHint(m, TOAST_MS) }, t('trace:s05.torchUnavailable'))}
              onCapabilities={setCaps}
              onViewSize={(s) => view.set(s)}
            />
          ) : null}
          {source && designSize ? (
            <DesignOverlay
              source={source}
              design={designSize}
              view={view}
              transform={transform}
              displayRotation={displayRotation}
              opacity={opacitySV}
              showGrid={look.showGrid}
              lineColor={source.kind === 'svg' || !design.design.keepsPhoto ? lineColorHex(look.lineColor) : '#FFFFFF'}
            />
          ) : null}
        </View>
      </GestureDetector>

      {focus ? <FocusMark x={focus.x} y={focus.y} locked={focus.locked} /> : null}

      {!hidden && !screenLocked ? (
        <>
          <TopBar
            name={name}
            mode={mode}
            modeDimmed={recording}
            top={insets.top}
            onBack={() => router.back()}
            onMode={(m) => guarded('modeSwitch', () => switchMode(m))}
            onMore={() => setMenu(true)}
          />
          <RightColumn
            compact={compact}
            top={colTop}
            hasTorch={!!caps?.hasTorch}
            torch={torch}
            zoomLabel={zoomLabel}
            flip={overlay.flipH}
            grid={look.showGrid}
            lineColor={look.lineColor}
            colorEnabled={!design.design.keepsPhoto}
            pinned={pinned}
            recording={recording}
            onTorch={() => setTorch((v) => !v)}
            onZoom={() => guarded('cameraZoom', () => caps && setZoom(nextZoomPreset(caps.zoomPresets, zoom).zoom))}
            onFlip={() =>
              guarded('flip', () => {
                mark('flip');
                overlay.setTransform({ ...transform.get(), flipH: !transform.get().flipH });
              })
            }
            onGrid={() => {
              mark('grid');
              overlay.setLook({ showGrid: !look.showGrid });
            }}
            onColor={() => setPalette((v) => !v)}
            onPin={() => {
              void haptics.tick();
              setPinned((v) => !v);
            }}
            onLock={() => {
              setPalette(false);
              setScreenLocked(true);
              showHint(t('trace:s05.unlockHint'));
            }}
            onHide={() => {
              setPalette(false);
              setHidden(true);
            }}
          />
          {palette ? (
            <Palette
              value={look.lineColor}
              top={yOf('color') - 4}
              onClose={() => setPalette(false)}
              onPick={(c: LineColor) => {
                mark('color');
                overlay.setLook({ lineColor: c });
                setPalette(false);
              }}
            />
          ) : null}
          <View
            testID="trace-bottom"
            // box-none: its fade and the gaps between rows never swallow a touch meant for a button under it (B4-40)
            pointerEvents="box-none"
            onLayout={(e) => setBottomH(Math.round(e.nativeEvent.layout.height))}
            style={[styles.bottom, { paddingBottom: insets.bottom + 14, experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.55) 38%)' }]}
          >
            <OpacitySlider
              testID="opacity"
              value={opacity}
              onLive={(v) => opacitySV.set(v / 100)}
              onDone={(v) => overlay.setLook({ opacity: v })}
            />
            {stepCount > 1 ? (
              <StepRow
                label={stepLabel}
                showAll={look.showAll}
                canPrev={look.showAll || look.stepIndex > 0}
                canNext={look.showAll || look.stepIndex < stepCount - 1}
                onPrev={() => {
                  mark('step');
                  overlay.setLook(prevStep(look, stepCount));
                }}
                onNext={() => {
                  mark('step');
                  overlay.setLook(nextStep(look, stepCount));
                }}
                onAll={() => {
                  mark('all');
                  overlay.setLook({ showAll: !look.showAll });
                }}
              />
            ) : null}
            <CaptureRow
              phase={phase === 'recording' ? 'recording' : phase === 'paused' || phase === 'pausedBackground' ? 'paused' : 'idle'}
              busy={shooting || !!capture || camStatus !== 'running'}
              lastThumb={<LastThumb />}
              onTimelapse={startTimelapse}
              onPause={() => (phase === 'recording' ? tl.recorder?.pause('user') : tl.recorder?.resume())}
              onStop={() => void stopTimelapse()}
              onShutter={() => void shoot()}
              onLast={() => router.navigate(routes.myHenna())}
            />
          </View>
        </>
      ) : null}

      {hidden && !screenLocked ? (
        <View style={[styles.show, { top: insets.top + 4 }]}>
          <TraceButton testID="trace-show" icon="eye" accessibilityLabel={t('trace:s05.showControls')} onPress={() => setHidden(false)} />
        </View>
      ) : null}

      {recording && !screenLocked ? <RecPill clock={recordingClock(snap)} paused={phase !== 'recording'} top={hidden ? insets.top + 8 : barBottom} slowEvery={slowEvery} /> : null}
      {phase === 'pausedBackground' && !screenLocked ? <PausedBanner top={barBottom + 44} onResume={() => tl.recorder?.resume()} /> : null}

      {!screenLocked && !hidden && !capture && tip === 'safety' ? <SafetyCard top={barBottom + 30} onDismiss={dismissSafety} /> : null}
      {!screenLocked && !hidden && !capture && tip === 'coach' ? (
        <CoachMarks pinY={yOf('pin')} lockY={yOf('lock')} midY={Math.max(barBottom + 40, win.height * 0.3)} onDismiss={dismissCoach} />
      ) : null}

      {screenLocked ? (
        <LockLayer bottom={insets.bottom + 34} onUnlock={() => setScreenLocked(false)} onTouchElsewhere={() => showHint(t('trace:s05.unlockHint'))} />
      ) : null}

      {hint ? <TraceHint text={hint} style={screenLocked ? { bottom: insets.bottom + 110 } : { top: barBottom + (recording ? 44 : 0) }} /> : null}

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fixed.traceInk, opacity: flash }]} />

      {panel ? (
        <CameraStatePanel
          kind={panel}
          onAllow={() => void request().then((ok) => !ok && setRefused(true))}
          onOpenSettings={() => void openSettings()}
          onLightbox={toLightbox}
          onRetry={() => {
            setCamStatus('starting');
            setCamKey((k) => k + 1);
          }}
          onBack={() => router.back()}
        />
      ) : null}

      {making ? <ForcedSystemBars surface={scheme} /> : null}
      {phase === 'making' ? (
        <MakingVideo
          percent={makingPercent(snap.progress)}
          leftMs={makingLeft}
          {...makingEstimate(snap.elapsedMs, settings.timelapseIntervalMs)}
          onCancel={() => setDialog('cancelMaking')}
        />
      ) : null}
      {phase === 'failed' ? <MakingFailed onRetry={() => void tl.recorder?.retry()} onDiscard={() => setDialog('discardFailed')} /> : null}

      <TraceMenu visible={menu} items={menuItems} top={insets.top + 52} onClose={() => setMenu(false)} />

      {capture ? (
        <SaveResultSheet
          key={capture.id}
          photo={capture.uri}
          preview={capture.preview ?? null}
          designRef={ref}
          designName={name}
          mode={mode}
          onShown={() => traceLog(`shutter → S-08 ${Date.now() - shotAt.current}ms`)}
          onClose={closeCapture}
          onSaved={(m) => {
            closeCapture();
            if (m.action) showToast({ message: m.text, action: m.action, tone: 'trace', icon: 'check' });
            else showHint(m.text, TOAST_MS);
          }}
        />
      ) : null}

      <ConfirmDialog
        visible={dialog === 'storage'}
        single
        title={t('trace:s05.storage.title')}
        body={t('trace:s05.storage.body')}
        confirmLabel={t('common:actions.ok')}
        onCancel={() => setDialog(null)}
        onConfirm={() => setDialog(null)}
      />
      <ConfirmDialog
        visible={dialog === 'storageStopped'}
        single
        title={t('trace:s05.storageStopped.title')}
        body={t('trace:s05.storageStopped.body')}
        confirmLabel={t('common:actions.ok')}
        onCancel={() => setDialog(null)}
        onConfirm={() => setDialog(null)}
      />
      <ConfirmDialog
        visible={dialog === 'limit'}
        single
        title={t('trace:s05.limit.title')}
        body={t('trace:s05.limit.body')}
        confirmLabel={t('common:actions.ok')}
        onCancel={() => setDialog(null)}
        onConfirm={() => setDialog(null)}
      />
      <ConfirmDialog
        visible={dialog === 'leave'}
        title={t('trace:s05.leave.title')}
        body={t('trace:s05.leave.body')}
        cancelLabel={t('trace:s05.leave.keep')}
        confirmLabel={t('trace:s05.leave.confirm')}
        destructive
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null);
          leaveAfter.current = true;
          void stopTimelapse();
        }}
      />
      <ConfirmDialog
        visible={dialog === 'cancelMaking'}
        title={t('trace:s09.cancelTitle')}
        body={t('trace:s09.cancelBody')}
        cancelLabel={t('trace:s09.keepMaking')}
        confirmLabel={t('trace:s09.discard')}
        destructive
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null);
          leaveAfter.current = false;
          tl.recorder?.cancel();
          setPinned(false);
        }}
      />
      <ConfirmDialog
        visible={dialog === 'discardFailed'}
        title={t('trace:s09.discardTitle')}
        body={t('trace:s09.cancelBody')}
        cancelLabel={t('common:actions.cancel')}
        confirmLabel={t('trace:s09.discard')}
        destructive
        onCancel={() => setDialog(null)}
        onConfirm={() => {
          setDialog(null);
          leaveAfter.current = false;
          tl.recorder?.discard();
          setPinned(false);
        }}
      />
    </View>
  );
}

function LastThumb() {
  const uri = useLatestThumb();
  if (!uri) return <Icon name="image" size={22} color="#7A3B12" />;
  return <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={uri} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0E0A07' },
  center: { alignItems: 'center', justifyContent: 'center' },
  // zIndex 3: under the right column (4) where they would ever meet (B4-40)
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: BOTTOM_FADE, paddingHorizontal: 12, gap: 8, zIndex: 3 },
  show: { position: 'absolute', right: 12, opacity: 0.75, zIndex: 4 },
});
