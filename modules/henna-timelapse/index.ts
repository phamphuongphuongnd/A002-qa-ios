import { requireOptionalNativeModule, type EventSubscription } from 'expo';

/** Result of finish() / encode(). */
export type TimelapseResult = {
  /** Absolute file path of the MP4 (no scheme). */
  path: string;
  durationMs: number;
  /** Frames written (skipped = unreadable files left out). */
  frames: number;
  width: number;
  height: number;
  skipped: number;
  /** true = finish() closed the video encoded while recording; false = all frames were encoded at the end. */
  streamed?: boolean;
  /** iOS only, diagnostics: ms spent decoding, drawing (incl. encoder wait), waiting for the encoder, finishing. */
  timing?: { loadMs: number; drawMs: number; waitMs: number; finishMs: number };
};

export type PreparedImage = { path: string; width: number; height: number; sourceWidth: number; sourceHeight: number };

/** Android captureCameraFrame() result: the JPEG plus where the time went (ms). */
export type CameraFrame = {
  path: string;
  width: number;
  height: number;
  /** 'pixelcopy' (visible preview copied straight to frame size) or 'previewview' (fallback). */
  method: string;
  grabMs: number;
  encodeMs: number;
};

export type TimelapseProgress = { progress: number; frames: number; total: number };

/**
 * JPEG frames → silent H.264 MP4 (Android MediaCodec + MediaMuxer, iOS AVAssetWriter). Errors reject with codes
 * ERR_BUSY · ERR_NO_FRAMES · ERR_CANCELLED · ERR_ENCODE. Frames stay on disk (JS owns them) so a failed finish can
 * be retried.
 */
export interface HennaTimelapseNative {
  /**
   * New session: creates `dir`, clears the frame list. Throws while an encode is running. With `fps` + `longSide`
   * (the values finish() will get) each added frame is encoded in the background while recording, so finish() only
   * closes the file; without them (or if that stream fails) finish() encodes every frame at the end.
   */
  start(dir: string, fps?: number, longSide?: number): void;
  /** Appends a JPEG to the session; returns the frame count. */
  addFrame(jpegPath: string): number;
  frameCount(): number;
  isEncoding(): boolean;
  /** Stops a running encode (finish/encode reject with ERR_CANCELLED, the partial file is deleted). */
  cancel(): void;
  /** Forget the session's frame list. */
  reset(): void;
  /** Frames the live stream has encoded so far (diagnostics); -1 = no stream or it failed. */
  streamedFrames?(): number;
  /** Encodes the session's frames. Long side ≤ longSide (no upscale), sides rounded to multiples of 16. */
  finish(outPath: string, fps: number, longSide: number): Promise<TimelapseResult>;
  /** Stateless encode of the given files (frames recovered after the app was killed). */
  encode(framePaths: string[], outPath: string, fps: number, longSide: number): Promise<TimelapseResult>;
  /**
   * Imported photo (file / content URI) → upright JPEG at `dst`, long side ≤ maxLongSide, decoded without a
   * full-size bitmap (48 MP photos don't run out of memory). `sourceWidth/Height` = original upright size.
   */
  prepareImage(src: string, dst: string, maxLongSide: number, quality: number): Promise<PreparedImage>;
  /**
   * Android only (undefined on iOS): a timelapse frame from the camera preview as the screen shows it, long side
   * ≤ longSide, with an optional design overlay PNG drawn over it (render it once when recording starts). Much faster
   * than takeSnapshot() + resize + save in JS.
   */
  captureCameraFrame?(path: string, longSide: number, quality: number, overlayPng: string | null): Promise<CameraFrame>;
  /** Android only: forget the cached overlay PNG (recording ended). */
  clearFrameOverlay?(): void;
  addListener(event: 'onProgress', listener: (e: TimelapseProgress) => void): EventSubscription;
}

/** null in Jest, on web and in a build made before this module existed. */
export const HennaTimelapse = requireOptionalNativeModule<HennaTimelapseNative>('HennaTimelapse');
