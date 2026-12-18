/**
 * Controls floating over the camera (mockup TraceControls / S05Trace: `ht-tbar`, `ht-tcol`, `ht-tbottom`, `ht-op`,
 * `ht-steprow`, `ht-caprow`, `ht-rec`, `ht-tbanner`, `ht-lockfab`, `ht-ttoast`, `ht-pal`, `ht-focus`). Always dark,
 * fixed colours (never the theme's). Trace text grows only to 130 % so the bars keep the camera clear.
 */
import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { cancelAnimation, Easing, useSharedValue, withTiming } from 'react-native-reanimated';

import { LINE_COLOR_ORDER, MAX_OPACITY, MIN_OPACITY, type LineColor } from '@/domain/overlay';
import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { ColorSwatch, haptics, Icon, TraceButton, Txt, type IconName } from '@/ui';

import { HoldToUnlock, lineColorHex, UNLOCK_HOLD_MS } from './model';

/** Trace labels stop growing at 130 % (the bars must not cover the design). */
export const TRACE_TEXT_MAX = 1.3;

const ink = '#FFFFFF';

function TText({
  children,
  style,
  variant = 'label',
  numberOfLines,
  max = TRACE_TEXT_MAX,
}: {
  children: ReactNode;
  style?: object | null;
  variant?: 'label' | 'bodySm' | 'caption';
  numberOfLines?: number;
  max?: number;
}) {
  const { fixed } = useTheme();
  return (
    <Txt variant={variant} numberOfLines={numberOfLines} maxFontSizeMultiplier={max} style={[{ color: fixed.traceInk }, style]}>
      {children}
    </Txt>
  );
}

/** Transparent round icon button on a bar (44–48 dp, trace ink). */
function BarIcon({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { fixed } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.barIcon, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon name={icon} size={24} color={fixed.traceInk} />
    </Pressable>
  );
}

// ---------------------------------------------------------------- top bar

export function TopBar({
  name,
  mode,
  modeDimmed,
  onBack,
  onMode,
  onMore,
  top,
}: {
  name: string;
  mode: 'hand' | 'paper';
  modeDimmed: boolean;
  onBack: () => void;
  onMode: (m: 'hand' | 'paper') => void;
  onMore: () => void;
  top: number;
}) {
  const { fixed } = useTheme();
  return (
    <View style={[styles.tbar, { paddingTop: top + 4, experimental_backgroundImage: 'linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0))' }]}>
      <BarIcon icon="back" label={t('trace:s05.back')} onPress={onBack} testID="trace-back" />
      <TText numberOfLines={1} style={styles.name}>
        {name}
      </TText>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('trace:s05.modeLabel')}
        style={[styles.seg, { backgroundColor: fixed.traceScrim, opacity: modeDimmed ? 0.4 : 1 }]}
      >
        {(['hand', 'paper'] as const).map((m) => {
          const on = m === mode;
          return (
            <Pressable
              key={m}
              testID={`mode-${m}`}
              onPress={() => onMode(m)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: modeDimmed }}
              style={[styles.segItem, on ? { backgroundColor: fixed.traceInk } : null]}
            >
              <Icon name={m} size={16} color={on ? '#1A0F08' : fixed.traceInk} />
              <TText variant="caption" max={1.15} style={on ? { color: '#1A0F08' } : null}>
                {t(m === 'hand' ? 'trace:s05.hand' : 'trace:s05.paper')}
              </TText>
            </Pressable>
          );
        })}
      </View>
      <BarIcon icon="more" label={t('trace:s05.more')} onPress={onMore} testID="trace-more" />
    </View>
  );
}

// ---------------------------------------------------------------- right column

export interface ColumnProps {
  hasTorch: boolean;
  torch: boolean;
  zoomLabel: string | null;
  flip: boolean;
  grid: boolean;
  lineColor: LineColor;
  colorEnabled: boolean;
  pinned: boolean;
  recording: boolean;
  compact: boolean;
  top: number;
  onTorch: () => void;
  onZoom: () => void;
  onFlip: () => void;
  onGrid: () => void;
  onColor: () => void;
  onPin: () => void;
  onLock: () => void;
  onHide: () => void;
  /** Where the colour button sits (the palette opens next to it). */
  onColorLayout?: (y: number) => void;
}

export function RightColumn(p: ColumnProps) {
  const torchZoom = (
    <>
      {p.hasTorch ? (
        <TraceButton
          testID="trace-torch"
          icon={p.torch ? 'flash' : 'flashOff'}
          accessibilityLabel={t(p.torch ? 'trace:s05.torchOn' : 'trace:s05.torchOff')}
          active={p.torch}
          onPress={p.onTorch}
        />
      ) : null}
      {p.zoomLabel ? (
        <TraceButton
          testID="trace-zoom"
          label={p.zoomLabel}
          accessibilityLabel={t('trace:s05.cameraZoom', { zoom: p.zoomLabel })}
          dimmed={p.recording}
          onPress={p.onZoom}
        />
      ) : null}
    </>
  );
  const colY = useRef(0);
  const rest = (
    <>
      <TraceButton testID="trace-flip" icon="flip" accessibilityLabel={t('trace:s05.flip')} active={p.flip} dimmed={p.recording} onPress={p.onFlip} />
      <TraceButton testID="trace-grid" icon="grid" accessibilityLabel={t('trace:s05.grid')} active={p.grid} onPress={p.onGrid} />
      {p.colorEnabled ? (
        <View onLayout={(e: LayoutChangeEvent) => p.onColorLayout?.(colY.current + e.nativeEvent.layout.y)}>
          <TraceButton testID="trace-color" accessibilityLabel={t('trace:s05.lineColor')} onPress={p.onColor}>
            <ColorSwatch color={lineColorHex(p.lineColor)} />
          </TraceButton>
        </View>
      ) : null}
      <TraceButton testID="trace-pin" icon="pin" accessibilityLabel={t('trace:s05.pin')} active={p.pinned} onPress={p.onPin} />
      <TraceButton testID="trace-lock" icon="lock" accessibilityLabel={t('trace:s05.lockScreen')} onPress={p.onLock} />
    </>
  );
  const hide = <TraceButton testID="trace-hide" icon="eyeOff" accessibilityLabel={t('trace:s05.hideControls')} onPress={p.onHide} />;
  if (p.compact) {
    return (
      <>
        <View style={[styles.leftRow, { top: p.top }]}>{torchZoom}</View>
        <View
          style={[styles.col, { top: p.top, gap: 4 }]}
          onLayout={(e) => {
            colY.current = e.nativeEvent.layout.y;
          }}
        >
          {hide}
          {rest}
        </View>
      </>
    );
  }
  return (
    <>
      <View style={[styles.hide, { top: p.top }]}>{hide}</View>
      <View
        style={[styles.col, { top: p.top + 56 }]}
        onLayout={(e) => {
          colY.current = e.nativeEvent.layout.y;
        }}
      >
        {torchZoom}
        {rest}
      </View>
    </>
  );
}

/** 4 line colours (`ht-pal`), opens left of the colour button. */
export function Palette({ value, onPick, top, onClose }: { value: LineColor; onPick: (c: LineColor) => void; top: number; onClose: () => void }) {
  return (
    <>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View accessibilityRole="radiogroup" accessibilityLabel={t('trace:s05.lineColor')} style={[styles.pal, { top }]}>
        {LINE_COLOR_ORDER.map((c) => {
          const on = c === value;
          return (
            <Pressable
              key={c}
              testID={`color-${c}`}
              onPress={() => onPick(c)}
              accessibilityRole="radio"
              accessibilityLabel={t(`trace:s05.colors.${c}`)}
              accessibilityState={{ checked: on }}
              style={styles.palHit}
            >
              <View style={[styles.palDot, { backgroundColor: lineColorHex(c), borderColor: on ? ink : 'rgba(255,255,255,0.5)', borderWidth: on ? 3 : 2 }]} />
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

// ---------------------------------------------------------------- bottom bar

/**
 * Opacity 10–100 % (`ht-op`, % always shown — mockup). While dragging only this bar re-renders: `onLive` feeds the
 * overlay directly (a SharedValue on the UI thread); `onDone` commits (saved) when the finger lifts.
 */
export function OpacitySlider({ value, onLive, onDone, testID }: { value: number; onLive: (v: number) => void; onDone: (v: number) => void; testID?: string }) {
  const { fixed, radius } = useTheme();
  const [width, setWidth] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? value;
  const toValue = (x: number) => Math.round(MIN_OPACITY + (Math.min(width, Math.max(0, x)) / Math.max(1, width)) * (MAX_OPACITY - MIN_OPACITY));
  const last = useRef<number | null>(null);
  const move = (x: number) => {
    const v = toValue(x);
    if (v === last.current) return;
    last.current = v;
    onLive(v);
    setDrag(v);
  };
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => move(e.x),
    onUpdate: (e) => move(e.x),
    onFinalize: () => {
      const v = last.current;
      last.current = null;
      setDrag(null);
      if (v != null) onDone(v);
    },
  });
  const frac = (shown - MIN_OPACITY) / (MAX_OPACITY - MIN_OPACITY);
  const step = (d: number) => {
    const v = Math.min(MAX_OPACITY, Math.max(MIN_OPACITY, value + d));
    onLive(v);
    onDone(v);
  };
  return (
    <View style={[styles.op, { backgroundColor: fixed.traceScrim, borderRadius: radius.pill }]}>
      <Icon name="eye" size={22} color={fixed.traceInk} />
      <GestureDetector gesture={pan}>
        <View
          testID={testID}
          style={styles.track}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('trace:s05.opacity')}
          accessibilityValue={{ min: MIN_OPACITY, max: MAX_OPACITY, now: shown, text: t('trace:s05.opacityValue', { value: shown }) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 5 : -5)}
        >
          <View style={styles.rail} />
          <View style={[styles.fill, { width: `${frac * 100}%` }]} />
          <View style={[styles.thumb, { left: `${frac * 100}%` }]} />
        </View>
      </GestureDetector>
      <TText style={styles.pc}>{t('trace:s05.opacityValue', { value: shown })}</TText>
    </View>
  );
}

export function StepRow({
  label,
  showAll,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onAll,
  tone = 'dark',
}: {
  label: string;
  showAll: boolean;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onAll: () => void;
  tone?: 'dark' | 'light';
}) {
  const { fixed, radius } = useTheme();
  const light = tone === 'light';
  const fg = light ? '#2A1A10' : fixed.traceInk;
  return (
    <View style={[styles.steprow, { backgroundColor: light ? '#F2ECE4' : fixed.traceScrim, borderRadius: radius.pill }]}>
      <Pressable
        testID="step-prev"
        onPress={onPrev}
        disabled={!canPrev}
        accessibilityRole="button"
        accessibilityLabel={t('trace:s05.prevStep')}
        accessibilityState={{ disabled: !canPrev }}
        style={[styles.stepBtn, { opacity: canPrev ? 1 : 0.35 }]}
      >
        <Icon name="chevL" size={24} color={fg} />
      </Pressable>
      <Txt testID="step-label" variant="label" numberOfLines={1} maxFontSizeMultiplier={TRACE_TEXT_MAX} style={[styles.stepLb, { color: fg }]}>
        {label}
      </Txt>
      <Pressable
        testID="step-next"
        onPress={onNext}
        disabled={!canNext}
        accessibilityRole="button"
        accessibilityLabel={t('trace:s05.nextStep')}
        accessibilityState={{ disabled: !canNext }}
        style={[styles.stepBtn, { opacity: canNext ? 1 : 0.35 }]}
      >
        <Icon name="chevR" size={24} color={fg} />
      </Pressable>
      <Pressable
        testID="step-all"
        onPress={onAll}
        accessibilityRole="switch"
        accessibilityLabel={t('trace:s05.allStepsLabel')}
        accessibilityState={{ checked: showAll }}
        style={styles.allHit}
      >
        <View
          style={[styles.all, showAll ? { backgroundColor: fg, borderColor: fg } : { borderColor: light ? 'rgba(42,26,16,0.5)' : 'rgba(255,255,255,0.7)' }]}
        >
          <Txt variant="caption" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: showAll ? (light ? '#FFFFFF' : '#1A0F08') : fg, fontSize: 13 }}>
            {t('trace:s05.allSteps')}
          </Txt>
        </View>
      </Pressable>
    </View>
  );
}

export function CaptureRow({
  phase,
  lastThumb,
  onTimelapse,
  onPause,
  onStop,
  onShutter,
  onLast,
  busy,
}: {
  phase: 'idle' | 'recording' | 'paused';
  lastThumb: ReactNode | null;
  onTimelapse: () => void;
  onPause: () => void;
  onStop: () => void;
  onShutter: () => void;
  onLast: () => void;
  busy: boolean;
}) {
  const { fixed, size } = useTheme();
  return (
    <View style={styles.caprow}>
      {phase === 'idle' ? (
        <Pressable
          testID="trace-timelapse"
          onPress={onTimelapse}
          accessibilityRole="button"
          accessibilityLabel={t('trace:s05.timelapse')}
          style={[styles.tl, { backgroundColor: fixed.traceScrim, borderColor: fixed.record }]}
        >
          <View style={[styles.tlDot, { backgroundColor: fixed.record }]} />
        </Pressable>
      ) : (
        <View style={styles.recBtns}>
          <Pressable
            testID="trace-pause"
            onPress={onPause}
            accessibilityRole="button"
            accessibilityLabel={t(phase === 'paused' ? 'trace:s05.resume' : 'trace:s05.pause')}
            style={[styles.tl, { backgroundColor: fixed.traceScrim, borderColor: 'transparent' }]}
          >
            <Icon name={phase === 'paused' ? 'play' : 'pause'} size={24} color={fixed.traceInk} />
          </Pressable>
          <Pressable
            testID="trace-stop"
            onPress={onStop}
            accessibilityRole="button"
            accessibilityLabel={t('trace:s05.stop')}
            style={[styles.tl, { backgroundColor: fixed.traceScrim, borderColor: 'transparent' }]}
          >
            <Icon name="stop" size={24} color={fixed.traceInk} />
          </Pressable>
        </View>
      )}
      <Pressable
        testID="trace-shutter"
        onPress={onShutter}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t('trace:s05.shutter')}
        accessibilityState={{ busy }}
        style={({ pressed }) => [
          styles.shutter,
          { width: size.shutter, height: size.shutter, opacity: busy ? 0.6 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] },
        ]}
      >
        <View style={styles.shutterIn} />
      </Pressable>
      <Pressable testID="trace-last" onPress={onLast} accessibilityRole="button" accessibilityLabel={t('trace:s05.lastResult')} style={styles.last}>
        {lastThumb ?? <Icon name="image" size={22} color="#7A3B12" />}
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- recording

/** slowEvery: the phone can't keep the chosen interval → "Capturing every 0.7 s on this phone" under the pill (§3.8). */
export function RecPill({ clock, paused, top, slowEvery = null }: { clock: string; paused: boolean; top: number; slowEvery?: string | null }) {
  const { fixed, radius } = useTheme();
  return (
    <View style={[styles.recWrap, { top }]} pointerEvents="none">
      <View
        testID="rec-pill"
        accessibilityLiveRegion="none"
        accessibilityLabel={t(paused ? 'trace:s05.pausedLabel' : 'trace:s05.recLabel', { clock })}
        style={[styles.rec, { backgroundColor: fixed.traceScrim, borderRadius: radius.pill }]}
      >
        <View
          style={[styles.recDot, paused ? { backgroundColor: 'transparent', borderWidth: 2, borderColor: fixed.traceInk } : { backgroundColor: fixed.record }]}
        />
        <TText style={styles.recTxt}>{clock}</TText>
      </View>
      {slowEvery ? (
        <View testID="slow-capture" style={[styles.recNote, { backgroundColor: fixed.traceScrim, borderRadius: radius.pill }]}>
          <TText variant="caption" style={{ textAlign: 'center' }}>
            {t('trace:s05.slowCapture', { seconds: slowEvery })}
          </TText>
        </View>
      ) : null}
    </View>
  );
}

/** Room the "Recording paused" message keeps (icon + "Recording" at the 1.3× text cap) before Resume wraps below. */
export const BANNER_MSG_MIN = 150;

export function PausedBanner({ top, onResume }: { top: number; onResume: () => void }) {
  return (
    <View testID="paused-banner" style={[styles.banner, { top }]} accessibilityLiveRegion="polite">
      {/* B4-22: the message keeps room for whole words; when the row is too narrow (320 dp, big text) Resume wraps
          under it instead of squeezing it to "Recor|ding p|aused". */}
      <View testID="paused-banner-msg" style={styles.bannerMsg}>
        <Icon name="pause" size={20} color="#2A1A10" />
        <Txt variant="label" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#2A1A10', flexShrink: 1 }}>
          {t('trace:s05.paused.banner')}
        </Txt>
      </View>
      <Pressable testID="banner-resume" onPress={onResume} accessibilityRole="button" style={styles.bannerBtn}>
        <Icon name="play" size={14} color="#FFFFFF" />
        <Txt variant="label" maxFontSizeMultiplier={TRACE_TEXT_MAX} style={{ color: '#FFFFFF' }}>
          {t('trace:s05.paused.resume')}
        </Txt>
      </Pressable>
    </View>
  );
}

// ---------------------------------------------------------------- hints, focus

/** Dark pill message over the camera / lightbox (`ht-ttoast`). */
export function TraceHint({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" accessibilityLiveRegion="polite" style={[styles.hint, style]}>
      <TText>{text}</TText>
    </View>
  );
}

/** Tap-to-focus square (0.8 s) / hold = AE/AF lock with its label (`ht-focus`, `ht-aelabel`). */
export function FocusMark({ x, y, locked }: { x: number; y: number; locked: boolean }) {
  const { fixed } = useTheme();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View testID="focus-mark" style={[styles.focus, { left: x - 32, top: y - 32, borderColor: fixed.traceActive }]} />
      {locked ? (
        <View style={[styles.ae, { left: x - 28, top: y - 58, backgroundColor: fixed.traceActive }]}>
          <Txt variant="caption" maxFontSizeMultiplier={1} style={{ color: '#2A1A10', fontSize: 11, letterSpacing: 0.66 }}>
            {t('trace:s05.aeafLock')}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- screen lock

const RING = 68;

/**
 * Locked screen (§3.5): a layer that swallows every touch (→ "Hold the lock to unlock" 1.5 s) and the faded lock,
 * bottom-right; holding it 2 s runs the ring and unlocks. `tone` light = Lightbox.
 */
export function LockLayer({
  onUnlock,
  onTouchElsewhere,
  bottom,
  tone = 'dark',
}: {
  onUnlock: () => void;
  onTouchElsewhere: () => void;
  bottom: number;
  tone?: 'dark' | 'light';
}) {
  const { fixed } = useTheme();
  const progress = useSharedValue(0);
  // The 2 s hold only arms the unlock (ring full + haptic); the layer goes when the finger lifts. Removing it while the
  // finger is still down left Android's touch responder on a dead view and swallowed the next tap (Back, Hide…).
  const armed = useRef(false);
  const [hold] = useState(() => new HoldToUnlock(() => {}));
  useEffect(() => {
    hold.setOnDone(() => {
      armed.current = true;
      void haptics.tick();
    });
  }, [hold]);
  useEffect(() => () => hold.release(), [hold]);
  const path = useMemo(() => {
    // Circle starting at 12 o'clock, clockwise (the ring fills from the top like the mockup).
    const c = RING / 2;
    const r = c - 4;
    return Skia.Path.MakeFromSVGString(`M${c} ${c - r}A${r} ${r} 0 1 1 ${c} ${c + r}A${r} ${r} 0 1 1 ${c} ${c - r}`)!;
  }, []);
  const light = tone === 'light';
  const start = () => {
    armed.current = false;
    hold.press();
    cancelAnimation(progress);
    progress.set(withTiming(1, { duration: UNLOCK_HOLD_MS, easing: Easing.linear }));
  };
  const end = () => {
    if (armed.current) {
      armed.current = false;
      onUnlock();
      return;
    }
    if (hold.holding) {
      hold.release();
      onTouchElsewhere();
    }
    cancelAnimation(progress);
    progress.set(withTiming(0, { duration: 150 }));
  };
  return (
    <View style={StyleSheet.absoluteFill} testID="lock-layer">
      <Pressable
        testID="lock-catcher"
        style={StyleSheet.absoluteFill}
        onPress={onTouchElsewhere}
        accessibilityLabel={t('trace:s05.locked')}
        accessibilityHint={t('trace:s05.unlockHint')}
      />
      <Pressable
        testID="lock-fab"
        onPressIn={start}
        onPressOut={end}
        accessibilityRole="button"
        accessibilityLabel={t('trace:s05.unlock')}
        accessibilityActions={[{ name: 'activate' }, { name: 'longpress' }]}
        onAccessibilityAction={() => onUnlock()}
        style={[styles.lockfab, { bottom, backgroundColor: light ? 'rgba(42,26,16,0.12)' : 'rgba(16,10,6,0.32)' }]}
      >
        <Canvas style={styles.ring} pointerEvents="none">
          <Path path={path} style="stroke" strokeWidth={4} color={light ? 'rgba(42,26,16,0.15)' : 'rgba(255,255,255,0.25)'} />
          <Path path={path} style="stroke" strokeWidth={4} strokeCap="round" color={fixed.traceActive} start={0} end={progress} />
        </Canvas>
        <Icon name="lock" size={24} color={light ? 'rgba(42,26,16,0.55)' : 'rgba(255,255,255,0.7)'} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  barIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  tbar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 4,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 4,
  },
  name: { flex: 1, minWidth: 0, fontSize: 15 },
  seg: { flexDirection: 'row', padding: 3, borderRadius: 999, flexShrink: 0 },
  segItem: { minHeight: 40, paddingHorizontal: 10, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 5 },
  hide: { position: 'absolute', right: 10, zIndex: 4 },
  col: { position: 'absolute', right: 10, gap: 8, zIndex: 4 },
  leftRow: { position: 'absolute', left: 10, flexDirection: 'row', gap: 6, zIndex: 4 },
  pal: { position: 'absolute', right: 66, flexDirection: 'row', gap: 2, padding: 4, borderRadius: 999, backgroundColor: 'rgba(16,10,6,0.7)', zIndex: 6 },
  palHit: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  palDot: { width: 32, height: 32, borderRadius: 16 },
  op: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingLeft: 12, paddingRight: 16 },
  track: { flex: 1, height: 44, justifyContent: 'center' },
  rail: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' },
  fill: { position: 'absolute', left: 0, height: 4, borderRadius: 2, backgroundColor: '#FFFFFF' },
  thumb: { position: 'absolute', width: 22, height: 22, marginLeft: -11, borderRadius: 11, backgroundColor: '#FFFFFF', boxShadow: '0 1px 4px rgba(0,0,0,0.4)' },
  pc: { minWidth: 40, textAlign: 'right', fontSize: 13 },
  steprow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 4, gap: 2 },
  stepBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  stepLb: { flex: 1, textAlign: 'center', fontSize: 14 },
  allHit: { minWidth: 56, height: 48, alignItems: 'center', justifyContent: 'center' },
  all: { height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  caprow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 6 },
  tl: { width: 56, height: 56, borderRadius: 28, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  tlDot: { width: 18, height: 18, borderRadius: 9 },
  recBtns: { flexDirection: 'row', gap: 10 },
  shutter: { borderRadius: 999, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  shutterIn: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF' },
  last: {
    width: 52,
    height: 52,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
    backgroundColor: '#F4EBDD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 6, zIndex: 5 },
  rec: { minHeight: 34, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  recNote: { paddingHorizontal: 10, paddingVertical: 3, maxWidth: '86%' },
  recDot: { width: 10, height: 10, borderRadius: 5 },
  recTxt: { fontSize: 15, fontVariant: ['tabular-nums'] },
  banner: {
    position: 'absolute',
    left: 12,
    right: 66,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    rowGap: 4,
    backgroundColor: '#FBEBCB',
    borderRadius: 16,
    paddingVertical: 4,
    paddingLeft: 14,
    paddingRight: 4,
    zIndex: 6,
  },
  bannerMsg: { flexDirection: 'row', alignItems: 'center', gap: 10, flexGrow: 1, flexShrink: 1, minWidth: BANNER_MSG_MIN, paddingVertical: 6 },
  bannerBtn: {
    marginLeft: 'auto',
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#9A4A1C',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(16,10,6,0.78)',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
    zIndex: 9,
  },
  focus: { position: 'absolute', width: 64, height: 64, borderWidth: 2, borderRadius: 12 },
  ae: { position: 'absolute', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  lockfab: { position: 'absolute', right: 18, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  ring: { position: 'absolute', left: -6, top: -6, width: RING, height: RING },
});
