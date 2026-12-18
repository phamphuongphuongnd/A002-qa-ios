/** S-14 wording (pure; tested): error toast for a BackupError code, progress per step, "About 152 MB". */
import type { BackupErrorCode } from '@/backup/format';
import type { BackupStep } from '@/backup/service';
import { t } from '@/i18n';
import { formatBytes } from '@/services/housekeeping';

const CODES: readonly BackupErrorCode[] = ['no_space', 'wrong_password', 'password_needed', 'not_backup', 'newer_version', 'corrupt'];

/** Any thrown value → the toast text. Unknown errors say nothing changed (backup and restore never half-write). */
export function backupErrorText(e: unknown, during: 'backup' | 'restore'): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && (CODES as readonly string[]).includes(code)) {
    if (code === 'no_space' && during === 'restore') return t('settings:s14.error.no_space_restore');
    return t(`settings:s14.error.${code as BackupErrorCode}`);
  }
  return t('settings:s14.error.failed');
}

export const isWrongPassword = (e: unknown) => {
  const code = (e as { code?: unknown } | null)?.code;
  return code === 'wrong_password' || code === 'password_needed';
};

/** 'reading' = a restore before its first step (the file is being opened). */
export const stepText = (s: BackupStep | 'reading') => t(`settings:s14.step.${s}`);

/** Bar position when no byte progress is known (restore's last step reports steps only). */
export const STEP_PROGRESS: Record<BackupStep | 'reading', number> = { reading: 0.05, packing: 0.35, encrypting: 0.75, checking: 0.45, restoring: 0.9 };

/** Byte progress → 0…1, or null when the total is unknown. */
export const progressOf = (done: number, total: number): number | null => (total > 0 ? Math.min(1, Math.max(0, done / total)) : null);

/**
 * The line under the progress bar. A backup stops while the app is in the background (B4-45, kept by Phương 11/12),
 * so it says to keep the app open until it finishes.
 */
export const keepOpenText = (mode: 'backup' | 'restore') => (mode === 'backup' ? t('settings:s14.keepAppOpen') : t('settings:s14.keepOpen'));

export const aboutText = (bytes: number) => t('settings:s14.about', { size: formatBytes(bytes) });
