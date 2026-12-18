/**
 * S-07 pieces (mockup `screens.import`): 1-2-3 stepper, big choice cards, the crop frame (corner handles + move,
 * rule-of-thirds lines, dimmed outside) and the Detail slider (Less ↔ More, 1–10, adjustable for screen readers).
 */
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture, useTapGesture, useExclusiveGestures } from 'react-native-gesture-handler';

import { DETAIL_MAX, DETAIL_MIN } from '@/domain/userDesigns';
import { t } from '@/i18n';
import { fixed, useTheme, withAlpha } from '@/theme';
import { Icon, Txt, type IconName } from '@/ui';

import { dragCorner, moveRect, type Corner, type Ratio, type Rect } from './crop';
import { sliderValue } from './sliderValue';

// ---------------------------------------------------------------- stepper

const STEP_KEYS = ['choose', 'crop', 'lines'] as const;

export function Stepper({ step }: { step: 1 | 2 | 3 }) {
  const { colors } = useTheme();
  const name = t(`results:s07.steps.${STEP_KEYS[step - 1]!}`);
  return (
    <View style={styles.stepper} accessible accessibilityLabel={t('results:s07.steps.stepOf', { n: step, name })}>
      {STEP_KEYS.map((k, i) => {
        const n = i + 1;
        const on = n === step;
        const done = n < step;
        return (
          <View key={k} style={[styles.stepWrap, i > 0 && styles.stepGrow]}>
            {i > 0 ? <View style={[styles.stepLine, { backgroundColor: colors.line }]} /> : null}
            <View style={styles.step}>
              <View
                style={[
                  styles.stepDot,
                  on ? { backgroundColor: colors.henna } : done ? { backgroundColor: colors.hennaSoft } : { borderWidth: 1.5, borderColor: colors.lineStrong },
                ]}
              >
                {done ? (
                  <Icon name="check" size={14} color={colors.hennaText} />
                ) : (
                  <Txt variant="caption" maxFontSizeMultiplier={1.3} style={{ color: on ? colors.onHenna : colors.inkMuted }}>
                    {String(n)}
                  </Txt>
                )}
              </View>
              {on ? (
                <Txt variant="label" maxFontSizeMultiplier={1.5} numberOfLines={1}>
                  {t(`results:s07.steps.${k}`)}
                </Txt>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- big choice card

export function BigChoice({ icon, title, body, onPress, testID }: { icon: IconName; title: string; body: string; onPress: () => void; testID?: string }) {
  const { colors, radius, shadows } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      style={({ pressed }) => [styles.big, { backgroundColor: colors.paperRaised, borderRadius: radius.lg, boxShadow: shadows.card, opacity: pressed ? 0.8 : 1 }]}
      testID={testID}
    >
      <View style={[styles.bigTile, { backgroundColor: colors.hennaSoft }]}>
        <Icon name={icon} size={28} color={colors.hennaText} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt variant="heading">{title}</Txt>
        <Txt variant="bodySm" color="inkMuted">
          {body}
        </Txt>
      </View>
    </Pressable>
  );
}

// ---------------------------------------------------------------- crop frame

const HANDLE = 44;

export function CropFrame({
  uri,
  imageKey,
  onPainted,
  frame,
  area,
  rect,
  ratio,
  onChange,
}: {
  uri: string;
  /** Same key → a new `uri` (preview → full picture) replaces the old one without a blank frame. */
  imageKey?: string;
  /** The picture is on screen (expo-image onDisplay). */
  onPainted?: (uri: string) => void;
  /** Size of the dark frame the picture is fitted in. */
  frame: { w: number; h: number };
  /** Where the picture sits in the frame. */
  area: Rect;
  rect: Rect;
  ratio: Ratio;
  onChange: (r: Rect) => void;
}) {
  const start = useRef(rect);
  const begin = () => {
    start.current = rect;
  };
  const move = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    onActivate: begin,
    onUpdate: (e) => onChange(moveRect(start.current, e.translationX, e.translationY, area)),
  });
  const dim = withAlpha('#000000', 0.5);
  return (
    <View style={[{ width: frame.w, height: frame.h }, styles.frame]} accessible accessibilityLabel={t('results:s07.cropArea')}>
      <Image
        source={{ uri }}
        style={{ position: 'absolute', left: area.x, top: area.y, width: area.w, height: area.h }}
        contentFit="fill"
        recyclingKey={imageKey ?? uri}
        onDisplay={onPainted ? () => onPainted(uri) : undefined}
      />
      {/* Dimmed outside the crop. */}
      <View pointerEvents="none" style={[styles.abs, { left: 0, top: 0, right: 0, height: rect.y, backgroundColor: dim }]} />
      <View pointerEvents="none" style={[styles.abs, { left: 0, top: rect.y + rect.h, right: 0, bottom: 0, backgroundColor: dim }]} />
      <View pointerEvents="none" style={[styles.abs, { left: 0, top: rect.y, width: rect.x, height: rect.h, backgroundColor: dim }]} />
      <View pointerEvents="none" style={[styles.abs, { left: rect.x + rect.w, top: rect.y, right: 0, height: rect.h, backgroundColor: dim }]} />
      <GestureDetector gesture={move}>
        <View style={[styles.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderWidth: 2, borderColor: fixed.traceInk }]}>
          {[1 / 3, 2 / 3].map((f) => (
            <View key={`v${f}`} pointerEvents="none" style={[styles.abs, { left: `${f * 100}%`, top: 0, bottom: 0, borderLeftWidth: 1, borderLeftColor: withAlpha('#FFFFFF', 0.4) }]} />
          ))}
          {[1 / 3, 2 / 3].map((f) => (
            <View key={`h${f}`} pointerEvents="none" style={[styles.abs, { top: `${f * 100}%`, left: 0, right: 0, borderTopWidth: 1, borderTopColor: withAlpha('#FFFFFF', 0.4) }]} />
          ))}
        </View>
      </GestureDetector>
      {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
        <CornerHandle key={c} corner={c} rect={rect} onDrag={(dx, dy) => onChange(dragCorner(start.current, c, dx, dy, area, ratio))} onStart={begin} />
      ))}
    </View>
  );
}

function CornerHandle({ corner, rect, onStart, onDrag }: { corner: Corner; rect: Rect; onStart: () => void; onDrag: (dx: number, dy: number) => void }) {
  const pan = usePanGesture({ runOnJS: true, maxPointers: 1, onActivate: onStart, onUpdate: (e) => onDrag(e.translationX, e.translationY) });
  const left = corner === 'tl' || corner === 'bl';
  const top = corner === 'tl' || corner === 'tr';
  const x = (left ? rect.x : rect.x + rect.w) - HANDLE / 2;
  const y = (top ? rect.y : rect.y + rect.h) - HANDLE / 2;
  const ink = fixed.traceInk;
  return (
    <GestureDetector gesture={pan}>
      <View style={[styles.abs, { left: x, top: y, width: HANDLE, height: HANDLE }]} testID={`crop-${corner}`}>
        <View
          pointerEvents="none"
          style={[
            styles.abs,
            { width: 22, height: 22, borderColor: ink },
            left ? { left: HANDLE / 2 - 4, borderLeftWidth: 4 } : { right: HANDLE / 2 - 4, borderRightWidth: 4 },
            top ? { top: HANDLE / 2 - 4, borderTopWidth: 4 } : { bottom: HANDLE / 2 - 4, borderBottomWidth: 4 },
          ]}
        />
      </View>
    </GestureDetector>
  );
}

// ---------------------------------------------------------------- Detail slider

/** `onChange` while dragging; `onRelease` once the finger lifts (the preview re-renders then, product.md §3.9). */
export function DetailSlider({ value, onChange, onRelease, disabled }: { value: number; onChange: (v: number) => void; onRelease: (v: number) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const last = useRef(value);
  const at = (x: number) => {
    const v = sliderValue(x, width);
    last.current = v;
    if (v !== value) onChange(v);
  };
  const pan = usePanGesture({
    runOnJS: true,
    enabled: !disabled,
    onActivate: (e) => at(e.x),
    onUpdate: (e) => at(e.x),
    onDeactivate: () => onRelease(last.current),
  });
  const tap = useTapGesture({
    runOnJS: true,
    enabled: !disabled,
    onActivate: (e) => {
      const v = sliderValue(e.x, width);
      last.current = v;
      onChange(v);
      onRelease(v);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);
  const f = (value - DETAIL_MIN) / (DETAIL_MAX - DETAIL_MIN);
  const step = (d: number) => {
    const v = Math.min(DETAIL_MAX, Math.max(DETAIL_MIN, value + d));
    if (v === value) return;
    onChange(v);
    onRelease(v);
  };
  return (
    <View style={[styles.sliderRow, disabled && { opacity: 0.4 }]}>
      <Txt variant="bodySm" color="inkMuted">
        {t('results:s07.less')}
      </Txt>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.sliderHit}
          onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('results:s07.detail')}
          accessibilityValue={{ min: DETAIL_MIN, max: DETAIL_MAX, now: value }}
          accessibilityState={{ disabled }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          testID="detail-slider"
        >
          <View style={[styles.track, { backgroundColor: colors.line }]} />
          <View style={[styles.track, styles.fill, { width: `${f * 100}%`, backgroundColor: colors.henna }]} />
          <View style={[styles.knob, { left: f * width - 12, backgroundColor: colors.paperRaised, borderColor: colors.henna }]} />
        </View>
      </GestureDetector>
      <Txt variant="bodySm" color="inkMuted">
        {t('results:s07.more')}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 16 },
  stepWrap: { flexDirection: 'row', alignItems: 'center' },
  stepGrow: { flex: 1 },
  stepLine: { flex: 1, height: 1.5, marginHorizontal: 8 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  big: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 },
  bigTile: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  frame: { overflow: 'hidden', borderRadius: 16, backgroundColor: '#1A1410' },
  abs: { position: 'absolute' },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sliderHit: { flex: 1, height: 48, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2 },
  fill: { right: undefined },
  knob: { position: 'absolute', width: 24, height: 24, borderRadius: 12, borderWidth: 3 },
});
