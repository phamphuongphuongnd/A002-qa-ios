/**
 * First-open gate of the real root stack (RootStack) with stub screens: a fresh install never lands on a dev / QA
 * route or a blank page, and an unknown link before S-01 opens S-01 (A13 df41b5a: endless "dev/qa3c" redirect loop).
 */
import { Stack } from 'expo-router';
import { ExpoRoot } from 'expo-router/build/ExpoRoot';
import { getMockContext } from 'expo-router/build/testing-library/mock-config';
import { act } from 'react';
import { Text } from 'react-native';
import { createRoot, type TestInstance } from 'test-renderer';

import { ThemeProvider } from '@/theme';

const mockState = { onboarded: false, dev: false };
jest.mock('../useOnboarded', () => ({ useOnboarded: () => mockState.onboarded }));
jest.mock('@/features/import/usePendingImport', () => ({ usePendingImport: () => {} }));
jest.mock('../devRoutes', () => ({
  get DEV_ROUTES() {
    return mockState.dev;
  },
  homeHref: (onboarded: boolean) => (onboarded ? '/' : '/onboarding'),
}));

// expo-router's own test mocks (gesture handler, reanimated, expo-linking) — without its testing-library entry, which
// needs @testing-library/react-native (not a dependency).
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('expo-router/build/testing-library/mocks');

/* eslint-disable import/first -- after the mocks */
import NotFound from '../../../../app/+not-found';
import { RootStack } from '../RootStack';
/* eslint-enable import/first */

const stub = (label: string) =>
  function Stub() {
    return <Text>{label}</Text>;
  };
const ROUTES = [
  'filters', 'pattern/[id]', 'trace', 'lightbox', 'import', 'save-result', 'timelapse', 'result/[id]', 'settings/backup',
  'settings/how-to-trace', 'settings/credits', 'settings/about', 'settings/delete-all', 'settings/safety', 'dev/index',
  'dev/camera', 'dev/qa3c', 'dev/sample', 'dev/timelapse',
];

function textsOf(node: TestInstance | string, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else node.children.forEach((c) => textsOf(c, out));
  return out;
}

let shown = '';
async function open(url: string, { onboarded, dev }: { onboarded: boolean; dev: boolean }) {
  mockState.onboarded = onboarded;
  mockState.dev = dev;
  process.env.EXPO_ROUTER_IMPORT_MODE = 'sync';
  const context = getMockContext(
    {
      _layout: () => (
        <ThemeProvider>
          <RootStack />
        </ThemeProvider>
      ),
      '(tabs)/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
      '(tabs)/index': stub('Library'),
      onboarding: stub('Onboarding'),
      '+not-found': NotFound,
      ...Object.fromEntries(ROUTES.map((r) => [r, stub(`route ${r}`)])),
    },
  );
  const root = createRoot();
  await act(async () => {
    root.render(<ExpoRoot context={context} location={url} />);
  });
  // Redirects settle over a few frames.
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 10)));
  shown = textsOf(root.container).join('|');
  await act(async () => root.unmount());
}
const screenText = () => shown;

describe('fresh install (not onboarded)', () => {
  it.each(['/', '/library', '/favorites', '/pattern/palm-bridal-01', '/dev/qa3c', '/dev/sample', '/dev/index', '/nope'])(
    'store build: %s → Onboarding',
    async (url) => {
      await open(url, { onboarded: false, dev: false });
      expect(screenText()).toContain('Onboarding');
      expect(screenText()).not.toMatch(/route dev\//);
    },
  );

  it('S-01 page 3 safety tips stay open before onboarding', async () => {
    await open('/settings/safety', { onboarded: false, dev: false });
    expect(screenText()).toContain('route settings/safety');
  });

  it('QA build: the iOS QA entry points still open (they finish S-01 themselves)', async () => {
    await open('/dev/qa3c', { onboarded: false, dev: true });
    expect(screenText()).toContain('route dev/qa3c');
  });

  it('QA build: home is still Onboarding', async () => {
    await open('/', { onboarded: false, dev: true });
    expect(screenText()).toContain('Onboarding');
  });
});

describe('onboarded', () => {
  it.each(['/', '/library', '/nope'])('%s → Library', async (url) => {
    await open(url, { onboarded: true, dev: false });
    expect(screenText()).toContain('Library');
  });

  it('store build: dev routes are closed → Library', async () => {
    await open('/dev/qa3c', { onboarded: true, dev: false });
    expect(screenText()).toContain('Library');
  });

  it('a guarded screen opens normally', async () => {
    await open('/pattern/palm-bridal-01', { onboarded: true, dev: false });
    expect(screenText()).toContain('route pattern/[id]');
  });
});
