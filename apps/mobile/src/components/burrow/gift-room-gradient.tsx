import {memo} from 'react';
import {StyleSheet,View} from 'react-native';
import Svg,{Defs,LinearGradient,Mask,RadialGradient,Rect,Stop} from 'react-native-svg';

// Sampled down the two edges of the reference. Blend across the whole viewport
// independently of its aspect ratio, then soften the pink-to-lilac transition.
const left=['#F39DBA','#E9A8C7','#D9B4D6','#C9BEE6','#BAC8F6'];
const right=['#FAC7D0','#F9BBCE','#F5B1CC','#DFB0D3','#C3B1DA'];
export const GiftRoomGradient=memo(function GiftRoomGradient(){
  return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%">
      <Defs>
        {[left,right].map((colors,index)=><LinearGradient key={index} id={'edge'+index} x1="0%" y1="0%" x2="0%" y2="100%">
          {colors.map((color,i)=><Stop key={i} offset={i/4} stopColor={color}/>)}
        </LinearGradient>)}
        <LinearGradient id="fade" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset={0} stopColor="white" stopOpacity={0}/>
          <Stop offset={1} stopColor="white"/>
        </LinearGradient>
        <Mask id="blend" x="0%" y="0%" width="100%" height="100%">
          <Rect width="100%" height="100%" fill="url(#fade)"/>
        </Mask>
        <RadialGradient id="blush" cx="50%" cy="36%" rx="50%" ry="39%">
          <Stop offset={0} stopColor="#FFAAC9" stopOpacity={.55}/>
          <Stop offset={1} stopColor="#FFAAC9" stopOpacity={0}/>
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#edge0)"/>
      <Rect width="100%" height="100%" fill="url(#edge1)" mask="url(#blend)"/>
      <Rect width="100%" height="100%" fill="url(#blush)"/>
    </Svg>
  </View>;
});
