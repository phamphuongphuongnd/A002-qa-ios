/**
 * S-14 Backup & restore (product.md §3.11 / §5 S-14, mockup `screens.backup`): "Last backup", "Include videos" +
 * "About 152 MB", optional password, "Back up now" (→ Save to a folder | Share…), "Restore from file" (→ password
 * when the file has one → "Replace everything on this phone?" → restore). Errors = red toast (mockup). While it runs
 * the screen can't be left (Back → "Backup in progress"). All work goes through `backupActions` (src/backup).
 */
import { useFocusEffect, usePreventRemove, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { backupActions, backupEstimate, useBackupStatus, type BackUpResult, type BackupStep, type MadeBackup, type OpenedBackup, type PickedFile } from '@/backup';
import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { Button, ConfirmDialog, Icon, IconButton, ListGroup, ListRow, Note, ProgressBar, Sheet, TextField, Txt, showToast } from '@/ui';

import { dayLabel } from '../results/labels';
import { AppBar, COLUMN_MAX, Page } from './AppBar';
import { aboutText, backupErrorText, isWrongPassword, keepOpenText, progressOf, STEP_PROGRESS, stepText } from './backupText';

type Ask =
  | null
  | { kind: 'where' }
  | { kind: 'didSave'; made: MadeBackup }
  | { kind: 'password'; file: PickedFile; error?: string }
  | { kind: 'replace'; opened: OpenedBackup };

export function BackupScreen() {
  const router = useRouter();
  const status = useBackupStatus();
  const insets = useSafeAreaInsets();
  const { colors, radius, shadows, space } = useTheme();
  const [includeVideos, setIncludeVideos] = useState(status.includeVideos);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [step, setStep] = useState<BackupStep | null>(null);
  const [mode, setMode] = useState<'backup' | 'restore' | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [restorePw, setRestorePw] = useState('');
  // Real byte progress (format 2 streams): 0…1, null = not known yet → the step's position.
  const [pct, setPct] = useState<number | null>(null);
  const running = useRef(false);
  const onProgress = useCallback((done: number, total: number) => {
    const p = progressOf(done, total);
    // At most one re-render per whole percent.
    setPct((old) => (p === null || old === null || Math.floor(p * 100) !== Math.floor(old * 100) ? p : old));
  }, []);
  // An opened backup waits in the staging folder until "Replace" / "No": leaving the screen counts as No.
  const staged = useRef(false);
  useEffect(
    () => () => {
      if (staged.current) backupActions.cancelRestore();
    },
    [],
  );

  const measure = useCallback((videos: boolean) => {
    try {
      setEstimate(backupEstimate(videos).bytes);
    } catch {
      setEstimate(null);
    }
  }, []);
  useFocusEffect(useCallback(() => measure(includeVideos), [measure, includeVideos]));

  usePreventRemove(mode !== null, () => showToast({ message: mode === 'restore' ? t('settings:s14.restoreInProgress') : t('settings:s14.inProgress'), icon: 'info' }));

  const begin = (m: 'backup' | 'restore') => {
    if (running.current) return false;
    running.current = true;
    setMode(m);
    setStep(null);
    setPct(null);
    return true;
  };
  const end = () => {
    running.current = false;
    setMode(null);
    setStep(null);
    setPct(null);
  };
  const fail = (e: unknown, during: 'backup' | 'restore') => {
    end();
    showToast({ message: backupErrorText(e, during), tone: 'error', icon: 'alert', duration: 4000 });
  };

  // ---------------------------------------------------------------- back up
  const backUp = async (where: 'folder' | 'share') => {
    setAsk(null);
    if (!begin('backup')) return;
    const opts = { includeVideos, password: password || null };
    let out: BackUpResult;
    try {
      out = where === 'folder' ? await backupActions.backUpToFolder(opts, setStep, onProgress) : await backupActions.backUpAndShare(opts, setStep, onProgress);
    } catch (e) {
      return fail(e, 'backup');
    }
    end();
    if (out.where === 'folder') showToast({ message: t('settings:s14.saved'), icon: 'check' });
    else if (out.where === 'shared') setAsk({ kind: 'didSave', made: out.made });
    else if (out.where === 'not_shared') showToast({ message: t('settings:s14.notShared'), tone: 'error', icon: 'alert' });
  };

  // ---------------------------------------------------------------- restore
  const pick = async () => {
    if (running.current) return;
    let picked: Awaited<ReturnType<typeof backupActions.pickRestoreFile>>;
    try {
      picked = await backupActions.pickRestoreFile();
    } catch (e) {
      return fail(e, 'restore');
    }
    if (!picked) return;
    if (picked.needsPassword) {
      setRestorePw('');
      setAsk({ kind: 'password', file: picked });
    } else void openFile(picked, null);
  };

  const openFile = async (file: PickedFile, pw: string | null) => {
    if (!begin('restore')) return;
    // The password dialog closes while the file is read and checked (tens of seconds for a big backup): the progress
    // bar under it stays visible; a wrong password opens it again with the error.
    setAsk(null);
    try {
      const opened = await backupActions.open(file, pw, setStep, onProgress);
      end();
      staged.current = true;
      setAsk({ kind: 'replace', opened });
    } catch (e) {
      end();
      if (pw !== null && isWrongPassword(e)) setAsk({ kind: 'password', file, error: t('settings:s14.error.wrong_password') });
      else {
        setAsk(null);
        showToast({ message: backupErrorText(e, 'restore'), tone: 'error', icon: 'alert', duration: 4000 });
      }
    }
  };

  const replace = async (opened: OpenedBackup) => {
    setAsk(null);
    if (!begin('restore')) return;
    staged.current = false; // restore uses (and clears) the staging folder
    try {
      await backupActions.restore(opened, setStep);
    } catch (e) {
      return fail(e, 'restore');
    }
    end();
    measure(includeVideos); // "About … MB" is now the restored data's size
    showToast({ message: t('settings:s14.restored'), icon: 'check' });
  };

  const busy = mode !== null;
  const last = status.lastBackupDay;

  return (
    <Page>
      <AppBar title={t('settings:s14.title')} onLeft={() => router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24, gap: space[4] }]}>
        <View style={[styles.big, { backgroundColor: colors.paperRaised, borderRadius: radius.lg, boxShadow: shadows.card }]}>
          <View style={[styles.tile, { backgroundColor: colors.hennaSoft }]}>
            <Icon name="archive" size={28} color={colors.hennaText} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt variant="bodySm" color="inkMuted">
              {t('settings:s14.lastBackup')}
            </Txt>
            <Txt variant="heading" testID="last-backup">
              {last ? dayLabel(last) : t('settings:s14.never')}
            </Txt>
          </View>
        </View>

        <ListGroup style={styles.flat}>
          <ListRow
            title={t('settings:s14.includeVideos')}
            subtitle={estimate != null ? aboutText(estimate) : undefined}
            switchValue={includeVideos}
            onSwitch={(v) => {
              if (busy) return;
              setIncludeVideos(v);
              measure(v);
            }}
            testID="include-videos"
          />
        </ListGroup>

        <TextField
          label={t('settings:s14.password')}
          value={password}
          onChangeText={setPassword}
          placeholder={t('settings:s14.passwordPlaceholder')}
          secureTextEntry={!showPw}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
          editable={!busy}
          help={t('settings:s14.passwordHelp')}
          trailing={<IconButton icon={showPw ? 'eyeOff' : 'eye'} accessibilityLabel={showPw ? t('settings:s14.hide') : t('settings:s14.show')} onPress={() => setShowPw((v) => !v)} />}
          testID="backup-password"
        />

        {busy ? (
          <View style={{ gap: space[2], marginTop: space[1] }} accessibilityLiveRegion="polite">
            <View style={styles.stepRow}>
              <Txt variant="label" style={{ flex: 1 }}>
                {step ? stepText(step) : mode === 'restore' ? stepText('reading') : stepText('packing')}
              </Txt>
              {pct !== null && step !== 'restoring' ? (
                <Txt variant="label" color="inkMuted" testID="backup-percent">{`${Math.floor(pct * 100)}%`}</Txt>
              ) : null}
            </View>
            <ProgressBar
              value={pct !== null && step !== 'restoring' ? pct : STEP_PROGRESS[step ?? (mode === 'restore' ? 'reading' : 'packing')]}
              accessibilityLabel={step ? stepText(step) : undefined}
            />
            <Txt variant="bodySm" color="inkMuted" testID="backup-keep-open">
              {keepOpenText(mode ?? 'backup')}
            </Txt>
          </View>
        ) : (
          <View style={{ gap: space[2], marginTop: space[1] }}>
            <Button label={t('settings:s14.backUpNow')} icon="archive" block onPress={() => setAsk({ kind: 'where' })} testID="back-up-now" />
            <Button label={t('settings:s14.restore')} icon="download" variant="secondary" block onPress={pick} testID="restore" />
          </View>
        )}

        <Note icon="info" style={{ backgroundColor: colors.paperSunken }}>
          <Txt variant="bodySm">{t('settings:s14.note')}</Txt>
        </Note>
      </ScrollView>

      <Sheet visible={ask?.kind === 'where'} onClose={() => setAsk(null)} title={t('settings:s14.whereTitle')}>
        <ListGroup style={styles.flat}>
          <ListRow icon="archive" title={t('settings:s14.toFolder')} subtitle={t('settings:s14.toFolderHint')} chevron onPress={() => void backUp('folder')} testID="to-folder" />
          <ListRow icon="share" title={t('settings:s14.share')} subtitle={t('settings:s14.shareHint')} chevron onPress={() => void backUp('share')} testID="to-share" />
        </ListGroup>
      </Sheet>

      <ConfirmDialog
        visible={ask?.kind === 'didSave'}
        title={t('settings:s14.didSaveTitle')}
        body={t('settings:s14.didSaveBody')}
        cancelLabel={t('settings:s14.didSaveNo')}
        confirmLabel={t('settings:s14.didSaveYes')}
        onCancel={() => setAsk(null)}
        onConfirm={() => {
          if (ask?.kind === 'didSave') backupActions.confirmShared(ask.made);
          setAsk(null);
          showToast({ message: t('settings:s14.saved'), icon: 'check' });
        }}
      />

      <ConfirmDialog
        visible={ask?.kind === 'password'}
        title={t('settings:s14.passwordTitle')}
        body={t('settings:s14.passwordBody')}
        confirmLabel={t('settings:s14.open')}
        confirmDisabled={!restorePw}
        busy={busy}
        onCancel={() => setAsk(null)}
        onConfirm={() => {
          if (ask?.kind === 'password') void openFile(ask.file, restorePw);
        }}
      >
        <TextField
          label={t('settings:s14.passwordLabel')}
          value={restorePw}
          onChangeText={setRestorePw}
          secureTextEntry
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          error={ask?.kind === 'password' ? ask.error : undefined}
          testID="restore-password"
        />
      </ConfirmDialog>

      <ConfirmDialog
        visible={ask?.kind === 'replace'}
        title={t('settings:s14.replaceTitle')}
        body={
          ask?.kind === 'replace'
            ? `${t('settings:s14.replaceBody', { date: dayLabel(ask.opened.createdAt) })} ${t('settings:s14.replaceCounts', { results: t('settings:s14.resultsCount', { count: ask.opened.counts.results }), designs: t('settings:s14.designsCount', { count: ask.opened.counts.designs }) })}`
            : undefined
        }
        confirmLabel={t('settings:s14.replace')}
        destructive
        onCancel={() => {
          // "No": the staged photos / videos go; the phone's data was never touched.
          staged.current = false;
          backupActions.cancelRestore();
          setAsk(null);
        }}
        onConfirm={() => {
          if (ask?.kind === 'replace') void replace(ask.opened);
        }}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center' },
  big: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tile: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  flat: { marginHorizontal: 0 },
});
