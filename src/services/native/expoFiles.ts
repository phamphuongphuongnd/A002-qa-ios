/**
 * The phone's FileStore / ImageTools: expo-file-system (document directory) + expo-image-manipulator. Jest never loads
 * this file (tests use src/services/testing/fakes.ts). Same calls as A009 src/files/native.ts (SDK 58).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { adoptFile, isInside, type AdoptOps } from '../adoptFile';
import type { FileStore, ImageTools } from '../ports';

const fileAt = (path: string) => new File(Paths.document, path);
const dirAt = (path: string) => new Directory(Paths.document, path);

function ensureParent(path: string) {
  const parts = path.split('/');
  parts.pop();
  if (parts.length) new Directory(Paths.document, ...parts).create({ idempotent: true, intermediates: true });
}

/** files/ ← cache by copy, not move (a moved file stays "Cache" in Android's App info): ../adoptFile.ts. */
const adoptOps: AdoptOps = {
  inAppFiles: (uri) => isInside(uri, Paths.document.uri),
  async copy(fromUri, toPath) {
    ensureParent(toPath);
    await new File(fromUri).copy(fileAt(toPath), { overwrite: true });
  },
  async move(fromUri, toPath) {
    ensureParent(toPath);
    // move() is a Promise in expo-file-system 58: resolved = the file is at `toPath`.
    await new File(fromUri).move(fileAt(toPath), { overwrite: true });
  },
  uriOf: (path) => fileAt(path).uri,
  deletePath(path) {
    try {
      const f = fileAt(path);
      if (f.exists) f.delete();
    } catch {
      // Already gone.
    }
  },
  deleteUri(uri) {
    const f = new File(uri);
    if (f.exists) f.delete();
  },
};

/** Brings a file from anywhere (camera / manipulator output in the cache) to `path` in files/. */
export const adoptIntoFiles = (fromUri: string, path: string) => adoptFile(adoptOps, fromUri, path);

function walk(dir: Directory, prefix: string, out: string[]) {
  for (const item of dir.list()) {
    if (item instanceof Directory) walk(item, `${prefix}/${item.name}`, out);
    else out.push(`${prefix}/${item.name}`);
  }
}

export const expoFileStore: FileStore = {
  exists(path) {
    try {
      return fileAt(path).exists;
    } catch {
      return false;
    }
  },
  size(path) {
    try {
      const f = fileAt(path);
      return f.exists ? (f.size ?? 0) : 0;
    } catch {
      return 0;
    }
  },
  list(dir) {
    try {
      const d = dirAt(dir);
      if (!d.exists) return [];
      const out: string[] = [];
      walk(d, dir, out);
      return out;
    } catch {
      return [];
    }
  },
  importFile: (fromUri, path) => adoptIntoFiles(fromUri, path),
  deleteFile(path) {
    try {
      const f = fileAt(path);
      if (f.exists) f.delete();
    } catch {
      // Already gone.
    }
  },
  deleteDir(path) {
    try {
      const d = dirAt(path);
      if (d.exists) d.delete();
    } catch {
      // Already gone.
    }
  },
  uri: (path) => fileAt(path).uri,
  freeBytes: () => Paths.availableDiskSpace,
};

export const expoImageTools: ImageTools = {
  async makeThumb(fromPath, toPath, maxEdge) {
    try {
      // Downsampled while decoding: a 2,560 px photo is never loaded whole for a 512 px thumb.
      const ref = await ImageManipulator.manipulate(fileAt(fromPath).uri, { maxWidth: maxEdge, maxHeight: maxEdge }).renderAsync();
      const out = await ref.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
      await adoptIntoFiles(out.uri, toPath);
      return true;
    } catch {
      return false;
    }
  },
};
