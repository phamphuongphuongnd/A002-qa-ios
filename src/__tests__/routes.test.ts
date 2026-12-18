import { existsSync, readdirSync } from 'fs';
import { join } from 'path';

import { parseDesignRef, parseId, parseTraceMode, routes } from '../routes';

const app = join(__dirname, '..', '..', 'app');

/** expo-router file for a path: tabs live in app/(tabs), dynamic segments are [param] files. */
function routeFile(href: string): string | null {
  const path = href.split('?')[0]!.replace(/^\//, '');
  if (path === '') return join(app, '(tabs)', '(library)', 'index.tsx');
  const parts = path.split('/');
  const candidates = [
    join(app, '(tabs)', `${path}.tsx`),
    // S-02a lives in the Library tab's stack (tab bar stays).
    ...(parts.length > 1 ? [join(app, '(tabs)', '(library)', ...parts.slice(0, -1))] : []),
    join(app, `${path}.tsx`),
    join(app, path, 'index.tsx'),
    // last segment dynamic: app/<dir>/[x].tsx
    ...(parts.length > 1 ? [join(app, ...parts.slice(0, -1))] : []),
  ];
  for (const c of candidates) {
    if (c.endsWith('.tsx')) {
      if (existsSync(c)) return c;
    } else if (existsSync(c)) {
      const dyn = readdirSync(c).find((f) => /^\[[a-z]+\]\.tsx$/i.test(f));
      if (dyn) return join(c, dyn);
    }
  }
  return null;
}

describe('routes (product.md §4)', () => {
  const samples: Record<keyof typeof routes, string> = {
    library: routes.library() as string,
    favorites: routes.favorites({ segment: 'designs' }) as string,
    myHenna: routes.myHenna() as string,
    settings: routes.settings() as string,
    onboarding: routes.onboarding() as string,
    collection: routes.collection('bridal') as string,
    filters: routes.filters({ occasion: 'eid' }) as string,
    pattern: routes.pattern('palm-lotus-01') as string,
    trace: routes.trace('catalog:palm-lotus-01', { mode: 'paper' }) as string,
    lightbox: routes.lightbox('user:3') as string,
    importImage: routes.importImage() as string,
    saveResult: routes.saveResult('file:///data/x.jpg') as string,
    timelapse: routes.timelapse('file:///data/x.mp4', 'catalog:a') as string,
    result: routes.result(7) as string,
    backup: routes.backup() as string,
    howToTrace: routes.howToTrace() as string,
    safety: routes.safety() as string,
    credits: routes.credits() as string,
    about: routes.about() as string,
    deleteAll: routes.deleteAll() as string,
    devRoutes: routes.devRoutes() as string,
  };

  it.each(Object.entries(samples))('%s → %s has a screen file under app/', (_name, href) => {
    expect(routeFile(href)).not.toBeNull();
  });

  it('encodes query values', () => {
    expect(samples.trace).toBe('/trace?design=catalog%3Apalm-lotus-01&mode=paper');
    expect(samples.saveResult).toBe('/save-result?photo=file%3A%2F%2F%2Fdata%2Fx.jpg');
    expect(routes.trace('user:2')).toBe('/trace?design=user%3A2');
  });

  it('parses params', () => {
    expect(parseId('12')).toBe(12);
    expect(parseId(['5'])).toBe(5);
    for (const bad of [undefined, '', '0', '-1', '1.5', 'new', '99999999999999999999']) expect(parseId(bad)).toBeNull();
    expect(parseDesignRef('catalog:palm-lotus-01')).toBe('catalog:palm-lotus-01');
    expect(parseDesignRef('user:3')).toBe('user:3');
    for (const bad of [undefined, 'user:0', 'user:x', 'catalog:', 'catalog:Bad Id', 'other:1']) expect(parseDesignRef(bad)).toBeNull();
    expect(parseTraceMode('hand')).toBe('hand');
    expect(parseTraceMode('lightbox')).toBeNull();
  });
});
