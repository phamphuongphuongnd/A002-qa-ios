/**
 * The design a result points at, as a picture: a catalog pattern (all steps, pattern-ink on the card) or an imported
 * design's PNG. Used by S-12's design card and the S-11 empty state.
 */
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { composeSvg, getPatternArt } from '@/catalog';
import { useTheme } from '@/theme';

export function CatalogArt({ id, size, color, style }: { id: string; size: number; color?: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const ink = color ?? colors.patternInk;
  const xml = useMemo(() => {
    const art = getPatternArt(id);
    return art ? composeSvg(id, art.layers.length, { color: ink, prevOpacity: 1 }) : null;
  }, [id, ink]);
  if (!xml) return <View style={[{ width: size, height: size }, style]} />;
  return (
    <View style={style} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}

export function UserDesignArt({ uri, size }: { uri: string; size: number }) {
  return <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" accessible={false} recyclingKey={uri} />;
}
