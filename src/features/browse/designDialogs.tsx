import { useState } from 'react';

import { MAX_DESIGN_NAME_LENGTH } from '@/domain/userDesigns';
import { t } from '@/i18n';
import { appDeps } from '@/services/app';
import { deleteDesign, renameDesign } from '@/services/designs';
import { ConfirmDialog, haptics, showToast, TextField } from '@/ui';

export type DesignDialog = { kind: 'rename' | 'delete'; id: number; name: string } | null;

/**
 * Rename / Delete of an imported design (S-10 "⋯" and S-04b "⋯"; product.md §3.9). Rename: same rules as a new name
 * (1–40 characters, unique — a clash gets " (2)"). Delete asks first; its results keep their photo ("Deleted design").
 */
export function DesignDialogs({ dialog, onClose, onDeleted }: { dialog: DesignDialog; onClose: () => void; onDeleted?: () => void }) {
  if (!dialog) return null;
  if (dialog.kind === 'rename') return <RenameDialog key={`r${dialog.id}`} id={dialog.id} name={dialog.name} onClose={onClose} />;
  return (
    <ConfirmDialog
      visible
      title={t('library:deleteDesign.title', { name: dialog.name })}
      body={t('library:deleteDesign.body')}
      confirmLabel={t('library:deleteDesign.confirm')}
      destructive
      onCancel={onClose}
      onConfirm={() => {
        onClose();
        onDeleted?.();
        deleteDesign(appDeps, dialog.id);
        showToast({ message: t('library:deleteDesign.done'), icon: 'trash' });
      }}
    />
  );
}

function RenameDialog({ id, name, onClose }: { id: number; name: string; onClose: () => void }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | undefined>();
  const save = () => {
    const r = renameDesign(appDeps, id, value);
    if (!r.ok) {
      haptics.error();
      setError(r.error === 'empty' ? t('library:rename.errorEmpty') : t('library:rename.errorTooLong'));
      return;
    }
    onClose();
  };
  return (
    <ConfirmDialog visible title={t('library:rename.title')} confirmLabel={t('library:rename.save')} onCancel={onClose} onConfirm={save}>
      <TextField
        testID="rename-field"
        label={t('library:rename.label')}
        value={value}
        onChangeText={(v) => {
          setValue(v);
          setError(undefined);
        }}
        error={error}
        maxLength={MAX_DESIGN_NAME_LENGTH}
        showCount
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
      />
    </ConfirmDialog>
  );
}
