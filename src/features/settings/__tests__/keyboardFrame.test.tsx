/**
 * A002 iOS QA 4a/90 (A003 S-14): S-19's "Delete everything" stayed under the iOS keyboard — KeyboardAvoidingView "padding"
 * pads by what it thinks is covered inside its parent, not by what the keyboard covers in the window.
 * `useIosKeyboardFrame` pads the form's root by the measured overlap on iOS, nothing on Android.
 */
import { act } from 'react';
import { Platform } from 'react-native';
import { createRoot } from 'test-renderer';

import { keyboardOverlap } from '@/ui/keyboard';

import { useIosKeyboardFrame } from '../keyboardRoom';

let mockOverlap = 0;
jest.mock('@/ui/keyboard', () => ({
  ...jest.requireActual('@/ui/keyboard'),
  useKeyboardOverlap: () => ({ overlap: mockOverlap, onLayout: () => {} }),
}));

function Probe({ onStyle }: { onStyle: (style: unknown) => void }) {
  onStyle(useIosKeyboardFrame().style);
  return null;
}

async function styleOn(os: 'ios' | 'android', overlap: number) {
  jest.replaceProperty(Platform, 'OS', os);
  mockOverlap = overlap;
  let seen: unknown;
  const root = createRoot();
  await act(async () => root.render(<Probe onStyle={(style) => void (seen = style)} />));
  return seen;
}

test('iOS: the form root is padded by the part of it the keyboard covers', async () => {
  expect(await styleOn('ios', 300)).toEqual({ flex: 1, paddingBottom: 300 });
  expect(await styleOn('ios', 0)).toEqual({ flex: 1, paddingBottom: 0 });
});

test('Android keeps its own way (keyboardRoom pads the scroll content)', async () => {
  expect(await styleOn('android', 300)).toEqual({ flex: 1, paddingBottom: 0 });
});

test('the overlap is what the keyboard covers of the view, in window coordinates', () => {
  // A view under a 100 px title bar, 700 px high in an 844 px window; keyboard 344 px high from y = 500.
  expect(keyboardOverlap({ y: 100, height: 700 }, { screenY: 500, height: 344 }, 844)).toBe(300);
  // KeyboardAvoidingView would have used its offset inside the parent (0): 300 - 100 = 200 px, 100 short.
});
