import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { FIRST_CONTENT_FALLBACK_MS, hideSplash, SPLASH_MAX_MS, SystemBars, ThemeProvider, useAppFonts, useTheme } from '@/theme';

import { ToastHost } from './Toast';

/**
 * Theme root for app/_layout.tsx: theme from the phone, system bars, fonts, splash, toast host. Children render once
 * the fonts are loaded AND `ready` (the root's own work, e.g. database migrations, is done); the native splash is
 * hidden when the first screen says its content is drawn (`firstContentShown()`), else FIRST_CONTENT_FALLBACK_MS after
 * they mount — and after SPLASH_MAX_MS whatever happens, never a stuck splash.
 *
 * app/_layout.tsx: `keepSplash()` at module level, then wrap everything (crash screen, database error, stack) in
 * `<AppRoot ready={dbState !== 'opening'}>…</AppRoot>` inside SafeAreaProvider.
 */
export function AppRoot({ ready, children }: { ready: boolean; children: ReactNode }) {
  return (
    <ThemeProvider>
      <SystemBars />
      <Gate ready={ready}>{children}</Gate>
    </ThemeProvider>
  );
}

function Gate({ ready, children }: { ready: boolean; children: ReactNode }) {
  const fonts = useAppFonts();
  const { colors } = useTheme();
  const show = ready && fonts;
  useEffect(() => {
    const id = setTimeout(hideSplash, SPLASH_MAX_MS);
    return () => clearTimeout(id);
  }, []);
  // The first screen hides the splash once its content is drawn (`firstContentShown()`); this is the fallback.
  useEffect(() => {
    if (!show) return;
    const id = setTimeout(hideSplash, FIRST_CONTENT_FALLBACK_MS);
    return () => clearTimeout(id);
  }, [show]);
  return (
    <View style={[styles.root, { backgroundColor: colors.paper }]}>
      {show ? children : null}
      {show ? <ToastHost /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
