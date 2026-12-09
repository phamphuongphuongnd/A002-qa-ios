import { Directory, Paths } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { AppState, Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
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
import { renderOverlayRGBA, type OverlayRenderInput } from '@/overlay/renderOverlay';

import { classifyCameraError, isBenignCameraError } from './errors';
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

export type HennaCameraHandle = {
  /** §3.7: JPEG 0.9, long side ≤ 2 560, optional design burnt in (as framed on screen). Saved in the cache folder. */
  takePhoto(opts?: { overlay?: OverlayBurnIn; shutterSound?: boolean }): Promise<CapturedImage>;
  /** One timelapse frame (what the preview shows) as JPEG at `path`, long side ≤ `longSide`. */
  takeFrame(opts: { path: string; longSide: number; overlay?: OverlayBurnIn }): Promise<CapturedImage>;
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
  onCapabilities?: (c: CameraCapabilities) => void;
  /** View size (dp) — the overlay uses the same box. */
  onViewSize?: (s: Size) => void;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<HennaCameraHandle>;
};

const KEEP_AWAKE_TAG = 'henna-camera';

function plainPath(uriOrPath: string): string {
  return uriOrPath.startsWith('file://') ? decodeURI(uriOrPath.slice('file://'.length)) : uriOrPath;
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
  return img.renderIntoAsync(ov, 0, 0, size.width, size.height);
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
export function HennaCamera({ active, torch, zoom, keepAwake = true, onStatus, onCapabilities, onViewSize, style, ref }: HennaCameraProps) {
  const device = useCameraDevice('back');
  const appActive = useAppActive();
  const isActive = active && appActive && device != null;
  const camera = useRef<CameraRef>(null);
  const viewSize = useRef<Size>({ width: 0, height: 0 });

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
      canLockAeAf: device.supportsFocusLocking || device.supportsExposureLocking,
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
    if (isActive) statusRef.current?.('starting');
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
        if (size.width !== img.width || size.height !== img.height) img = await img.resizeAsync(size.width, size.height);
        img = await burnIn(img, size, opts.overlay, viewSize.current, viewToCoverImage(viewSize.current, size));
        const dir = cameraCacheDir();
        const path = `${plainPath(dir.uri).replace(/\/$/, '')}/photo-${Date.now()}.jpg`;
        await img.saveToFileAsync(path, 'jpg', jpegQuality100(PHOTO_JPEG_QUALITY));
        return { uri: `file://${path}`, path, width: size.width, height: size.height };
      },

      async takeFrame({ path, longSide, overlay }) {
        const target = plainPath(path);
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
        if (size.width !== img.width || size.height !== img.height) img = await img.resizeAsync(size.width, size.height);
        if (Platform.OS === 'android') {
          const k = viewSize.current.width > 0 ? size.width / viewSize.current.width : 1;
          viewToOut = [k, 0, 0, k, 0, 0];
        } else {
          viewToOut = viewToCoverImage(viewSize.current, size);
        }
        img = await burnIn(img, size, overlay, viewSize.current, viewToOut);
        await img.saveToFileAsync(target, 'jpg', 85);
        return { uri: `file://${target}`, path: target, width: size.width, height: size.height };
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
    [photoOutput, capabilities, meteringModes],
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
      // Zoom / torch set while the session is (re)starting: CameraX cancels it — harmless, the prop is re-applied.
      if (isBenignCameraError(err.message)) return;
      onStatus?.(classifyCameraError(err.message), err.message);
    },
    [onStatus],
  );
  const onInterruption = useCallback(
    (reason: InterruptionReason) => {
      onStatus?.('busy', String(reason));
    },
    [onStatus],
  );

  return (
    <View style={[styles.fill, style]} onLayout={onLayout}>
      {device ? (
        <Camera
          ref={camera}
          style={StyleSheet.absoluteFill}
          device={device}
          isActive={isActive}
          outputs={[photoOutput]}
          torchMode={torch && device.hasTorch ? 'on' : 'off'}
          zoom={zoom}
          resizeMode="cover"
          mirrorMode="off"
          onStarted={() => onStatus?.('running')}
          onError={onError}
          onInterruptionStarted={onInterruption}
          onInterruptionEnded={() => onStatus?.('running')}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, backgroundColor: '#000' } });
