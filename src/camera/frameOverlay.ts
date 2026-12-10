import type { Size } from '@/overlay/math';

import type { OverlayBurnIn } from './HennaCamera';

/**
 * Timelapse frames with the design (§3.8 "Include design in timelapse"): the design is locked while recording, so the
 * overlay is rendered to one PNG and the native frame grabber draws it on every frame. The PNG is rendered again only
 * when something that changes its pixels changes — this key.
 */
const sourceIds = new WeakMap<object, number>();
let nextSourceId = 1;

function sourceId(source: object): number {
  let id = sourceIds.get(source);
  if (id === undefined) {
    id = nextSourceId++;
    sourceIds.set(source, id);
  }
  return id;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function overlayKey(o: OverlayBurnIn, view: Size, out: Size): string {
  const t = o.transform;
  return [
    sourceId(o.source),
    r3(o.design.width),
    r3(o.design.height),
    r3(t.x),
    r3(t.y),
    r3(t.scale),
    r3(t.rotation),
    t.flipH ? 1 : 0,
    r3(o.rotation),
    r3(o.opacity),
    r3(view.width),
    r3(view.height),
    Math.round(out.width),
    Math.round(out.height),
  ].join('|');
}
