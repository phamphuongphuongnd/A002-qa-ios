/**
 * /save-result opened as a route (dev routes list, or a later caller): the same S-08 sheet over a dark backdrop.
 * The Trace screen itself shows the sheet in place (camera + design stay visible behind it, mockup S08SaveResult).
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { parseDesignRef } from '@/routes';
import { showToast } from '@/ui';

import { SaveResultSheet } from './SaveResultSheet';
import { useTraceDesign } from './useTraceDesign';

export function SaveResultRoute() {
  const params = useLocalSearchParams<{ photo?: string; design?: string }>();
  const photo = Array.isArray(params.photo) ? params.photo[0] : params.photo;
  const ref = parseDesignRef(params.design);
  const design = useTraceDesign(ref);
  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {photo ? (
        <SaveResultSheet
          photo={photo}
          designRef={ref}
          designName={design.status === 'missing' ? null : design.design.name}
          mode="hand"
          onClose={() => router.back()}
          onSaved={(m) => {
            showToast({ message: m.text, action: m.action });
            router.back();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#0E0A07' } });
