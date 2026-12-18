/**
 * S-07 step 3: the cropped image → a design (product.md §3.9) through 2D's GPU core (`src/lineart`).
 * The cropped JPEG is ≤ 2,048 px (normalize + crop), so it is decoded once and kept while the sliders move; every
 * preview is a fresh 720 px PNG in the cache (the previous one is deleted), the saved design a ≤ 2,048 px PNG.
 * "Keep photo" returns the cropped JPEG itself (mode 'photo').
 * "Save" keeps the preview and draws the full-size file later (drawFullDesign, through services/designJobs.ts).
 */
import type { SkImage } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';

import { loadImage, makeLineArt, saveLineArtPng } from '@/lineart/lineart';
import { LINEART_MAX_LONG_SIDE, PREVIEW_LONG_SIDE } from '@/lineart/params';

export interface LineArtOptions {
  /** 1–10 (default 5). */
  detail: number;
  invert: boolean;
  /** "Keep photo (no lines)". */
  keepPhoto: boolean;
  /** Small preview (≤ 720 px) while the slider moves; false = the full 2,048 px file to save. */
  preview?: boolean;
}

export interface LineArtResult {
  uri: string;
  width: number;
  height: number;
  mode: 'lines' | 'photo';
}

// A promise, so two quick slider moves share one decode.
let source: { uri: string; image: Promise<SkImage> } | null = null;
let lastPreview: string | null = null;
let lastPreviewId = 0;
let n = 0;

function decoded(uri: string): Promise<SkImage> {
  if (source?.uri === uri) return source.image;
  forgetLineArtSource();
  const image = loadImage(uri);
  source = { uri, image };
  void image.catch(() => {
    if (source?.image === image) source = null;
  });
  return image;
}

/** Deletes a file this module made in the cache (best effort). */
export function removeFile(uri: string | null) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // cache folder — the OS cleans it eventually
  }
}

/** Frees the decoded source and the last preview file (S-07 unmount / a new crop). */
export function forgetLineArtSource(): void {
  void source?.image.then(
    (img) => img.dispose(),
    () => undefined,
  );
  source = null;
  removeFile(lastPreview);
  lastPreview = null;
}

/** Lets a tap / a frame through between two long steps on the JS thread. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * services/designJobs `DrawDesign`: the saved design's full-size lines (≤ 2,048 px PNG in the cache) from its crop,
 * decoded on its own (S-07 may be gone and its decoded crop freed).
 */
export async function drawFullDesign(sourceUri: string, opts: { detail: number; inverted: boolean }): Promise<string> {
  const src = await loadImage(sourceUri);
  try {
    await breathe();
    const art = makeLineArt(src, { detail: opts.detail, invert: opts.inverted, maxLongSide: LINEART_MAX_LONG_SIDE });
    try {
      await breathe();
      return await saveLineArtPng(art, new File(Paths.cache, `design-full-${Date.now()}-${++n}.png`).uri);
    } finally {
      art.dispose();
    }
  } finally {
    src.dispose();
  }
}

export async function toLineArt(uri: string, size: { width: number; height: number }, opts: LineArtOptions): Promise<LineArtResult> {
  if (opts.keepPhoto) return { uri, width: size.width, height: size.height, mode: 'photo' };
  const id = ++n;
  const src = await decoded(uri);
  const art = makeLineArt(src, {
    detail: opts.detail,
    invert: opts.invert,
    maxLongSide: opts.preview ? PREVIEW_LONG_SIDE : LINEART_MAX_LONG_SIDE,
  });
  try {
    const out = await saveLineArtPng(art, new File(Paths.cache, `import-lines-${Date.now()}-${id}.png`).uri);
    if (opts.preview) {
      if (id > lastPreviewId) {
        removeFile(lastPreview);
        lastPreview = out;
        lastPreviewId = id;
      } else {
        removeFile(out); // a newer preview is already on screen; the screen drops this one
      }
    }
    return { uri: out, width: art.width(), height: art.height(), mode: 'lines' };
  } finally {
    art.dispose();
  }
}
