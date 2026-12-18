/**
 * Video results (S-08 / S-09 timelapse): a 512 px JPEG of the MP4's last frame — the finished henna — for the S-11 grid.
 * expo-video's thumbnail generator (MediaMetadataRetriever / AVAssetImageGenerator) decodes the frame already reduced;
 * the player is never played and is released right away. Phone only (Jest passes fakes).
 */
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer } from 'expo-video';

import { adoptIntoFiles } from './expoFiles';

const docFile = (path: string) => new File(Paths.document, path);

export async function makeVideoThumb(videoPath: string, toPath: string, maxEdge: number, atMs: number): Promise<boolean> {
  const player = createVideoPlayer({ uri: docFile(videoPath).uri });
  try {
    // A little before the end: the very last timestamp can fall past the last frame.
    const at = Math.max(0, atMs / 1000 - 0.1);
    const [frame] = await player.generateThumbnailsAsync([at], { maxWidth: maxEdge, maxHeight: maxEdge });
    if (!frame) return false;
    const ctx = ImageManipulator.manipulate(frame);
    const ref = await ctx.renderAsync();
    const out = await ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
    ref.release();
    ctx.release();
    frame.release();
    // Copied, not moved, out of the cache (../adoptFile.ts).
    (await adoptIntoFiles(out.uri, toPath))();
    return true;
  } catch {
    return false;
  } finally {
    player.release();
  }
}
