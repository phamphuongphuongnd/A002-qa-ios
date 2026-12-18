/**
 * Pushed screens with a field near the bottom (S-19 "Type DELETE", S-07 name): on Android edge-to-edge the window is
 * not resized for the keyboard and KeyboardAvoidingView leaves the field and the button under it (seen on the
 * emulator, fact android-edge-to-edge-forms-sheets). Android: pad the scroll content by the keyboard's height and
 * scroll to the end once it is up. iOS keeps KeyboardAvoidingView "padding" (0 here).
 */
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Dimensions, Keyboard, Platform, type ScrollView, type View, type ViewStyle } from 'react-native';

import { useKeyboardOverlap } from '@/ui/keyboard';

export function useAndroidKeyboardRoom(scroll?: RefObject<ComponentRef<typeof ScrollView> | null>): number {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const screen = Dimensions.get('screen').height;
      // Samsung edge-to-edge reports screenY wrong (A008 B-48): take the larger of the two readings.
      const h = Math.max(e.endCoordinates.height, screen - e.endCoordinates.screenY);
      setRoom(Math.max(0, Math.round(h)));
      requestAnimationFrame(() => scroll?.current?.scrollToEnd({ animated: true }));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setRoom(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [scroll]);
  return room;
}

/**
 * iOS: the form's root keeps its bottom above the keyboard by the part the keyboard really covers, measured in window
 * coordinates. `KeyboardAvoidingView` "padding" only knows where it sits inside its parent, so under a title bar it pads
 * too little by the bar's height and the last button stays behind the keyboard (A002 iOS QA 4a/90: S-19 "Delete
 * everything" under the keyboard; A003 S-14). Spread `props` on the root `View` (replacing the KeyboardAvoidingView).
 */
export function useIosKeyboardFrame(): { ref: RefObject<ComponentRef<typeof View> | null>; onLayout: () => void; style: ViewStyle } {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const { overlap, onLayout } = useKeyboardOverlap(ref);
  return { ref, onLayout, style: { flex: 1, paddingBottom: Platform.OS === 'ios' ? overlap : 0 } };
}
