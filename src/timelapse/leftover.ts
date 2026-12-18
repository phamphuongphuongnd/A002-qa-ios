/**
 * A timelapse whose app was closed (battery, Android, a crash) before its video was in My henna (product.md §3.8, from
 * A003 B-10). Each recording's folder holds `session.json` (the design) beside its frames; once the video is made the frames
 * go and `<video>.json` beside the MP4 (and its thumbnail) names the design until the video is saved or discarded. The
 * newest one that can still give a video is offered at the next start (features/trace/LeftoverTimelapse.tsx); the others
 * are swept by cleanup.ts.
 */
import { Directory, File } from 'expo-file-system';

import { framesRoot, newSessionDir, outputDir, plain } from './folders';
import { TIMELAPSE_FPS, type EncodeResult, type RecoveredSession, type SessionOptions } from './recorder';

const NOTE = 'session.json';
/** Fewer frames than this (a few seconds of drawing) are not worth a question. */
export const MIN_LEFT_FRAMES = 5;

export interface Leftover {
  /** The recording's frame folder; null when only the finished video is left. */
  dir: string | null;
  designRef: string | null;
  /** Frames in the order they were filmed; [] when the video is made. */
  frames: string[];
  /** The finished video nobody saved. */
  video: string | null;
  /** Length of the video (made or to be made). */
  durationMs: number;
}

interface Note {
  v: 1;
  designRef: string | null;
}

const noteOf = (s: SessionOptions): Note => ({ v: 1, designRef: s.about?.designRef ?? null });

export function parseNote(text: string): Note | null {
  try {
    const n = JSON.parse(text) as Partial<Note> | null;
    if (n?.v !== 1) return null;
    return { v: 1, designRef: typeof n.designRef === 'string' ? n.designRef : null };
  } catch {
    return null;
  }
}

/**
 * The frames in the order they were filmed, from the file names alone. The last frame may have been cut off while it was
 * written, so it is left out.
 */
export function orderedFrames(dir: string, names: readonly string[]): string[] {
  const found = names.flatMap((name) => {
    const m = /^f-(\d{6,})\.jpg$/.exec(name);
    return m ? [{ name, at: Number(m[1]) }] : [];
  });
  found.sort((a, b) => a.at - b.at);
  const root = dir.replace(/\/$/, '');
  return found.slice(0, Math.max(0, found.length - 1)).map((f) => `${root}/${f.name}`);
}

/** The note beside a finished video: `timelapse-<time>.json` for `timelapse-<time>.mp4`. */
export const videoNotePath = (videoPath: string): string => videoPath.replace(/\.mp4$/i, '.json');

const write = (file: File, note: Note) => file.writeSync(JSON.stringify(note));

/** The folder of a new recording. Without its note the recording goes on; it just cannot be found again. */
export function openSession(session: SessionOptions): string {
  const d = newSessionDir();
  try {
    write(new File(d, NOTE), noteOf(session));
  } catch {
    // Phone nearly full.
  }
  return plain(d.uri);
}

/** The video is made: its note (the design) takes the place of the frames' folder. Best effort. */
export function keepVideo(session: SessionOptions, result: EncodeResult): void {
  try {
    write(new File(`file://${videoNotePath(result.path)}`), noteOf(session));
  } catch {
    // The video can still be saved from S-09; it just cannot be found again after a kill.
  }
}

/** S-09 is done with a video (saved or discarded): its file, thumbnail and note go. Best effort. */
export function dropVideoFiles(video: string): void {
  const mp4 = video.startsWith('file://') ? video : `file://${video}`;
  for (const uri of [mp4, mp4.replace(/\.mp4$/i, '.jpg'), videoNotePath(mp4)]) {
    try {
      const f = new File(uri);
      if (f.exists) f.delete();
    } catch {
      // already gone
    }
  }
}

function readFrames(dir: Directory): Leftover | null {
  const file = new File(dir, NOTE);
  if (!file.exists) return null;
  const note = parseNote(file.textSync());
  if (!note) return null;
  // The records behind list(): an hour of drawing is 3,600 files.
  const frames = orderedFrames(plain(dir.uri), dir.listAsRecords().map((r) => r.uri.split('/').pop()!));
  if (frames.length < MIN_LEFT_FRAMES) return null;
  return { dir: plain(dir.uri), designRef: note.designRef, frames, video: null, durationMs: Math.round((frames.length * 1000) / TIMELAPSE_FPS) };
}

function readVideos(): Leftover | null {
  try {
    return findVideo();
  } catch {
    return null;
  }
}

function findVideo(): Leftover | null {
  const names = outputDir()
    .listAsRecords()
    .map((r) => r.uri.split('/').pop()!)
    .filter((n) => /^timelapse-\d+\.json$/.test(n))
    .sort()
    .reverse();
  for (const name of names) {
    try {
      const mp4 = new File(outputDir(), name.replace(/\.json$/, '.mp4'));
      const parsed = parseNote(new File(outputDir(), name).textSync());
      // A note whose video is gone (saved, then killed before the note went) is nothing to offer.
      if (!parsed || !mp4.exists || !mp4.size) continue;
      return { dir: null, designRef: parsed.designRef, frames: [], video: plain(mp4.uri), durationMs: 0 };
    } catch {
      // Not readable: try the one before.
    }
  }
  return null;
}

/** The newest recording that can still give a video, or null. Never throws. */
export function findLeftover(): Leftover | null {
  try {
    const dirs = framesRoot()
      .list()
      .filter((e): e is Directory => e instanceof Directory);
    dirs.sort((a, b) => (a.name < b.name ? 1 : -1));
    const video = readVideos();
    // A made video and frames of a later recording: the later one is what the person was doing last.
    const newestDir = dirs[0] ? Number(dirs[0].name.replace(/^s-/, '')) : 0;
    const videoAt = video?.video ? Number(/timelapse-(\d+)\.mp4$/.exec(video.video)?.[1] ?? 0) : 0;
    if (video && videoAt >= newestDir) return video;
    for (const d of dirs) {
      try {
        const left = readFrames(d);
        if (left) return left;
      } catch {
        // Not readable: try the one before.
      }
    }
    return video;
  } catch {
    return null;
  }
}

/** What the recorder takes over. */
export const recoveredOf = (left: Leftover): RecoveredSession => ({ dir: left.dir!, designRef: left.designRef, frames: left.frames });
