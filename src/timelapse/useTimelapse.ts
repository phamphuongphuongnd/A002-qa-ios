import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { HennaTimelapse } from '../../modules/henna-timelapse';

import { canStartRecording, DEFAULT_INTERVAL_MS, type TimelapseInterval } from '@/domain/timelapsePlan';

import { framesRoot, outputDir, plain } from './folders';
import { keepVideo, openSession, type Leftover } from './leftover';
import { DEFAULT_ENCODE_MS_PER_FRAME } from './pace';
import { TimelapseRecorder, VIDEO_LONG_EDGE, type RecorderDeps, type RecoveredSession, type Snapshot } from './recorder';

/**
 * Orphaned frames and half-written videos (the app was killed while recording / encoding, or before "Try again")
 * (§3.8). Skips `keep` (a recording that can still be finished, leftover.ts). Returns how many entries were removed.
 */
export function cleanupOrphanFrames(keep?: string): number {
  let n = 0;
  try {
    for (const entry of framesRoot().list()) {
      if (keep && plain(entry.uri).replace(/\/$/, '') === plain(keep).replace(/\/$/, '')) continue;
      entry.delete();
      n++;
    }
  } catch {
    // nothing to clean
  }
  try {
    // The encoders write ".<name>.part" (Android) / ".<name>.part.mp4" (iOS) and rename when done.
    for (const entry of outputDir().list()) {
      const name = decodeURIComponent(plain(entry.uri).replace(/\/$/, '').split('/').pop() ?? '');
      if (name.startsWith('.') && name.includes('.part')) {
        entry.delete();
        n++;
      }
    }
  } catch {
    // nothing to clean
  }
  return n;
}

/** ≥ 300 MB free before recording (§3.8). */
export function canStartTimelapse(): boolean {
  return canStartRecording(Paths.availableDiskSpace);
}

export type TimelapseDeps = {
  /** Writes one frame JPEG at `path` (HennaCamera.takeFrame with VIDEO_LONG_EDGE + optional overlay). */
  captureFrame: (path: string) => Promise<void>;
  /** Folder for finished videos (default files/timelapse-tmp/out — S-09 copies the file when saved). */
  outputDir?: () => string;
};

function deleteDir(dir: string): void {
  try {
    const d = new Directory(`file://${plain(dir)}`);
    if (d.exists) d.delete();
  } catch {
    // already gone
  }
}

class DepsHolder {
  deps: TimelapseDeps;
  constructor(d: TimelapseDeps) {
    this.deps = d;
  }
  set(d: TimelapseDeps) {
    this.deps = d;
  }
}

function makeDeps(capture: DepsHolder): RecorderDeps | null {
  const native = HennaTimelapse;
  if (!native) return null;
  return {
    now: () => Date.now(),
    every: (ms, fn) => {
      const id = setInterval(fn, ms);
      return () => clearInterval(id);
    },
    captureFrame: async (path) => {
      await capture.deps.captureFrame(path);
      // On a full phone Android's JPEG writer leaves an empty file and no error.
      if (!new File(`file://${plain(path)}`).size) throw new Error('frame not written');
    },
    freeBytes: () => Paths.availableDiskSpace,
    makeSessionDir: openSession,
    keepVideo: (dir, session, result) => {
      keepVideo(session, result);
      deleteDir(dir);
    },
    deleteDir,
    deleteFile: (path) => {
      try {
        const f = new File(`file://${plain(path)}`);
        if (f.exists) f.delete();
      } catch {
        // never written
      }
    },
    encodeMsPerFrame: DEFAULT_ENCODE_MS_PER_FRAME[Platform.OS === 'ios' ? 'ios' : 'android'],
    makeOutputPath: () => {
      const dir = capture.deps.outputDir?.() ?? plain(outputDir().uri);
      return `${plain(dir).replace(/\/$/, '')}/timelapse-${Date.now()}.mp4`;
    },
    native: {
      start: (dir, fps, longSide) => native.start(dir, fps, longSide),
      addFrame: (p) => native.addFrame(p),
      finish: (out, fps, longSide) => native.finish(out, fps, longSide),
      encode: (paths, out, fps, longSide) => native.encode(paths, out, fps, longSide),
      cancel: () => native.cancel(),
      reset: () => native.reset(),
    },
  };
}

/** A recorder without a camera that makes the video of a recording left on disk (leftover.ts). null = no native module. */
export function recoverTimelapse(left: Leftover): TimelapseRecorder | null {
  const deps = makeDeps(new DepsHolder({ captureFrame: () => Promise.reject(new Error('no camera')) }));
  if (!deps) return null;
  const recorder = new TimelapseRecorder(deps);
  const progress = HennaTimelapse?.addListener('onProgress', (e) => recorder.onProgress(e.progress));
  const off = recorder.subscribe((s) => {
    if (s.state !== 'idle' && s.state !== 'done') return;
    progress?.remove();
    off();
  });
  const session: RecoveredSession = { dir: left.dir!, designRef: left.designRef, frames: left.frames };
  void recorder.recover(session);
  return recorder;
}

/**
 * The recorder for one Trace screen. `available` is false when the native module is missing (old dev build).
 * Pauses itself when the app goes to the background; the screen shows "Recording paused" + Resume.
 */
export function useTimelapse(deps: TimelapseDeps, interval: TimelapseInterval = DEFAULT_INTERVAL_MS) {
  // Mutable holder (not a ref: the recorder is built during the first render) — latest callbacks, set after render.
  const [holder] = useState(() => new DepsHolder(deps));
  useEffect(() => {
    holder.set(deps);
  });
  const [recorder] = useState(() => {
    const d = makeDeps(holder);
    return d ? new TimelapseRecorder(d, interval) : null;
  });
  const [snap, setSnap] = useState<Snapshot>(() => recorder?.snapshot ?? TimelapseRecorder.initial());

  useEffect(() => {
    if (!recorder) return;
    const unsub = recorder.subscribe(setSnap);
    // Re-render the clock while recording (the recorder only emits on changes).
    const clock = setInterval(() => {
      const s = recorder.snapshot;
      if (s.state === 'recording') setSnap(s);
    }, 500);
    const app = AppState.addEventListener('change', (st) => recorder.onAppStateChange(st === 'active'));
    const progress = HennaTimelapse?.addListener('onProgress', (e) => recorder.onProgress(e.progress));
    return () => {
      // Leaving the screen while recording: stop taking frames (the session stays for the caller to stop/discard).
      recorder.onAppStateChange(false);
      unsub();
      clearInterval(clock);
      app.remove();
      progress?.remove();
    };
  }, [recorder]);

  useEffect(() => {
    recorder?.setInterval(interval);
  }, [recorder, interval]);

  return { available: recorder != null, recorder, snapshot: snap, longSide: VIDEO_LONG_EDGE };
}
