import { Canvas, Image as SkiaImage, ImageFormat, type SkImage } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { Directory, File, Paths } from 'expo-file-system';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  useFrameCallback,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { HennaCamera, type CameraCapabilities, type CameraStatus, type HennaCameraHandle, type OverlayBurnIn } from '@/camera/HennaCamera';
import { useCameraAccess } from '@/camera/useCameraAccess';
import { nextZoomPreset } from '@/camera/zoom';
import { loadImage, makeLineArt } from '@/lineart/lineart';
import { DETAIL_DEFAULT, LINEART_MAX_LONG_SIDE, PREVIEW_LONG_SIDE } from '@/lineart/params';
import { DesignOverlay, type DesignSource } from '@/overlay/DesignOverlay';
import { fitTransformW, snapRotationW, type OverlayTransform, type Size } from '@/overlay/math';
import { DEV_PATTERN_ID, devPatternArtSize, devPatternSteps, makeTestPhotos } from '@/lineart/testPhotos';
import { composeSvg } from '@/catalog';
import { LINE_COLORS, LINE_COLOR_ORDER } from '@/domain/overlay';
import { formatRecordingClock } from '@/domain/timelapsePlan';
import { useOverlayGestures } from '@/overlay/useOverlayGestures';
import { HennaTimelapse } from '../../modules/henna-timelapse';
import { canStartTimelapse, cleanupOrphanFrames, useTimelapse } from '@/timelapse/useTimelapse';
import { VIDEO_LONG_EDGE, type TimelapseInterval } from '@/timelapse/recorder';

/**
 * Lane 2D dev bench (`__DEV__` only, raw UI): camera + overlay + gestures, photo, timelapse, line art.
 * Off in release unless built with EXPO_PUBLIC_DEV_BENCH=1. `hennatrace://dev/camera?auto=1` runs a self-test and logs one "[2D] auto …" line per step (logcat ReactNativeJS).
 */

const COLOR_ORDER = LINE_COLOR_ORDER;
/** Earlier steps at 50 % of the chosen opacity (domain visibleLayers). */
const PREV_STEP_OPACITY = 0.5;
const DESIGN = devPatternArtSize();
const STEP_COUNT = devPatternSteps();
const TAG = '[2D]';

function log(...a: unknown[]) {
  console.log(TAG, ...a);
}

/** Release builds made with EXPO_PUBLIC_DEV_BENCH=1 (inlined at build time) keep the bench — fps on the A13. */
const BENCH = __DEV__ || process.env.EXPO_PUBLIC_DEV_BENCH === '1';

export default function DevCameraScreen() {
  if (!BENCH) return <Redirect href="/" />;
  return <Bench />;
}

function Bench() {
  const { auto, overlay: overlayParam, jsbusy, grid: gridParam } = useLocalSearchParams<{
    auto?: string;
    overlay?: string;
    jsbusy?: string;
    grid?: string;
  }>();
  /** `?overlay=0`: camera only (A/B the overlay's cost); `?jsbusy=1`: block the JS thread while animating. */
  const showOverlay = overlayParam !== '0';
  const { access, request, openSettings } = useCameraAccess();
  const camera = useRef<HennaCameraHandle>(null);
  const [status, setStatus] = useState<string>('—');
  const [caps, setCaps] = useState<CameraCapabilities | null>(null);
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [step, setStep] = useState<number | 'all'>(1);
  const [colorIdx, setColorIdx] = useState(0);
  const [opacity, setOpacity] = useState(0.55);
  const [grid, setGrid] = useState(false);
  const [lockedUi, setLockedUi] = useState(false);
  const [burnPhoto, setBurnPhoto] = useState(false);
  const [burnFrames, setBurnFrames] = useState(false);
  const [interval, setIntervalS] = useState<TimelapseInterval>(1000);
  const [note, setNote] = useState('');
  const [fps, setFps] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [lineArt, setLineArt] = useState<SkImage | null>(null);
  const [designFromLineArt, setDesignFromLineArt] = useState(false);
  const [camKey, setCamKey] = useState(0);

  const lineColor = LINE_COLORS[COLOR_ORDER[colorIdx]!];
  const design = useMemo<Size>(
    () => (designFromLineArt && lineArt ? { width: lineArt.width(), height: lineArt.height() } : DESIGN),
    [designFromLineArt, lineArt],
  );
  const source = useMemo<DesignSource>(
    () =>
      designFromLineArt && lineArt
        ? { kind: 'image', image: lineArt, tint: lineColor }
        : { kind: 'svg', svg: composeSvg(DEV_PATTERN_ID, step === 'all' ? STEP_COUNT : step, { color: lineColor, prevOpacity: step === 'all' ? 1 : PREV_STEP_OPACITY }) },
    [designFromLineArt, lineArt, step, lineColor],
  );

  const view = useSharedValue<Size>({ width: 360, height: 640 });
    const transform = useSharedValue<OverlayTransform>(fitTransformW({ width: 360, height: 640 }, false));
  const locked = useSharedValue(false);
  const wobble = useSharedValue(0);
  const animSV = useSharedValue(false);

  useEffect(() => {
    transform.set(fitTransformW(view.get(), transform.get().flipH));
  }, [design, transform, view]);

  const onViewSize = useCallback(
    (s: Size) => {
      view.set(s);
      transform.set(fitTransformW(s, transform.get().flipH));
    },
    [view, transform],
  );

  const { gesture, displayRotation } = useOverlayGestures({
    transform,
    view,
    locked,
    onTap: (x, y) => {
      void camera.current?.focusAt(x, y).then((ok) => setNote(`focus ${Math.round(x)},${Math.round(y)} ${ok ? 'ok' : 'unsupported'}`));
    },
    onLongPress: (x, y) => {
      void camera.current?.lockAeAf(x, y).then((ok) => setNote(ok ? 'AE/AF LOCK' : 'AE/AF lock unsupported (ignored)'));
    },
    onSnap: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
    onReset: () => setNote('reset'),
  });

  // UI-thread frame rate (what the overlay animates on). Logged every 2 s while animating.
  const frames = useSharedValue(0);
  const since = useSharedValue(0);
  const [, setTick] = useState(0);
  useFrameCallback((f) => {
    'worklet';
    if (since.get() === 0) since.set(f.timestamp);
    frames.set(frames.get() + 1);
  });
  useEffect(() => {
    const id = setInterval(() => {
      const now = performance.now();
      const n = frames.get();
      const t0 = since.get();
      if (t0 > 0 && n > 0) {
        const f = (n * 1000) / Math.max(1, now - t0);
        setFps(f);
        if (animating) log(`fps ui=${f.toFixed(1)}`);
      }
      frames.set(0);
      since.set(0);
      setTick((x) => x + 1);
    }, 2000);
    return () => clearInterval(id);
  }, [animating, frames, since]);

  // Stress: continuous pinch+twist-like motion on the UI thread (measures overlay fps over the camera).
  useEffect(() => {
    animSV.set(animating);
    if (!animating) {
      cancelAnimation(wobble);
      return;
    }
    wobble.set(0);
    wobble.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [animating, wobble, animSV]);
  useFrameCallback(() => {
    'worklet';
    if (!animSV.get()) return;
    const w = wobble.get();
    const v = view.get();
    const fit = fitTransformW(v, false);
    transform.set({ ...fit, scale: 0.8 + 0.6 * w, rotation: -30 + 60 * w, x: fit.x + 40 * (w - 0.5) });
  });

  const burnIn = useCallback(
    (): OverlayBurnIn => ({
      source,
      design,
      transform: transform.get(),
      rotation: snapRotationW(transform.get().rotation).rotation,
      opacity,
    }),
    [source, design, transform, opacity],
  );

  const frameMs = useRef<number[]>([]);
  const frameParts = useRef<{ method: string; grab: number; encode: number }[]>([]);
  const tl = useTimelapse(
    {
      captureFrame: async (path) => {
        const c = camera.current;
        if (!c) throw new Error('no camera');
        const t0 = performance.now();
        const r = await c.takeFrame({ path, longSide: VIDEO_LONG_EDGE, overlay: burnFrames ? burnIn() : undefined });
        frameMs.current.push(performance.now() - t0);
        frameParts.current.push({ method: r.timing.method, grab: r.timing.grabMs ?? -1, encode: r.timing.encodeMs ?? -1 });
      },
    },
    interval,
  );

  useEffect(() => {
    log('orphan frame folders cleaned:', cleanupOrphanFrames());
  }, []);

  const takePhoto = useCallback(async () => {
    const t0 = Date.now();
    try {
      const r = await camera.current!.takePhoto({ overlay: burnPhoto ? burnIn() : undefined });
      const kb = Math.round((new File(r.uri).size ?? 0) / 1024);
      const msg = `photo ${r.width}x${r.height} ${kb}KB ${Date.now() - t0}ms burn=${burnPhoto} ${r.path}`;
      log(msg);
      setNote(msg);
      return r;
    } catch (e) {
      log('photo failed', String(e));
      setNote(`photo failed ${String(e)}`);
      return null;
    }
  }, [burnPhoto, burnIn]);

  const runLineArt = useCallback(async () => {
    const results: string[] = [];
    const photos = makeTestPhotos();
    let last: SkImage | null = null;
    for (const uri of photos) {
      const src = await loadImage(uri);
      for (const invert of [false, true]) {
        const t0 = performance.now();
        const preview = makeLineArt(src, { detail: DETAIL_DEFAULT, invert, maxLongSide: PREVIEW_LONG_SIDE });
        const tPrev = performance.now() - t0;
        const t1 = performance.now();
        const full = makeLineArt(src, { detail: DETAIL_DEFAULT, invert, maxLongSide: LINEART_MAX_LONG_SIDE });
        const png = full.encodeToBytes(ImageFormat.PNG, 100);
        const tFull = performance.now() - t1;
        const name = uri.split('/').pop();
        // Save the PNG next to the photo for visual checks (adb pull).
        const f = new File(uri.replace(/\.jpg$/, invert ? '-inv.png' : '-lines.png'));
        if (f.exists) f.delete();
        f.create();
        f.writeSync(png);
        results.push(`${name} inv=${invert} preview=${preview.width()}x${preview.height()} ${tPrev.toFixed(0)}ms full=${full.width()}x${full.height()} ${tFull.toFixed(0)}ms+png ${Math.round(png.length / 1024)}KB`);
        if (!invert) last = preview;
      }
      // Detail sweep timing on the preview size
      const sweep: string[] = [];
      for (const d of [1, 5, 10]) {
        const t = performance.now();
        makeLineArt(src, { detail: d, maxLongSide: PREVIEW_LONG_SIDE });
        sweep.push(`d${d}=${(performance.now() - t).toFixed(0)}ms`);
      }
      results.push(`  sweep ${sweep.join(' ')}`);
    }
    for (const r of results) log('lineart', r);
    setLineArt(last);
    setNote(results.join('\n'));
    return results;
  }, []);

  const frameStats = useCallback(() => {
    const a = [...frameMs.current].sort((x, y) => x - y);
    const parts = frameParts.current;
    frameMs.current = [];
    frameParts.current = [];
    if (!a.length) return 'frames n=0';
    const avg = a.reduce((x, y) => x + y, 0) / a.length;
    const mean = (k: 'grab' | 'encode') => (parts.length ? Math.round(parts.reduce((x, p) => x + p[k], 0) / parts.length) : -1);
    const methods = [...new Set(parts.map((p) => p.method))].join('+');
    return `frame capture n=${a.length} avg=${avg.toFixed(0)}ms p90=${a[Math.floor(a.length * 0.9)]!.toFixed(0)}ms max=${a.at(-1)!.toFixed(0)}ms method=${methods} grab=${mean('grab')}ms jpeg=${mean('encode')}ms`;
  }, []);

  // Plays the finished MP4 (proves the file opens in the platform decoder).
  const videoUri = tl.snapshot.result ? `file://${tl.snapshot.result.path}` : null;
  const player = useVideoPlayer(videoUri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  useEffect(() => {
    if (!videoUri) return;
    const sub = player.addListener('statusChange', (e) => {
      log('video', e.status, `duration=${player.duration.toFixed(2)}s`, e.error ? String(e.error.message) : '');
    });
    return () => sub.remove();
  }, [player, videoUri]);

  /**
   * `?auto=2`: encode time of a 10-minute timelapse at 1 s = 600 frames, without recording 10 minutes on a shared
   * phone: 20 real preview frames (0.5 s apart), each copied 30×, then the native encoder on all 600.
   */
  const encode10Minutes = useCallback(async () => {
    await new Promise((r) => setTimeout(r, 2000));
    const native = HennaTimelapse;
    const c = camera.current;
    if (!native || !c) return log('auto2 unavailable');
    const dir = new Directory(Paths.cache, 'tl600');
    if (dir.exists) dir.delete();
    dir.create({ intermediates: true });
    const real: string[] = [];
    for (let i = 0; i < 20; i++) {
      const f = new File(dir, `real-${i}.jpg`);
      const t0 = performance.now();
      const r = await c.takeFrame({ path: f.uri, longSide: VIDEO_LONG_EDGE });
      frameMs.current.push(performance.now() - t0);
      frameParts.current.push({ method: r.timing.method, grab: r.timing.grabMs ?? -1, encode: r.timing.encodeMs ?? -1 });
      real.push(f.uri);
      await new Promise((r) => setTimeout(r, 500));
    }
    log('auto2 capture', frameStats());
    const paths: string[] = [];
    for (let i = 0; i < 600; i++) {
      const dst = new File(dir, `f-${String(i).padStart(6, '0')}.jpg`);
      new File(real[Math.floor(i / 30)]!).copySync(dst);
      paths.push(dst.uri);
    }
    const marks = new Set<number>();
    const sub = native.addListener('onProgress', (e) => {
      const q = Math.floor(e.progress * 4);
      if (!marks.has(q)) {
        marks.add(q);
        log(`auto2 progress ${Math.round(e.progress * 100)}% at ${Math.round(performance.now() - t1)}ms`);
      }
    });
    const out = new File(Paths.cache, 'tl600.mp4');
    const t1 = performance.now();
    try {
      const r = await native.encode(paths, out.uri, 30, VIDEO_LONG_EDGE);
      log('auto2 encode 600 frames', `${Math.round(performance.now() - t1)}ms`, JSON.stringify(r), `${Math.round((out.size ?? 0) / 1024)}KB`);
    } catch (e) {
      log('auto2 encode failed', String(e));
    } finally {
      sub.remove();
      dir.delete();
    }
    log('auto done');
  }, [frameStats]);

  // Self-test for the emulator / A13 (no touches needed).
  const autoRan = useRef(false);
  useEffect(() => {
    if (auto === 'anim' && !autoRan.current && access === 'granted' && status === 'running') {
      autoRan.current = true;
      // fps run: 12 s of continuous pinch/twist-like motion on the UI thread, optionally with the JS thread blocked.
      void (async () => {
        if (gridParam === '1') setGrid(true);
        await new Promise((r) => setTimeout(r, 2500));
        log(`anim start overlay=${showOverlay ? 1 : 0} jsbusy=${jsbusy === '1' ? 1 : 0}`);
        setAnimating(true);
        let busy: ReturnType<typeof setInterval> | null = null;
        if (jsbusy === '1') {
          busy = setInterval(() => {
            const end = Date.now() + 400;
            while (Date.now() < end) {
              // spin: JS thread busy 400 ms of every 500 ms
            }
          }, 500);
        }
        await new Promise((r) => setTimeout(r, 12_500));
        if (busy) clearInterval(busy);
        setAnimating(false);
        log('anim done');
      })();
      return;
    }
    if ((auto !== '1' && auto !== '2') || autoRan.current || access !== 'granted' || status !== 'running' || !tl.recorder) return;
    autoRan.current = true;
    if (auto === '2') {
      void encode10Minutes();
      return;
    }
    void (async () => {
      await new Promise((r) => setTimeout(r, 1500));
      log('auto start caps', JSON.stringify(caps));
      const p1 = await takePhoto();
      log('auto photo plain', p1 ? `${p1.width}x${p1.height}` : 'FAIL');
      setBurnPhoto(true);
      const p2 = await camera.current!.takePhoto({ overlay: burnIn() });
      log('auto photo burn', `${p2.width}x${p2.height} ${p2.path}`);
      // Timelapse: 6 s at 0.5 s → 12 frames
      tl.recorder!.setInterval(500);
      tl.recorder!.start();
      await new Promise((r) => setTimeout(r, 6000));
      const t0 = Date.now();
      const s = await tl.recorder!.stop();
      log('auto timelapse', s.state, JSON.stringify(s.result ?? s.error), `encode=${Date.now() - t0}ms`, frameStats());
      await new Promise((r) => setTimeout(r, 3000));
      setAnimating(true);
      await new Promise((r) => setTimeout(r, 6500));
      setAnimating(false);
      await runLineArt();
      log('auto done');
    })();
  }, [auto, access, status, tl.recorder, caps, takePhoto, burnIn, runLineArt, frameStats, encode10Minutes, gridParam, jsbusy, showOverlay]);

  const toggleLock = () => {
    const v = !lockedUi;
    setLockedUi(v);
    locked.set(v);
  };

  if (access !== 'granted') {
    return (
      <View style={styles.center}>
        <Text style={styles.txt}>Camera access: {access}</Text>
        {access === 'not-determined' ? <Btn label="Allow camera" onPress={() => void request()} /> : null}
        {access === 'denied' || access === 'restricted' ? (
          <>
            <Btn label="Ask again" onPress={() => void request()} />
            <Btn label="Open settings" onPress={() => void openSettings()} />
          </>
        ) : null}
      </View>
    );
  }

  const snap = tl.snapshot;
  const rec = snap.state === 'recording' || snap.state === 'paused';

  return (
    <View style={styles.root}>
      <GestureDetector gesture={gesture}>
        <View style={styles.stage} collapsable={false}>
          <HennaCamera
            key={camKey}
            ref={camera}
            active
            torch={torch}
            zoom={zoom}
            onStatus={(s: CameraStatus, d?: string) => {
              setStatus(s);
              if (s === 'running' || d) log('camera', s, d ?? '');
            }}
            onCapabilities={setCaps}
            onViewSize={onViewSize}
          />
          {showOverlay ? (
          <DesignOverlay
            source={source}
            design={design}
            view={view}
            transform={transform}
            displayRotation={displayRotation}
            opacity={opacity}
            showGrid={grid}
            lineColor={lineColor}
          />
          ) : null}
        </View>
      </GestureDetector>

      {status === 'unavailable' ? (
        <View style={styles.center} pointerEvents="none">
          <Text style={styles.txt}>No camera on this device (Camera is off)</Text>
        </View>
      ) : null}
      <View style={styles.hud} pointerEvents="none">
        <Text style={styles.hudTxt}>
          {status} · {fps.toFixed(0)} fps · zoom {zoom}× · {rec ? `● ${formatRecordingClock(snap.elapsedMs)} ${snap.frames}f` : snap.state}
          {rec && snap.intervalMs !== snap.requestedIntervalMs ? ` · every ${snap.intervalMs / 1000}s on this phone` : ''}
          {snap.state === 'finishing' ? ` ${Math.round(snap.progress * 100)}% ~${Math.ceil((snap.etaMs ?? 0) / 1000)}s left` : ''}
          {snap.pauseReason === 'background' ? ' · Recording paused' : ''}
        </Text>
        {note ? <Text style={styles.hudTxt}>{note}</Text> : null}
      </View>

      {videoUri ? <VideoView player={player} style={styles.video} nativeControls={false} /> : null}
      {lineArt ? (
        <Canvas style={styles.thumb} pointerEvents="none">
          <SkiaImage image={lineArt} x={0} y={0} width={90} height={120} fit="contain" />
        </Canvas>
      ) : null}

      <ScrollView style={styles.panel} contentContainerStyle={styles.panelRow} horizontal>
        {caps?.hasTorch ? <Btn label={torch ? 'Torch on' : 'Torch'} onPress={() => setTorch(!torch)} /> : null}
        {caps ? <Btn label={`Zoom ${caps.zoomPresets.map((p) => p.label).join('/')}`} onPress={() => setZoom(nextZoomPreset(caps.zoomPresets, zoom).zoom)} /> : null}
        <Btn label="Flip" onPress={() => transform.set({ ...transform.get(), flipH: !transform.get().flipH })} />
        <Btn label={grid ? 'Grid on' : 'Grid'} onPress={() => setGrid(!grid)} />
        <Btn label={`Color ${COLOR_ORDER[colorIdx]}`} onPress={() => setColorIdx((colorIdx + 1) % COLOR_ORDER.length)} />
        <Btn label={`Step ${step}`} onPress={() => setStep(step === 'all' ? 1 : step >= STEP_COUNT ? 'all' : step + 1)} />
        <Btn label={`Op ${Math.round(opacity * 100)}`} onPress={() => setOpacity(opacity >= 1 ? 0.1 : Math.min(1, opacity + 0.15))} />
        <Btn label={lockedUi ? 'Pinned' : 'Pin'} onPress={toggleLock} />
        <Btn label="Unlock AE/AF" onPress={() => void camera.current?.unlockAeAf().then(() => setNote('AE/AF unlocked'))} />
        <Btn label={burnPhoto ? 'Photo+design' : 'Photo plain'} onPress={() => setBurnPhoto(!burnPhoto)} />
        <Btn label="Shoot" onPress={() => void takePhoto()} />
        <Btn label={`Every ${interval / 1000}s`} onPress={() => setIntervalS(interval === 500 ? 1000 : interval === 1000 ? 2000 : 500)} />
        <Btn label={burnFrames ? 'TL+design' : 'TL plain'} onPress={() => setBurnFrames(!burnFrames)} />
        {snap.state === 'idle' || snap.state === 'done' ? (
          <Btn
            label="● Rec"
            onPress={() => {
              if (!canStartTimelapse()) return setNote('Not enough storage');
              locked.set(true);
              setLockedUi(true);
              tl.recorder?.start();
            }}
          />
        ) : null}
        {snap.state === 'recording' ? <Btn label="‖ Pause" onPress={() => tl.recorder?.pause()} /> : null}
        {snap.state === 'paused' ? <Btn label="Resume" onPress={() => tl.recorder?.resume()} /> : null}
        {rec ? (
          <Btn
            label="■ Stop"
            onPress={() => {
              const t0 = Date.now();
              void tl.recorder?.stop().then((s) => {
                const m = `timelapse ${s.state} ${JSON.stringify(s.result ?? s.error)} encode=${Date.now() - t0}ms ${frameStats()}`;
                log(m);
                setNote(m);
              });
            }}
          />
        ) : null}
        {snap.state === 'finishing' ? <Btn label="Cancel" onPress={() => tl.recorder?.cancel()} /> : null}
        {snap.state === 'failed' ? <Btn label="Try again" onPress={() => void tl.recorder?.retry()} /> : null}
        {snap.state === 'done' ? <Btn label="Discard TL" onPress={() => tl.recorder?.discard()} /> : null}
        <Btn label={animating ? 'Stop anim' : 'Anim fps'} onPress={() => setAnimating(!animating)} />
        <Btn label="Line art" onPress={() => void runLineArt()} />
        {lineArt ? <Btn label={designFromLineArt ? 'Design: mock' : 'Design: lines'} onPress={() => setDesignFromLineArt(!designFromLineArt)} /> : null}
        <Btn label="Remount cam" onPress={() => setCamKey(camKey + 1)} />
      </ScrollView>
    </View>
  );
}

function Btn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.btn} accessibilityRole="button">
      <Text style={styles.btnTxt}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  stage: { flex: 1 },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#111' },
  txt: { color: '#fff' },
  hud: { position: 'absolute', top: 40, left: 8, right: 8 },
  hudTxt: { color: '#ff0', fontSize: 12, backgroundColor: 'rgba(0,0,0,0.5)' },
  thumb: { position: 'absolute', right: 8, top: 120, width: 90, height: 120, backgroundColor: 'rgba(255,255,255,0.6)' },
  video: { position: 'absolute', left: 8, top: 120, width: 90, height: 160, backgroundColor: '#222' },
  panel: { position: 'absolute', bottom: 24, left: 0, right: 0, maxHeight: 56 },
  panelRow: { gap: 6, paddingHorizontal: 8 },
  btn: { backgroundColor: 'rgba(255,255,255,0.85)', paddingHorizontal: 10, paddingVertical: 12, borderRadius: 8 },
  btnTxt: { color: '#000', fontSize: 13 },
});
