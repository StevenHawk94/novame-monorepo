import { StyleSheet, View } from 'react-native';
import type { MajorUpdateCatalogItem } from '@/lib/app-major-update-api';
import { burrowArtFor, burrowArtForItem, HOME_BACKGROUND_FLOOR } from '@/lib/burrow-art-assets';
import { HOME_WALLPAPER_LAYOUT as wall, homeArtLayout, homeBackgroundLayout } from '@/lib/burrow-home-layout';
import { Image } from './burrow-image';

export function PlushieRoomBackground({wallpaper,width,height,topInset}:{
  wallpaper?:MajorUpdateCatalogItem;width:number;height:number;topInset:number;
}){
  const paper=burrowArtForItem(wallpaper,'wallpapers')??burrowArtFor('wallpapers')!;
  const {scale,artHeight,left}=homeArtLayout(width,height,0);
  const {floor}=homeBackgroundLayout();
  // Anchor to the mounted route's bottom. On Android the app window and the
  // native screen can differ by the space reserved for system navigation.
  const box=({x,y,width,height}:typeof wall)=>({position:'absolute' as const,
    left:left+x*scale,bottom:artHeight-(y+height)*scale,width:width*scale,height:height*scale});
  const needsBackdrop=left>0||height-topInset>artHeight-wall.y*scale;
  return <View testID="plushie-room-background" pointerEvents="none" style={[StyleSheet.absoluteFillObject,{top:topInset,overflow:'hidden',backgroundColor:'#B75833'}]}>
    {needsBackdrop&&<>
      <Image source={paper.source} contentFit="cover" contentPosition="top" style={{position:'absolute',top:-topInset,left:0,width,height}}/>
      <View style={{...StyleSheet.absoluteFillObject,backgroundColor:'rgba(37, 20, 13, 0.35)'}}/>
    </>}
    <Image testID="plushie-room-wallpaper" source={paper.source} contentFit="fill" style={box(wall)}/>
    <Image testID="plushie-room-floor" source={HOME_BACKGROUND_FLOOR.source} contentFit="fill" style={box(floor)}/>
  </View>;
}
