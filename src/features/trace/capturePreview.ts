/**
 * Shutter → S-08 with something to look at fast (Phương 10/12: the full 1920×2560 photo takes ~1.4 s on A13). A small
 * frame of what the preview shows (the timelapse frame path: PixelCopy on Android, ~0.1–0.3 s) is taken at the same
 * time as the full photo; S-08 shows it until the full photo replaces it. Save waits for the full photo. Pure: the
 * camera, the sheet and the file system come in as ports (tested in __tests__/capturePreview.test.ts).
 */

/** Long side of the S-08 preview frame: the sheet's photo box is 72 dp (≤ 288 px at 4×), so this is plenty and quick. */
export const PREVIEW_LONG_SIDE = 480;

export interface CapturePorts<I extends { uri: string }> {
  /** Fast preview frame (uri); absent where there is none (iOS: a frame is a second silent photo — not worth it). */
  preview?: () => Promise<string>;
  full: () => Promise<I>;
  /** Is the S-08 sheet of this shot still open? */
  isOpen: () => boolean;
  showPreview: (uri: string) => void;
  showFull: (img: I) => void;
  /** Delete a temporary file nobody will show / save. */
  drop: (uri: string) => void;
  /** Timing log ("preview 180ms"). */
  log?: (what: 'preview' | 'full', ms: number) => void;
  now?: () => number;
}

/** Takes both; resolves with the full photo (or rejects like the camera did). Never leaves a temp file behind. */
export async function captureWithPreview<I extends { uri: string }>(p: CapturePorts<I>): Promise<I> {
  const now = p.now ?? Date.now;
  const t0 = now();
  let fullDone = false;
  let shown: string | null = null;
  // Preview grab first (it is the moment the user pressed); the full photo right after. Emulator (JS frame path): the
  // order made no clear difference — preview 0.26–0.34 s, full photo +0.2–0.3 s slower than without a preview.
  const previewDone = p.preview
    ? p.preview().then(
        (uri) => {
          p.log?.('preview', now() - t0);
          if (fullDone || !p.isOpen()) return p.drop(uri); // too late, or the sheet is gone
          shown = uri;
          p.showPreview(uri);
        },
        () => {
          // no preview: the sheet keeps its spinner until the full photo
        },
      )
    : Promise.resolve();
  const fullP = p.full();
  try {
    const img = await fullP;
    fullDone = true;
    p.log?.('full', now() - t0);
    if (p.isOpen()) p.showFull(img);
    else p.drop(img.uri);
    return img;
  } finally {
    fullDone = true;
    await previewDone;
    // the full photo replaced it (or the shot failed / the sheet closed): the preview file is not needed any more
    if (shown) p.drop(shown);
  }
}
