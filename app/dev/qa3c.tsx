// QA-only (qa-ios/3c, never on dev): a fresh install sits behind the S-01 gate (Stack.Protected), so the lane's first
// flow opens hennatrace://dev/qa3c?auto=1 to complete onboarding; the 3C screens then open by deep link.
import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { appDeps } from '@/services/app';
import { completeOnboarding } from '@/services/appSettings';

export default function QA3C() {
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (auto !== '1') return;
    completeOnboarding(appDeps);
    setDone(true);
  }, [auto]);
  return (
    <View style={{ padding: 24, paddingTop: 80 }}>
      {done ? <Text testID="qa3c-ready">onboarded</Text> : <Text>…</Text>}
    </View>
  );
}
