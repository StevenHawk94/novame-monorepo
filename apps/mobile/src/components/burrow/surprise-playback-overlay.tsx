import type { ReactNode } from 'react';
import { StyleSheet, View,Text } from 'react-native';
import {headSurpriseAnimation} from '@novame/domain';
import { Pressable } from '@/components/ui/feedback-pressable';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
import { SurpriseRain } from './surprise-rain';

export const SURPRISE_PLAYBACK_BACKGROUND = '#342044';
type Props = {frame:string;uri?:string;playing:boolean;onClose:()=>void;animationId?:number;
  closeLabel?:string;showRain?:boolean;hideClose?:boolean;children?:ReactNode;portraitUri?:string;session?:number;onReady?:()=>void;replay?:number};

/** One opaque full-window scene; no underlying page or translucent scrim. */
export function SurprisePlaybackSurface({frame,uri,playing,onClose,closeLabel='Close surprise',showRain=true,hideClose=false,children,portraitUri,session,onReady,animationId=10,replay}:Props){
  const insets=useSafeAreaInsets();
  const colors=['#342044','#39274f','#26172c','#45243a','#232d58','#282547','#3d2b4e','#39273f','#33283e','#272f45','#303d3b','#3e2c44','#4f3b59','#37314b','#4e3c52','#765667','#37334e','#34554e','#30455f','#764e43','#59494f','#745683'];
  return <View style={[s.scrim,{backgroundColor:colors[animationId-10]??'#342044'}]} accessibilityViewIsModal>
    <Pressable accessibilityRole="button" accessibilityLabel="Close animation" onPress={onClose} style={StyleSheet.absoluteFill}/>
    {showRain&&<SurpriseRain frame={frame} uri={uri} portraitUri={portraitUri} animationId={animationId} replay={replay??session} playing={playing} onReady={onReady} transparent/>}
    <Text pointerEvents="none" style={{position:'absolute',bottom:insets.bottom+100,left:20,right:20,color:'#FFF8EC',fontSize:20,fontWeight:'800',textAlign:'center'}}>{headSurpriseAnimation(frame)?.name}</Text>
    {children}
    {!hideClose&&<Pressable accessibilityRole="button" accessibilityLabel={closeLabel} hitSlop={8}
      onPress={onClose} style={[s.close,{top:insets.top+12}]}><Feather name="x" size={28} color="#FFF8EC"/></Pressable>}
  </View>;
}
export function SurprisePlaybackOverlay({visible,...props}:Props&{visible:boolean}){
  return <ScreenOverlay visible={visible} transparent statusBarTranslucent navigationBarTranslucent
    onRequestClose={props.onClose}><SurprisePlaybackSurface {...props}/></ScreenOverlay>;
}
const s=StyleSheet.create({scrim:{flex:1,backgroundColor:SURPRISE_PLAYBACK_BACKGROUND},
  close:{position:'absolute',right:20,padding:10,zIndex:2}});
