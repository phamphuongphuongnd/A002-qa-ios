import { ImageFormat } from '@shopify/react-native-skia';
import { Directory, File, Paths } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { AppState, PixelRatio, Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Images, type Image } from 'react-native-nitro-image';
import {
  Camera,
  CommonResolutions,
  useCameraDevice,
  usePhotoOutput,
  type CameraRef,
  type InterruptionReason,
} from 'react-native-vision-camera';

import { viewToCoverImage, type Affine, type Size } from '@/overlay/math';
import { renderOverlayImage, renderOverlayRGBA, type OverlayRenderInput } from '@/overlay/renderOverlay';

import { HennaTimelapse } from '../../modules/henna-timelapse';

import { classifyCameraError, isBenignCameraError, isTorchError, isTorchNotApplied, retryDelayMs } from './errors';
import { overlayKey } from './frameOverlay';
import { prewarmedAt } from './prewarm';
import { fitLongSide, jpegQuality100, PHOTO_JPEG_QUALITY, PHOTO_MAX_LONG_SIDE } from './size';
import { neutralZoomFor, zoomPresets, type ZoomPreset } from './zoom';

/** Overlay to burn into a captured image: everything but the output size / mapping (HennaCamera computes those). */
export type OverlayBurnIn = Omit<OverlayRenderInput, 'out' | 'viewToOut' | 'view'>;

/** 'unavailable' = no back camera (iOS Simulator, some tablets / Chromebooks) → S-05 "Camera is off" + Lightbox. */
export type CameraStatus = 'starting' | 'running' | 'busy' | 'error' | 'unavailable';

export type CameraCapabilities = {
  hasTorch: boolean;
  zoomPresets: ZoomPreset[];
  canFocus: boolean;
  /** Hold-to-lock AE/AF is offered (otherwise the hold is ignored silently, §3.6). */
  canLockAeAf: boolean;
  /** Timelapse frames come from a preview snapshot (Android) or a silent photo (iOS). */
  frameSource: 'snapshot' | 'photo';
};

export type CapturedImage = { uri: string; path: string; width: number; height: number };

/** Where a timelapse frame's time went (bench / logs). */
export type FrameTiming = {
  /** 'pixelcopy' | 'previewview' (Android native), 'js' (snapshot/photo + resize + save in JS). */
  method: string;
  totalMs: number;
  grabMs?: number;
  encodeMs?: number;
};

export type HennaCameraHandle = {
  /** §3.7: JPEG 0.9, long side ≤ 2 560, optional design burnt in (as framed on screen). Saved in the cache folder. */
  takePhoto(opts?: { overlay?: OverlayBurnIn; shutterSound?: boolean }): Promise<CapturedImage>;
  /** One timelapse frame (what the preview shows) as JPEG at `path`, long side ≤ `longSide`. */
  takeFrame(opts: { path: string; longSide: number; overlay?: OverlayBurnIn }): Promise<CapturedImage & { timing: FrameTiming }>;
  /** Tap: focus + meter at a view point (dp). Resolves false when the device can't. */
  focusAt(x: number, y: number): Promise<boolean>;
  /** Hold 1 s: lock AE/AF at the point. Resolves false when unsupported (caller ignores silently). */
  lockAeAf(x: number, y: number): Promise<boolean>;
  /** Back to continuous AE/AF. */
  unlockAeAf(): Promise<void>;
};

export type HennaCameraProps = {
  /**
   * The screen is focused. The camera also pauses by itself while the app is in the background.
   * "Try again" after 'busy' / 'error' = remount (change the component's `key`).
   */
  active: boolean;
  torch: boolean;
  zoom: number;
  /** Keep the screen on while the camera shows (Settings can turn it off, §3.6). */
  keepAwake?: boolean;
  onStatus?: (s: CameraStatus, detail?: string) => void;
  /**
   * The torch could not be switched (power saving / low battery on Samsung, no flash unit). The camera keeps running —
   * set `torch` back to false and tell the user (e.g. "Torch isn't available right now").
   */
  onTorchError?: (detail: string) => void;
  onCapabilities?: (c: CameraCapabilities) => void;
  /** View size (dp) — the overlay uses the same box. */
  onViewSize?: (s: Size) => void;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<HennaCameraHandle>;
};

const KEEP_AWAKE_TAG = 'henna-camera';

/** Bench builds (EXPO_PUBLIC_DEV_BENCH=1) log where the camera's start time goes: logcat "[camera] open …". */
const BENCH = __DEV__ || process.env.EXPO_PUBLIC_DEV_BENCH === '1';
/** Timelapse frames are re-encoded into H.264: 85 is plenty and keeps the JPEG step short. */
const FRAME_JPEG_QUALITY = 85;

function plainPath(uriOrPath: string): string {
  return uriOrPath.startsWith('file://') ? decodeURI(uriOrPath.slice('file://'.length)) : uriOrPath;
}

function deleteQuietly(path: string): void {
  try {
    const f = new File(`file://${path}`);
    if (f.exists) f.delete();
  } catch {
    // cache folder — cleaned by the OS eventually
  }
}

function cameraCacheDir(): Directory {
  const dir = new Directory(Paths.cache, 'camera');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}


async function burnIn(img: Image, size: Size, overlay: OverlayBurnIn | undefined, view: Size, viewToOut: Affine): Promise<Image> {
  if (!overlay) return img;
  const rgba = renderOverlayRGBA({ ...overlay, view, out: size, viewToOut });
  if (!rgba) return img;
  const ov = await Images.loadFromRawPixelDataAsync({ ...rgba, pixelFormat: 'RGBA' });
  const out = await img.renderIntoAsync(ov, 0, 0, size.width, size.height);
  ov.dispose();
  return out;
}

/** `next` takes the place of `img`, whose pixels (≈ 20 MB for a photo) are freed at once: the JS garbage collector doesn't see them (A003 B-12). */
function instead(img: Image, next: Image): Image {
  if (next !== img) img.dispose();
  return next;
}

function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * Back camera preview, full-bleed ("cover"), portrait (§3.6). The torch goes off whenever the session stops
 * (screen left, app in background). Draw the overlay in a sibling absolutely-positioned layer.
 */
export function HennaCamera({
  active,
  torch,
  zoom,
  keepAwake = true,
  onStatus,
  onTorchError,
  onCapabilities,
  onViewSize,
  style,
  ref,
}: HennaCameraProps) {
  const device = useCameraDevice('back');
  // Bench timing: mount → device known → camera running (first start of this mount only).
  const openMarks = useRef<{ mount: number; device: number | null; logged: boolean }>({ mount: 0, device: null, logged: false });
  useEffect(() => {
    if (BENCH) openMarks.current.mount = Date.now();
  }, []);
  const benchHasDevice = device != null;
  useEffect(() => {
    if (BENCH && benchHasDevice && openMarks.current.device == null) openMarks.current.device = Date.now();
  }, [benchHasDevice]);
  const appActive = useAppActive();
  // Backing off after "camera busy / failed" (errors.ts retryDelayMs): the session is off while resting.
  const [resting, setResting] = useState(false);
  const retry = useRef<{ attempt: number; timer: ReturnType<typeof setTimeout> | null; resuming: boolean }>({
    attempt: 0,
    timer: null,
    resuming: false,
  });
  const isActive = active && appActive && device != null && !resting;

  const rest = useCallback(() => {
    const r = retry.current;
    if (r.timer) clearTimeout(r.timer);
    const delay = retryDelayMs(r.attempt++);
    setResting(true);
    r.timer = setTimeout(() => {
      r.timer = null;
      r.resuming = true;
      setResting(false);
    }, delay);
  }, []);

  // Back in the foreground: try again now instead of waiting out the back-off.
  useEffect(() => {
    const r = retry.current;
    if (!appActive || !r.timer) return;
    clearTimeout(r.timer);
    r.timer = null;
    r.resuming = true;
    setResting(false);
  }, [appActive]);

  useEffect(
    () => () => {
      if (retry.current.timer) clearTimeout(retry.current.timer);
    },
    [],
  );
  const camera = useRef<CameraRef>(null);
  const viewSize = useRef<Size>({ width: 0, height: 0 });
  const nativeFramesFailed = useRef(false);
  const overlayPng = useRef<{ key: string; path: string } | null>(null);

  // Timelapse with the design: one overlay PNG at frame size, re-rendered only when the design / framing changes.
  const frameOverlayPng = useCallback(async (overlay: OverlayBurnIn, longSide: number): Promise<string | null> => {
    const view = viewSize.current;
    if (view.width <= 0 || view.height <= 0) return null;
    const pr = PixelRatio.get();
    const out = fitLongSide(Math.round(view.width * pr), Math.round(view.height * pr), longSide);
    const key = overlayKey(overlay, view, out);
    const cached = overlayPng.current;
    if (cached?.key === key) return cached.path;
    const k = out.width / view.width;
    const img = renderOverlayImage({ ...overlay, view, out, viewToOut: [k, 0, 0, k, 0, 0] });
    if (!img) return null;
    const f = new File(cameraCacheDir(), `tl-overlay-${Date.now()}.png`);
    await f.write(img.encodeToBytes(ImageFormat.PNG, 100));
    img.dispose();
    if (cached) deleteQuietly(cached.path);
    overlayPng.current = { key, path: plainPath(f.uri) };
    return overlayPng.current.path;
  }, []);

  useEffect(
    () => () => {
      HennaTimelapse?.clearFrameOverlay?.();
      if (overlayPng.current) deleteQuietly(overlayPng.current.path);
      overlayPng.current = null;
    },
    [],
  );

  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.QHD_4_3,
    quality: PHOTO_JPEG_QUALITY,
    qualityPrioritization: 'balanced',
  });

  const capabilities = useMemo<CameraCapabilities | null>(() => {
    if (!device) return null;
    const hasUltraWide = device.physicalDevices.some((d) => d.type === 'ultra-wide-angle');
    const neutral = neutralZoomFor(Platform.OS, device.isVirtualDevice, hasUltraWide, device.zoomLensSwitchFactors);
    return {
      hasTorch: device.hasTorch,
      zoomPresets: zoomPresets({ minZoom: device.minZoom, maxZoom: device.maxZoom, neutralZoom: neutral }),
      canFocus: device.supportsFocusMetering || device.supportsExposureMetering,
      // A metering lock (focusTo with adaptiveness 'locked') only needs metering. supports*Locking is about manual
      // locks and is always false on Android (CameraX has none), which made A13 report "unsupported".
      canLockAeAf: device.supportsFocusMetering || device.supportsExposureMetering,
      frameSource: Platform.OS === 'android' ? 'snapshot' : 'photo',
    };
  }, [device]);

  useEffect(() => {
    if (capabilities) onCapabilities?.(capabilities);
  }, [capabilities, onCapabilities]);

  useEffect(() => {
    if (!keepAwake || !isActive) return;
    void activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, [keepAwake, isActive]);

  // Latest callback without re-running effects when the parent passes a new arrow each render.
  const statusRef = useRef(onStatus);
  useEffect(() => {
    statusRef.current = onStatus;
  });
  useEffect(() => {
    // A back-off retry keeps showing "busy" until the camera really runs (no flicker between attempts).
    if (isActive && !retry.current.resuming) statusRef.current?.('starting');
  }, [isActive]);
  const hasDevice = device != null;
  useEffect(() => {
    if (active && !hasDevice) statusRef.current?.('unavailable');
  }, [active, hasDevice]);

  const meteringModes = useCallback(() => {
    const modes: ('AE' | 'AF')[] = [];
    if (device?.supportsFocusMetering) modes.push('AF');
    if (device?.supportsExposureMetering) modes.push('AE');
    return modes;
  }, [device]);

  useImperativeHandle(
    ref,
    () => ({
      async takePhoto(opts = {}) {
        const photo = await photoOutput.capturePhoto({ flashMode: 'off', enableShutterSound: opts.shutterSound ?? true }, {});
        let img: Image = await photo.toImageAsync(); // rotation applied → upright portrait
        photo.dispose();
        const size = fitLongSide(img.width, img.height, PHOTO_MAX_LONG_SIDE);
        if (size.width !== img.width || size.height !== img.height) img = instead(img, await img.resizeAsync(size.width, size.height));
        img = instead(img, await burnIn(img, size, opts.overlay, viewSize.current, viewToCoverImage(viewSize.current, size)));
        const dir = cameraCacheDir();
        const path = `${plainPath(dir.uri).replace(/\/$/, '')}/photo-${Date.now()}.jpg`;
        await img.saveToFileAsync(path, 'jpg', jpegQuality100(PHOTO_JPEG_QUALITY));
        img.dispose();
        return { uri: `file://${path}`, path, width: size.width, height: size.height };
      },

      async takeFrame({ path, longSide, overlay }) {
        const target = plainPath(path);
        const t0 = performance.now();
        if (Platform.OS === 'android' && HennaTimelapse?.captureCameraFrame && !nativeFramesFailed.current) {
          try {
            const overlayPng = overlay ? await frameOverlayPng(overlay, longSide) : null;
            const r = await HennaTimelapse.captureCameraFrame(target, longSide, FRAME_JPEG_QUALITY, overlayPng);
            return {
              uri: `file://${r.path}`,
              path: r.path,
              width: r.width,
              height: r.height,
              timing: { method: r.method, totalMs: Math.round(performance.now() - t0), grabMs: r.grabMs, encodeMs: r.encodeMs },
            };
          } catch (e) {
            // Preview not found / PixelCopy refused on this phone: the JS path below for the rest of this screen.
            console.warn('[camera] native frame grab failed, using the slower JS path:', e);
            nativeFramesFailed.current = true;
          }
        }
        let img: Image;
        let viewToOut: Affine;
        if (Platform.OS === 'android') {
          const c = camera.current;
          if (!c) throw new Error('camera not ready');
          img = await c.takeSnapshot(); // view pixels, already cropped like the screen
        } else {
          // iOS has no preview snapshot: silent photo (shutter-sound suppression needs iOS 18+, see report).
          const photo = await photoOutput.capturePhoto({ flashMode: 'off', enableShutterSound: false }, {});
          img = await photo.toImageAsync();
          photo.dispose();
        }
        const size = fitLongSide(img.width, img.height, longSide);
        if (size.width !== img.width || size.height !== img.height) img = instead(img, await img.resizeAsync(size.width, size.height));
        if (Platform.OS === 'android') {
          const k = viewSize.current.width > 0 ? size.width / viewSize.current.width : 1;
          viewToOut = [k, 0, 0, k, 0, 0];
        } else {
          viewToOut = viewToCoverImage(viewSize.current, size);
        }
        img = instead(img, await burnIn(img, size, overlay, viewSize.current, viewToOut));
        await img.saveToFileAsync(target, 'jpg', FRAME_JPEG_QUALITY);
        img.dispose();
        return {
          uri: `file://${target}`,
          path: target,
          width: size.width,
          height: size.height,
          timing: { method: 'js', totalMs: Math.round(performance.now() - t0) },
        };
      },

      async focusAt(x, y) {
        const modes = meteringModes();
        if (!camera.current || modes.length === 0) return false;
        try {
          // Stays on the tapped point (no auto reset after 5 s): competitors' "camera refocuses by itself" complaint.
          await camera.current.focusTo({ x, y }, { modes, responsiveness: 'snappy', adaptiveness: 'continuous', autoResetAfter: null });
          return true;
        } catch {
          return false;
        }
      },

      async lockAeAf(x, y) {
        if (!camera.current || !capabilities?.canLockAeAf) return false;
        const modes = meteringModes();
        if (modes.length === 0) return false;
        try {
          await camera.current.focusTo({ x, y }, { modes, responsiveness: 'snappy', adaptiveness: 'locked', autoResetAfter: null });
          return true;
        } catch {
          return false;
        }
      },

      async unlockAeAf() {
        try {
          await camera.current?.resetFocus();
        } catch {
          // camera stopped meanwhile — nothing to unlock
        }
      },
    }),
    [photoOutput, capabilities, meteringModes, frameOverlayPng],
  );

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      viewSize.current = { width, height };
      onViewSize?.({ width, height });
    },
    [onViewSize],
  );

  const onError = useCallback(
    (err: Error) => {
      // Zoom set while the session is (re)starting: CameraX cancels it — harmless, the prop is re-applied.
      if (isBenignCameraError(err.message)) return;
      console.warn('[camera] error:', err.message);
      // Only if VisionCamera ever reports the torch here; the torch command's own failures are caught below.
      if (isTorchError(err.message)) {
        onTorchError?.(err.message);
        return;
      }
      onStatus?.(classifyCameraError(err.message), err.message);
      rest();
    },
    [onStatus, onTorchError, rest],
  );
  const onInterruption = useCallback(
    (reason: InterruptionReason) => {
      console.warn('[camera] interrupted:', String(reason));
      onStatus?.('busy', String(reason));
      rest();
    },
    [onStatus, rest],
  );
  // Running = the camera device is OPEN. "Interruption ended" also fires when the session merely CLOSED after the
  // error (emulator with the camera HAL stopped): that must not count as running nor reset the back-off.
  const running = useRef(false);
  const [sessionRunning, setSessionRunning] = useState(false);
  const onStarted = useCallback(() => {
    const m = openMarks.current;
    if (BENCH && !m.logged) {
      m.logged = true;
      const pre = prewarmedAt == null ? 'no' : `${m.mount - prewarmedAt}ms before`;
      console.log(`[camera] open device +${(m.device ?? m.mount) - m.mount}ms running +${Date.now() - m.mount}ms (prewarm ${pre})`);
    }
    running.current = true;
    setSessionRunning(true);
    retry.current.attempt = 0;
    retry.current.resuming = false;
    onStatus?.('running');
  }, [onStatus]);
  const onStopped = useCallback(() => {
    running.current = false;
    setSessionRunning(false);
  }, []);

  // The torch, applied here (not the torchMode prop) so that ONLY the torch command's own failure counts as a torch
  // failure — an unrelated camera error must neither switch it off nor be blamed on it. Re-applied on every start
  // (the torch goes off with the session).
  const wantTorch = torch && device?.hasTorch === true;
  const torchErrorRef = useRef(onTorchError);
  useEffect(() => {
    torchErrorRef.current = onTorchError;
  });
  useEffect(() => {
    if (!sessionRunning) return;
    const controller = camera.current?.controller;
    if (!controller) return;
    let current = true;
    controller.setTorchMode(wantTorch ? 'on' : 'off').catch((e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      if (!current || isTorchNotApplied(message)) return;
      console.warn('[camera] torch failed:', message);
      if (wantTorch) torchErrorRef.current?.(message);
    });
    return () => {
      current = false;
    };
  }, [wantTorch, sessionRunning]);
  const onInterruptionEnded = useCallback(() => {
    if (running.current) onStatus?.('running');
  }, [onStatus]);

  return (
    <View style={[styles.fill, style]} onLayout={onLayout}>
      {device ? (
        <Camera
          ref={camera}
          style={StyleSheet.absoluteFill}
          device={device}
          isActive={isActive}
          outputs={[photoOutput]}
          zoom={zoom}
          resizeMode="cover"
          mirrorMode="off"
          onStarted={onStarted}
          onStopped={onStopped}
          onError={onError}
          onInterruptionStarted={onInterruption}
          onInterruptionEnded={onInterruptionEnded}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: '#000' } });
