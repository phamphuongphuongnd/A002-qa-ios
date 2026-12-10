import { memo } from 'react';
import { parse, SvgAst, type JsxAST } from 'react-native-svg';

import { composeSvg, getPatternArt } from '@/catalog';

/**
 * Pattern drawings of the browse screens (S-02 grid, S-02a, S-04, S-10, collections, occasion card). The SVG of a
 * catalog design comes from `composeSvg` (lane 2B) and is parsed ONCE per (id, step, colour) — a cached
 * react-native-svg AST: each design is ≤ 2 `<path>` per step, so a card is a handful of native views and a re-render
 * (♡, filter, theme) re-uses the parsed tree instead of re-reading 5–16 KB of markup (perf-by-design).
 */
const AST_CACHE = new Map<string, JsxAST | null>();
const AST_CACHE_MAX = 400;

function cached(key: string, make: () => string): JsxAST | null {
  let ast = AST_CACHE.get(key);
  if (ast === undefined) {
    try {
      ast = parse(make());
    } catch {
      ast = null;
    }
    if (AST_CACHE.size >= AST_CACHE_MAX) AST_CACHE.delete(AST_CACHE.keys().next().value as string);
    AST_CACHE.set(key, ast);
  }
  return ast;
}

/** Parsed SVG of a catalog design, steps 1…step (default all), earlier steps at `prevOpacity`. Null when unknown. */
export function patternAst(id: string, color: string, step?: number, prevOpacity = 1): JsxAST | null {
  const art = getPatternArt(id);
  if (!art) return null;
  const s = step ?? art.layers.length;
  return cached(`p|${id}|${s}|${color}|${prevOpacity}`, () => composeSvg(id, s, { color, prevOpacity }));
}

/** Any fixed markup (onboarding / safety illustrations), parsed once per key. */
export function markupAst(key: string, make: () => string): JsxAST | null {
  return cached(`m|${key}`, make);
}

/** Tests only. */
export const artCacheSize = () => AST_CACHE.size;

/** Forget the parsed drawings (S-07 before the system camera opens: memory). Cards on screen keep theirs. */
export function clearArtCache(): void {
  AST_CACHE.clear();
}

/**
 * A catalog design, contained in its box (the viewBox keeps its 3:4 or 1:1 shape, centred). `scale` = share of the
 * box the drawing fills (mockup `.ht-thumb .ht-pattern` 84 %).
 */
export const PatternArt = memo(function PatternArt({
  id,
  color,
  step,
  prevOpacity,
  scale = 0.84,
}: {
  id: string;
  color: string;
  step?: number;
  prevOpacity?: number;
  scale?: number;
}) {
  const ast = patternAst(id, color, step, prevOpacity);
  if (!ast) return null;
  const pct = `${Math.round(scale * 100)}%`;
  // Keyed per drawing: a recycled grid cell (FlashList) or a step change must mount a fresh tree. Re-using the old
  // one removes props such as `fill` from native paths, and react-native-svg then paints them BLACK instead of
  // inheriting the root's fill="none" (API 37 release: Royal Bridal Mandala a black disc after search → clear).
  return <SvgAst key={`${id}|${step ?? 'all'}|${color}|${prevOpacity ?? 1}`} ast={ast} override={{ width: pct, height: pct }} />;
});

/** Fixed illustration markup at a given size. */
export const MarkupArt = memo(function MarkupArt({ artKey, make, width, height }: { artKey: string; make: () => string; width: number; height: number }) {
  const ast = markupAst(artKey, make);
  if (!ast) return null;
  return <SvgAst key={artKey} ast={ast} override={{ width, height }} />;
});
