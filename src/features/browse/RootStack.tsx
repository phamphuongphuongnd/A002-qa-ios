import { Stack } from 'expo-router';

import { t } from '@/i18n';
import { usePendingImport } from '@/features/import/usePendingImport';
import { LeftoverTimelapse } from '@/features/trace/LeftoverTimelapse';
import { perfMark } from '@/perf/marks';
import { routes } from '@/routes';
import { useTheme } from '@/theme';

import { DEV_ROUTES, homeHref } from './devRoutes';
import { useOnboarded } from './useOnboarded';

/**
 * The root stack (app/_layout.tsx): 4 tabs + every screen pushed above them (product.md §4), behind the first-open
 * gate. Not onboarded → every guarded route (and an unknown link, +not-found) goes to S-01 — never a blank page.
 */
export function RootStack() {
  perfMark('rootStack');
  const { colors, type } = useTheme();
  // First open (and after Delete all data): only S-01 is reachable until it is done (product.md §4). Live setting,
  // so completing it opens the tabs; S-15 "Replay onboarding" pushes the same route once onboarded.
  const onboarded = useOnboarded();
  const home = homeHref(onboarded);
  return (
    <>
      {/* Android stopped the app while the photo picker / camera of S-07 was open: reopen S-07 with that image (3D). */}
      <PendingImport enabled={onboarded} />
      {/* The app was closed while a timelapse was filmed, made or waiting for Save: offer to finish it (A003 B-10). */}
      <LeftoverTimelapse ready={onboarded} />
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
        <Stack.Protected guard={onboarded} redirectTo={routes.onboarding()}>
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
          <Stack.Protected guard={DEV_ROUTES}>
            <Stack.Screen name="dev/index" options={{ title: 'Routes (dev)' }} />
          </Stack.Protected>
        </Stack.Protected>
        {/* Dev bench + iOS QA entry points (they finish S-01 themselves): never a route in a store build. */}
        <Stack.Protected guard={DEV_ROUTES} redirectTo={home}>
          <Stack.Screen name="dev/camera" />
          <Stack.Screen name="dev/qa3c" />
          <Stack.Screen name="dev/sample" />
          <Stack.Screen name="dev/timelapse" />
        </Stack.Protected>
        {/* Reachable from S-01 page 3 ("More safety tips") before onboarding is done. */}
        <Stack.Screen name="settings/safety" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: onboarded, animation: onboarded ? 'default' : 'none' }} />
      </Stack>
    </>
  );
}

/**
 * usePendingImport reads the root navigation state, so its component re-renders on every navigation change. Kept in
 * this leaf instead of RootStack: at a cold start the state changes twice right after Library mounts, and each time
 * the whole Stack re-rendered (52 + 98 ms on the emulator, production bundle) before the splash could hide.
 */
function PendingImport({ enabled }: { enabled: boolean }) {
  usePendingImport(enabled);
  return null;
}
