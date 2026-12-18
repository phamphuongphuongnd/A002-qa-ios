import type { OverlayBurnIn } from '@/camera/HennaCamera';
import { VIDEO_LONG_EDGE } from '@/domain/timelapsePlan';

/** Long side of a timelapse thumbnail without the design (My henna shows it small). */
export const THUMB_LONG_SIDE = 512;

/**
 * The frame grabbed as the video's thumbnail when recording stops: it must look like the video. With "Include design
 * in timelapse" on, the design is burnt in as on every frame, at the frames' size — the overlay PNG made for them is
 * reused (a different size would re-render it and delete the file a frame being grabbed still reads).
 */
export function timelapseThumbFrame(
  path: string,
  includeDesign: boolean,
  overlay: OverlayBurnIn | undefined,
): { path: string; longSide: number; overlay?: OverlayBurnIn } {
  if (includeDesign && overlay) return { path, longSide: VIDEO_LONG_EDGE, overlay };
  return { path, longSide: THUMB_LONG_SIDE };
}
