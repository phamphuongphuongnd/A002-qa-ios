/**
 * Backup on the phone: the S-14 actions bound to expo modules, plus the S-14 status hook. Jest imports the inner files
 * (format, pack, service, actions) directly. README.md in this folder.
 */
import Constants from 'expo-constants';

import { t } from '@/i18n';
import { db, markTablesChanged, suspendLiveUpdates, useLive } from '@/db';
import { getSettings } from '@/db/repos/settings';
import { expoFileStore } from '@/services/native/expoFiles';

import { HennatraceCrypto } from '../../modules/hennatrace-crypto';
import { makeBackupActions } from './actions';
import { codecStatus, installCodec, makeCodec, type EngineStatus } from './codec';
import { installPbkdf2, kdfStatus, makePbkdf2 } from './kdf';
import { lastBackupDay } from './lastBackup';
import { cacheOutput, expoBackupFiles, nativeRng, openInput, pickBackupFile, pickBackupFolder, shareBackupFile } from './native';
import { estimateBackup } from './service';

// PBKDF2, DEFLATE, AES-GCM, SHA-256 in native code when the module is in this build and passes its self-check, else JS.
installPbkdf2(makePbkdf2(HennatraceCrypto));
installCodec(makeCodec(HennatraceCrypto));

const said = (s: EngineStatus) => (s.engine === 'native' ? 'native' : `JS (${s.why})`);

/** Which path the backup's byte work takes on this phone: logged once (logcat ReactNativeJS), warned when it's JS. */
export async function backupEngineStatus(): Promise<{ codec: EngineStatus; pbkdf2: EngineStatus }> {
  const [codec, pbkdf2] = await Promise.all([codecStatus(), kdfStatus()]);
  return { codec, pbkdf2 };
}

void backupEngineStatus().then(({ codec, pbkdf2 }) => {
  const line = `[backup] codec ${said(codec)} · pbkdf2 ${said(pbkdf2)}`;
  if (codec.engine === 'native' && pbkdf2.engine === 'native') console.info(line);
  else console.warn(`${line} — backups will be slow`);
});

export const backupActions = makeBackupActions({
  db,
  files: expoBackupFiles,
  rng: nativeRng,
  appVersion: Constants.expoConfig?.version ?? null,
  pickFolder: pickBackupFolder,
  pickFile: pickBackupFile,
  openInput,
  output: cacheOutput,
  share: (uri) => shareBackupFile(uri, t('settings:s14.backUpNow')),
  tablesChanged: markTablesChanged,
  suspendLive: suspendLiveUpdates,
  log: (line) => console.info(`[backup] ${line}`),
});

export { BackupError, type BackupErrorCode } from './format';
export { lastBackupDay } from './lastBackup';
export { type BackUpResult, type PickedFile } from './actions';
export { type BackupEstimate, type BackupOptions, type BackupStep, type MadeBackup, type OpenedBackup } from './service';

export interface BackupStatus {
  /** Day for "Last backup: 3 Dec 2026", null = "Never". */
  lastBackupDay: string | null;
  lastBackupBytes: number | null;
  /** S-14 "Include videos" (remembered). */
  includeVideos: boolean;
}

/** S-14 header state. */
export function useBackupStatus(): BackupStatus {
  'use no memo';
  return useLive(
    () => {
      const s = getSettings(db);
      return { lastBackupDay: lastBackupDay(s.lastBackupAt, new Date()), lastBackupBytes: s.lastBackupBytes, includeVideos: s.backupIncludeVideos };
    },
    [],
    ['settings'],
  );
}

/** S-14 "About 152 MB" for the switch's state (reads file sizes: call on focus / when the switch changes, not per frame). */
export function backupEstimate(includeVideos: boolean) {
  return estimateBackup({ list: expoFileStore.list, size: expoFileStore.size }, includeVideos);
}
