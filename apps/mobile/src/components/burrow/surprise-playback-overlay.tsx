import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { surpriseSceneOpeningColor, SURPRISE_PLAYBACK_BACKGROUND } from '@/lib/surprise-scene-picture';
import type { SurpriseCatalogFirstFrame } from '@/lib/surprise-catalog-first-frame';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
import { SurpriseRain } from './surprise-rain';

export { SURPRISE_PLAYBACK_BACKGROUND };

type Props = {frame:string;uri?:string;playing:boolean;onClose:()=>void;animationId?:number;
  closeLabel?:string;showRain?:boolean;hideClose?:boolean;allowImplicitDismiss?:boolean;children?:ReactNode;portraitUri?:string;session?:number;onReady?:()=>void;replay?:number;catalogFrame?:SurpriseCatalogFirstFrame;
  concealed?:boolean;pending?:ReactNode};

/** One opaque full-window scene; no underlying page or translucent scrim. */
export function SurprisePlaybackSurface({frame,uri,playing,onClose,closeLabel='Close surprise',showRain=true,hideClose=false,allowImplicitDismiss=false,children,portraitUri,session,onReady,animationId=10,replay,catalogFrame,concealed,pending}:Props){
  const insets=useSafeAreaInsets();
  // The catalog picture owns the background so the native host cannot flash a color-only frame.
  const backgroundColor=catalogFrame ? 'transparent' : surpriseSceneOpeningColor(animationId);
  const scene=<View style={[s.scrim,{backgroundColor},concealed&&s.concealed]} accessibilityViewIsModal={!concealed}
    accessibilityElementsHidden={concealed} importantForAccessibility={concealed?'no-hide-descendants':undefined}
    pointerEvents={concealed?'none':'auto'}>
    {allowImplicitDismiss&&!concealed&&<Pressable accessibilityRole="button" accessibilityLabel="Close animation" onPress={onClose} style={StyleSheet.absoluteFill}/>}
    {showRain&&<SurpriseRain frame={frame} uri={uri} portraitUri={portraitUri} animationId={animationId} replay={replay??session} playing={playing&&!concealed} onReady={onReady} catalogFrame={catalogFrame} transparent/>}
    {!concealed&&children}
    {!hideClose&&!concealed&&<Pressable accessibilityRole="button" accessibilityLabel={closeLabel} hitSlop={8}
      onPress={onClose} style={[s.close,{top:insets.top+12}]}><Feather name="x" size={28} color="#FFF8EC"/></Pressable>}
  </View>;
  // Reveal the background and its already mounted first picture together.
  if(concealed===undefined)return scene;
  return <View style={s.windowHost} accessibilityViewIsModal={concealed}>{scene}{concealed&&pending}</View>;
}
export function SurprisePlaybackOverlay({visible,...props}:Props&{visible:boolean}){
  return <ScreenOverlay visible={visible} transparent statusBarTranslucent navigationBarTranslucent backdropColor={props.catalogFrame ? undefined : surpriseSceneOpeningColor(props.animationId)}
    onRequestClose={props.allowImplicitDismiss?props.onClose:()=>{}}><SurprisePlaybackSurface {...props}/></ScreenOverlay>;
}
const s=StyleSheet.create({scrim:{flex:1,backgroundColor:SURPRISE_PLAYBACK_BACKGROUND},windowHost:{flex:1},concealed:{opacity:0},
  close:{position:'absolute',right:20,padding:10,zIndex:2}});
