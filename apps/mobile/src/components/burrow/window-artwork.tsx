import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ImageSource } from 'expo-image';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';
import { Image } from './burrow-image';
import { HOME_WINDOW_LANDSCAPES, type BurrowArtAsset } from '@/lib/burrow-art-assets';
import { useBurrowEnvironment } from '@/lib/use-burrow-environment';
import { WINDOW_MULLION_CENTER } from '@/lib/burrow-home-layout';

const opening='M100 318C100 202 162 112 256 112C349 112 410 202 410 318V449Q410 470 396 470H114Q100 470 100 449Z';
// The opaque trim crops this larger path to each frame's exact opening.
const shadeOpening='M94 287C94 182 164 101 256 101S418 182 418 287V479H94Z';
const mullions=`M${WINDOW_MULLION_CENTER.x} 108V472M98 ${WINDOW_MULLION_CENTER.y}H413`;
const finishes: Record<string,string> = {
  Dark_Wood:'#6C402A', Light_Wood:'#D6A373', Green:'#8E9F80', Navy:'#374F70', Orange:'#DA7540',
  Pink:'#D69B9A', Purple:'#95699A', White:'#E3DFD4',
  Pattern_Clouds:'#87B7D8', Pattern_Flowers:'#C7917C', Pattern_Gingham:'#B77D63', Pattern_Hearts:'#D897A0',
  Pattern_Polka_Dots:'#C68C7F', Pattern_Rainbow:'#B193BE', Pattern_Stars:'#67799B', Pattern_Waves:'#76A9B7',
  Theme_Christmas:'#DAB673', Theme_Gingerbread:'#AB6740', Theme_Halloween:'#865875', Theme_Mushroom:'#B87258',
  Theme_Snowman:'#9BB8CA', Theme_Sunflower:'#CC9B48', Theme_Sweetheart:'#DB8F9D',
  Holiday_Red_Gold:'#E39524', Holiday_Gingerbread:'#8D4D22',
  Holiday_Candy_Stripe:'#AF2223', Holiday_Iced_Gingerbread:'#965428',
  Classic_Walnut:'#4D2918', Christmas_Garland:'#A81D1F', Christmas_Holly:'#073F1C',
  Cloud_Blue:'#59B5F5', Cloud_Lilac:'#C39BF4', Cloud_Peach:'#FAB16C',
  Coastal_Stripe:'#16345E', Coastal_Wave:'#76BB9F',
  Deco_Burgundy:'#7B1129', Deco_Emerald:'#003623',
  Desert_Cactus:'#C57D23', Desert_Canyon:'#DD8048', Desert_Diamond:'#B59A73',
  Funky_Coral:'#FA5950', Gothic_Gold:'#322D25', Marble_Gold:'#BD902B',
  Marble_Jade:'#0B5E3B', Marble_Noir:'#3C3A38', Metal_Brass:'#403C39',
  Metal_Copper:'#663B28', Metal_Pewter:'#39434F', Mosaic_Terracotta:'#B96E45',
  Neon_Star:'#45099A', Patchwork_Cottage:'#667449', Plaid_Tartan:'#7B0C24',
  Pop_Cobalt:'#0131AC', Pop_Mint:'#002171', Retro_Amber:'#BA591A',
  Retro_Daisy:'#7A6C28', Retro_Tile:'#A3461C', Retro_Wave:'#8E4221',
  Terrazzo_Charcoal:'#404044', Terrazzo_Cream:'#DDC59E', Terrazzo_Rose:'#B26070',
  Treehouse_Birch:'#CBB590', Treehouse_Oak:'#CA7E3A', Treehouse_Walnut:'#6E3C24',
};
type WindowMode = 'room'|'open'|'message';
type WindowRect = readonly [left:number,top:number,width:number,height:number];
const percent = (value:number) => `${value}%` as const;

// These eight shipped Cross frames still have baked mullions. Reveal the
// matching landscape through both old bar regions, then use the intact jambs
// just below the old bar to restore the two inside edges of the original trim.
const legacyCross: readonly WindowRect[] = [[234,119,43,339],[97,271,318,43]];
const legacyJambs: readonly WindowRect[] = [[97,271,19,43],[394,271,21,43]];

function WindowSlice({rect,source,sampleTop=rect[1],mode,color}:{rect:WindowRect;source:ImageSource;sampleTop?:number;mode?:WindowMode;color?:string}) {
  const [left,top,width,height]=rect;
  const full={position:'absolute' as const,left:percent(-100*left/width),top:percent(-100*sampleTop/height),
    width:percent(51200/width),height:percent(51200/height)};
  return <View pointerEvents="none" style={{position:'absolute',overflow:'hidden',left:percent(left/5.12),
    top:percent(top/5.12),width:percent(width/5.12),height:percent(height/5.12)}}>
    <Image source={source} contentFit="fill" style={full}/>
    {mode&&color&&<WindowTreatment mode={mode} color={color} style={full}/>}
  </View>;
}

function WindowTreatment({mode,color,style}:{mode:WindowMode;color:string;style:ViewStyle}) {
  if(mode==='open')return null;
  return <View pointerEvents="none" style={style}>
    <Svg width="100%" height="100%" viewBox="0 0 512 512" preserveAspectRatio="none">
      {mode==='message'?<Path d={shadeOpening} fill="#000" opacity={0.6} testID="window-message-shade"/>:<>
        <Defs><ClipPath id="window-opening"><Path d={opening}/></ClipPath></Defs>
        <G clipPath="url(#window-opening)"><Path d={mullions} stroke={color} strokeWidth={16} fill="none" testID="window-mullions"/></G>
      </>}
    </Svg>
  </View>;
}

/** Both originals are 512-square and already share the exact opening geometry.
 * Only the FRAME's bounds drive the outer anchor/thumbnail fit. Never crop or
 * independently fit the landscape to its smaller visible-alpha rectangle. */
export const WindowArtwork = memo(function WindowArtwork({ asset, landscape, style, mode='room' }: {
  asset: BurrowArtAsset; landscape: ImageSource; style: StyleProp<ViewStyle>; mode?:WindowMode;
}) {
  const key=asset.windowFrameKey??'';
  const color=finishes[key]??finishes[key.replace(/^(Cross|Curtain|Valance)_/,'')]??finishes.Dark_Wood;
  // The hand-drawn right jamb sits two source pixels farther out on this frame.
  const sceneStyle=key==='Treehouse_Walnut'
    ? {...StyleSheet.absoluteFillObject,left:percent(2/5.12),right:percent(-2/5.12)}
    : StyleSheet.absoluteFillObject;
  return <View pointerEvents="none" style={style} testID="seasonal-window">
    <Image source={landscape} contentFit="fill" style={sceneStyle} testID="window-landscape"/>
    <WindowTreatment mode={mode} color={color} style={StyleSheet.absoluteFillObject}/>
    <Image source={asset.source} contentFit="fill" style={StyleSheet.absoluteFillObject} testID="window-frame"/>
    {key.startsWith('Cross_')&&<>
      {legacyCross.map(rect=><WindowSlice key={rect[1]} rect={rect} source={landscape} mode={mode} color={color}/>)}
      {legacyJambs.map(rect=><WindowSlice key={rect[0]} rect={rect} source={asset.source} sampleTop={319}/>)}
    </>}
  </View>;
});

/** Shop, Decorate, item detail and Collection use the same prepared environment
 * as Home. This wrapper is isolated so unrelated product cards never subscribe. */
export const SeasonalWindowArtwork = memo(function SeasonalWindowArtwork(props: {
  asset: BurrowArtAsset; style: StyleProp<ViewStyle>; mode?: WindowMode;
}) {
  const environment = useBurrowEnvironment();
  return <WindowArtwork {...props} landscape={HOME_WINDOW_LANDSCAPES[environment.season][environment.period]}/>;
});
