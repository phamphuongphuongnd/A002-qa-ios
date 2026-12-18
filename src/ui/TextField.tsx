import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { MAX_FONT_SCALE, useTheme } from '@/theme';

import { Icon, type IconName } from './icons/Icon';
import { Txt } from './Txt';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Grey line under the field ("If you forget it, the backup can't be opened."). */
  help?: string;
  /** Error line (danger-text with an alert icon); also turns the border red. */
  error?: string;
  leadingIcon?: IconName;
  /** "12 / 40" under a field with maxLength. */
  showCount?: boolean;
  /** Inside the box on the right (S-14 show / hide password button). */
  trailing?: ReactNode;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

/**
 * Text field (mockup Inputs › Text field): label above, 52 dp box (paper-raised, 1 px line-strong, radius-md); focus =
 * 2 px henna border; error = danger-text border + message. Multiline grows (S-08 Note). Text scales to 200 %.
 */
export function TextField({ label, help, error, leadingIcon, showCount, trailing, style, multiline, value, maxLength, onFocus, onBlur, ref, ...rest }: TextFieldProps) {
  const { colors, radius, space, type } = useTheme();
  const [focused, setFocused] = useState(false);
  const border = error ? colors.dangerText : focused ? colors.henna : colors.lineStrong;
  return (
    <View style={[{ gap: space[2] }, style]}>
      <Txt variant="label">{label}</Txt>
      <View
        style={[
          styles.box,
          multiline && styles.multi,
          { borderColor: border, borderWidth: focused || error ? 2 : 1, borderRadius: radius.md, backgroundColor: colors.paperRaised, paddingHorizontal: space[3] + (focused || error ? 0 : 1) },
        ]}
      >
        {leadingIcon ? <Icon name={leadingIcon} size={20} color={colors.inkMuted} /> : null}
        <TextInput
          ref={ref}
          {...rest}
          value={value}
          maxLength={maxLength}
          multiline={multiline}
          accessibilityLabel={label}
          accessibilityHint={error ?? help}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          placeholderTextColor={colors.inkMuted}
          selectionColor={colors.henna}
          cursorColor={colors.henna}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[type.body, styles.input, { color: colors.ink }, multiline && styles.inputMulti]}
        />
        {trailing}
      </View>
      {error ? (
        <View style={styles.msg} accessibilityLiveRegion="polite">
          <Icon name="alert" size={16} color={colors.dangerText} />
          <Txt variant="bodySm" color="dangerText" style={{ flex: 1 }}>
            {error}
          </Txt>
        </View>
      ) : help || (showCount && maxLength) ? (
        <View style={styles.msg}>
          <Txt variant="bodySm" color="inkMuted" style={{ flex: 1 }}>
            {help ?? ''}
          </Txt>
          {showCount && maxLength ? (
            <Txt variant="caption" color="inkMuted">
              {`${value?.length ?? 0} / ${maxLength}`}
            </Txt>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  multi: { alignItems: 'flex-start', minHeight: 96, paddingVertical: 10 },
  input: { flex: 1, paddingVertical: 12, minHeight: 48 },
  inputMulti: { textAlignVertical: 'top', paddingVertical: 2 },
  msg: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
