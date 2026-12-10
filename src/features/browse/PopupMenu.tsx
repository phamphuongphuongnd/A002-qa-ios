import { useCallback, useState, type ComponentRef } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { t } from '@/i18n';
import { FONT_FAMILY, useTheme } from '@/theme';
import { Icon, Txt, type IconName } from '@/ui';

export interface MenuItem {
  key: string;
  label: string;
  icon?: IconName;
  /** Sort menu: the current choice (check + henna-text, bold). */
  selected?: boolean;
  danger?: boolean;
  onPress: () => void;
}

const MENU_W = 220;
const ITEM_H = 48;

/**
 * Small menu next to the button that opened it (mockup `ht-menu`: sort "Featured ▾", S-10 card "⋯", S-04b "⋯"). A
 * transparent Modal over the whole window (status bar included, so window coordinates of `measureInWindow` match):
 * scrim tap / Back closes, an item closes then runs. Placed under the anchor, right-aligned, flipped above when it
 * would leave the screen. Usage: `const anchor = useRef<View>(null); const menu = useMenu(); <View ref={anchor} …/>;
 * menu.open(items, anchor.current); {menu.element}`.
 */
export type MenuAnchor = ComponentRef<typeof View>;

export function useMenu() {
  const [state, setState] = useState<{ items: MenuItem[]; x: number; y: number; h: number } | null>(null);
  const open = useCallback((items: MenuItem[], node?: MenuAnchor | null) => {
    if (!node) {
      setState({ items, x: 0, y: 0, h: 0 });
      return;
    }
    node.measureInWindow((x, y, w, h) => setState({ items, x: x + w, y, h }));
  }, []);
  const close = useCallback(() => setState(null), []);
  const element = state ? <MenuModal {...state} onClose={close} /> : null;
  return { open, close, element, isOpen: !!state };
}

function MenuModal({ items, x, y, h, onClose }: { items: MenuItem[]; x: number; y: number; h: number; onClose: () => void }) {
  const { colors, radius, shadows, space } = useTheme();
  const win = useWindowDimensions();
  const scale = Math.min(win.fontScale, 2);
  const width = Math.min(win.width - 32, MENU_W * Math.max(1, Math.min(scale, 1.6)));
  const height = items.length * ITEM_H * Math.max(1, scale) + 12;
  const left = Math.max(16, Math.min(x - width, win.width - 16 - width));
  const below = y + h + 4;
  const top = below + height > win.height - 24 ? Math.max(24, y - height - 4) : below;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common:ui.close')} importantForAccessibility="no" accessible={false} />
      <View accessibilityViewIsModal style={[styles.menu, { left, top, width, backgroundColor: colors.paperRaised, borderRadius: radius.lg, boxShadow: shadows.sheet }]}>
        {items.map((it) => {
          const fg = it.danger ? colors.dangerText : it.selected ? colors.hennaText : colors.ink;
          return (
            <Pressable
              key={it.key}
              accessibilityRole="menuitem"
              accessibilityState={it.selected != null ? { selected: it.selected } : undefined}
              accessibilityLabel={it.label}
              onPress={() => {
                onClose();
                it.onPress();
              }}
              style={({ pressed }) => [styles.item, { paddingHorizontal: space[4], gap: space[3], backgroundColor: pressed ? colors.paperSunken : 'transparent' }]}
            >
              {it.selected != null ? (
                <View style={styles.icon}>{it.selected ? <Icon name="check" size={20} color={fg} /> : null}</View>
              ) : it.icon ? (
                <Icon name={it.icon} size={20} color={fg} />
              ) : null}
              <Txt variant="body" style={[styles.label, { color: fg }, it.selected ? styles.bold : null]}>
                {it.label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  menu: { position: 'absolute', paddingVertical: 6 },
  item: { minHeight: ITEM_H, flexDirection: 'row', alignItems: 'center' },
  icon: { width: 20 },
  label: { flexShrink: 1, fontFamily: FONT_FAMILY[500] },
  bold: { fontFamily: FONT_FAMILY[700] },
});
