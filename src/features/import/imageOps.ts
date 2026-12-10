/**
 * S-07 phone side (Jest never loads it): the system photo picker (no photo-library permission — Android photo picker /
 * iOS PHPicker), the camera ("Take a photo", camera permission asked here), and expo-image-manipulator for
 * shrink ≤ 2,048 px, rotate 90° and crop. Every result is a JPEG in the cache.
 */
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { MAX_IMAGE_EDGE } from '@/domain/userDesigns';
import { clearArtCache } from '@/features/browse/art';

import { fastDecodeBound, shrinkTo } from './crop';

export interface Picked {
  uri: string;
  width: number;
  height: number;
}

/**
 * `image` is what S-07 shows at once: for a big photo a ≤ 1,024 px preview (decoded at 1/8 – 1/4: a few hundred ms
 * where expo-image needed seconds to draw a 50 MP original on the A13), else the file itself. Its width / height are
 * the picture's own. `ready` is the ≤ 2,048 px JPEG every later step works on, made meanwhile; S-07 shows it once done.
 */
export type PickOutcome =
  | { ok: true; image: Picked; ready: Promise<Picked> }
  | { ok: false; reason: 'cancelled' | 'denied' | 'unreadable' };

const JPEG = { format: SaveFormat.JPEG, compress: 0.92 } as const;

async function save(ctx: ReturnType<typeof ImageManipulator.manipulate>): Promise<Picked> {
  const ref = await ctx.renderAsync();
  const out = await ref.saveAsync(JPEG);
  return { uri: out.uri, width: out.width, height: out.height };
}

/**
 * Picked / captured image → JPEG with the long edge ≤ 2,048 (EXIF orientation applied by the manipulator).
 * Decoded already downsampled (`maxWidth/maxHeight`): a 48 MP photo never becomes a full 192 MB bitmap
 * (emulator: +400 MB PSS peak before, see the 3D report).
 */
export async function normalize(a: { uri: string; width?: number; height?: number }): Promise<Picked> {
  // Known size: decode at an exact power-of-two reduction (50 MP camera photo: 1/4 instead of 1/2 + resample).
  const bound = a.width && a.height ? fastDecodeBound(a.width, a.height, MAX_IMAGE_EDGE) : MAX_IMAGE_EDGE;
  const out = await save(bound ? ImageManipulator.manipulate(a.uri, { maxWidth: bound, maxHeight: bound }) : ImageManipulator.manipulate(a.uri));
  const again = shrinkTo(out.width, out.height, MAX_IMAGE_EDGE);
  if (!again) return out;
  return save(ImageManipulator.manipulate(out.uri).resize(again));
}

/**
 * Long side of the quick Crop preview. Half the crop frame (~1,000 px on a phone): a 12 MP photo decodes at 1/8, a
 * 48 MP one at 1/16 — the cheapest steps of the JPEG decoder (Phương 10/12: Henna's part of "Take a photo" → Crop).
 * Soft for the second until the normalised image (ready) replaces it.
 */
export const PREVIEW_EDGE = 512;

/** Quick look at a big picture: decoded straight at a power-of-two reduction to ≤ 512 px, saved as a light JPEG. */
async function previewOf(a: { uri: string; width: number; height: number }): Promise<Picked> {
  const bound = fastDecodeBound(a.width, a.height, PREVIEW_EDGE) ?? PREVIEW_EDGE;
  const ref = await ImageManipulator.manipulate(a.uri, { maxWidth: bound, maxHeight: bound }).renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return { uri: out.uri, width: out.width, height: out.height };
}

async function fromResult(r: ImagePicker.ImagePickerResult): Promise<PickOutcome> {
  if (r.canceled || !r.assets?.length) return { ok: false, reason: 'cancelled' };
  const a = r.assets[0]!;
  const t0 = Date.now();
  const big = a.width > 0 && a.height > 0 && Math.max(a.width, a.height) > MAX_IMAGE_EDGE;
  const preview = big ? previewOf(a) : null;
  const ready = normalize(a).then((img) => {
    console.log(`[import] normalised ${a.width}x${a.height} -> ${img.width}x${img.height} in ${Date.now() - t0} ms`);
    return img;
  });
  // Picker sizes already follow the EXIF orientation (as the displayed image does); without them, wait for the JPEG.
  if (a.width > 0 && a.height > 0) {
    ready.catch(() => {});
    const size = { width: a.width, height: a.height };
    if (!preview) return { ok: true, image: { uri: a.uri, ...size }, ready };
    try {
      const p = await preview;
      console.log(`[import] preview ${p.width}x${p.height} in ${Date.now() - t0} ms`);
      return { ok: true, image: { uri: p.uri, ...size }, ready };
    } catch {
      // no preview: wait for the normalised JPEG below (never let the 50 MP original reach the screen)
    }
  }
  try {
    const img = await ready;
    return { ok: true, image: img, ready: Promise.resolve(img) };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}

export async function chooseFromPhotos(): Promise<PickOutcome> {
  try {
    return await fromResult(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false }));
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}

/** Camera refused for good → "Take a photo" is hidden (product.md §6). */
export async function cameraRefused(): Promise<boolean> {
  try {
    const p = await ImagePicker.getCameraPermissionsAsync();
    return !p.granted && !p.canAskAgain;
  } catch {
    return false;
  }
}

/**
 * Camera not asked yet (or refused once but Android may still ask) → explain first, then the system prompt
 * (product.md §6: camera is asked "after an explanation").
 */
export async function cameraNeedsExplain(): Promise<boolean> {
  try {
    const p = await ImagePicker.getCameraPermissionsAsync();
    return !p.granted && p.canAskAgain;
  } catch {
    return false;
  }
}

/**
 * The system camera app is big: on a 3 GB phone Android stops Henna while it is open (LOW_MEMORY; the photo then
 * comes back through the restart path, seconds later). Drop what can be rebuilt first: decoded images held by
 * expo-image, parsed pattern drawings not on screen (S-07 itself has dropped its line-art source by then).
 */
export async function freeMemoryForCamera(): Promise<void> {
  clearArtCache();
  try {
    await Image.clearMemoryCache();
  } catch {
    // nothing cached / not available: carry on to the camera
  }
}

export async function takePhoto(): Promise<PickOutcome> {
  try {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return { ok: false, reason: 'denied' };
    await freeMemoryForCamera();
    return await fromResult(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false }));
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}

/**
 * Android may stop the app while the camera or the photo picker is open (3 GB phone short of memory, a camera
 * permission given "Only this time" revoked when the app leaves the screen): the image comes back on the next start.
 * expo-image-picker hands it out once, so the root reads it at start (`hasPendingPhoto`, then opens S-07) and keeps
 * it here until S-07 takes it (`pendingPhoto`).
 */
async function readPending(): Promise<PickOutcome | null> {
  try {
    const r = await ImagePicker.getPendingResultAsync();
    if (!r || 'code' in r || r.canceled) return null;
    return await fromResult(r);
  } catch {
    return null;
  }
}

let startupPending: Promise<PickOutcome | null> | null = null;

/**
 * On Android the native side hands the image over a moment after start (patched Expo replays the result once its
 * AppContext exists — patches/expo*.patch): ask a few times, ~2 s in all, before deciding there is none.
 */
async function readPendingAtStart(): Promise<PickOutcome | null> {
  const tries = Platform.OS === 'android' ? 5 : 1;
  for (let i = 0; i < tries; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 500));
    const r = await readPending();
    if (r) return r;
  }
  return null;
}

/**
 * Root mounted (app start, or the Activity re-created while the app lived on): is there an image the picker / camera
 * returned after Android stopped the app or its Activity? Read each time the root mounts; kept for S-07.
 */
export async function hasPendingPhoto(): Promise<boolean> {
  const read = readPendingAtStart();
  startupPending = read;
  return (await read) != null;
}

/** S-07 opened: the kept start-up image if any, else whatever the picker still holds. */
export async function pendingPhoto(): Promise<PickOutcome | null> {
  const kept = startupPending;
  startupPending = null;
  return kept ?? readPending();
}

export const rotate90 = (img: Picked) => save(ImageManipulator.manipulate(img.uri).rotate(90));

export const cropTo = (img: Picked, rect: { originX: number; originY: number; width: number; height: number }) => save(ImageManipulator.manipulate(img.uri).crop(rect));
