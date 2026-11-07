import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,StyleSheet,View} from 'react-native';
import UIAnimated,{cancelAnimation,Easing,interpolate,runOnJS,useAnimatedStyle,useFrameCallback,useReducedMotion,useSharedValue,withTiming} from 'react-native-reanimated';
import {useIsFocused} from '@react-navigation/native';
import type {AffectionType} from '@novame/domain';
import type {HeartPoint} from '@/lib/affection-heart-motion';
import {BURROW_AFFECTION_ICONS} from '@/lib/burrow-ui-assets';
import {Image} from './burrow-image';
import {AffectionHeartBurst,AFFECTION_BURST_DURATION} from './affection-heart-burst';

export const AFFECTION_SENT_SCALES=[0,1.3,1,1.2,1,1.1,1];
/** Mounted during existing transit, at rest. Sent starts after its real anchor and canvas commit. */
export function AffectionSentVisual({type,active,source}:{type:AffectionType;active:boolean;source?:HeartPoint}){
  const clock=useSharedValue(0),warmFrames=useSharedValue(0),played=useRef(false);
  const [canvasReady,setCanvasReady]=useState(false),onCanvasReady=useCallback(()=>setCanvasReady(true),[]);
  const focused=useIsFocused(),reduced=useReducedMotion();
  const frameRef=useRef<ReturnType<typeof useFrameCallback>|null>(null);
  const stopFrames=useRef(()=>frameRef.current?.setActive(false)).current;
  const frame=useFrameCallback(()=>{
    if(warmFrames.value<=0)return;
    warmFrames.value--;
    if(warmFrames.value===0){
      clock.value=0;
      clock.value=withTiming(AFFECTION_BURST_DURATION,{duration:AFFECTION_BURST_DURATION,easing:Easing.linear},finished=>{if(finished)runOnJS(stopFrames)();});
    }
  },false);frameRef.current=frame;
  useEffect(()=>{
    let live=true;
    const stop=()=>{stopFrames();warmFrames.value=0;cancelAnimation(clock);clock.value=played.current||reduced?AFFECTION_BURST_DURATION:0;};
    const start=()=>{
      if(!live||!active||!focused||!source)return;
      if(reduced){stop();return;}
      if(!canvasReady)return;
      if(played.current||AppState.currentState!=='active')return;
      played.current=true;clock.value=0;warmFrames.value=2;frame.setActive(true);
    };
    start();const sub=AppState.addEventListener('change',state=>{if(state==='active')start();else stop();});
    return()=>{live=false;sub.remove();stop();};
  },[active,focused,reduced,source?.x,source?.y,canvasReady,clock,warmFrames,frame,stopFrames]);
  const iconStyle=useAnimatedStyle(()=>({transform:[{scale:interpolate(Math.min(1,clock.value/960),[0,.26,.42,.55,.68,.79,1],AFFECTION_SENT_SCALES)}]}));
  return <View pointerEvents="none" accessible={false} style={[styles.root,{opacity:active&&source?1:0}]}>
    <UIAnimated.View style={[styles.iconPosition,{left:(source?.x??0)-56,top:(source?.y??0)-56},iconStyle]}><Image source={BURROW_AFFECTION_ICONS[type]} contentFit="contain" style={styles.icon}/></UIAnimated.View>
    {!reduced&&<AffectionHeartBurst clock={clock} source={source} onReady={onCanvasReady}/>}
  </View>;
}
const styles=StyleSheet.create({root:{...StyleSheet.absoluteFillObject,zIndex:2},iconPosition:{position:'absolute'},icon:{width:112,height:112}});
