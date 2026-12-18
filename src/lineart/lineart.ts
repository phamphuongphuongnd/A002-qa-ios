import {
  FilterMode,
  ImageFormat,
  MipmapMode,
  Skia,
  TileMode,
  type SkImage,
  type SkRuntimeEffect,
  type SkSurface,
} from '@shopify/react-native-skia';

import { File, Paths } from 'expo-file-system';

import { HennaTimelapse } from '../../modules/henna-timelapse';

import { detailToParams, LINEART_MAX_LONG_SIDE, processSize } from './params';

/**
 * Photo → line art on the GPU (product.md §3.9): grey → blur → line detection → threshold by Detail → black lines on
 * a transparent background (or white on black with Invert). Lines are found as "darker than the local background"
 * (difference of Gaussians: a lightly blurred grey image vs a strongly blurred one), which gives one solid line per
 * drawn stroke — a Sobel edge filter outlined both sides of every stroke (tried on the emulator, 2026-12-08).
 * Passes: Skia's blur twice on the grey image, then one runtime shader.
 */
const EDGE_SKSL = `
uniform shader fine;
uniform shader coarse;
uniform float threshold;
uniform float softness;
uniform float invert;

half4 main(float2 p) {
  float ink = coarse.eval(p).r - fine.eval(p).r;
  float a = smoothstep(threshold - softness, threshold + softness, ink);
  if (invert > 0.5) {
    return half4(half3(a), 1.0);
  }
  return half4(0.0, 0.0, 0.0, a);
}
`;

let edgeEffect: SkRuntimeEffect | null = null;
function effect(): SkRuntimeEffect {
  if (!edgeEffect) {
    const e = Skia.RuntimeEffect.Make(EDGE_SKSL);
    if (!e) throw new Error('line-art shader failed to compile');
    edgeEffect = e;
  }
  return edgeEffect;
}

/** Rec. 601 luminance into RGB, alpha kept. */
const GREY = [0.299, 0.587, 0.114, 0, 0, 0.299, 0.587, 0.114, 0, 0, 0.299, 0.587, 0.114, 0, 0, 0, 0, 0, 1, 0];

function surface(width: number, height: number): SkSurface {
  const s = Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height);
  if (!s) throw new Error('no surface');
  return s;
}

export type LineArtOptions = {
  /** 1–10 (§3.9 default 5). */
  detail: number;
  /** White lines on black (dark henna photos). */
  invert?: boolean;
  /** No conversion: the (resized) photo itself becomes the design. */
  keepPhoto?: boolean;
  /** Output long side (preview 720, saved ≤ 2 048). */
  maxLongSide: number;
};

/** Decodes an image file / content URI into Skia at full size — only for images known to be small. */
export async function loadImage(uri: string): Promise<SkImage> {
  const data = await Skia.Data.fromURI(uri);
  const img = Skia.Image.MakeImageFromEncoded(data);
  data.dispose();
  if (!img) throw new Error('unreadable image');
  return img;
}

export type LineArtSource = {
  image: SkImage;
  /** Upright size of the original photo (S-07 "too small" check uses this). */
  sourceWidth: number;
  sourceHeight: number;
};

let prepCount = 0;

/**
 * An imported photo (any size, EXIF-rotated, file or content URI) as a Skia image with long side ≤ maxLongSide.
 * The native module decodes it already reduced, so a 48 MP photo never becomes a ~192 MB bitmap (§3.9).
 * Falls back to a full decode when the native module is missing (old dev build, Jest).
 */
export async function loadImageForLineArt(uri: string, maxLongSide = LINEART_MAX_LONG_SIDE): Promise<LineArtSource> {
  if (!HennaTimelapse) {
    const image = await loadImage(uri);
    return { image, sourceWidth: image.width(), sourceHeight: image.height() };
  }
  const dst = new File(Paths.cache, `lineart-src-${Date.now()}-${prepCount++}.jpg`);
  const r = await HennaTimelapse.prepareImage(uri, dst.uri, maxLongSide, 92);
  try {
    const image = await loadImage(`file://${r.path}`);
    return { image, sourceWidth: r.sourceWidth, sourceHeight: r.sourceHeight };
  } finally {
    // The Skia image holds the decoded pixels; the temporary JPEG can go.
    try {
      if (dst.exists) dst.delete();
    } catch {
      // cache folder — the OS cleans it eventually
    }
  }
}

/**
 * The finished surface as a CPU image; the surface goes. Every surface and snapshot here is up to 16 MB that the JS garbage
 * collector doesn't see: freed at once, or a few imports in a row fill a 3 GB phone (A003 B-12).
 */
function cpu(s: SkSurface): SkImage {
  const snap = s.makeImageSnapshot();
  const out = snap.makeNonTextureImage();
  if (out) snap.dispose();
  s.dispose();
  return out ?? snap;
}

/** Runs the conversion; returns a CPU-backed image (safe to encode / hand to another thread). */
export function makeLineArt(src: SkImage, o: LineArtOptions): SkImage {
  const size = processSize(src.width(), src.height(), o.maxLongSide);
  const srcRect = Skia.XYWHRect(0, 0, src.width(), src.height());
  const dstRect = Skia.XYWHRect(0, 0, size.width, size.height);

  if (o.keepPhoto) {
    const s = surface(size.width, size.height);
    const paint = Skia.Paint();
    s.getCanvas().drawImageRect(src, srcRect, dstRect, paint);
    s.flush();
    return cpu(s);
  }

  const p = detailToParams(o.detail, Math.max(size.width, size.height));

  const used: { dispose(): void }[] = [];
  const blurredGrey = (sigma: number) => {
    const surf = surface(size.width, size.height);
    const paint = Skia.Paint();
    paint.setColorFilter(Skia.ColorFilter.MakeMatrix(GREY));
    // Clamped edges: no dark rim at the image border.
    paint.setImageFilter(Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null));
    const c = surf.getCanvas();
    c.clear(Skia.Color('white'));
    c.drawImageRect(src, srcRect, dstRect, paint);
    surf.flush();
    const snap = surf.makeImageSnapshot();
    // The shader keeps its own reference to the snapshot's pixels, so it has to go too: disposing only the snapshot
    // left ~25 MB per full-size design in memory until a JS garbage collection (emulator, A002 B5-05).
    const shader = snap.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Nearest, MipmapMode.None);
    used.push(shader, snap, surf, paint);
    return shader;
  };
  const fine = blurredGrey(p.sigmaSmall);
  const coarse = blurredGrey(p.sigmaLarge);

  const shader = effect().makeShaderWithChildren([p.threshold, p.softness, o.invert ? 1 : 0], [fine, coarse]);
  used.push(shader);
  const s2 = surface(size.width, size.height);
  const paint = Skia.Paint();
  used.push(paint);
  paint.setShader(shader);
  const c2 = s2.getCanvas();
  c2.clear(Skia.Color('transparent'));
  c2.drawRect(dstRect, paint);
  s2.flush();
  const out = cpu(s2);
  for (const u of used) u.dispose();
  return out;
}

/** PNG bytes (transparent background kept) for saving a My design. */
export function encodePng(img: SkImage): Uint8Array {
  return img.encodeToBytes(ImageFormat.PNG, 100);
}

/** Writes the PNG (replacing any file there) and resolves once it is on disk; returns the file URI. */
export async function saveLineArtPng(img: SkImage, fileUri: string): Promise<string> {
  const f = new File(fileUri);
  if (f.exists) f.delete();
  f.create({ intermediates: true });
  await f.write(encodePng(img));
  return f.uri;
}
