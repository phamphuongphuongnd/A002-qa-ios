// First, as a bare side-effect import: initialises i18n before any screen module. A named import alone is NOT enough —
// Metro `inlineRequires` (metro.config.js) defers `import { t }` until the first t() call, so a cold start on a fresh
// install rendered raw keys (A010 B-01). Bare imports are never inlined.
/* eslint-disable import/no-duplicates -- the bare import is deliberate (see comment above) */
import '@/i18n';
import { t } from '@/i18n';
/* eslint-enable import/no-duplicates */

import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ensureMigrated } from '@/db';
import { useOnboarded } from '@/features/browse/useOnboarded';
import { perfMark } from '@/perf/marks';
import { runStartupHousekeeping, runStartupRecovery } from '@/services/app';
import { afterFirstScreen, FALLBACK_MS, firstScreenSettled } from '@/services/startupGate';
import { keepSplash, useTheme } from '@/theme';
import { AppRoot } from '@/ui';
import { clearCrash, CrashScreen, installCrashHandler, useCrashed } from '@/ui/Crash';

// The native splash stays until fonts + database are ready (AppRoot hides it).
keepSplash();

perfMark('layoutModule');

// An error thrown in a handler / timer would close the release app: show "Something went wrong" + Reload instead.
installCrashHandler();

/** The 4 tabs at the bottom, every other screen pushed above them (product.md §4). */
export const unstable_settings = { anchor: '(tabs)' };

/**
 * Root: database migrations before the first screen (failure → the database error screen), crash screen, gesture +
 * safe-area roots, theme root (AppRoot: theme, system bars, fonts, splash, toast host — 3A kit), the stack with the
 * first-open gate (S-01), startup housekeeping after the first screen (2C).
 */
export default function RootLayout() {
  const [dbState, setDbState] = useState<'opening' | 'ready' | 'failed'>('opening');
  const [attempt, setAttempt] = useState(0);
  // After an error escaped a handler: the crash screen; Reload re-mounts every screen (fresh reads from SQLite).
  const crashed = useCrashed();
  const [mount, setMount] = useState(0);

  useEffect(() => {
    perfMark('migrateStart');
    ensureMigrated().then(
      async () => {
        perfMark('migrated');
        // A restore killed half-way is finished or rolled back before any screen reads the data (2C); ~1 ms when
        // there is nothing to recover. Its own failure must not keep the app shut: housekeeping retries it later.
        await runStartupRecovery().catch(() => {});
        perfMark('recovered');
        setDbState('ready');
      },
      () => setDbState('failed'),
    );
  }, [attempt]);

  // Work the first screen does not need waits for it (src/services/startupGate.ts); here after FALLBACK_MS at most.
  const ready = dbState === 'ready';
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(firstScreenSettled, FALLBACK_MS);
    const cancel = afterFirstScreen(() => void runStartupHousekeeping());
    return () => {
      clearTimeout(id);
      cancel();
    };
  }, [ready]);

  perfMark('rootRender');

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppRoot ready={dbState !== 'opening'}>
        {crashed ? (
          <CrashScreen
            onReload={() => {
              setMount((n) => n + 1);
              clearCrash();
            }}
          />
        ) : dbState === 'failed' ? (
          <DatabaseError
            onRetry={() => {
              setDbState('opening');
              setAttempt((n) => n + 1);
            }}
          />
        ) : (
          <RootStack key={mount} />
        )}
        </AppRoot>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  perfMark('rootStack');
  const { colors, type } = useTheme();
  // First open (and after Delete all data): only S-01 is reachable until it is done (product.md §4). Live setting,
  // so completing it opens the tabs; S-15 "Replay onboarding" pushes the same route once onboarded.
  const onboarded = useOnboarded();
  return (
    <Stack
      screenOptions={{
        presentation: 'card',
        contentStyle: { backgroundColor: colors.paper },
        headerStyle: { backgroundColor: colors.paper },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: type.heading.fontFamily, fontSize: type.heading.fontSize },
        headerShadowVisible: false,
      }}
    >
      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="filters"
          options={{ headerShown: false, presentation: 'formSheet', sheetAllowedDetents: 'fitToContents', sheetGrabberVisible: false, sheetCornerRadius: 28, contentStyle: { backgroundColor: colors.paperRaised } }}
        />
        <Stack.Screen name="pattern/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="trace" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="lightbox" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="import" options={{ title: t('results:s07.title') }} />
        <Stack.Screen name="save-result" options={{ title: t('trace:s08.title'), presentation: 'modal' }} />
        <Stack.Screen name="timelapse" options={{ title: t('trace:s09.title') }} />
        <Stack.Screen name="result/[id]" options={{ title: t('results:s12.title') }} />
        <Stack.Screen name="settings/backup" options={{ title: t('settings:s14.title') }} />
        <Stack.Screen name="settings/how-to-trace" options={{ headerShown: false }} />
        <Stack.Screen name="settings/credits" options={{ title: t('settings:s17.title') }} />
        <Stack.Screen name="settings/about" options={{ title: t('settings:s18.title') }} />
        <Stack.Screen name="settings/delete-all" options={{ title: t('settings:s19.title') }} />
        <Stack.Screen name="dev/index" options={{ title: 'Routes (dev)' }} />
      </Stack.Protected>
      {/* Reachable from S-01 page 3 ("More safety tips") before onboarding is done. */}
      <Stack.Screen name="settings/safety" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: onboarded, animation: onboarded ? 'default' : 'none' }} />
    </Stack>
  );
}

/** A render error anywhere below the root (expo-router wraps the root layout in it): same screen, Reload = retry. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaProvider>
      <CrashScreen onReload={() => void retry()} />
    </SafeAreaProvider>
  );
}

/** The database could not be opened / migrated (disk full, corrupt file, wrong bundle): nothing else can work. */
function DatabaseError({ onRetry }: { onRetry: () => void }) {
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#FFFFFF' : '#000000';
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: dark ? '#000000' : '#FFFFFF' }}>
      <Text accessibilityRole="header" style={{ color: ink, fontSize: 20, textAlign: 'center' }}>
        {t('common:dbError.title')}
      </Text>
      <Text style={{ color: ink, textAlign: 'center' }}>{t('common:dbError.body')}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 24 }}>
        <Text style={{ color: ink, fontSize: 16 }}>{t('common:dbError.retry')}</Text>
      </Pressable>
    </View>
  );
}
