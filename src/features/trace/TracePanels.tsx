/**
 * Full-screen / card states of S-05 (mockup S05TraceStates): camera permission (ask / off / busy), On-hand safety
 * card, coach marks, the "⋯" menu, and the "Making your timelapse… 42 %" / "Couldn't make the video" screen (S-09).
 */
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { Button, EmptyState, Icon, Txt, type IconName } from '@/ui';

import { leftMinutes } from './model';
import { TRACE_TEXT_MAX } from './TraceControls';

// ---------------------------------------------------------------- permission / camera states

export type CameraPanel = 'ask' | 'off' | 'busy' | 'none';

const PANEL: Record<CameraPanel, { icon: IconName; title: string; body: string }> = {
  ask: { icon: 'camera', title: 'trace:s05.perm.title', body: 'trace:s05.perm.body' },
  off: { icon: 'eyeOff', title: 'trace:s05.perm.offTitle', body: 'trace:s05.perm.offBody' },
  busy: { icon: 'alert', title: 'trace:s05.perm.busyTitle', body: 'trace:s05.perm.busyBody' },
  none: { icon: 'eyeOff', title: 'trace:s05.perm.offTitle', body: 'trace:s05.perm.noCameraBody' },
};

/** `ht-tstate`: always dark (Trace never follows the theme). */
export function CameraStatePanel({
  kind,
  onAllow,
  onOpenSettings,
  onLightbox,
  onRetry,
  onBack,
}: {
  kind: CameraPanel;
  onAllow: () => void;
  onOpenSettings: () => void;
  onLightbox: () => void;
  onRetry: () => void;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const p = PANEL[kind];
  return (
    <View testID={`camera-panel-${kind}`} style={[StyleSheet.absoluteFill, styles.tstate]}>
      <ScrollView contentContainerStyle={[styles.tstateBody, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.art}>
          <Icon name={p.icon} size={44} color="#E0A77F" />
        </View>
        <Txt accessibilityRole="header" variant="title" align="center" style={{ color: '#F3E9DD', fontSize: 24, lineHeight: 30 }}>
          {t(p.title as 'trace:s05.perm.title')}
        </Txt>
        <Txt align="center" style={{ color: '#BFAE9C', marginBottom: 10 }}>
          {t(p.body as 'trace:s05.perm.body')}
        </Txt>
        <View style={styles.btns}>
          {kind === 'ask' ? <DarkButton label={t('trace:s05.perm.allow')} onPress={onAllow} testID="perm-allow" /> : null}
          {kind === 'off' ? <DarkButton label={t('trace:s05.perm.openSettings')} onPress={onOpenSettings} testID="perm-settings" /> : null}
          {kind === 'busy' ? <DarkButton label={t('common:actions.retry')} icon="rotate" onPress={onRetry} testID="perm-retry" /> : null}
          {kind === 'off' || kind === 'none' ? (
            <DarkButton ghost={kind === 'off'} label={t('trace:s05.perm.useLightbox')} icon="lightbox" onPress={onLightbox} testID="perm-lightbox" />
          ) : null}
        </View>
      </ScrollView>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('trace:s05.back')} style={[styles.panelBack, { top: insets.top + 4 }]}>
        <Icon name="back" size={24} color="#F3E9DD" />
      </Pressable>
    </View>
  );
}

function DarkButton({ label, onPress, icon, ghost, testID }: { label: string; onPress: () => void; icon?: IconName; ghost?: boolean; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.darkBtn, { backgroundColor: ghost ? 'transparent' : '#D0743A', opacity: pressed ? 0.85 : 1 }]}
    >
      {icon ? <Icon name={icon} size={22} color={ghost ? '#EBA274' : '#1A0F08'} /> : null}
      <Txt variant="label" style={{ color: ghost ? '#EBA274' : '#1A0F08', fontSize: 16 }}>
        {label}
      </Txt>
    </Pressable>
  );
}

// ---------------------------------------------------------------- cards (`ht-tcard`)

function TCard({ children, style, arrow }: { children: ReactNode; style: object; arrow?: 'right' | 'rightLow' | 'down' }) {
  return (
    <View style={[styles.tcard, style]}>
      {children}
      {arrow === 'right' ? <View style={[styles.arrow, { right: -6, top: 18 }]} /> : null}
      {arrow === 'rightLow' ? <View style={[styles.arrow, { right: -6, bottom: 18 }]} /> : null}
      {arrow === 'down' ? <View style={[styles.arrow, { bottom: -6, left: '50%', marginLeft: -7 }]} /> : null}
    </View>
  );
}

/** §3.12 first On-hand card — not blocking (the camera stays usable around it). */
export function SafetyCard({ top, onDismiss }: { top: number; onDismiss: () => void }) {
  return (
    <TCard style={{ position: 'absolute', left: 14, right: 68, top }}>
      <View testID="safety-card" accessibilityLiveRegion="polite">
        <View style={styles.cardTitle}>
          <Icon name="shield" size={20} color="#5E6B3A" />
          <Txt variant="label" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10', flexShrink: 1 }}>
            {t('trace:s05.safety.title')}
          </Txt>
        </View>
        <Txt variant="bodySm" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10' }}>
          {t('trace:s05.safety.body')}
        </Txt>
        <View style={styles.cardAct}>
          <Pressable testID="safety-ok" onPress={onDismiss} accessibilityRole="button" style={styles.cardBtn}>
            <Txt variant="label" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#FFFFFF' }}>
              {t('trace:s05.safety.ok')}
            </Txt>
          </Pressable>
        </View>
      </View>
    </TCard>
  );
}

/**
 * Coach marks (shown once): gestures card in the middle, "Pin the design" and "Lock the screen" pointing at their
 * buttons. A tap anywhere closes them (they never block for long).
 */
export function CoachMarks({ pinY, lockY, midY, onDismiss }: { pinY: number | null; lockY: number | null; midY: number; onDismiss: () => void }) {
  return (
    <Pressable
      testID="coach-marks"
      style={[StyleSheet.absoluteFill, { zIndex: 7 }]}
      onPress={onDismiss}
      accessibilityRole="button"
      accessibilityLabel={t('trace:s05.coach.dismiss')}
    >
      <TCard style={{ position: 'absolute', left: 30, right: 70, top: midY }} arrow="down">
        <Txt variant="label" align="center" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10' }}>
          {t('trace:s05.coach.gesturesTitle')}
        </Txt>
        <Txt variant="bodySm" align="center" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10' }}>
          {t('trace:s05.coach.gesturesBody')}
        </Txt>
        <View style={styles.coachIcons}>
          <Icon name="pinch" size={26} color="#9A4A1C" />
          <Icon name="rotate" size={26} color="#9A4A1C" />
        </View>
      </TCard>
      {pinY != null ? (
        // Bottom-aligned with the pin button (arrow low) so it never overlaps the lock card under it.
        <TCard style={{ position: 'absolute', right: 68, top: pinY + 52, width: 180, transform: [{ translateY: '-100%' }] }} arrow="rightLow">
          <Txt variant="label" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10' }}>
            {t('trace:s05.coach.pinTitle')}
          </Txt>
          <Txt variant="bodySm" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10' }}>
            {t('trace:s05.coach.pinBody')}
          </Txt>
        </TCard>
      ) : null}
      {lockY != null ? (
        <TCard style={{ position: 'absolute', right: 68, top: lockY - 4, width: 180 }} arrow="right">
          <Txt variant="label" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10' }}>
            {t('trace:s05.coach.lockTitle')}
          </Txt>
          <Txt variant="bodySm" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10' }}>
            {t('trace:s05.coach.lockBody')}
          </Txt>
        </TCard>
      ) : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------- "⋯" menu (`ht-menu`)

export interface MenuItem {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
}

/** Popup menu at the top-right under the "⋯" button (theme surface, like the sort menu). */
export function TraceMenu({ visible, items, top, onClose }: { visible: boolean; items: MenuItem[]; top: number; onClose: () => void }) {
  const { colors, radius, shadows } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View accessibilityRole="menu" style={[styles.menu, { top, backgroundColor: colors.paperRaised, borderRadius: radius.lg, boxShadow: shadows.sheet }]}>
        {items.map((it) => (
          <Pressable
            key={it.key}
            testID={`menu-${it.key}`}
            accessibilityRole="menuitem"
            onPress={() => {
              onClose();
              it.onPress();
            }}
            style={({ pressed }) => [styles.menuItem, { backgroundColor: pressed ? colors.paperSunken : 'transparent' }]}
          >
            <Icon name={it.icon} size={20} color={colors.henna} />
            <Txt variant="body" style={{ flexShrink: 1 }}>
              {it.label}
            </Txt>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------- making the video (S-09 "Đang ghép")

export function MakingVideo({
  percent,
  leftMs = null,
  minutes,
  seconds,
  onCancel,
}: {
  percent: number;
  /** Time left (product.md §3.8 "42% · about 3 min left"); null = too early to say. */
  leftMs?: number | null;
  minutes: number;
  seconds: number;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const r = 70;
  const c = 2 * Math.PI * r;
  return (
    <View
      testID="making-video"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.paper, zIndex: 20, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}
    >
      <View style={styles.making}>
        <View style={styles.ringBox} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
          <Svg width={160} height={160} viewBox="0 0 160 160">
            <Circle cx={80} cy={80} r={r} fill="none" stroke={colors.paperSunken} strokeWidth={10} />
            <Circle
              cx={80}
              cy={80}
              r={r}
              fill="none"
              stroke={colors.henna}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={`${(c * percent) / 100} 999`}
              transform="rotate(-90 80 80)"
            />
          </Svg>
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <Txt variant="titleLg" maxFontSizeMultiplier={1.3} style={{ fontSize: 34, lineHeight: 40 }}>
              {t('trace:s09.makingPercent', { value: percent })}
            </Txt>
          </View>
        </View>
        <Txt variant="title" align="center">
          {t('trace:s09.making')}
        </Txt>
        {leftMs === null ? null : (
          <Txt testID="making-left" variant="label" align="center">
            {leftMinutes(leftMs) === 0
              ? t('trace:s09.makingLeftSoon', { percent })
              : t('trace:s09.makingLeft', { percent, count: leftMinutes(leftMs) })}
          </Txt>
        )}
        <Txt color="inkMuted" align="center">
          {t('trace:s09.makingBody', { minutes: t('trace:s09.minutes', { count: minutes }), seconds })}
        </Txt>
      </View>
      <View style={{ paddingHorizontal: 24 }}>
        <Button testID="making-cancel" label={t('trace:s09.cancel')} variant="secondary" onPress={onCancel} block />
      </View>
    </View>
  );
}

/**
 * S-05 / S-06 without a design to draw: gone ("missing": deleted, bad link) or unreadable ("failed": the My design
 * image was removed / damaged / Skia could not decode it). Same panel, its own title; Go back.
 */
export function DesignUnavailable({ problem, onBack }: { problem: 'missing' | 'failed'; onBack: () => void }) {
  const { colors } = useTheme();
  return (
    <View testID={`design-${problem}`} style={[styles.unavailable, { backgroundColor: colors.paper }]}>
      <EmptyState
        icon="alert"
        title={t(problem === 'failed' ? 'trace:s05.loadFailed' : 'trace:s05.designNotFound')}
        body={t('trace:s05.designNotFoundBody')}
        actionLabel={t('trace:s05.goBack')}
        onAction={onBack}
      />
    </View>
  );
}

export function MakingFailed({ onRetry, onDiscard }: { onRetry: () => void; onDiscard: () => void }) {
  const { colors } = useTheme();
  return (
    <View testID="making-failed" style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.paper, zIndex: 20, padding: 24 }]}>
      <EmptyState icon="alert" title={t('trace:s09.failedTitle')} body={t('trace:s09.failedBody')} />
      <View style={{ width: '100%', maxWidth: 300, gap: 8 }}>
        <Button testID="making-retry" label={t('trace:s09.tryAgain')} icon="rotate" onPress={onRetry} block />
        <Button testID="making-discard" label={t('trace:s09.discardVideo')} variant="ghost" onPress={onDiscard} block />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  unavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  tstate: { backgroundColor: '#17110D', zIndex: 8 },
  tstateBody: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 10 },
  art: { width: 112, height: 112, borderRadius: 56, backgroundColor: '#2B2019', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  btns: { alignSelf: 'stretch', gap: 8 },
  darkBtn: { minHeight: 52, borderRadius: 999, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  panelBack: { position: 'absolute', left: 6, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  tcard: {
    backgroundColor: '#FFF8EE',
    borderRadius: 18,
    paddingTop: 14,
    paddingBottom: 12,
    paddingLeft: 16,
    paddingRight: 14,
    boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
    zIndex: 6,
  },
  arrow: { position: 'absolute', width: 14, height: 14, backgroundColor: '#FFF8EE', transform: [{ rotate: '45deg' }] },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  cardAct: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
  cardBtn: { minHeight: 48, paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#9A4A1C', alignItems: 'center', justifyContent: 'center' },
  coachIcons: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginTop: 8 },
  menu: { position: 'absolute', right: 8, minWidth: 220, maxWidth: 320, paddingVertical: 6 },
  menuItem: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  making: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 32 },
  ringBox: { width: 160, height: 160 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
