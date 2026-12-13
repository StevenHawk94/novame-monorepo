import { memo } from 'react';
import { View } from 'react-native';
import type { BurrowArtAsset } from '@/lib/burrow-art-assets';
import { useOwnerPlushieAppearance } from '@/lib/plushie-appearance';
import { plushieArtStyle } from '@/lib/plushie-room-layout';
import { Image } from './burrow-image';

export const PlushieThumbnail = memo(function PlushieThumbnail({ ownerId, asset, toyId, size, thumbnailSize, tintColor, active = true, label }: {
  ownerId: string | undefined;
  asset: BurrowArtAsset;
  toyId?: string;
  size: number;
  thumbnailSize?: number;
  tintColor?: string;
  active?: boolean;
  label?: string;
}) {
  const art = useOwnerPlushieAppearance(asset, ownerId, toyId, true, active);
  return <View style={{ width: size, height: size, overflow: 'hidden' }} accessibilityLabel={label}>
    <Image source={art.source} thumbnailSize={thumbnailSize} contentFit="fill" allowDownscaling enforceEarlyResizing
      tintColor={tintColor} style={plushieArtStyle(art, size)}/>
  </View>;
});
