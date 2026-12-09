/**
 * The phone's FileStore / ImageTools: expo-file-system (document directory) + expo-image-manipulator. Jest never loads
 * this file (tests use src/services/testing/fakes.ts). Same calls as A009 src/files/native.ts (SDK 58).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { FileStore, ImageTools } from '../ports';

const fileAt = (path: string) => new File(Paths.document, path);
const dirAt = (path: string) => new Directory(Paths.document, path);

function ensureParent(path: string) {
  const parts = path.split('/');
  parts.pop();
  if (parts.length) new Directory(Paths.document, ...parts).create({ idempotent: true, intermediates: true });
}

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
  async importFile(fromUri, path) {
    ensureParent(path);
    // move() is a Promise in expo-file-system 58: resolved = the file is at `path`.
    await new File(fromUri).move(fileAt(path), { overwrite: true });
  },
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
      ensureParent(toPath);
      await new File(out.uri).move(fileAt(toPath), { overwrite: true });
      return true;
    } catch {
      return false;
    }
  },
};
