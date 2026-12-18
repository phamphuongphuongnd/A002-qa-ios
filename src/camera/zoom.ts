/**
 * Camera zoom buttons (§3.6): 1× / 2×, plus 0.5× when the phone has an ultra-wide lens reachable by zoom.
 * Pure so it is testable without a camera.
 */

export type ZoomPreset = { label: '0.5×' | '1×' | '2×'; zoom: number };

export type ZoomDeviceInfo = {
  minZoom: number;
  maxZoom: number;
  /**
   * Zoom value that means "1×" (main wide lens). Android (CameraX zoom ratio) = 1. An iOS virtual multi-camera
   * device starts at its ultra-wide lens, so 1× is its first lens switch factor.
   */
  neutralZoom: number;
};

/** neutralZoom for a device (see ZoomDeviceInfo). */
export function neutralZoomFor(platform: string, isVirtual: boolean, hasUltraWide: boolean, switchFactors: number[]): number {
  if (platform === 'ios' && isVirtual && hasUltraWide && switchFactors.length > 0 && switchFactors[0]! > 1) {
    return switchFactors[0]!;
  }
  return 1;
}

export function zoomPresets({ minZoom, maxZoom, neutralZoom }: ZoomDeviceInfo): ZoomPreset[] {
  const clamp = (z: number) => Math.min(maxZoom, Math.max(minZoom, z));
  const presets: ZoomPreset[] = [];
  const half = neutralZoom * 0.5;
  // Offer 0.5× only when the device really reaches a wider view (≤ 0.6× of neutral).
  if (minZoom <= neutralZoom * 0.6) presets.push({ label: '0.5×', zoom: clamp(half) });
  presets.push({ label: '1×', zoom: clamp(neutralZoom) });
  if (maxZoom >= neutralZoom * 2) presets.push({ label: '2×', zoom: neutralZoom * 2 });
  return presets;
}

/** Next preset when the single zoom button is tapped (cycles 1× → 2× → 0.5× → 1×, as on the stock camera). */
export function nextZoomPreset(presets: ZoomPreset[], current: number): ZoomPreset {
  if (presets.length === 0) return { label: '1×', zoom: current };
  const order = ['1×', '2×', '0.5×'] as const;
  const available = order.map((l) => presets.find((p) => p.label === l)).filter((p): p is ZoomPreset => !!p);
  const idx = available.findIndex((p) => Math.abs(p.zoom - current) < 1e-3);
  return available[(idx + 1) % available.length]!;
}
