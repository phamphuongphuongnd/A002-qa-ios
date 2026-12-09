/**
 * The result form of S-08 / S-09 / S-12 Edit (mockup `saveForm`): For (chips of names used + "Me" + "Someone else"),
 * Occasion (6 chips), Drawn on (Hand / Paper / Other), Date (today, never later — in-app calendar), Note (≤ 500).
 * Controlled by `draft` / `onChange`; the free-text inputs are uncontrolled (`defaultValue`) so a fast typist on iOS
 * never sees letters swap (A006 B-101). 3C (S-08 / S-09) can use it as is.
 */
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { localDate } from '@/domain/dates';
import { DRAWN_ON, MAX_NOTE_LENGTH, MAX_PERSON_LENGTH, RESULT_OCCASIONS, charCount, personSuggestions, type ResultDraft, type ResultFieldError } from '@/domain/results';
import type { DrawnOn } from '@/domain/types';
import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { Chip, ChipRow, Icon, IconButton, Segmented, Sheet, TextField, Txt, type IconName } from '@/ui';

import { canGoNext, monthGrid, monthOfIso, shiftMonth, WEEKDAYS } from './calendar';
import { calendarTitle, dayLabel, drawnOnLabel, occasionLabel } from './labels';

const DRAWN_ICON: Record<DrawnOn, IconName | undefined> = { hand: 'hand', paper: 'paper', other: undefined };

export function ResultForm({
  draft,
  onChange,
  people,
  errors = [],
  today = localDate(new Date()),
}: {
  draft: ResultDraft;
  onChange: (d: ResultDraft) => void;
  /** Names for the "For" chips, newest first ("Me" is added first). */
  people: readonly string[];
  errors?: readonly ResultFieldError[];
  today?: string;
}) {
  const { space } = useTheme();
  const set = (patch: Partial<ResultDraft>) => onChange({ ...draft, ...patch });
  const err = (f: ResultFieldError['field']) => errors.find((e) => e.field === f);

  return (
    <View style={{ gap: space[4] }}>
      <PersonField value={draft.person} people={people} onChange={(person) => set({ person })} error={!!err('person')} />

      <Field label={t('results:form.occasion')}>
        <ChipRow wrap>
          {RESULT_OCCASIONS.map((o) => (
            <Chip key={o} label={occasionLabel(o)} selected={draft.occasion === o} onPress={() => set({ occasion: draft.occasion === o ? null : o })} testID={`occasion-${o}`} />
          ))}
        </ChipRow>
      </Field>

      <Field label={t('results:form.drawnOn')}>
        <Segmented<DrawnOn | ''>
          accessibilityLabel={t('results:form.drawnOn')}
          options={DRAWN_ON.map((d) => ({ value: d, label: drawnOnLabel(d), icon: DRAWN_ICON[d] }))}
          value={draft.drawnOn ?? ''}
          onChange={(v) => set({ drawnOn: v === '' ? null : v })}
        />
      </Field>

      <DateField value={draft.date} max={today} onChange={(date) => set({ date })} error={err('date')?.code === 'future'} />

      <TextField
        label={t('results:form.note')}
        defaultValue={draft.note}
        onChangeText={(note) => set({ note })}
        placeholder={t('results:form.notePlaceholder')}
        multiline
        maxLength={MAX_NOTE_LENGTH + 50}
        error={charCount(draft.note) > MAX_NOTE_LENGTH ? t('results:form.tooLong', { max: MAX_NOTE_LENGTH }) : undefined}
        testID="note-input"
      />
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Txt variant="label">
        {label}
      </Txt>
      {children}
    </View>
  );
}

/** "For": chips (Me, names used) + "Someone else" → a name field with matching chips under it (mockup typing state). */
function PersonField({ value, people, onChange, error }: { value: string; people: readonly string[]; onChange: (v: string) => void; error: boolean }) {
  const chips = useMemo(() => personSuggestions(people, ''), [people]);
  const known = !value.trim() || chips.some((c) => c.toLowerCase() === value.trim().toLowerCase());
  const [typing, setTyping] = useState(!known);
  const [typed, setTyped] = useState(known ? '' : value);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const matches = useMemo(() => (typing ? personSuggestions(people, typed) : []), [people, typed, typing]);

  if (typing) {
    return (
      <View style={styles.field}>
        <TextField
          ref={input}
          label={t('results:form.for')}
          defaultValue={typed}
          autoFocus={!value}
          autoCapitalize="words"
          placeholder={t('results:form.personPlaceholder')}
          maxLength={MAX_PERSON_LENGTH + 10}
          onChangeText={(v) => {
            setTyped(v);
            onChange(v);
          }}
          error={error || charCount(typed.trim()) > MAX_PERSON_LENGTH ? t('results:form.tooLong', { max: MAX_PERSON_LENGTH }) : undefined}
          testID="person-input"
        />
        {matches.length ? (
          <ChipRow wrap>
            {matches.map((n) => (
              <Chip
                key={n}
                label={n}
                onPress={() => {
                  onChange(n);
                  setTyping(false);
                }}
              />
            ))}
          </ChipRow>
        ) : null}
      </View>
    );
  }
  return (
    <Field label={t('results:form.for')}>
      <ChipRow wrap>
        {chips.map((n) => {
          const on = n.toLowerCase() === value.trim().toLowerCase();
          return <Chip key={n} label={n} selected={on} onPress={() => onChange(on ? '' : n)} testID={`person-${n}`} />;
        })}
        <Chip
          label={t('results:form.someoneElse')}
          icon="plus"
          onPress={() => {
            setTyped('');
            onChange('');
            setTyping(true);
          }}
          testID="person-someone-else"
        />
      </ChipRow>
    </Field>
  );
}

/** "Date" input (calendar icon + "8 Dec 2026") → calendar sheet; days after `max` cannot be picked. */
function DateField({ value, max, onChange, error }: { value: string; max: string; onChange: (v: string) => void; error: boolean }) {
  const { colors, radius, space } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Txt variant="label">
        {t('results:form.date')}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('results:form.date')}, ${dayLabel(value)}`}
        accessibilityHint={t('results:form.pickDate')}
        onPress={() => setOpen(true)}
        testID="date-field"
        style={[styles.input, { backgroundColor: colors.paperRaised, borderColor: error ? colors.danger : colors.lineStrong, borderRadius: radius.md, paddingHorizontal: space[4], gap: space[2] }]}
      >
        <Icon name="calendar" size={20} color={colors.inkMuted} />
        <Txt style={{ flex: 1 }}>{dayLabel(value)}</Txt>
      </Pressable>
      {error ? (
        <Txt variant="bodySm" color="dangerText">
          {t('results:form.futureDate')}
        </Txt>
      ) : null}
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('results:form.pickDate')}>
        <Calendar
          value={value}
          max={max}
          onPick={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
      </Sheet>
    </View>
  );
}

export function Calendar({ value, max, onPick }: { value: string; max: string; onPick: (iso: string) => void }) {
  const { colors, radius } = useTheme();
  const [shown, setShown] = useState(() => monthOfIso(value <= max ? value : max));
  const weeks = monthGrid(shown.year, shown.month0, max);
  const next = canGoNext(shown, max);
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.calHead}>
        <IconButton icon="chevL" accessibilityLabel={t('results:form.prevMonth')} onPress={() => setShown((s) => shiftMonth(s, -1))} />
        <Txt variant="heading" align="center" style={{ flex: 1 }} accessibilityRole="header">
          {calendarTitle(shown.year, shown.month0)}
        </Txt>
        <IconButton icon="chevR" accessibilityLabel={t('results:form.nextMonth')} disabled={!next} onPress={() => setShown((s) => shiftMonth(s, 1))} />
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d, i) => (
          <Txt key={i} variant="caption" color="inkMuted" align="center" style={styles.cell} importantForAccessibility="no">
            {d}
          </Txt>
        ))}
      </View>
      {weeks.map((w, wi) => (
        <View key={wi} style={styles.week}>
          {w.map((c, ci) =>
            c ? (
              <Pressable
                key={ci}
                disabled={c.disabled}
                onPress={() => onPick(c.iso)}
                accessibilityRole="button"
                accessibilityLabel={dayLabel(c.iso)}
                accessibilityState={{ selected: c.iso === value, disabled: c.disabled }}
                style={[styles.cell, styles.day]}
                testID={`day-${c.iso}`}
              >
                <View style={[styles.dayIn, { borderRadius: radius.pill }, c.iso === value && { backgroundColor: colors.henna }, c.iso === max && c.iso !== value && { borderWidth: 1.5, borderColor: colors.henna }]}>
                  <Txt variant="label" maxFontSizeMultiplier={1.4} style={{ color: c.iso === value ? colors.onHenna : c.disabled ? colors.line : colors.ink }}>
                    {c.day}
                  </Txt>
                </View>
              </Pressable>
            ) : (
              <View key={ci} style={styles.cell} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  input: { minHeight: 52, flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  calHead: { flexDirection: 'row', alignItems: 'center' },
  week: { flexDirection: 'row' },
  cell: { flex: 1 },
  day: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  dayIn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
