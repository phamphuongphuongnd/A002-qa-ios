import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { useTheme } from '@/theme';
import { Button, Icon, Txt, type IconName } from '@/ui';

import { MarkupArt } from './art';
import { leafRingArt } from './illustrations';
import { AppBar } from './parts';
import { push } from './nav';

const HOW: [IconName, string, string][] = [
  ['glass', 'library:s15.prop', 'library:s15.propBody'],
  ['sun', 'library:s15.light', 'library:s15.lightBody'],
  ['pinch', 'library:s15.align', 'library:s15.alignBody'],
  ['lock', 'library:s15.lock', 'library:s15.lockBody'],
  ['flip', 'library:s15.flip', 'library:s15.flipBody'],
  ['paper', 'library:s15.paper', 'library:s15.paperBody'],
];

/** S-15 How to trace: 6 cards (mockup `ht-big`) + "Replay onboarding". */
export function HowToTraceScreen() {
  const insets = useSafeAreaInsets();
  const { colors, radius, shadows, space } = useTheme();
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AppBar title={t('library:s15.title')} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space[4], paddingBottom: insets.bottom + 24, gap: 10 }}>
        {HOW.map(([icon, title, body]) => (
          <View key={title} style={[styles.big, { backgroundColor: colors.paperRaised, borderRadius: radius.lg, boxShadow: shadows.card }]}>
            <View style={[styles.tile, { backgroundColor: colors.hennaSoft }]}>
              <Icon name={icon} size={24} color={colors.hennaText} />
            </View>
            <View style={styles.flex}>
              <Txt variant="label">{t(title as 'library:s15.prop')}</Txt>
              <Txt variant="bodySm" color="inkMuted">
                {t(body as 'library:s15.prop')}
              </Txt>
            </View>
          </View>
        ))}
        <Button testID="replay-onboarding" label={t('library:s15.replay')} variant="ghost" block onPress={() => push(routes.onboarding())} />
      </ScrollView>
    </View>
  );
}

const SAFETY: [IconName, string][] = [
  ['check', 'library:s16.natural'],
  ['alert', 'library:s16.black'],
  ['clock', 'library:s16.patch'],
  ['close', 'library:s16.skin'],
  ['user', 'library:s16.children'],
  ['drop', 'library:s16.reaction'],
];

/** S-16 Henna safety tips (product.md §3.12) + "This is general information, not medical advice." */
export function SafetyScreen() {
  const insets = useSafeAreaInsets();
  const { colors, space } = useTheme();
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AppBar title={t('library:s16.title')} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space[4], paddingBottom: insets.bottom + 24, gap: 14 }}>
        <View style={styles.center} importantForAccessibility="no-hide-descendants">
          <MarkupArt artKey={`leafring-${colors.leaf}`} make={() => leafRingArt(colors.leaf)} width={120} height={120} />
        </View>
        <View style={{ gap: 12 }}>
          {SAFETY.map(([icon, text], i) => (
            <View key={text} style={styles.li}>
              <View style={[styles.dotc, { backgroundColor: i === 1 ? colors.paperSunken : colors.hennaSoft }]}>
                <Icon name={icon} size={18} color={i === 1 ? colors.dangerText : colors.hennaText} />
              </View>
              <Txt style={styles.flex}>{t(text as 'library:s16.natural')}</Txt>
            </View>
          ))}
        </View>
        <Txt variant="bodySm" color="inkMuted">
          {t('library:s16.disclaimer')}
        </Txt>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  center: { alignItems: 'center' },
  big: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14 },
  tile: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  li: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dotc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
