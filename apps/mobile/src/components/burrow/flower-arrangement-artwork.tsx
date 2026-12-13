import { StyleSheet, View, type ViewStyle } from 'react-native';
import type { FlowerArrangement } from '@/lib/flower-arrangement';
import { Image } from './burrow-image';

export function FlowerArrangementArtwork({ arrangement, style }: {
  arrangement: FlowerArrangement;
  style: ViewStyle;
}) {
  return <View pointerEvents="none" style={style}>
    <Image source={arrangement.flower.source} contentFit="fill" style={StyleSheet.absoluteFillObject} />
    <Image source={arrangement.vase.source} contentFit="fill" style={StyleSheet.absoluteFillObject} />
  </View>;
}
