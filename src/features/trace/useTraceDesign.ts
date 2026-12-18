/**
 * The design a Trace / Lightbox screen draws, from its route reference (product.md §7 `design_ref`): a catalog pattern
 * (SVG composed per step / colour / stroke) or an imported design (line-art PNG or kept photo, one step).
 */
import type { SkImage } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';

import { composeSvg, getPatternArt, getPatternMeta } from '@/catalog';
import { viewBoxSize, type LineColor, type Size, type StrokeWidth } from '@/domain/overlay';
import { loadImage } from '@/lineart/lineart';
import type { DesignSource } from '@/overlay/DesignOverlay';
import type { DesignRef } from '@/routes';
import { useUserDesign } from '@/services/app';
import { expoFileStore } from '@/services/native/expoFiles';

import { loadDesignImage } from './designLoad';
import { lineColorHex, stepView, strokeScaleOf } from './model';

export interface TraceDesign {
  ref: DesignRef;
  name: string;
  /** Catalog step names; one unnamed step for an imported design. */
  stepNames: string[];
  stepCount: number;
  /** Design box (SVG viewBox / image pixels). */
  size: Size;
  kind: 'catalog' | 'user';
  /** Imported photo kept as is: no line colour. */
  keepsPhoto: boolean;
  /** Catalog id (Design info → credits). */
  catalogId: string | null;
}

export type TraceDesignState =
  | { status: 'ready'; design: TraceDesign; image: SkImage | null }
  | { status: 'loading'; design: TraceDesign }
  | { status: 'missing' }
  | { status: 'failed'; design: TraceDesign };

function catalogDesign(ref: DesignRef, id: string): TraceDesign | null {
  const meta = getPatternMeta(id);
  const art = getPatternArt(id);
  if (!meta || !art) return null;
  return {
    ref,
    name: meta.name,
    stepNames: meta.steps,
    stepCount: Math.max(1, art.layers.length),
    size: viewBoxSize(art.viewBox),
    kind: 'catalog',
    keepsPhoto: false,
    catalogId: id,
  };
}

/** Resolves the route's design. User designs decode their PNG off the first frame. */
export function useTraceDesign(ref: DesignRef | null): TraceDesignState {
  const userId = ref?.startsWith('user:') ? Number(ref.slice(5)) : null;
  const row = useUserDesign(userId);
  const userDesign = useMemo<TraceDesign | null>(
    () =>
      ref && row
        ? {
            ref,
            name: row.name,
            stepNames: [''],
            stepCount: 1,
            size: { width: Math.max(1, row.width), height: Math.max(1, row.height) },
            kind: 'user',
            keepsPhoto: row.mode === 'photo',
            catalogId: null,
          }
        : null,
    [ref, row],
  );
  const filePath = row?.filePath ?? null;
  const [image, setImage] = useState<{ path: string; img: SkImage | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!filePath) return;
    let alive = true;
    // gone / unreadable / never loads → 'failed' (the screens say "Couldn't open this design")
    loadDesignImage(filePath, { exists: (p) => expoFileStore.exists(p), load: (p) => loadImage(expoFileStore.uri(p)) }).then(
      (img) => alive && setImage({ path: filePath, img, failed: false }),
      () => alive && setImage({ path: filePath, img: null, failed: true }),
    );
    return () => {
      alive = false;
    };
  }, [filePath]);

  return useMemo<TraceDesignState>(() => {
    if (!ref) return { status: 'missing' };
    if (ref.startsWith('catalog:')) {
      const d = catalogDesign(ref, ref.slice('catalog:'.length));
      return d ? { status: 'ready', design: d, image: null } : { status: 'missing' };
    }
    if (!userDesign) return { status: 'missing' };
    if (!image || image.path !== filePath) return { status: 'loading', design: userDesign };
    if (image.failed || !image.img) return { status: 'failed', design: userDesign };
    // Use the decoded size (the row could be off by a crop rounding).
    return { status: 'ready', design: { ...userDesign, size: { width: image.img.width(), height: image.img.height() } }, image: image.img };
  }, [ref, userDesign, image, filePath]);
}

/** What DesignOverlay draws for the current step / colour / thickness. */
export function designSource(
  state: TraceDesignState,
  o: { lineColor: LineColor; stepIndex: number; showAll: boolean; strokeWidth: StrokeWidth },
): DesignSource | null {
  if (state.status !== 'ready') return null;
  const { design } = state;
  const color = lineColorHex(o.lineColor);
  if (design.kind === 'catalog' && design.catalogId) {
    const v = stepView(design.stepCount, o.stepIndex, o.showAll);
    return { kind: 'svg', svg: composeSvg(design.catalogId, v.step, { color, prevOpacity: v.prevOpacity, strokeScale: strokeScaleOf(o.strokeWidth) }) };
  }
  if (!state.image) return null;
  return { kind: 'image', image: state.image, tint: design.keepsPhoto ? null : color };
}
