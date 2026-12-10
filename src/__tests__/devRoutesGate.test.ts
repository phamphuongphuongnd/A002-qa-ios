/** @jest-environment node */
/**
 * Dev / QA routes (app/dev/*) ship in every bundle (expo-router bundles all route files), so each one must refuse to
 * render in a store build: its default export redirects unless `__DEV__`, or a QA build inlined
 * EXPO_PUBLIC_DEV_BENCH=1 (only .github/workflows/qa-ios.yml sets it — never a release / store build).
 */
import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const GATES = [/^__DEV__$/, /^__DEV__ \|\| process\.env\.EXPO_PUBLIC_DEV_BENCH === '1'$/];

describe('app/dev routes are closed in a store build', () => {
  const files = readdirSync(join(ROOT, 'app', 'dev')).filter((f) => /\.tsx?$/.test(f));

  it('there are dev routes to check (camera, timelapse, index, QA ones)', () => {
    expect(files).toEqual(expect.arrayContaining(['camera.tsx', 'index.tsx', 'timelapse.tsx', 'qa3c.tsx', 'sample.tsx']));
  });

  it.each(files)('%s: the default export redirects first unless the dev / QA flag is on', (f) => {
    const src = read(`app/dev/${f}`).replace(/\r\n/g, '\n');
    const body = src.match(/export default function \w+\([^)]*\)[^{]*\{\n([\s\S]*?)\n\}/)?.[1];
    expect(body).toBeDefined();
    const first = body!.trim().split('\n')[0]!;
    const m = first.match(/^if \(!(\w+)\) return <Redirect href=\{?[^>]+\}? \/>;$/);
    expect(m).not.toBeNull();
    const flag = m![1]!;
    const value = flag === '__DEV__' ? '__DEV__' : src.match(new RegExp(`^const ${flag} = (.+);$`, 'm'))?.[1];
    expect(GATES.some((g) => g.test(value ?? ''))).toBe(true);
  });

  it('only the QA iOS workflow turns EXPO_PUBLIC_DEV_BENCH on', () => {
    const candidates = [
      ...readdirSync(join(ROOT, '.github', 'workflows')).map((f) => `.github/workflows/${f}`),
      'app.json',
      'eas.json',
      'package.json',
      '.env',
      '.env.production',
    ].filter((p) => existsSync(join(ROOT, p)));
    const setting = candidates.filter((p) => /EXPO_PUBLIC_DEV_BENCH\s*[:=]/.test(read(p)));
    expect(setting).toEqual(['.github/workflows/qa-ios.yml']);
  });
});
