/**
 * Timing lines for the emulator / A13 runs (logcat ReactNativeJS "[3C] …"): open S-05, change step / colour /
 * opacity, capture, save. Dev builds and EXPO_PUBLIC_DEV_BENCH=1 release builds only.
 */
const ON = __DEV__ || process.env.EXPO_PUBLIC_DEV_BENCH === '1';

export function traceLog(msg: string): void {
  if (ON) console.log(`[3C] ${msg}`);
}
