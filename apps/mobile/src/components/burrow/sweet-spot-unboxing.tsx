import {useEffect, useLayoutEffect, useState, type ReactNode} from 'react';
import {AppState, View} from 'react-native';
import Animated, {cancelAnimation, runOnJS, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue} from 'react-native-reanimated';
import {useAppViewport} from '@/lib/app-viewport';
import {SurpriseGiftbox} from './surprise-composer-ui';
import {createLiveTouchHaptics} from '@/lib/touch-note-runtime';
import {Image} from './burrow-image';

export const GIFT_HOLD_MS=3000;
const growth=1.65;
const box=require('../../../assets/burrow-webp/surprise-room/giftbox.webp');

function RisingHeart({index,size,progress}:{index:number;size:number;progress:SharedValue<number>}){
  const style=useAnimatedStyle(()=>{
    const elapsed=progress.value*4-index/8;
    const t=elapsed-Math.floor(elapsed);
    return {opacity:elapsed<=0?0:Math.sin(Math.PI*t),transform:[
      {translateX:(index%2?1:-1)*size*(.12+.48*t)*(1+(index%3)*.15)},
      {translateY:-size*(.15+t)}, {scale:.7+t*.45}
    ]};
  });
  return <Animated.Text accessible={false} style={[{position:'absolute',alignSelf:'center',top:size*.25,fontSize:size*.19,color:index%2?'#ff709b':'#ffcfde'},style]}>♥</Animated.Text>;
}

export function ChargingGift({size,holding,wobble}:{size:number;holding:boolean;wobble:boolean}){
  const progress=useSharedValue(0),reduced=useReducedMotion();
  useEffect(()=>{
    if(holding)progress.value=withTiming(1,{duration:GIFT_HOLD_MS,easing:Easing.linear});
    else progress.value=0;
    return ()=>cancelAnimation(progress);
  },[holding,progress]);
  const motion=useAnimatedStyle(()=>{
    const p=reduced?0:progress.value;
    return {transform:[{scale:1+(growth-1)*p},{rotate:Math.sin(2*Math.PI*(2*p+9*p*p))*(3+8*p)+'deg'}]};
  });
  return <View pointerEvents="none">
    <Animated.View style={motion}><SurpriseGiftbox size={size} wobble={wobble&&!holding}/></Animated.View>
    {holding&&!reduced&&Array.from({length:8},(_,index)=><RisingHeart key={index} {...{index,size,progress}}/>)}
  </View>;
}

export type GiftOrigin={center:number;size:number};
export function readGiftOrigin(center?:string,size?:string):GiftOrigin|undefined{
  if(!center||!size)return;
  const y=Number(center),width=Number(size);
  if(Number.isFinite(y)&&y>=0&&y<=1&&width>0&&width<=320)return {center:y,size:width};
}

// Clip the running full-size player. Its viewport and React identity stay fixed.
export function GiftReveal({origin,ready,waitingActive=true,children}:{origin:GiftOrigin;ready:boolean;waitingActive?:boolean;children:ReactNode}){
  const {height,width}=useAppViewport();
  const reduced=useReducedMotion();
  const [complete,setComplete]=useState(false);
  const progress=useSharedValue(0);
  const tremor=useSharedValue(0);
  useLayoutEffect(()=>{
    if(ready||!waitingActive||reduced||AppState.currentState!=='active')return;
    // Keep both pieces moving together until the player's first frame is drawable.
    tremor.value=withRepeat(withTiming(1,{duration:80,easing:Easing.linear}),-1,false);
    const feedback=createLiveTouchHaptics();
    feedback.prepare();
    feedback.playAction(2);
    const pulse=setInterval(()=>feedback.playAction(2),200);
    const stop=()=>{
      cancelAnimation(tremor);
      clearInterval(pulse);
      feedback.stop();
    };
    const subscription=AppState.addEventListener('change',state=>{if(state!=='active')stop();});
    return ()=>{subscription.remove();stop();};
  },[ready,waitingActive,reduced,tremor]);
  const center=origin.center*height;
  const size=origin.size*(reduced?1:growth);
  const radius=Math.ceil(Math.hypot(width/2,Math.max(center,height-center)))+1;
  useLayoutEffect(()=>{
    if(!ready)return;
    if(reduced){progress.value=1;setComplete(true);return;}
    progress.value=withTiming(1,{duration:1000,easing:Easing.out(Easing.quad)},finished=>{
      if(finished)runOnJS(setComplete)(true);
    });
    return ()=>cancelAnimation(progress);
  },[ready,reduced,progress]);
  // Keep the player at its native resolution throughout the reveal. Scaling it
  // up behind a tiny mask can create a very large intermediate render surface.
  const clip=useAnimatedStyle(()=>{
    const r=radius*progress.value;
    return {left:width/2-r,top:center-r,width:2*r,height:2*r,borderRadius:r};
  });
  const aligned=useAnimatedStyle(()=>({
    left:radius*progress.value-width/2,top:radius*progress.value-center
  }));
  const lid=useAnimatedStyle(()=>({transform:[{translateX:Math.sin(tremor.value*2*Math.PI)*size*.025*(1-progress.value)},{translateY:-(center+size)*progress.value},{rotate:-12*progress.value+'deg'}]}));
  const base=useAnimatedStyle(()=>({transform:[{translateX:Math.sin(tremor.value*2*Math.PI)*size*.025*(1-progress.value)},{translateY:(height-center+size)*progress.value},{rotate:8*progress.value+'deg'}]}));
  const seam=size*.48;
  return <View style={{flex:1,overflow:'hidden'}}>
    <Animated.View collapsable={false} style={[{position:'absolute',overflow:complete?'visible':'hidden'},clip]}>
      <Animated.View collapsable={false} style={[{position:'absolute',width,height},aligned]}>
        {children}
      </Animated.View>
    </Animated.View>
    {!complete&&[true,false].map(top=><Animated.View pointerEvents="none" key={String(top)} style={[{position:'absolute',left:(width-size)/2,width:size,
      top:center-size/2+(top?0:seam),height:top?seam:size-seam,overflow:'hidden'},top?lid:base]}>
      <Image source={box} contentFit="contain" style={{position:'absolute',width:size,height:size,top:top?0:-seam}}/>
    </Animated.View>)}
  </View>;
}
