/**
 * S-07 phone side (Jest never loads it): the system photo picker (no photo-library permission — Android photo picker /
 * iOS PHPicker), the camera ("Take a photo", camera permission asked here), and expo-image-manipulator for
 * shrink ≤ 2,048 px, rotate 90° and crop. Every result is a JPEG in the cache.
 */
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { MAX_IMAGE_EDGE } from '@/domain/userDesigns';

import { shrinkTo } from './crop';

export interface Picked {
  uri: string;
  width: number;
  height: number;
}

export type PickOutcome = { ok: true; image: Picked } | { ok: false; reason: 'cancelled' | 'denied' | 'unreadable' };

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
  const out = await save(ImageManipulator.manipulate(a.uri, { maxWidth: MAX_IMAGE_EDGE, maxHeight: MAX_IMAGE_EDGE }));
  const again = shrinkTo(out.width, out.height, MAX_IMAGE_EDGE);
  if (!again) return out;
  return save(ImageManipulator.manipulate(out.uri).resize(again));
}

async function fromResult(r: ImagePicker.ImagePickerResult): Promise<PickOutcome> {
  if (r.canceled || !r.assets?.length) return { ok: false, reason: 'cancelled' };
  try {
    return { ok: true, image: await normalize(r.assets[0]!) };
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

export async function takePhoto(): Promise<PickOutcome> {
  try {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return { ok: false, reason: 'denied' };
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

/** App start: is there an image the picker / camera returned after Android stopped the app? (read once, kept) */
export async function hasPendingPhoto(): Promise<boolean> {
  startupPending ??= readPending();
  return (await startupPending) != null;
}

/** S-07 opened: the kept start-up image if any, else whatever the picker still holds. */
export async function pendingPhoto(): Promise<PickOutcome | null> {
  const kept = startupPending;
  startupPending = null;
  return kept ?? readPending();
}

export const rotate90 = (img: Picked) => save(ImageManipulator.manipulate(img.uri).rotate(90));

export const cropTo = (img: Picked, rect: { originX: number; originY: number; width: number; height: number }) => save(ImageManipulator.manipulate(img.uri).crop(rect));
