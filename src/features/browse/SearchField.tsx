import { useRef, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { t } from '@/i18n';
import { MAX_FONT_SCALE, useTheme } from '@/theme';
import { Icon, IconButton } from '@/ui';

/**
 * S-02 search (mockup `ht-search`): paper-sunken box, 🔍, placeholder "Search designs (lotus, paisley…)", ✕ when typed.
 * Search runs on every keystroke (48 designs, pure filter).
 */
export function SearchField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { colors, radius, space, type } = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <View style={[styles.box, { marginHorizontal: space[4], borderRadius: radius.md, backgroundColor: colors.paperSunken, paddingLeft: 14 }]}>
      <Icon name="search" size={22} color={colors.inkMuted} />
      <TextInput
        ref={input}
        testID="library-search"
        value={value}
        onChangeText={onChange}
        placeholder={t('library:s02.search')}
        placeholderTextColor={colors.inkMuted}
        accessibilityLabel={t('library:s02.searchLabel')}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        maxLength={60}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        selectionColor={colors.henna}
        style={[styles.input, { ...type.body, color: colors.ink }]}
      />
      {value ? (
        <IconButton
          icon="close"
          accessibilityLabel={t('library:s02.clearSearch')}
          onPress={() => {
            onChange('');
            input.current?.focus();
          }}
        />
      ) : (
        <View style={styles.pad} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minHeight: 48, paddingVertical: 8, textAlignVertical: 'center' },
  pad: { width: 4 },
});
