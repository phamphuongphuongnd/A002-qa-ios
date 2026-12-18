/**
 * Phone side of backup (Jest never loads this file; tests pass fakes): expo-file-system 58 (FileHandle reads / writes
 * in pieces, folder moves), expo-document-picker, expo-sharing (src/share), expo-crypto. Every write / move / read of
 * expo-file-system 58 is a Promise and is awaited (2026-12-09 data-loss fix). Nothing here loads a whole file:
 * format 2 is streamed ≤ 1 MiB at a time (a 130 MB restore ran out of memory with format 1).
 */
import * as DocumentPicker from 'expo-document-picker';
import { getRandomBytes } from 'expo-crypto';
import { Directory, File, FileMode, Paths, type FileHandle } from 'expo-file-system';

import { bytesUnder, filesUnder } from '@/services/native/dirs';

import { shareFile } from '../share/native';
import type { PickedFile, PickedFolder } from './actions';
import { freeName } from './folderName';
import { BackupError, CHUNK, type Rng } from './format';
import { BACKUP_MIME, type BackupFiles, type BackupOutput } from './service';
import type { ByteSink, ByteSource } from './stream';

/** Hermes has no crypto.getRandomValues; expo-crypto uses the OS generator. */
export const nativeRng: Rng = (n) => getRandomBytes(n);

const docFile = (path: string) => new File(Paths.document, path);
const docDir = (path: string) => new Directory(Paths.document, path);

function ensureParent(path: string) {
  const parts = path.split('/');
  parts.pop();
  if (parts.length) new Directory(Paths.document, ...parts).create({ idempotent: true, intermediates: true });
}

/** A file read piece by piece (async reads: off the JS thread). */
function sourceOf(file: File): ByteSource {
  const h: FileHandle = file.open(FileMode.ReadOnly);
  const size = h.size ?? 0;
  let closed = false;
  return {
    size,
    read: (max) => h.readBytes(max),
    close() {
      if (!closed) h.close();
      closed = true;
    },
  };
}

/** A new (empty) file written piece by piece. Checks free space per piece: a full phone stops with no_space. */
function sinkOf(file: File): ByteSink {
  if (file.exists) file.delete();
  file.create();
  const h: FileHandle = file.open(FileMode.Truncate);
  let closed = false;
  return {
    async write(bytes) {
      if (Paths.availableDiskSpace < bytes.length + 5_000_000) throw new BackupError('no_space');
      await h.writeBytes(bytes);
    },
    close() {
      if (!closed) h.close();
      closed = true;
    },
  };
}

export const expoBackupFiles: BackupFiles = {
  list: filesUnder,
  dirSize: bytesUnder,
  size(path) {
    const f = docFile(path);
    return f.exists ? (f.size ?? 0) : 0;
  },
  openRead: (path) => sourceOf(docFile(path)),
  openWrite(path) {
    ensureParent(path);
    return sinkOf(docFile(path));
  },
  deleteDir(path) {
    const d = docDir(path);
    if (d.exists) d.delete();
  },
  exists: (path) => docFile(path).exists,
  deleteFile(path) {
    const f = docFile(path);
    if (f.exists) f.delete();
  },
  async moveDir(from, to) {
    const src = docDir(from);
    if (!src.exists) return;
    const parts = to.split('/');
    const name = parts.pop();
    if (name !== from.split('/').pop()) throw new Error('moveDir keeps the folder name');
    const dest = docDir(to);
    if (dest.exists) dest.delete();
    const parent = parts.length ? new Directory(Paths.document, ...parts) : new Directory(Paths.document);
    if (parts.length) parent.create({ idempotent: true, intermediates: true });
    // move() into the parent keeps the folder's own name; a Promise in expo-file-system 58 (resolved = moved).
    await src.move(parent);
  },
  freeBytes: () => Paths.availableDiskSpace,
};

/** A file outside the app (picked backup, made backup) read piece by piece. */
/** The entries of the document folder, one listing (app start: `hasRestoreLeftovers`, recovery.ts). */
export const documentNames = (): string[] => Paths.document.list().map((e) => e.name);

export const openInput = (uri: string): ByteSource => sourceOf(new File(uri));

/** The backup being made, in the cache (older exported files removed first). */
export function cacheOutput(fileName: string): BackupOutput {
  const dir = new Directory(Paths.cache, 'backup');
  try {
    if (dir.exists) dir.delete();
  } catch {
    // The OS cleans the cache anyway.
  }
  dir.create({ intermediates: true, idempotent: true });
  const f = new File(dir, fileName);
  return {
    sink: sinkOf(f),
    uri: f.uri,
    discard: () => {
      try {
        if (f.exists) f.delete();
      } catch {
        // Cache.
      }
    },
  };
}

/** Share sheet. true = shown and closed — NOT that the file was saved (A008 B-68). */
export function shareBackupFile(uri: string, dialogTitle: string): Promise<boolean> {
  return shareFile(uri, { mimeType: BACKUP_MIME, dialogTitle });
}

/** "Restore from file": system file picker → its cache copy (read later in pieces), or null when cancelled. */
export async function pickBackupFile(): Promise<PickedFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0]!;
  return { uri: a.uri, size: a.size ?? new File(a.uri).size ?? 0 };
}

/**
 * Does this uri end with the file's own name? Yes for files (iOS) and the phone's storage / SD card; other apps' folders
 * (Drive: `acc=6;doc=…`) use document ids instead.
 */
const namedByUri = (uri: string) => uri.startsWith('file:') || uri.startsWith('content://com.android.externalstorage.documents/');

/**
 * The names in a picked folder, folders included. Throws when it can't be read. `info().files` has the real names everywhere,
 * but it also adds up the size of everything below the folder (a Downloads folder: thousands of queries), so it is only
 * asked where the uris don't tell.
 */
function namesIn(dir: Directory): string[] {
  if (namedByUri(dir.uri)) return dir.list().map((item) => item.name);
  const { files } = dir.info();
  if (!files) throw new Error('the picked folder cannot be read');
  return files;
}

/**
 * Folder picker for one backup (Android SAF tree / iOS Files). The file is copied right away, piece by piece, while the
 * picked folder's permission is fresh. Nothing already in the folder is ever deleted or written over: a second backup on
 * the same day becomes "… (2)" (B6-01), and a copy that fails removes only the file it made.
 * TODO(A13): check a 500 MB copy into a Google Drive / SD-card folder on the phone (SAF write handle).
 */
export async function pickBackupFolder(): Promise<PickedFolder | null> {
  let dir: Directory | null;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch {
    return null; // cancelled
  }
  if (!dir) return null;
  const picked = dir;
  return {
    async write(name, from) {
      let made: File | null = null;
      let handle: FileHandle | null = null;
      try {
        const free = freeName(name, namesIn(picked));
        made = picked.createFile(free, BACKUP_MIME);
        const savedAs = namedByUri(made.uri) ? made.name : free; // the phone may still have changed it
        handle = made.open(FileMode.WriteOnly);
        for (;;) {
          const piece = await from.read(CHUNK);
          if (piece.length === 0) break;
          await handle.writeBytes(piece);
        }
        const done = handle;
        handle = null;
        done.close(); // can still fail (the provider had no room): then it is not saved
        return savedAs;
      } catch (e) {
        // Closed first: some providers refuse to delete an open file. Whatever these say, `e` is the reason.
        try {
          handle?.close();
        } catch {
          // Already failing.
        }
        try {
          made?.delete();
        } catch {
          // Provider refused: an incomplete file stays, "Restore" refuses it as damaged.
        }
        throw e;
      } finally {
        try {
          from.close();
        } catch {
          // Only read from: says nothing about the copy.
        }
      }
    },
  };
}
