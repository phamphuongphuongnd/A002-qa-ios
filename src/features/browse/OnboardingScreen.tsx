import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { appDeps } from '@/services/app';
import { completeOnboarding } from '@/services/appSettings';
import { atLeastScale, firstContentShown, useTheme } from '@/theme';
import { Button, Icon, Note, TextButton, Txt, type IconName } from '@/ui';

import { Dots } from './detailParts';
import { leafRingArt, onboardingPhoneArt } from './illustrations';
import { MarkupArt } from './art';
import { onboardingBack } from './model';
import { LinkButton } from './parts';
import { useOnboarded } from './useOnboarded';
import { push } from './nav';

const PAGES = 3;

/**
 * S-01 Onboarding: 3 pages swiped sideways, dots, "Skip" on pages 1–2, "Next" / "Start browsing designs" (mockup).
 * First open: the root gate shows only this screen; finishing (or Skip) marks it seen and opens the Library — Back on
 * page 1 leaves the app. Replay (S-15): the same screen pushed on the stack; finishing goes back.
 */
export function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { space } = useTheme();
  const onboarded = useOnboarded();
  const [firstOpen] = useState(() => !onboarded);
  const [page, setPage] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);

  const goTo = (p: number) => {
    setPage(p);
    pager.current?.scrollTo({ x: p * width, animated: true });
  };
  const finish = () => {
    if (!firstOpen) {
      router.back();
      return;
    }
    completeOnboarding(appDeps);
    setFinishing(true);
  };
  // The gate opens the tabs once the setting is written (next render of the root stack); then leave S-01.
  useEffect(() => {
    if (finishing && onboarded) router.replace(routes.library());
  }, [finishing, onboarded]);

  // Android Back: previous page first; page 1 of the first open closes the app (product.md §4).
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        const action = onboardingBack(page, firstOpen);
        if (action === 'stack') return false;
        if (action === 'exit') BackHandler.exitApp();
        else goTo(page - 1);
        return true;
      });
      return () => sub.remove();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, width, firstOpen]),
  );

  const last = page === PAGES - 1;
  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]} onLayout={firstContentShown}>
      <View style={styles.top}>
        {last ? null : <TextButton testID="onb-skip" label={t('library:s01.skip')} onPress={finish} />}
      </View>
      <ScrollView
        ref={pager}
        testID="onb-pager"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.max(0, Math.min(PAGES - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}
        style={styles.flex}
      >
        <Page width={width}>
          <PageOne />
        </Page>
        <Page width={width}>
          <PageTwo />
        </Page>
        <Page width={width}>
          <PageThree />
        </Page>
      </ScrollView>
      <View style={{ paddingHorizontal: space[6], paddingTop: space[4], paddingBottom: space[4], gap: space[4] }}>
        <View accessible accessibilityLabel={t('library:s01.page', { n: page + 1 })} style={styles.center}>
          <Dots count={PAGES} index={page} />
        </View>
        <Button testID="onb-next" label={last ? t('library:s01.start') : t('library:s01.next')} block onPress={() => (last ? finish() : goTo(page + 1))} />
      </View>
    </View>
  );
}

function Page({ width, children }: { width: number; children: ReactNode }) {
  return (
    <ScrollView style={{ width }} contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  );
}

function PageOne() {
  const { colors, space } = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  // Large text needs the room: the drawing shrinks so the title stays on screen (200 %, 320 × 640).
  const box = Math.min(300, width - 48, Math.max(140, height * (atLeastScale(fontScale, 1.6) ? 0.22 : 0.38)));
  return (
    <View style={[styles.flex, { gap: space[6] }]}>
      <View style={[styles.flex, styles.center]}>
        <View style={[styles.center, { width: box, height: box * 1.1, borderRadius: 40, backgroundColor: colors.paperSunken, overflow: 'hidden' }]} accessible accessibilityRole="image" accessibilityLabel={t('library:s01.p1.art')}>
          <MarkupArt artKey={`onb1-${colors.patternInk}`} make={() => onboardingPhoneArt(colors.patternInk, colors.paperRaised)} width={box} height={box * 1.17} />
        </View>
      </View>
      <View style={{ paddingHorizontal: 28, gap: 10 }}>
        <Txt variant="display" align="center" accessibilityRole="header">
          {t('library:s01.p1.title')}
        </Txt>
        <Txt color="inkMuted" align="center">
          {t('library:s01.p1.body')}
        </Txt>
      </View>
    </View>
  );
}

function SetupRow({ icon, title, sub }: { icon: IconName; title: string; sub: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.li}>
      <View style={[styles.disc48, { backgroundColor: colors.hennaSoft }]}>
        <Icon name={icon} size={24} color={colors.hennaText} />
      </View>
      <View style={styles.flex}>
        <Txt variant="label">{title}</Txt>
        <Txt color="inkMuted">{sub}</Txt>
      </View>
    </View>
  );
}

function PageTwo() {
  const { space } = useTheme();
  return (
    <View style={styles.flex}>
      <Txt variant="display" accessibilityRole="header" style={{ paddingHorizontal: 28, paddingTop: space[2] }}>
        {t('library:s01.p2.title')}
      </Txt>
      <View style={{ paddingHorizontal: space[6], paddingTop: 28, gap: 22 }}>
        <SetupRow icon="glass" title={t('library:s01.p2.stand')} sub={t('library:s01.p2.standSub')} />
        <SetupRow icon="sun" title={t('library:s01.p2.light')} sub={t('library:s01.p2.lightSub')} />
        <SetupRow icon="lock" title={t('library:s01.p2.lock')} sub={t('library:s01.p2.lockSub')} />
      </View>
      <View style={styles.flex} />
      <Note icon="camera" style={{ marginHorizontal: space[6], marginTop: space[6] }}>
        {t('library:s01.p2.camera')}
      </Note>
    </View>
  );
}

export function SafetyBullet({ icon, color, text }: { icon: IconName; color: string; text: string }) {
  return (
    <View style={styles.li}>
      <Icon name={icon} size={22} color={color} />
      <Txt style={styles.flex}>{text}</Txt>
    </View>
  );
}

function PageThree() {
  const { colors, space } = useTheme();
  return (
    <View style={styles.flex}>
      <View style={[styles.center, { paddingTop: 4 }]} importantForAccessibility="no-hide-descendants">
        <MarkupArt artKey={`leafring-${colors.leaf}`} make={() => leafRingArt(colors.leaf)} width={170} height={170} />
      </View>
      <Txt variant="display" align="center" accessibilityRole="header" style={{ paddingHorizontal: 28, paddingTop: space[2] }}>
        {t('library:s01.p3.title')}
      </Txt>
      <View style={{ paddingHorizontal: 28, paddingTop: space[5], gap: 14 }}>
        <SafetyBullet icon="check" color={colors.hennaText} text={t('library:s01.p3.natural')} />
        <SafetyBullet icon="alert" color={colors.dangerText} text={t('library:s01.p3.black')} />
        <SafetyBullet icon="clock" color={colors.hennaText} text={t('library:s01.p3.patch')} />
      </View>
      <View style={[styles.center, { marginTop: space[3] }]}>
        <LinkButton testID="onb-safety" label={t('library:s01.p3.more')} icon="chevR" onPress={() => push(routes.safety())} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  top: { minHeight: 48, flexDirection: 'row', justifyContent: 'flex-end', paddingRight: 8 },
  page: { flexGrow: 1, paddingBottom: 8 },
  center: { alignItems: 'center', justifyContent: 'center' },
  li: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  disc48: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});

