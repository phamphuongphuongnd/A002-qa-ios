/**
 * S-11 / S-04 tap → S-12 photo on screen, in the log (Phương 10/12 speed work: "Result detail opens in ~1.2 s on the
 * A13"): `[result] <what> +N ms after the tap`. Dev / EXPO_PUBLIC_DEV_BENCH builds only (logcat ReactNativeJS); a store
 * build logs nothing (Step 6 audit).
 */
import { devLog } from '@/diag/devLog';

let tappedAt = 0;
const logged = new Set<string>();

export function markResultTap(): void {
  tappedAt = Date.now();
  logged.clear();
}

/** Once per tap and `what`. */
export function logSinceTap(what: string): void {
  if (!tappedAt || logged.has(what)) return;
  logged.add(what);
  devLog(`[result] ${what} +${Date.now() - tappedAt} ms after the tap`);
}
