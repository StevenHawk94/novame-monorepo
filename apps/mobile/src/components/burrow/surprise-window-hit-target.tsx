import { memo, useEffect, useState } from 'react';
import { AppState, type ViewStyle } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Pressable } from '@/components/ui/feedback-pressable';
import { latestReceivedSurprise, useSurpriseInbox } from '@/lib/surprise-inbox';
import { isSurpriseWindowReady, useSurprisePreparation } from '@/lib/surprise-preparation';
import { useSurpriseWindowAge } from '@/lib/use-surprise-window-age';
import {latestStudioReceived,useStudioRevision} from '@/lib/studio-gifts';
type Point = {x:number;y:number};

const WindowHeart = memo(function WindowHeart({x,y,size}:Point&{size:number}) {
  const focused=useIsFocused();
  const reduceMotion=useReducedMotion();
  const [active,setActive]=useState(AppState.currentState==='active');
  const scale=useSharedValue(1);
  const motion=useAnimatedStyle(()=>({transform:[{scale:scale.value}]}));
  useEffect(()=>{
    const subscription=AppState.addEventListener('change',state=>setActive(state==='active'));
    return()=>subscription.remove();
  },[]);
  useEffect(()=>{
    if(!focused||!active||reduceMotion)return;
    scale.value=withRepeat(withTiming(1.23,{duration:550,easing:Easing.inOut(Easing.sin)}),-1,true);
    return()=>{cancelAnimation(scale);scale.value=1;};
  },[active,focused,reduceMotion,scale]);
  return <Animated.View pointerEvents="none" accessible={false} testID="surprise-window-heart"
    style={[{position:'absolute',left:x-size/2,top:y-size/2,width:size,height:size},motion]}>
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 21s-8.9-5.2-10.1-10.5C.6 4.8 7.4 1.6 12 6.7c4.6-5.1 11.4-1.9 10.1 3.8C20.9 15.8 12 21 12 21Z"
        fill="#F65368" stroke="#FFF4E3" strokeWidth={1.1} strokeLinejoin="round"/>
    </Svg>
  </Animated.View>;
});

export const SurpriseWindowHitTarget = memo(function SurpriseWindowHitTarget({scope,style,center,disabled,onPress}:{
  scope:string;style:ViewStyle;center:Point;disabled?:boolean;onPress:()=>void;
}) {
  const inbox = useSurpriseInbox(scope);
  useSurprisePreparation();
  useStudioRevision();
  const studio=latestStudioReceived(scope);
  const legacy=latestReceivedSurprise(scope,inbox);
  const latest=studio&&(!legacy||studio.sent_at>=legacy.sent_at)?studio:legacy;
  const age = useSurpriseWindowAge(latest?.sent_at);
  const unread = age !== null && !!latest && !latest.opened_at && (latest===studio||isSurpriseWindowReady(scope,latest.id));
  return <Pressable accessibilityRole="button" accessibilityLabel="Sweet Spot"
    accessibilityHint={unread?'New surprise ready to view':undefined} testID="surprise-window-entry"
    onPress={onPress} style={style} disabled={disabled}>
    {unread&&<WindowHeart {...center} size={24}/>}
  </Pressable>;
});
