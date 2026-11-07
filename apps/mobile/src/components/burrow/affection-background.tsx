import {memo} from 'react';
import {Image as NativeImage,StyleSheet,View} from 'react-native';
import {useAppViewport} from '@/lib/app-viewport';
import {BURROW_BACKGROUNDS} from '@/lib/burrow-art-assets';
import {Image} from './burrow-image';

const art=NativeImage.resolveAssetSource(BURROW_BACKGROUNDS.affectionSend);

/** Cover once in canvas coordinates. URI and decoded-ref image paths must
 * never choose different native top/center cropping offsets. */
export function affectionBackgroundFrame(width:number,height:number,sourceWidth=art.width,sourceHeight=art.height){
  const scale=Math.max(width/sourceWidth,height/sourceHeight);
  const imageWidth=sourceWidth*scale,imageHeight=sourceHeight*scale;
  return {left:(width-imageWidth)/2,top:0,width:imageWidth,height:imageHeight};
}

export const AffectionBackground=memo(function AffectionBackground(){
  const {width,height}=useAppViewport();
  return <View pointerEvents="none" accessible={false} testID="affection-background" style={styles.clip}>
    <Image source={BURROW_BACKGROUNDS.affectionSend} accessible={false} contentFit="fill"
      style={[styles.image,affectionBackgroundFrame(width,height)]}/>
  </View>;
});

const styles=StyleSheet.create({clip:{...StyleSheet.absoluteFillObject,overflow:'hidden' as const},image:{position:'absolute' as const}});
