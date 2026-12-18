/**
 * S-08 / S-09 "Save" / "Save & add to Photos" on the phone: src/services/results saveResult (awaited file moves) +
 * the Photos copy (model.saveWithPhotos), and the message to show afterwards.
 */
import { getResult } from '@/db/repos/results';
import { openAppSettings, saveToPhotos } from '@/features/results/photosNative';
import type { ResultDraft } from '@/domain/results';
import { t } from '@/i18n';
import type { DesignRef } from '@/routes';
import { appDeps } from '@/services/app';
import { expoFileStore } from '@/services/native/expoFiles';
import { fileThere } from '@/services/native/keepFile';
import { markSavedToPhotos, saveResult, type SaveResultInput } from '@/services/results';

import { saveWithPhotos, savedToastKey, type SaveFlowOutcome } from './model';
import { traceLog } from './traceLog';

export interface SaveMessage {
  text: string;
  /** "Settings" after a refused Photos permission. */
  action?: { label: string; onPress: () => void };
  error?: boolean;
  /** The photo / video file itself is missing or empty (A003 B-21): trying again can never work, only taking it again. */
  gone?: boolean;
}

export async function saveCapture(
  input: { kind: 'photo' | 'video'; fileUri: string; thumbUri?: string | null; durationMs?: number | null; designRef: DesignRef | null; draft: ResultDraft },
  addToPhotos: boolean,
): Promise<{ outcome: SaveFlowOutcome; message: SaveMessage }> {
  const t0 = Date.now();
  const goneMessage = (): SaveMessage => ({ text: t(input.kind === 'photo' ? 'trace:s05.photoGone' : 'trace:s05.videoGone'), error: true, gone: true });
  // An empty file would be "saved" as an empty picture.
  if (!fileThere(input.fileUri)) return { outcome: { ok: false, reason: 'error', error: new Error('file gone') }, message: goneMessage() };
  const outcome = await saveWithPhotos<SaveResultInput>(
    {
      save: (i) => saveResult(appDeps, i),
      resultUri: (id) => {
        const row = getResult(appDeps.db, id);
        return row ? expoFileStore.uri(row.filePath) : null;
      },
      toPhotos: saveToPhotos,
      markSavedToPhotos: (id) => markSavedToPhotos(appDeps, id),
    },
    {
      ...input.draft,
      kind: input.kind,
      fileUri: input.fileUri,
      thumbUri: input.thumbUri ?? null,
      durationMs: input.durationMs ?? null,
      designRef: input.designRef,
    },
    addToPhotos,
  );
  traceLog(`save ${input.kind} ${Date.now() - t0}ms ok=${outcome.ok}${outcome.ok ? ` photos=${outcome.photos}` : ''}`);
  if (!outcome.ok) return { outcome, message: !fileThere(input.fileUri) ? goneMessage() : { text: t('trace:s05.saveFailed'), error: true } };
  const key = savedToastKey(outcome);
  if (key === 'savedPhotos') return { outcome, message: { text: t('trace:s05.toastSavedPhotos') } };
  if (key === 'photosDenied')
    return {
      outcome,
      message: {
        text: `${t('trace:s05.toastSaved')}. ${t('trace:s05.photosDenied')}`,
        action: { label: t('trace:s05.openSettings'), onPress: openAppSettings },
      },
    };
  if (key === 'photosFailed') return { outcome, message: { text: `${t('trace:s05.toastSaved')}. ${t('trace:s05.photosFailed')}` } };
  return { outcome, message: { text: t('trace:s05.toastSaved') } };
}
