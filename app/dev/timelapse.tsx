import { ImageFormat, Skia } from '@shopify/react-native-skia';
import { Directory, File, Paths } from 'expo-file-system';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { loadImage, loadImageForLineArt, makeLineArt } from '@/lineart/lineart';
import { DETAIL_DEFAULT, LINEART_MAX_LONG_SIDE, PREVIEW_LONG_SIDE } from '@/lineart/params';
import { devPatternArtSize, devPatternSvg, makeTestPhotos } from '@/lineart/testPhotos';
import { renderOverlayRGBA } from '@/overlay/renderOverlay';
import { fitTransformW } from '@/overlay/math';
import { frameFileName, TIMELAPSE_FPS, VIDEO_LONG_EDGE } from '@/timelapse/recorder';
import { cleanupOrphanFrames } from '@/timelapse/useTimelapse';

import { HennaTimelapse } from '../../modules/henna-timelapse';

/**
 * Lane 2D self-test without a camera (iOS Simulator / CI, emulator): draws JPEG frames with Skia, encodes them with
 * the native henna-timelapse module (session API + stateless encode + cancel), runs line art and the overlay
 * burn-in renderer, plays the MP4. Writes everything to cache/2d-selftest.json (CI reads the app container) and logs
 * "[2D] selftest …". `hennatrace://dev/timelapse?auto=1`. Release builds only with EXPO_PUBLIC_DEV_BENCH=1.
 * Stress modes (lane 2D perf, report in cache/2d-<mode>.json):
 *   ?auto=long&n=3600 — n frames on disk (real recorder folders) → session encode, progress every 10 %;
 *   ?auto=big          — line art from cache/big12.jpg / big48.jpg (pushed by adb) through prepareImage;
 *   ?auto=cleanup      — cleanupOrphanFrames() after the app was killed mid-recording / mid-encode.
 */
const BENCH = __DEV__ || process.env.EXPO_PUBLIC_DEV_BENCH === '1';
const FRAMES = 90;

type Report = Record<string, unknown>;

function log(...a: unknown[]) {
  console.log('[2D] selftest', ...a);
}

/** Portrait 720×1280 frame i: rotating henna design over a moving gradient + a frame counter bar. */
function drawFrames(dir: Directory, n: number): string[] {
  const w = 720;
  const h = 1280;
  const art = devPatternArtSize();
  const svg = Skia.SVG.MakeFromString(devPatternSvg('#7A3B12'));
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const surf = Skia.Surface.Make(w, h);
    if (!surf) throw new Error('no raster surface');
    const c = surf.getCanvas();
    const bg = Skia.Paint();
    const t = i / n;
    bg.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: 0, y: 0 },
        { x: w, y: h },
        [Skia.Color(`rgb(${224 - 40 * t},${172 - 30 * t},133)`), Skia.Color('#B98059')],
        null,
        0,
      ),
    );
    c.drawRect(Skia.XYWHRect(0, 0, w, h), bg);
    if (svg) {
      c.save();
      c.translate(w / 2, h / 2);
      c.rotate(360 * t, 0, 0);
      const k = (w * 0.7) / art.width;
      c.scale(k, k);
      c.translate(-art.width / 2, -art.height / 2);
      c.drawSvg(svg, art.width, art.height);
      c.restore();
    }
    const bar = Skia.Paint();
    bar.setColor(Skia.Color('#1A1A1A'));
    c.drawRect(Skia.XYWHRect(0, h - 40, (w * (i + 1)) / n, 40), bar);
    surf.flush();
    const f = new File(dir, `f-${String(i).padStart(6, '0')}.jpg`);
    f.create({ overwrite: true });
    f.writeSync(surf.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 85));
    out.push(f.uri);
  }
  return out;
}

async function run(report: Report): Promise<void> {
  const native = HennaTimelapse;
  report.platform = `${Platform.OS} ${String(Platform.Version)}`;
  report.native = native != null;
  if (!native) throw new Error('HennaTimelapse native module missing');

  const dir = new Directory(Paths.cache, 'selftest-frames');
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  let t = performance.now();
  const frames = drawFrames(dir, FRAMES);
  report.drawFramesMs = Math.round(performance.now() - t);

  // 1) Session API (what the recorder uses): start → addFrame × n → finish.
  const progress: number[] = [];
  const sub = native.addListener('onProgress', (e) => {
    const q = Math.round(e.progress * 4) / 4;
    if (!progress.includes(q)) progress.push(q);
  });
  native.start(dir.uri);
  for (const f of frames) native.addFrame(f);
  const out1 = new File(Paths.cache, 'selftest-session.mp4');
  t = performance.now();
  const r1 = await native.finish(out1.uri, TIMELAPSE_FPS, VIDEO_LONG_EDGE);
  report.session = { ...r1, ms: Math.round(performance.now() - t), bytes: out1.size, progress };
  sub.remove();
  native.reset();

  // 2) Stateless encode ("Try again" after a restart) with one unreadable file in the middle → skipped = 1.
  const bad = new File(dir, 'broken.jpg');
  bad.create({ overwrite: true });
  bad.writeSync('not a jpeg');
  const withBad = [...frames.slice(0, 30), bad.uri, ...frames.slice(30, 60)];
  const out2 = new File(Paths.cache, 'selftest-encode.mp4');
  t = performance.now();
  const r2 = await native.encode(withBad, out2.uri, TIMELAPSE_FPS, VIDEO_LONG_EDGE);
  report.encode = { ...r2, ms: Math.round(performance.now() - t) };

  // 3) Cancel mid-encode → ERR_CANCELLED, no partial file.
  const big = Array.from({ length: 600 }, (_, i) => frames[i % frames.length]!);
  const out3 = new File(Paths.cache, 'selftest-cancel.mp4');
  if (out3.exists) out3.delete();
  const p3 = native.encode(big, out3.uri, TIMELAPSE_FPS, VIDEO_LONG_EDGE);
  setTimeout(() => native.cancel(), 300);
  try {
    await p3;
    report.cancel = 'not cancelled (finished first)';
  } catch (e) {
    report.cancel = { error: String(e), fileLeft: out3.exists };
  }

  // 3b) prepareImage: a drawn 4000×3000 JPEG decoded reduced to ≤ 2048 (12 MP import path, no full-size bitmap).
  {
    const surf = Skia.Surface.Make(4000, 3000);
    if (!surf) throw new Error('no raster surface');
    const c = surf.getCanvas();
    c.clear(Skia.Color('#E0AC85'));
    const p = Skia.Paint();
    p.setColor(Skia.Color('#5A280F'));
    p.setStyle(1);
    p.setStrokeWidth(12);
    c.drawCircle(2000, 1500, 900, p);
    surf.flush();
    const big = new File(Paths.cache, 'selftest-12mp.jpg');
    big.create({ overwrite: true });
    big.writeSync(surf.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 90));
    const a = performance.now();
    const src = await loadImageForLineArt(big.uri);
    report.prepareImage = {
      source: `${src.sourceWidth}x${src.sourceHeight}`,
      decoded: `${src.image.width()}x${src.image.height()}`,
      ms: Math.round(performance.now() - a),
    };
    big.delete();
  }

  // 4) Line art on drawn photos (preview + full size, both polarities).
  const la: string[] = [];
  for (const uri of makeTestPhotos()) {
    const img = await loadImage(uri);
    for (const invert of [false, true]) {
      const a = performance.now();
      const prev = makeLineArt(img, { detail: DETAIL_DEFAULT, invert, maxLongSide: PREVIEW_LONG_SIDE });
      const b = performance.now();
      const full = makeLineArt(img, { detail: DETAIL_DEFAULT, invert, maxLongSide: LINEART_MAX_LONG_SIDE });
      const png = full.encodeToBytes(ImageFormat.PNG, 100);
      const c = performance.now();
      const name = uri.split('/').pop()!;
      const f = new File(uri.replace(/\.jpg$/, invert ? '-inv.png' : '-lines.png'));
      f.create({ overwrite: true });
      f.writeSync(png);
      la.push(`${name} inv=${invert} preview ${prev.width()}x${prev.height()} ${Math.round(b - a)}ms full ${full.width()}x${full.height()} ${Math.round(c - b)}ms`);
    }
  }
  report.lineart = la;

  // 5) Overlay burn-in renderer (offscreen Skia → RGBA) at photo size.
  t = performance.now();
  const view = { width: 390, height: 844 };
  const rgba = renderOverlayRGBA({
    source: { kind: 'svg', svg: devPatternSvg('#FFFFFF') },
    design: devPatternArtSize(),
    view,
    transform: fitTransformW(view, false),
    rotation: 0,
    opacity: 0.55,
    out: { width: 1920, height: 2560 },
    viewToOut: [1920 / 390, 0, 0, 1920 / 390, 0, 0],
  });
  report.burnIn = rgba ? { w: rgba.width, h: rgba.height, bytes: rgba.buffer.byteLength, ms: Math.round(performance.now() - t) } : 'null';

  dir.delete();
}

/** Long recording on disk: 90 drawn frames copied to n files in cache/timelapse-frames/s-long, encoded like the recorder does. */
async function runLong(report: Report, n: number): Promise<void> {
  const native = HennaTimelapse;
  if (!native) throw new Error('HennaTimelapse native module missing');
  const root = new Directory(Paths.cache, 'timelapse-frames');
  const dir = new Directory(root, 's-long');
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  const srcDir = new Directory(Paths.cache, 'selftest-frames-src');
  if (!srcDir.exists) srcDir.create({ intermediates: true });
  const src = drawFrames(srcDir, 90);
  let t = performance.now();
  native.start(dir.uri);
  for (let i = 0; i < n; i++) {
    const f = new File(dir, frameFileName(i));
    new File(src[i % src.length]!).copySync(f);
    native.addFrame(f.uri);
  }
  report.frames = n;
  report.writeFramesMs = Math.round(performance.now() - t);
  const marks: string[] = [];
  const t0 = performance.now();
  const sub = native.addListener('onProgress', (e) => {
    const pct = Math.round(e.progress * 100);
    if (pct % 10 === 0 && !marks.some((m) => m.startsWith(`${pct}%`))) {
      marks.push(`${pct}% ${Math.round(performance.now() - t0)}ms`);
      log('long progress', pct, Math.round(performance.now() - t0));
    }
  });
  const outDir = new Directory(Paths.cache, 'timelapse-out');
  if (!outDir.exists) outDir.create({ intermediates: true });
  const out = new File(outDir, 'long.mp4');
  t = performance.now();
  try {
    const r = await native.finish(out.uri, TIMELAPSE_FPS, VIDEO_LONG_EDGE);
    report.encode = { ...r, ms: Math.round(performance.now() - t), bytes: out.size };
  } finally {
    sub.remove();
    report.progress = marks;
    native.reset();
    dir.delete();
    report.framesLeft = dir.exists;
  }
}

/** Line art from big photos pushed by adb (12 MP / 48 MP): decode reduced, preview ≤ 300 ms. */
async function runBig(report: Report): Promise<void> {
  const out: Record<string, unknown> = {};
  for (const name of ['big12.jpg', 'big48.jpg']) {
    // Debug builds: adb run-as into cache/. Release builds (no run-as): adb push into the app's external files dir.
    const candidates = [new File(Paths.cache, name).uri];
    if (Platform.OS === 'android') candidates.push(`file:///sdcard/Android/data/com.mandaglobalvn.hennatrace/files/${name}`);
    let uri: string | null = null;
    for (const c of candidates) {
      try {
        if (new File(c).exists) uri = c;
      } catch {
        // outside the app sandbox for expo-file-system: let the native decoder try
        if (!uri) uri = c;
      }
      if (uri === c) break;
    }
    // expo-file-system can't see adb-pushed files in the external dir: let the native decoder try the last path.
    uri ??= candidates[candidates.length - 1]!;
    const a = performance.now();
    let src: Awaited<ReturnType<typeof loadImageForLineArt>>;
    try {
      src = await loadImageForLineArt(uri);
    } catch (err) {
      out[name] = `missing (${String(err).slice(0, 80)})`;
      continue;
    }
    const b = performance.now();
    const prev = makeLineArt(src.image, { detail: DETAIL_DEFAULT, maxLongSide: PREVIEW_LONG_SIDE });
    const c = performance.now();
    const times: number[] = [];
    for (const d of [3, 5, 8, 10]) {
      const t = performance.now();
      makeLineArt(src.image, { detail: d, maxLongSide: PREVIEW_LONG_SIDE });
      times.push(Math.round(performance.now() - t));
    }
    const e = performance.now();
    const full = makeLineArt(src.image, { detail: DETAIL_DEFAULT, maxLongSide: LINEART_MAX_LONG_SIDE });
    const png = full.encodeToBytes(ImageFormat.PNG, 100);
    out[name] = {
      source: `${src.sourceWidth}x${src.sourceHeight}`,
      decoded: `${src.image.width()}x${src.image.height()}`,
      prepareMs: Math.round(b - a),
      firstPreviewMs: Math.round(c - b),
      previewMs: times,
      preview: `${prev.width()}x${prev.height()}`,
      fullMs: Math.round(performance.now() - e),
      pngKB: Math.round(png.length / 1024),
    };
  }
  report.big = out;
}

const MODES: Record<string, (r: Report, n: number) => Promise<void>> = {
  '1': (r) => run(r),
  long: (r, n) => runLong(r, n),
  big: (r) => runBig(r),
  cleanup: async (r) => {
    r.cleaned = cleanupOrphanFrames();
  },
};

export default function DevTimelapseScreen() {
  if (!BENCH) return <Redirect href="/" />;
  return <SelfTest />;
}

function SelfTest() {
  const { auto, n } = useLocalSearchParams<{ auto?: string; n?: string }>();
  const [report, setReport] = useState<Report>({});
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'failed'>('idle');
  const started = useRef(false);
  const videoUri = state === 'done' && auto === '1' ? new File(Paths.cache, 'selftest-session.mp4').uri : null;
  const player = useVideoPlayer(videoUri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  useEffect(() => {
    if (!videoUri) return;
    const sub = player.addListener('statusChange', (e) => {
      log('video', e.status, player.duration.toFixed(2));
      setReport((r) => {
        const next = { ...r, video: { status: e.status, durationS: Number(player.duration.toFixed(3)), error: e.error?.message ?? null } };
        writeReport(next);
        return next;
      });
    });
    return () => sub.remove();
  }, [player, videoUri]);

  useEffect(() => {
    const mode = auto ? MODES[auto] : undefined;
    if (!mode || started.current) return;
    started.current = true;
    setState('running');
    const r: Report = { mode: auto, startedAt: new Date().toISOString() };
    const file = auto === '1' ? '2d-selftest.json' : `2d-${auto}.json`;
    void mode(r, Math.max(1, Number(n) || 3600))
      .then(() => {
        r.result = 'ok';
        setState('done');
      })
      .catch((e: unknown) => {
        r.result = `failed: ${String(e)}`;
        setState('failed');
      })
      .finally(() => {
        writeReport(r, file);
        setReport({ ...r });
        log(JSON.stringify(r));
      });
  }, [auto, n]);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h}>2D self-test: {state}</Text>
      <Text selectable style={styles.mono}>
        {JSON.stringify(report, null, 1)}
      </Text>
      {videoUri ? (
        <View style={styles.videoBox}>
          <VideoView player={player} style={styles.video} nativeControls={false} />
        </View>
      ) : null}
    </ScrollView>
  );
}

function writeReport(r: Report, name = '2d-selftest.json') {
  try {
    const f = new File(Paths.cache, name);
    f.create({ overwrite: true });
    f.writeSync(JSON.stringify(r, null, 1));
  } catch {
    // report stays on screen
  }
}

const styles = StyleSheet.create({
  pad: { padding: 12, paddingBottom: 48, backgroundColor: '#fff' },
  h: { fontSize: 16, fontWeight: '600', marginBottom: 8 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 10 },
  videoBox: { marginTop: 12, width: 144, height: 256, backgroundColor: '#000' },
  video: { width: 144, height: 256 },
});
