import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONT_FAMILY, useTheme } from '@/theme';

import { Icon, type IconName } from './icons/Icon';
import { TOUCH_MIN } from './touch';
import { Txt } from './Txt';

export interface ToastAction {
  label: string;
  onPress: () => void;
}

export interface ToastOptions {
  message: string;
  /** Leading icon (default check). */
  icon?: IconName | null;
  /** One action ("Open settings" on "Can't save to Photos…"). */
  action?: ToastAction;
  /** ms; default 2000 (product.md §5.0), longer with a screen reader or an action. */
  duration?: number;
  /** 'trace' = the dark pill drawn over the camera / lightbox (fixed colours). */
  tone?: 'default' | 'trace' | 'error';
}

type ToastState = (ToastOptions & { id: number }) | null;
let toast: ToastState = null;
let toastId = 0;
let offset: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/**
 * Short message at the bottom (product.md §5.0: toast 2 s). Replaces the one showing.
 * `showToast({ message: t('library:toast.favoriteAdded') })` · `showToast({ message, tone: 'trace' })` on S-05.
 */
export function showToast(options: ToastOptions): void {
  toast = { ...options, id: ++toastId };
  emit();
}

export function hideToast(): void {
  toast = null;
  emit();
}

/** Tab bar height + a gap: the offset for tab screens (mockup: toast sits above the tab bar). */
export const TAB_TOAST_OFFSET = 72 + 12;

/** While this screen is focused, keep the toast `px` above the bottom safe area (default 16). */
export function useToastOffset(px: number) {
  useFocusEffect(
    useCallback(() => {
      offset = px;
      emit();
      return () => {
        offset = null;
        emit();
      };
    }, [px]),
  );
}

/** The toast card (mockup Feedback › Toast): toast-bg / on-toast pill, icon, message, optional action. */
export function ToastCard({ message, icon = 'check', action, tone = 'default', onDismiss, style }: ToastOptions & { onDismiss?: () => void; style?: StyleProp<ViewStyle> }) {
  const { colors, fixed, radius, shadows, space } = useTheme();
  const bg = tone === 'trace' ? fixed.traceScrim : tone === 'error' ? colors.danger : colors.toastBg;
  const fg = tone === 'trace' ? fixed.traceInk : tone === 'error' ? colors.onDanger : colors.onToast;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.card, { backgroundColor: bg, borderRadius: radius.lg, boxShadow: shadows.sheet, paddingLeft: space[4], gap: space[2] }, style]}>
      {icon ? <Icon name={tone === 'error' && icon === 'check' ? 'alert' : icon} size={20} color={fg} /> : null}
      <Pressable onPress={onDismiss} disabled={!onDismiss} accessible={false} style={styles.msg}>
        <Txt variant="bodySm" maxFontSizeMultiplier={1.5} style={{ color: fg, fontFamily: FONT_FAMILY[600] }}>
          {message}
        </Txt>
      </Pressable>
      {action ? (
        <Pressable
          onPress={() => {
            onDismiss?.();
            action.onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={({ pressed }) => [styles.act, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Txt variant="label" maxFontSizeMultiplier={1.5} style={{ color: tone === 'default' ? colors.turmeric : fg, textDecorationLine: tone === 'default' ? 'none' : 'underline' }}>
            {action.label}
          </Txt>
        </Pressable>
      ) : (
        <View style={{ width: space[2] }} />
      )}
    </View>
  );
}

/** Mounted once at the app root (AppRoot does it). */
export function ToastHost() {
  const s = useSyncExternalStore(subscribe, () => toast);
  const extra = useSyncExternalStore(subscribe, () => offset);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!s) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    AccessibilityInfo.announceForAccessibility(s.action ? `${s.message}. ${s.action.label}` : s.message);
    void (async () => {
      const base = s.duration ?? (s.action ? 4000 : 2000);
      let ms = base;
      try {
        if (await AccessibilityInfo.isScreenReaderEnabled()) ms = Math.max(base * 2, 6000);
      } catch {
        // keep base
      }
      if (!cancelled) timer = setTimeout(() => toast?.id === s.id && hideToast(), ms);
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [s]);

  if (!s) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host]}>
      <ToastCard {...s} onDismiss={hideToast} style={{ marginBottom: insets.bottom + (extra ?? 16) }} />
    </View>
  );
}

const styles = StyleSheet.create({
  host: { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 16 },
  card: { maxWidth: 520, minHeight: TOUCH_MIN, flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  msg: { flexShrink: 1, paddingVertical: 10 },
  act: { minHeight: TOUCH_MIN, minWidth: TOUCH_MIN, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center' },
});
