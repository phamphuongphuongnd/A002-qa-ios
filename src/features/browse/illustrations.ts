/**
 * Line illustrations of S-01 / S-16, ported from the mockup (design/hennatrace-v1/components/bundle.js `onbIllo`,
 * `handOutline`, `leaf`, `dotRing`). Pure string builders → parsed once by `MarkupArt`.
 */
import { getPatternArt } from '@/catalog';

const f1 = (n: number) => Math.round(n * 10) / 10;
function pol(cx: number, cy: number, r: number, a: number): [number, number] {
  const t = ((a - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
}

const HAND_RECTS =
  '<rect x="108" y="560" width="150" height="300" rx="56"/>' +
  '<rect x="88" y="260" width="40" height="190" rx="20" transform="rotate(-12 108 440)"/>' +
  '<rect x="128" y="196" width="44" height="240" rx="22" transform="rotate(-4 150 430)"/>' +
  '<rect x="176" y="186" width="46" height="250" rx="23" transform="rotate(2 199 430)"/>' +
  '<rect x="222" y="214" width="44" height="226" rx="22" transform="rotate(9 244 430)"/>' +
  '<rect x="256" y="410" width="48" height="166" rx="24" transform="rotate(42 280 560)"/>' +
  '<rect x="84" y="380" width="196" height="246" rx="84"/>';

function leaf(x: number, y: number, len: number, ang: number, veined = true): string {
  const w = len * 0.34;
  const d =
    `M0 0C${f1(len * 0.3)} ${f1(-w)} ${f1(len * 0.75)} ${f1(-w * 0.8)} ${len} 0` + `C${f1(len * 0.75)} ${f1(w * 0.8)} ${f1(len * 0.3)} ${f1(w)} 0 0`;
  const v = veined ? `M${f1(len * 0.12)} 0L${f1(len * 0.82)} 0` : '';
  return `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)})"><path d="${d}${v}"/></g>`;
}

function dotRing(cx: number, cy: number, r: number, n: number, size: number, color: string): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const [x, y] = pol(cx, cy, r, (i * 360) / n);
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${size}" fill="${color}" stroke="none"/>`;
  }
  return s;
}

/** A catalog design's strokes as a group, scaled from its 300-wide viewBox to `width`. */
function patternGroup(id: string, color: string, width: number, stroke: number): string {
  const art = getPatternArt(id);
  if (!art) return '';
  const k = width / 300;
  const body = art.layers.map((l) => l.split('currentColor').join(color)).join('');
  return `<g transform="scale(${f1(k * 1000) / 1000})" stroke-width="${f1(stroke / k)}">${body}</g>`;
}

/** S-01 page 1: a phone on a glass above an open hand with a lotus design (viewBox 360 × 420). */
export function onboardingPhoneArt(ink: string, raised: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 420" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">` +
    `<g transform="translate(66 66) scale(.42)">` +
    `<g fill="${ink}" stroke="${ink}" stroke-width="12" stroke-linejoin="round">${HAND_RECTS}</g>` +
    `<g fill="${raised}" stroke="none">${HAND_RECTS}</g>` +
    `<g transform="translate(70 330)">${patternGroup('palm-lotus-01', ink, 220, 5)}</g>` +
    `</g>` +
    `<path d="M248 70h70l-8 120a8 8 0 0 1-8 7h-38a8 8 0 0 1-8-7z" fill="${raised}"/><path d="M252 112h62" opacity=".5"/>` +
    `<rect x="150" y="34" width="186" height="38" rx="8" fill="${raised}" transform="rotate(-4 243 53)"/>` +
    `<circle cx="168" cy="54" r="5" fill="${ink}" stroke="none"/>` +
    `<path d="M168 80v70" stroke-dasharray="3 8" opacity=".6"/><path d="M158 150l10 12 10-12" opacity=".6"/>` +
    `</svg>`
  );
}

/** S-01 page 3 / S-16: a henna-leaf sprig in a dotted ring (viewBox 200 × 200). */
export function leafRingArt(color: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">` +
    `<circle cx="100" cy="100" r="78" stroke-dasharray="2 7"/>` +
    leaf(100, 160, 78, -90, true) +
    leaf(100, 132, 50, -138) +
    leaf(100, 132, 50, -42) +
    leaf(100, 104, 34, -150) +
    leaf(100, 104, 34, -30) +
    dotRing(100, 100, 92, 24, 2, color) +
    `</svg>`
  );
}
