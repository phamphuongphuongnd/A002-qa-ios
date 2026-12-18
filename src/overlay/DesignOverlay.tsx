import { BlendMode, Canvas, Group, Image, PaintStyle, Path, Picture, Skia, type SkImage, type SkPath, type SkPicture } from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useAnimatedReaction, useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { GRID, gridLines } from '@/domain/overlay';

import { overlayMatrix, pixelsPerUnit, rasterScaleBucket, type Affine, type OverlayTransform, type Size } from './math';

/** Longest side of the cached raster (px): 1 920 × 2 560 RGBA ≈ 20 MB for a 3:4 design. */
export const RASTER_MAX_SIDE = 2560;

const DISPOSE_DELAY_MS = 1000;

/**
 * Frees a Skia object once nothing renders it any more (replaced by a new one, or the screen closed). Deferred so the
 * UI thread has drawn its successor; a StrictMode re-mount that keeps the same object does not free it.
 */
function useDisposeWhenDropped(obj: { dispose(): void } | null): void {
  const live = useRef<{ dispose(): void } | null>(null);
  useEffect(() => {
    live.current = obj;
    return () => {
      live.current = null;
      if (obj) setTimeout(() => live.current !== obj && obj.dispose(), DISPOSE_DELAY_MS);
    };
  }, [obj]);
}

/**
 * The design flattened into one CPU image at `pxPerUnit` — drawn every frame as a single textured quad with alpha
 * (replaying the SVG picture through a full-screen layer each frame cost ~65 ms/frame on the emulator).
 */
export function rasterizeDesign(picture: SkPicture, design: Size, pxPerUnit: number): SkImage | null {
  const w = Math.max(1, Math.round(design.width * pxPerUnit));
  const h = Math.max(1, Math.round(design.height * pxPerUnit));
  const surface = Skia.Surface.Make(w, h);
  if (!surface) return null;
  const c = surface.getCanvas();
  c.clear(Skia.Color('transparent'));
  c.scale(w / design.width, h / design.height);
  c.drawPicture(picture);
  surface.flush();
  const image = surface.makeImageSnapshot();
  surface.dispose();
  return image;
}

/**
 * The grid flattened the same way (vector grid lines under a moving matrix cost ~10 fps on the emulator). Lines are
 * ~1 / 2 dp at the bucket's resolution, so 0.5–1× that on screen until the next bucket.
 */
export function rasterizeGrid(
  paths: { fine: SkPath; axes: SkPath },
  design: Size,
  pxPerUnit: number,
  color: string,
  pixelRatio: number,
): SkImage | null {
  const w = Math.max(1, Math.round(design.width * pxPerUnit));
  const h = Math.max(1, Math.round(design.height * pxPerUnit));
  const surface = Skia.Surface.Make(w, h);
  if (!surface) return null;
  const c = surface.getCanvas();
  c.clear(Skia.Color('transparent'));
  const sx = w / design.width;
  const sy = h / design.height;
  c.scale(sx, sy);
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setStyle(PaintStyle.Stroke);
  paint.setColor(Skia.Color(color));
  paint.setStrokeWidth((1.5 * pixelRatio) / sx);
  c.drawPath(paths.fine, paint);
  paint.setStrokeWidth((2.5 * pixelRatio) / sx);
  c.drawPath(paths.axes, paint);
  surface.flush();
  const image = surface.makeImageSnapshot();
  surface.dispose();
  return image;
}

/** Grid as two SVG paths (fine lines, centre axes) in design units. */
export function gridPathData(design: Size): { fine: string; axes: string } {
  let fine = '';
  let axes = '';
  for (const l of gridLines(design)) {
    const seg = `M${l.x1} ${l.y1}L${l.x2} ${l.y2}`;
    if (l.axis) axes += seg;
    else fine += seg;
  }
  return { fine, axes };
}

/** Skia 3×3 row-major from our affine. */
export function toSkMatrixValues(m: Affine): number[] {
  'worklet';
  return [m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1];
}

/**
 * What is drawn: a catalog SVG (colour + earlier steps already composed by `composeSvg`), or an imported design
 * (line-art PNG / kept photo, src/lineart) optionally re-tinted to the line colour.
 */
export type DesignSource = { kind: 'svg'; svg: string } | { kind: 'image'; image: SkImage; tint?: string | null };

/**
 * Records the design once into an SkPicture: moving / zooming only replays it with a new matrix (no SVG DOM walk
 * per frame). `null` when the SVG can't be parsed.
 */
export function recordDesignPicture(source: DesignSource, design: Size): SkPicture | null {
  const rec = Skia.PictureRecorder();
  const canvas = rec.beginRecording(Skia.XYWHRect(0, 0, design.width, design.height));
  if (source.kind === 'svg') {
    const dom = Skia.SVG.MakeFromString(source.svg);
    if (!dom) return null;
    canvas.drawSvg(dom, design.width, design.height);
    // Recorded: the parsed SVG (a step of a detailed design is thousands of strokes) is not needed any more.
    dom.dispose();
  } else {
    const paint = Skia.Paint();
    // Line art is black on transparent: srcIn keeps its alpha and takes the line colour.
    if (source.tint) paint.setColorFilter(Skia.ColorFilter.MakeBlend(Skia.Color(source.tint), BlendMode.SrcIn));
    const img = source.image;
    canvas.drawImageRect(img, Skia.XYWHRect(0, 0, img.width(), img.height()), Skia.XYWHRect(0, 0, design.width, design.height), paint);
  }
  return rec.finishRecordingAsPicture();
}

/** Shorthand for a catalog SVG. */
export function recordSvgPicture(svg: string, design: Size): SkPicture | null {
  return recordDesignPicture({ kind: 'svg', svg }, design);
}

export type DesignOverlayProps = {
  source: DesignSource;
  /** Design box: SVG viewBox size, or the imported image's pixel size. */
  design: Size;
  /** Size (dp) of the area the overlay covers — the camera view. */
  view: SharedValue<Size>;
  transform: SharedValue<OverlayTransform>;
  /** Snapped rotation from useOverlayGestures (degrees). */
  displayRotation: SharedValue<number>;
  /** 0.1–1. A SharedValue lets a slider change it without re-rendering the screen (3C opacity slider). */
  opacity: number | SharedValue<number>;
  showGrid: boolean;
  /** Grid colour (= line colour, §3.4). */
  lineColor: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Full-screen Skia canvas that draws the design over the camera (§3.4). Touch-transparent: put it inside the
 * GestureDetector of useOverlayGestures together with the camera view.
 */
export function DesignOverlay({ source, design, view, transform, displayRotation, opacity, showGrid, lineColor, style }: DesignOverlayProps) {
  const picture = useMemo(() => recordDesignPicture(source, design), [source, design]);
  const grid = useMemo(() => {
    const p = gridPathData(design);
    return { fine: Skia.Path.MakeFromSVGString(p.fine), axes: Skia.Path.MakeFromSVGString(p.axes) };
  }, [design]);
  // Group opacity through a layer: overlapping strokes don't double up, and Picture ignores a plain paint alpha.
  // Only used for the first frames, until the raster below exists.
  // (A SharedValue opacity uses its value at mount here — only the first frames, until the raster exists.)
  const [firstAlpha] = useState(() => (typeof opacity === 'number' ? opacity : opacity.get()));
  const layerAlpha = typeof opacity === 'number' ? opacity : firstAlpha;
  const layer = useMemo(() => {
    const paint = Skia.Paint();
    paint.setAlphaf(Math.min(1, Math.max(0, layerAlpha)));
    return paint;
  }, [layerAlpha]);

  // Raster resolution follows the zoom in powers of two (UI thread watches, JS re-renders only on a change).
  const [bucket, setBucket] = useState(0);
  const pixelRatio = PixelRatio.get();
  useAnimatedReaction(
    () => rasterScaleBucket(pixelsPerUnit(view.get(), design, transform.get().scale) * pixelRatio, design, RASTER_MAX_SIDE),
    (b, prev) => {
      if (b !== prev) scheduleOnRN(setBucket, b);
    },
  );
  const raster = useMemo(() => (picture && bucket > 0 ? rasterizeDesign(picture, design, bucket) : null), [picture, design, bucket]);
  // A raster is up to ~20 MB of native memory the JS GC doesn't see: free the old one when the colour / step /
  // stroke / zoom bucket changes, and both on leaving the screen.
  useDisposeWhenDropped(raster);
  useDisposeWhenDropped(picture);
  const gridRaster = useMemo(
    () =>
      showGrid && grid.fine && grid.axes && bucket > 0
        ? rasterizeGrid({ fine: grid.fine, axes: grid.axes }, design, bucket, lineColor, pixelRatio)
        : null,
    [showGrid, grid, design, bucket, lineColor, pixelRatio],
  );
  useDisposeWhenDropped(gridRaster);
  const opacitySV = typeof opacity === 'number' ? null : opacity;
  const opacityNum = typeof opacity === 'number' ? opacity : 1;
  const alpha = useDerivedValue(() => Math.min(1, Math.max(0, opacitySV ? opacitySV.get() : opacityNum)));

  const matrix = useDerivedValue(() => {
    return Skia.Matrix(toSkMatrixValues(overlayMatrix(transform.get(), design, view.get(), displayRotation.get())));
  });
  // Grid lines stay ~1 dp whatever the zoom.
  const gridStroke = useDerivedValue(() => 1 / Math.max(0.01, pixelsPerUnit(view.get(), design, transform.get().scale)));
  const axisStroke = useDerivedValue(() => 2 / Math.max(0.01, pixelsPerUnit(view.get(), design, transform.get().scale)));

  return (
    <Canvas style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Group matrix={matrix}>
        {gridRaster ? (
          <Image image={gridRaster} x={0} y={0} width={design.width} height={design.height} fit="fill" opacity={GRID.opacity} />
        ) : showGrid && grid.fine && grid.axes ? (
          <Group opacity={GRID.opacity} color={lineColor} style="stroke">
            <Path path={grid.fine} strokeWidth={gridStroke} />
            <Path path={grid.axes} strokeWidth={axisStroke} />
          </Group>
        ) : null}
        {raster ? (
          <Image image={raster} x={0} y={0} width={design.width} height={design.height} fit="fill" opacity={alpha} />
        ) : picture ? (
          <Group layer={layer}>
            <Picture picture={picture} />
          </Group>
        ) : null}
      </Group>
    </Canvas>
  );
}
