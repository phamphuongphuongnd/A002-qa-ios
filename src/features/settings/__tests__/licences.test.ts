/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import LICENCES from '../licences.generated.json';

describe('S-17 licence list (tools/licenses/build.ts)', () => {
  it('names every runtime dependency of package.json and the two fonts, each with a licence', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '../../../../package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const names = LICENCES.map((l) => l.name);
    expect(names.filter((n) => !n.endsWith('(font)')).sort()).toEqual(Object.keys(pkg.dependencies).sort());
    expect(names).toEqual(expect.arrayContaining(['Fraunces (font)', 'Figtree (font)']));
    for (const l of LICENCES) expect(l.licence.length).toBeGreaterThan(1);
  });
});
