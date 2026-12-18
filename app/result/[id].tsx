import { Stack, useLocalSearchParams } from 'expo-router';

import { ResultDetailScreen } from '@/features/results/ResultDetailScreen';
import { parseId } from '@/routes';

/** S-12 Result detail (product.md §5) — mockup app bar (edit + share), no native header. */
export default function ResultDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ResultDetailScreen id={parseId(id)} />
    </>
  );
}
