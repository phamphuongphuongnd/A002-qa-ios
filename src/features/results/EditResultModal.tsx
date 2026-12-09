/**
 * S-12 "Edit" (mockup "Edit result": × · title · Save): the result form full screen. × / Back with changes →
 * "Discard changes?". Save → updateResult; field errors stay on the form. Saved once (savingRef, A006 B-70).
 */
import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { draftChanged, type ResultDraft, type ResultFieldError } from '@/domain/results';
import type { ResultRow } from '@/db/types';
import { t } from '@/i18n';
import { appDeps, useForSuggestions } from '@/services/app';
import { updateResult } from '@/services/results';
import { useTheme } from '@/theme';
import { DiscardDialog, TextButton, showToast } from '@/ui';

import { AppBar } from '../settings/AppBar';
import { ResultForm } from './ResultForm';

export const draftOf = (r: Pick<ResultRow, 'person' | 'occasion' | 'drawnOn' | 'date' | 'note'>): ResultDraft => ({
  person: r.person,
  occasion: r.occasion ?? null,
  drawnOn: r.drawnOn ?? null,
  date: r.date,
  note: r.note,
});

export function EditResultModal({ result, onClose }: { result: ResultRow; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [initial] = useState(() => draftOf(result));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<ResultFieldError[]>([]);
  const [asking, setAsking] = useState(false);
  const saving = useRef(false);
  const people = useForSuggestions('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const dirty = draftChanged(draft, initial);

  const close = () => (dirty ? setAsking(true) : onClose());
  const save = () => {
    if (saving.current) return;
    saving.current = true;
    const out = updateResult(appDeps, result.id, draft);
    if (!out.ok) {
      saving.current = false;
      setErrors(out.errors);
      return;
    }
    showToast({ message: t('results:s12.updated') });
    onClose();
  };

  return (
    <Modal visible animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.root, { backgroundColor: colors.paper }]}>
        <AppBar left="close" onLeft={close} title={t('results:s12.editTitle')} right={<TextButton label={t('common:actions.save')} onPress={save} testID="edit-save" />} />
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
          <ResultForm
            draft={draft}
            people={people}
            errors={errors}
            onChange={(d) => {
              setDraft(d);
              if (errors.length) setErrors([]);
            }}
          />
        </ScrollView>
        <DiscardDialog visible={asking} onKeep={() => setAsking(false)} onDiscard={() => (setAsking(false), onClose())} />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { paddingHorizontal: 16, paddingTop: 4, maxWidth: 600, width: '100%', alignSelf: 'center' },
});
