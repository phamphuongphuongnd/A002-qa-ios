import { router, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { cellBasis, useTheme } from '@/theme';

import { Button, IconButton } from './Button';
import { formSheetMaxHeight, sheetRoom, useKeyboardOverlap, useRevealFocused } from './keyboard';
import { Txt } from './Txt';

// ---------------------------------------------------------------- Confirm dialog

export interface DialogCardProps {
  title: string;
  body?: string;
  /** Safe action, LEFT (product.md §5.0). Default "Cancel". */
  cancelLabel?: string;
  /** Action, RIGHT: red when `destructive`, else primary. */
  confirmLabel: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** Only one button (S-09 "Not enough storage" → OK): no cancel button. */
  single?: boolean;
  busy?: boolean;
  confirmDisabled?: boolean;
  /** Extra content between text and buttons (password field of S-14). */
  children?: ReactNode;
}

/**
 * Dialog card (mockup Feedback › Dialog): radius-xl, title in `title` (Fraunces), body ink-muted, safe ghost button
 * left, action right (danger red when destructive). At large text the two buttons go under each other.
 */
export function DialogCard({ title, body, cancelLabel, confirmLabel, destructive, onCancel, onConfirm, single, busy, confirmDisabled, children }: DialogCardProps) {
  const { colors, radius, shadows, space } = useTheme();
  const cell = { flexGrow: 1, flexBasis: cellBasis(useWindowDimensions().fontScale, 110) };
  return (
    <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: colors.paperRaised, borderRadius: radius.xl, boxShadow: shadows.sheet, padding: space[6], gap: space[3] }]}>
      <Txt accessibilityRole="header" variant="title">
        {title}
      </Txt>
      {body ? <Txt color="inkMuted">{body}</Txt> : null}
      {children}
      <View style={styles.acts}>
        {single ? null : <Button variant="ghost" label={cancelLabel ?? t('common:actions.cancel')} onPress={onCancel} disabled={busy} style={cell} block />}
        <Button variant={destructive ? 'danger' : 'primary'} label={confirmLabel} onPress={onConfirm} loading={busy} disabled={confirmDisabled} style={cell} block />
      </View>
    </View>
  );
}

/**
 * Confirm dialog: safe button left, destructive (red) right; scrim tap / back = cancel, or `onDismiss` when both buttons do
 * something that must be meant (product.md §5.0).
 * `<ConfirmDialog visible={open} title="Delete this result?" body="… Copies already saved to Photos are not deleted."
 *   confirmLabel="Delete" destructive onCancel={…} onConfirm={…} />`
 */
export function ConfirmDialog({ visible, onDismiss, ...card }: DialogCardProps & { visible: boolean; onDismiss?: () => void }) {
  const { colors } = useTheme();
  const dismiss = card.busy ? undefined : (onDismiss ?? card.onCancel);
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={dismiss}>
      <DialogLayer scrim={colors.scrim} onCancel={dismiss}>
        <DialogCard {...card} />
      </DialogLayer>
    </Modal>
  );
}

function DialogLayer({ scrim, onCancel, children }: { scrim: string; onCancel?: () => void; children: ReactNode }) {
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.center}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} onPress={onCancel} accessible={false} importantForAccessibility="no" />
      {children}
    </KeyboardAvoidingView>
  );
}

/** "Discard changes?" — Keep editing (left) / Discard (red, right). Screens with their own wording pass `title` / `body`. */
export function DiscardDialog({ visible, onKeep, onDiscard, title, body }: { visible: boolean; onKeep: () => void; onDiscard: () => void; title?: string; body?: string }) {
  return (
    <ConfirmDialog
      visible={visible}
      title={title ?? t('common:ui.discardTitle')}
      body={body}
      cancelLabel={t('common:ui.keepEditing')}
      confirmLabel={t('common:ui.discard')}
      destructive
      onCancel={onKeep}
      onConfirm={onDiscard}
    />
  );
}

/**
 * For a route with a form (S-07 Import, S-08 presented as a route, S-12 Edit): while `dirty`, leaving (swipe down,
 * back, router.back) asks first. Render the returned element. "Discard" turns the prevention off before the blocked
 * action runs again (A008 B-47). `title` / `body`: S-08 "Discard photo?", S-07 "Discard this image?".
 */
export function useDiscardGuard(dirty: boolean, wording?: { title?: string; body?: string }): ReactNode {
  const [pending, setPending] = useState<null | (() => void)>(null);
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(dirty && !leaving, ({ repeat }) => setPending(() => repeat));
  return (
    <DiscardDialog
      visible={!!pending}
      title={wording?.title}
      body={wording?.body}
      onKeep={() => setPending(null)}
      onDiscard={() => {
        const repeat = pending;
        setPending(null);
        setLeaving(true);
        repeat?.();
      }}
    />
  );
}

// ---------------------------------------------------------------- Sheet parts

/** The sheet header grows with the text only to 130 % so the fields keep room (A010 iOS-05). */
export const SHEET_HEADER_MAX_SCALE = 1.3;

/** Sheet header: title (Fraunces `title`) + subtitle ink-muted, ✕ on the right. */
export function SheetHeader({ title, subtitle, onClose }: { title?: string; subtitle?: string; onClose?: () => void }) {
  const { space } = useTheme();
  return (
    <View style={[styles.sh, { paddingLeft: space[4] + 4 }]}>
      <View style={{ flex: 1, minWidth: 0, paddingTop: 10 }}>
        {title ? (
          <Txt accessibilityRole="header" variant="title" maxFontSizeMultiplier={SHEET_HEADER_MAX_SCALE}>
            {title}
          </Txt>
        ) : null}
        {subtitle ? (
          <Txt variant="bodySm" color="inkMuted" maxFontSizeMultiplier={SHEET_HEADER_MAX_SCALE} style={{ marginTop: 2 }}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {onClose ? <IconButton icon="close" accessibilityLabel={t('common:ui.close')} onPress={onClose} /> : null}
    </View>
  );
}

/** Sheet footer: top hairline, the buttons (S-03 "Clear all" + "Show 14 designs", S-08 Save / Save & add to Photos / Retake). */
export function SheetFooter({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, space } = useTheme();
  return <View style={[styles.sf, { borderTopColor: colors.line, paddingHorizontal: space[4], gap: space[2] }, style]}>{children}</View>;
}

/** Sheet surface (grab handle, header, body, footer) — also drawn statically in tests / a gallery. */
export function SheetSurface({
  title,
  subtitle,
  onClose,
  children,
  footer,
  grab,
  style,
}: {
  title?: string;
  subtitle?: string;
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  grab?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, radius, shadows } = useTheme();
  return (
    <View style={[styles.sheet, { backgroundColor: colors.paperRaised, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, boxShadow: shadows.sheet }, style]}>
      {grab ?? <View style={[styles.grab, { backgroundColor: colors.lineStrong }]} />}
      {title || onClose ? <SheetHeader title={title} subtitle={subtitle} onClose={onClose} /> : null}
      {children}
      {footer}
    </View>
  );
}

// ---------------------------------------------------------------- Bottom sheet (Modal)

/**
 * Bottom sheet over the current screen (S-03 Filters, S-11 "For", S-13 pickers, S-08 Save result over Trace): drag the
 * handle down, tap the scrim, ✕ / back closes it. `onClose(reason)` tells how — S-03 applies on every close; with
 * `dirty` a close first asks "Discard changes?" (S-08 → pass `discard` wording). The body scrolls; the keyboard pushes
 * it up (A008 B-72d); when little room is left the footer scrolls with the fields. Its window follows the app's bars.
 */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  dirty,
  discard,
}: {
  visible: boolean;
  /** Close for real (after the discard check). */
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /** Sticky part under the scrolling body — wrapped in SheetFooter. */
  footer?: ReactNode;
  dirty?: boolean;
  /** Wording of the discard question (default "Discard changes?"). */
  discard?: { title?: string; body?: string };
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [drag] = useState(() => new Animated.Value(height));
  const [asking, setAsking] = useState(false);
  const root = useRef<ComponentRef<typeof View>>(null);
  const keyboard = useKeyboardOverlap(root);
  const room = sheetRoom(height, keyboard.overlap, insets);
  const body = useRef<ComponentRef<typeof ScrollView>>(null);
  useRevealFocused(body, room.compact);

  useEffect(() => {
    if (visible) {
      drag.setValue(height);
      Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
    }
  }, [visible, drag, height]);

  const requestClose = () => {
    if (dirty) {
      Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
      setAsking(true);
    } else {
      Animated.timing(drag, { toValue: height, duration: 180, useNativeDriver: true }).start(() => onClose());
    }
  };

  const pan = usePanGesture({
    runOnJS: true,
    onUpdate: (e) => drag.setValue(Math.max(0, e.translationY)),
    onDeactivate: (e) => {
      if (e.translationY > 120 || e.velocityY > 900) requestClose();
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    },
  });

  const foot = footer ? <SheetFooter style={{ paddingBottom: room.compact ? 8 : room.paddingBottom - 12 }}>{footer}</SheetFooter> : null;

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={requestClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View ref={root} onLayout={keyboard.onLayout} style={[styles.bottom, { paddingBottom: room.keyboardSpace }]}>
          <Animated.View
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: drag.interpolate({ inputRange: [0, height], outputRange: [1, 0], extrapolate: 'clamp' }) }]}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} accessible={false} importantForAccessibility="no" />
          </Animated.View>
          <Animated.View style={[styles.sheetWrap, { maxHeight: room.maxHeight, transform: [{ translateY: drag }] }]}>
            <SheetSurface
              title={title}
              subtitle={subtitle}
              onClose={requestClose}
              style={!footer ? { paddingBottom: room.paddingBottom } : undefined}
              grab={
                <GestureDetector gesture={pan}>
                  <View style={styles.grabArea} accessible accessibilityRole="button" accessibilityLabel={t('common:ui.close')} accessibilityHint={t('common:ui.dragHint')} onAccessibilityTap={requestClose}>
                    <View style={[styles.grab, { backgroundColor: colors.lineStrong }]} />
                  </View>
                </GestureDetector>
              }
              footer={room.compact ? undefined : foot}
            >
              <ScrollView
                ref={body}
                bounces={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                contentContainerStyle={styles.sheetBody}
                style={{ flexGrow: 0 }}
              >
                {children}
                {room.compact ? foot : null}
              </ScrollView>
            </SheetSurface>
          </Animated.View>
          {asking ? (
            <View style={StyleSheet.absoluteFill}>
              <DialogLayer scrim="transparent" onCancel={() => setAsking(false)}>
                <DialogCard
                  title={discard?.title ?? t('common:ui.discardTitle')}
                  body={discard?.body}
                  cancelLabel={t('common:ui.keepEditing')}
                  confirmLabel={t('common:ui.discard')}
                  destructive
                  onCancel={() => setAsking(false)}
                  onConfirm={() => {
                    setAsking(false);
                    onClose();
                  }}
                />
              </DialogLayer>
            </View>
          ) : null}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ---------------------------------------------------------------- SheetFrame (route presented as a native sheet)

/**
 * Frame of a route presented as a native sheet (`presentation: 'formSheet', sheetAllowedDetents: 'fitToContents'` in
 * the root stack — S-03 Filters and S-08 Save result are routes): header, a body that scrolls once the frame reaches
 * the window height (A008 B-48), the footer always visible, a spacer for the keyboard. ✕ = router.back(); with `dirty`
 * leaving asks first (useDiscardGuard).
 */
export function SheetFrame({
  title,
  subtitle,
  footer,
  children,
  dirty = false,
  discard,
  onClose,
}: {
  title: string;
  subtitle?: string;
  footer?: ReactNode;
  children: ReactNode;
  dirty?: boolean;
  discard?: { title?: string; body?: string };
  /** Default router.back() (the guard asks first when dirty). */
  onClose?: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const root = useRef<ComponentRef<typeof View>>(null);
  const keyboard = useKeyboardOverlap(root);
  const body = useRef<ComponentRef<typeof ScrollView>>(null);
  useRevealFocused(body);
  const guard = useDiscardGuard(dirty, discard);
  const spacer = Math.max(0, keyboard.overlap - insets.bottom);
  return (
    <View ref={root} onLayout={keyboard.onLayout} style={{ maxHeight: formSheetMaxHeight(height, insets, Platform.OS), backgroundColor: colors.paperRaised }}>
      <View style={[styles.grab, { backgroundColor: colors.lineStrong }]} />
      <SheetHeader title={title} subtitle={subtitle} onClose={onClose ?? (() => router.back())} />
      <View collapsable={false} style={styles.frameScroll}>
        <ScrollView
          ref={body}
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustKeyboardInsets={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          contentContainerStyle={styles.sheetBody}
        >
          {children}
        </ScrollView>
      </View>
      {footer ? <SheetFooter style={{ paddingBottom: 8 + (spacer > 0 ? 0 : insets.bottom) }}>{footer}</SheetFooter> : null}
      <View style={{ height: spacer }} />
      {guard}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  dialog: { width: '100%', maxWidth: 420 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  sheetWrap: { width: '100%', maxWidth: 600, alignSelf: 'center' },
  sheet: { flexShrink: 1 },
  sheetBody: { paddingTop: 8, paddingHorizontal: 16, paddingBottom: 16, gap: 16 },
  frameScroll: { flexGrow: 0, flexShrink: 1, overflow: 'hidden' },
  grabArea: { alignSelf: 'stretch', alignItems: 'center', minHeight: 24, justifyContent: 'center' },
  grab: { width: 40, height: 5, borderRadius: 3, opacity: 0.7, alignSelf: 'center', marginTop: 8, marginBottom: 4 },
  sh: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingRight: 8, paddingBottom: 4 },
  sf: { paddingTop: 12, paddingBottom: 8, borderTopWidth: 1 },
});
