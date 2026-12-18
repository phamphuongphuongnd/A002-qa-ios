import { Skia, type SkImage, type SkSurface } from '@shopify/react-native-skia';

import { recordDesignPicture, toSkMatrixValues, type DesignSource } from './DesignOverlay';
import { multiply, overlayMatrix, type Affine, type OverlayTransform, type Size } from './math';

export type OverlayRenderInput = {
  source: DesignSource;
  design: Size;
  /** View (dp) the transform was made in. */
  view: Size;
  transform: OverlayTransform;
  /** Snapped rotation (degrees) as shown on screen. */
  rotation: number;
  opacity: number;
  /** Output pixel size. */
  out: Size;
  /** View dp → output pixels (viewToCoverImage for a photo, uniform scale for a preview snapshot). */
  viewToOut: Affine;
};

function makeSurface(width: number, height: number): SkSurface | null {
  // GPU first (fast), raster as a fallback (emulators without GL on the JS thread).
  return Skia.Surface.MakeOffscreen(width, height) ?? Skia.Surface.Make(width, height);
}

/** Draws only the design (no grid — it is a guide, not part of the art) on a transparent image of `out` size. */
export function renderOverlayImage(i: OverlayRenderInput): SkImage | null {
  const w = Math.max(1, Math.round(i.out.width));
  const h = Math.max(1, Math.round(i.out.height));
  const picture = recordDesignPicture(i.source, i.design);
  const surface = makeSurface(w, h);
  if (!picture || !surface) {
    picture?.dispose();
    surface?.dispose();
    return null;
  }
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color('transparent'));
  canvas.save();
  canvas.concat(Skia.Matrix(toSkMatrixValues(multiply(i.viewToOut, overlayMatrix(i.transform, i.design, i.view, i.rotation)))));
  const paint = Skia.Paint();
  paint.setAlphaf(Math.min(1, Math.max(0, i.opacity)));
  canvas.saveLayer(paint);
  canvas.drawPicture(picture);
  canvas.restore();
  canvas.restore();
  surface.flush();
  const image = surface.makeImageSnapshot();
  surface.dispose();
  picture.dispose();
  return image;
}

/** Premultiplied RGBA bytes of the overlay (what nitro-image / Android Bitmap expect), or null. */
export function renderOverlayRGBA(i: OverlayRenderInput): { buffer: ArrayBuffer; width: number; height: number } | null {
  const img = renderOverlayImage(i);
  if (!img) return null;
  const px = img.readPixels();
  const width = img.width();
  const height = img.height();
  img.dispose();
  if (!px || !(px instanceof Uint8Array)) return null;
  const buffer = px.byteOffset === 0 && px.byteLength === px.buffer.byteLength ? px.buffer : px.slice().buffer;
  return { buffer: buffer as ArrayBuffer, width, height };
}
