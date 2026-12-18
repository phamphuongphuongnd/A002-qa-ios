/**
 * S-17 "Open-source libraries": every runtime dependency of package.json (name, version, licence from its own
 * package.json) + the two fonts. Run after changing dependencies: `npx tsx tools/licenses/build.ts`.
 * A test checks the list still matches package.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface LicenceEntry {
  name: string;
  version: string;
  licence: string;
}

const root = join(__dirname, '..', '..');

function licenceOf(pkg: { license?: unknown; licenses?: unknown }): string {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && typeof pkg.license === 'object' && 'type' in pkg.license) return String((pkg.license as { type: unknown }).type);
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l: { type?: string }) => l.type ?? '').filter(Boolean).join(' OR ');
  return 'See package';
}

export const FONTS: LicenceEntry[] = [
  { name: 'Fraunces (font)', version: '', licence: 'SIL Open Font License 1.1' },
  { name: 'Figtree (font)', version: '', licence: 'SIL Open Font License 1.1' },
];

export function collect(): LicenceEntry[] {
  const app = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
  const libs = Object.keys(app.dependencies)
    .sort()
    .map((name) => {
      const pkg = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'));
      return { name, version: String(pkg.version ?? ''), licence: licenceOf(pkg) };
    });
  return [...libs, ...FONTS];
}

if (require.main === module) {
  const out = join(root, 'src', 'features', 'settings', 'licences.generated.json');
  writeFileSync(out, `${JSON.stringify(collect(), null, 2)}\n`);
  console.log(`wrote ${out}`);
}
