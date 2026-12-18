/**
 * S-12 photo: pinch to zoom (1–5×), drag while zoomed, double-tap 1× ↔ 2.5×. Runs on the UI thread (Reanimated +
 * gesture-handler v3 hooks, as 2D's overlay). While zoomed the pager must not swipe: `onZoomedChange`.
 */
import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useExclusiveGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

/** Largest move that keeps the zoomed picture covering its frame (pure, worklet). */
export function clampOffset(offset: number, size: number, scale: number): number {
  'worklet';
  const max = Math.max(0, (size * (scale - 1)) / 2);
  return Math.min(max, Math.max(-max, offset));
}

export function ZoomableImage({
  uri,
  thumbUri,
  width,
  height,
  onZoomedChange,
  onPainted,
  accessibilityLabel,
}: {
  uri: string;
  /** The result's 512 px thumbnail: on screen at once (a few ms to decode), the photo drawn over it when ready. */
  thumbUri?: string | null;
  width: number;
  height: number;
  onZoomedChange?: (zoomed: boolean) => void;
  onPainted?: (which: 'thumb' | 'photo') => void;
  accessibilityLabel?: string;
}) {
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const zoomed = useDerivedValue(() => scale.get() > 1.01);

  const report = (z: boolean) => {
    'worklet';
    if (onZoomedChange) scheduleOnRN(onZoomedChange, z);
  };

  const settle = () => {
    'worklet';
    if (scale.get() < 1.01) {
      scale.set(withTiming(1));
      tx.set(withTiming(0));
      ty.set(withTiming(0));
      report(false);
    } else {
      tx.set(clampOffset(tx.get(), width, scale.get()));
      ty.set(clampOffset(ty.get(), height, scale.get()));
      report(true);
    }
  };

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      scale.set(Math.min(MAX_SCALE, Math.max(1, scale.get() * e.scaleChange)));
      tx.set(clampOffset(tx.get(), width, scale.get()));
      ty.set(clampOffset(ty.get(), height, scale.get()));
    },
    onDeactivate: () => settle(),
  });

  const pan = usePanGesture({
    enabled: zoomed,
    maxPointers: 1,
    onUpdate: (e) => {
      tx.set(clampOffset(tx.get() + e.changeX, width, scale.get()));
      ty.set(clampOffset(ty.get() + e.changeY, height, scale.get()));
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      if (scale.get() > 1.01) {
        scale.set(withTiming(1));
        tx.set(withTiming(0));
        ty.set(withTiming(0));
        report(false);
      } else {
        scale.set(withTiming(DOUBLE_TAP_SCALE));
        report(true);
      }
    },
  });

  const gesture = useExclusiveGestures(doubleTap, useSimultaneousGestures(pinch, pan));

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, styles.clip]} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
        <Animated.View style={[StyleSheet.absoluteFill, style]}>
          {thumbUri ? (
            <Image source={{ uri: thumbUri }} recyclingKey={thumbUri} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} onDisplay={() => onPainted?.('thumb')} />
          ) : null}
          {/* Decoded at the frame's size (expo-image downsamples to the view), so zooming draws from that bitmap as before. */}
          <Image source={{ uri }} recyclingKey={uri} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} onDisplay={() => onPainted?.('photo')} />
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
