import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { BurrowArtAsset } from '@/lib/burrow-art-assets';
import { Image } from './burrow-image';

export function WallpaperRoll({asset, size, thumbnailSize}: {
  asset: BurrowArtAsset; size: number; thumbnailSize?: number;
}) {
  const rollInset = size * .02;
  return <View pointerEvents="none" style={{width:size,height:size}}>
    <Image source={asset.thumbnail ?? asset.source} thumbnailSize={thumbnailSize} contentFit="cover"
      contentPosition="center" allowDownscaling enforceEarlyResizing
      style={{position:'absolute',top:size*.14,left:rollInset,right:size*.085,bottom:size*.005}}/>
    <Svg width="96%" height={size*.28} style={{marginLeft:rollInset}}
      viewBox="0 0 100 28" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="paper" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor="#CECCCA"/><Stop offset={0.36} stopColor="#E7E5E3"/>
          <Stop offset="1" stopColor="#B7B5B4"/>
        </LinearGradient>
      </Defs>
      <Rect x=".3" y=".5" width="99.4" height="27" rx="13.5" fill="url(#paper)" stroke="#AAA6A4" strokeWidth=".6"/>
      <Circle cx="14" cy="14" r="13.5" fill="#DEDCDA"/>
      <Path d="M16 4.6C9.3 2.6 3.8 7.7 4.1 14.3C4.4 21.6 11.6 25.4 17.4 23C23.1 20.6 24.3 13.5 20.1 9.8C16.5 6.6 10.3 8.3 9.5 12.9C8.8 17 12.9 19.5 16.1 17.8C18.1 16.7 18.3 14 16.4 13.1C15.6 12.7 14.7 12.9 14.4 13.6"
        fill="none" stroke="#A29D9B" strokeWidth="2.15" strokeLinecap="round"/>
    </Svg>
  </View>;
}
