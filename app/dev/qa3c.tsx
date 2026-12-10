// iOS QA only (qa/maestro/3c): a fresh install sits behind the S-01 gate (Stack.Protected), so the lane's first flow
// opens hennatrace://dev/qa3c?auto=1 to complete onboarding; the 3C screens then open by deep link.
// Development builds, and QA release builds made with EXPO_PUBLIC_DEV_BENCH=1 (qa-ios.yml); a store build redirects home.
import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { appDeps } from '@/services/app';
import { completeOnboarding } from '@/services/appSettings';

const QA = __DEV__ || process.env.EXPO_PUBLIC_DEV_BENCH === '1';

export default function QA3CRoute() {
  if (!QA) return <Redirect href="/" />;
  return <QA3C />;
}

function QA3C() {
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (auto !== '1') return;
    completeOnboarding(appDeps);
    void Promise.resolve().then(() => setDone(true));
  }, [auto]);
  return (
    <View style={{ padding: 24, paddingTop: 80 }}>
      {done ? <Text testID="qa3c-ready">onboarded</Text> : <Text>…</Text>}
    </View>
  );
}
