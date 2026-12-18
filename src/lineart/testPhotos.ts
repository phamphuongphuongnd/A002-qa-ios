import { ImageFormat, Skia } from '@shopify/react-native-skia';
import { Directory, File, Paths } from 'expo-file-system';

import { CATALOG, composeSvg, getPatternArt } from '@/catalog';
import { viewBoxSize, type Size } from '@/domain/overlay';

/** Dev / CI pattern: the first catalog design with ≥ 3 steps. */
export const DEV_PATTERN_ID = (CATALOG.find((p) => p.steps.length >= 3) ?? CATALOG[0]!).id;
export function devPatternArtSize(): Size {
  return viewBoxSize(getPatternArt(DEV_PATTERN_ID)!.viewBox);
}
export function devPatternSteps(): number {
  return getPatternArt(DEV_PATTERN_ID)!.layers.length;
}
/** Every step at full strength, in `color`. */
export function devPatternSvg(color: string): string {
  return composeSvg(DEV_PATTERN_ID, devPatternSteps(), { color, prevOpacity: 1 });
}

/** Dev / CI only (no camera needed): drawn test photos — paper print, henna on light skin, dark henna on dark skin. */
export function makeTestPhotos(): string[] {
  const dir = new Directory(Paths.cache, 'lineart-test');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const out: string[] = [];
  const specs = [
    { name: 'paper', bg: ['#F4F1EA', '#D9D4C8'], ink: '#111111', w: 1600, h: 2000 },
    { name: 'skin', bg: ['#E0AC85', '#B98059'], ink: '#6B2E0E', w: 1800, h: 2400 },
    { name: 'dark', bg: ['#8A5A3C', '#5E3B26'], ink: '#2A120A', w: 1200, h: 1600 },
  ];
  for (const s of specs) {
    const surf = Skia.Surface.Make(s.w, s.h);
    if (!surf) continue;
    const c = surf.getCanvas();
    const bg = Skia.Paint();
    bg.setShader(
      Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: s.w, y: s.h }, [Skia.Color(s.bg[0]!), Skia.Color(s.bg[1]!)], null, 0),
    );
    c.drawRect(Skia.XYWHRect(0, 0, s.w, s.h), bg);
    // grain
    const grain = Skia.Paint();
    for (let i = 0; i < 4000; i++) {
      grain.setColor(Skia.Color(i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'));
      c.drawCircle((i * 7919) % s.w, (i * 104729) % s.h, 1 + (i % 3), grain);
    }
    const art = devPatternArtSize();
    const svg = Skia.SVG.MakeFromString(devPatternSvg(s.ink));
    if (svg) {
      c.save();
      const k = (s.w * 0.8) / art.width;
      c.translate(s.w * 0.1, (s.h - art.height * k) / 2);
      c.scale(k, k);
      c.drawSvg(svg, art.width, art.height);
      c.restore();
    }
    surf.flush();
    const bytes = surf.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 90);
    const f = new File(dir, `${s.name}.jpg`);
    if (f.exists) f.delete();
    f.create();
    f.writeSync(bytes);
    out.push(f.uri);
  }
  return out;
}

