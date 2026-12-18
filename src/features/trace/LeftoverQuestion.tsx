/**
 * The question of LeftoverTimelapse.tsx. "Make video" makes the video from the frames (progress in the dialog, "Cancel"
 * throws the recording away) and opens S-09 on it; "Open video" opens S-09 on the video nobody saved; a tap outside keeps
 * it for the next start; "Discard" deletes it.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { formatDuration } from '@/domain/results';
import { t } from '@/i18n';
import { parseDesignRef, routes } from '@/routes';
import { dropVideoFiles, type Leftover } from '@/timelapse/leftover';
import type { TimelapseRecorder } from '@/timelapse/recorder';
import { cleanupOrphanFrames, recoverTimelapse } from '@/timelapse/useTimelapse';
import { ConfirmDialog, showToast } from '@/ui';

import { makingPercent } from './model';

type Stage = 'ask' | 'making' | 'failed';

/** Drops the recording (frames or finished video) the question is about. */
function discard(left: Leftover): void {
  if (left.video) dropVideoFiles(left.video);
  // Everything in the frames' folder: nothing else is kept (the newest recording is not "kept" here).
  else cleanupOrphanFrames();
}

export function LeftoverQuestion({ left, onDone }: { left: Leftover; onDone: () => void }) {
  const [stage, setStage] = useState<Stage>('ask');
  const [percent, setPercent] = useState(0);
  const recorder = useRef<TimelapseRecorder | null>(null);
  const design = parseDesignRef(left.designRef ?? undefined);
  const length = formatDuration(left.durationMs);

  // Leaving while the video is being made (the dialog is gone): nothing listens any more.
  useEffect(
    () => () => {
      recorder.current = null;
    },
    [],
  );

  const open = (video: string) => {
    onDone();
    router.push(routes.timelapse(`file://${video}`, design ?? undefined));
  };

  const make = () => {
    const r = recoverTimelapse(left);
    if (!r) {
      onDone();
      return showToast({ message: t('trace:s05.noTimelapse'), tone: 'error' });
    }
    recorder.current = r;
    setStage('making');
    r.subscribe((s) => {
      if (recorder.current !== r) return;
      setPercent(makingPercent(s.progress));
      if (s.state === 'failed') setStage('failed');
      if (s.state === 'done' && s.result) {
        recorder.current = null;
        open(s.result.path);
      }
    });
  };

  if (stage === 'making')
    return (
      <ConfirmDialog
        visible
        single
        title={t('trace:s09.recover.making')}
        body={t('trace:s09.recover.makingBody', { value: percent })}
        confirmLabel={t('trace:s09.cancel')}
        destructive
        onCancel={() => undefined}
        onConfirm={() => {
          const r = recorder.current;
          recorder.current = null;
          r?.cancel();
          discard(left);
          onDone();
        }}
      />
    );
  if (stage === 'failed')
    return (
      <ConfirmDialog
        visible
        title={t('trace:s09.failedTitle')}
        body={t('trace:s09.failedBody')}
        cancelLabel={t('trace:s09.discard')}
        confirmLabel={t('trace:s09.tryAgain')}
        onCancel={() => {
          recorder.current?.discard();
          recorder.current = null;
          onDone();
        }}
        onConfirm={() => {
          setStage('making');
          void recorder.current?.retry();
        }}
      />
    );
  return (
    <ConfirmDialog
      visible
      title={t('trace:s09.recover.title')}
      body={left.video ? t('trace:s09.recover.bodyVideo') : t('trace:s09.recover.body', { length })}
      onDismiss={onDone}
      cancelLabel={t('trace:s09.discard')}
      confirmLabel={t(left.video ? 'trace:s09.recover.open' : 'trace:s09.recover.make')}
      onCancel={() => {
        discard(left);
        onDone();
      }}
      onConfirm={() => (left.video ? open(left.video) : make())}
    />
  );
}
