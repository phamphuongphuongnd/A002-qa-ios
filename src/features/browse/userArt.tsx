import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { appDeps } from '@/services/app';

/**
 * An imported design (S-07 → My designs): its PNG / JPEG in designs/, contained. The file name carries a timestamp +
 * token, so a new import never shows a cached old image (A009 B-50).
 */
export function UserDesignImage({ filePath, style }: { filePath: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.fill, style]}>
      <Image source={{ uri: appDeps.files.uri(filePath) }} style={styles.img} contentFit="contain" recyclingKey={filePath} transition={0} accessibilityIgnoresInvertColors />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  img: { width: '88%', height: '88%' },
});
