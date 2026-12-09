/**
 * Pushed screens with a field near the bottom (S-19 "Type DELETE", S-07 name): on Android edge-to-edge the window is
 * not resized for the keyboard and KeyboardAvoidingView leaves the field and the button under it (seen on the
 * emulator, fact android-edge-to-edge-forms-sheets). Android: pad the scroll content by the keyboard's height and
 * scroll to the end once it is up. iOS keeps KeyboardAvoidingView "padding" (0 here).
 */
import { useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { Dimensions, Keyboard, Platform, type ScrollView } from 'react-native';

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
