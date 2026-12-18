import {memo,useEffect} from 'react';
import {StyleSheet,View} from 'react-native';
import Animated,{Easing,useAnimatedStyle,useSharedValue,withTiming,type SharedValue} from 'react-native-reanimated';
import Svg,{Path} from 'react-native-svg';
import {flightPose,flightPosition,type Flight} from '@/lib/touch-note-flight';
import {HeartIcon} from './touch-note-heart';

const Star=memo(function Star(){
 return <Svg width={12} height={16} viewBox="-1 -1 2 2" preserveAspectRatio="none">
  <Path fill="#fff0cb" d="M0 -1 Q.1 -.1 1 0 Q.1 .1 0 1 Q-.1 .1 -1 0 Q-.1 -.1 0 -1"/>
 </Svg>;
});
const s=StyleSheet.create({
 star:{position:'absolute',left:-6,top:-8},
 ring:{position:'absolute',left:-23,top:-23,width:46,height:46,borderRadius:23,borderColor:'#ffdfdf',borderWidth:1.6},
 heart:{position:'absolute',left:-17,top:-17,width:34,height:34},
});
type Props={flight:Flight;width:number;mood:number};
type PathProps=Props&{j:number;progress:SharedValue<number>};
function Trail({progress,flight,j,width,index:i}:PathProps&{index:number}){
 const style=useAnimatedStyle(()=>{
  const t=progress.value,z=t-i*.039;
  if(z<=0)return {opacity:0};
  const p=flightPosition(flight,j,z,width);
  return {opacity:(.58+.4*Math.sin(i*4+t*19))*Math.min(1,(1-t)/.12),transform:[
   {translateX:p.x+Math.sin(i*74+j)*14},{translateY:p.y+i*1.6},{scale:(2.8+1.6*Math.cos(i*9))/6}
  ]};
 });
 return <Animated.View style={[s.star,style]}><Star/></Animated.View>;
}
function Branch(props:PathProps){
 const {flight,j,width,progress,mood}=props;
 const ring=useAnimatedStyle(()=>{
  const t=Math.min(1,progress.value/.19),from=flight.origins[j];
  return {opacity:.72*(1-t),transform:[{translateX:from.x},{translateY:from.y},{scale:(4+19*t)/23}]};
 });
 const style=useAnimatedStyle(()=>{
  const p=flightPose(flight,j,progress.value,width);
  return {opacity:p.opacity,transform:[{translateX:p.x},{translateY:p.y},{rotate:p.angle+'rad'},{scale:p.scale}]};
 });
 return <>
  <Animated.View style={[s.ring,ring]}/>
  {[1,2,3].map(i=><Trail key={i} {...props} index={i}/>)}
  <Animated.View style={[s.heart,style]}><HeartIcon mood={mood} size={34}/></Animated.View>
 </>;
}
// A squeeze has two paths but only one clock and one arrival.
export const Flying=memo(function Flying(props:Props){
 const progress=useSharedValue(0),duration=props.flight.duration;
 useEffect(()=>{progress.value=withTiming(1,{duration,easing:Easing.linear});},[progress,duration]);
 return <>{props.flight.origins.map((_,j)=><Branch key={j} {...props} j={j} progress={progress}/>)}</>;
});
function Spark({progress,i,size}:{progress:SharedValue<number>;i:number;size:number}){
 const style=useAnimatedStyle(()=>{
  const t=progress.value,r=1-(1-t)**3,a=i*2*Math.PI/7+.25;
  return {opacity:1-t*t,transform:[{translateX:Math.cos(a)*size*(.5+.32*r)},
   {translateY:Math.sin(a)*size*(.44+.25*r)},{scale:(4+i%3)/6*Math.sqrt(Math.max(0,Math.sin(Math.PI*t)))}]};
 });
 return <Animated.View style={[s.star,style]}><Star/></Animated.View>;
}
export const Arrival=memo(function Arrival({pulse,size}:{pulse:number;size:number}){
 const progress=useSharedValue(1);
 useEffect(()=>{
  if(!pulse)return;
  progress.value=0;
  progress.value=withTiming(1,{duration:450,easing:Easing.linear});
 },[progress,pulse]);
 return <View pointerEvents="none" style={{position:'absolute'}}>{[0,1,2,3,4,5,6].map(i=><Spark key={i} progress={progress} i={i} size={size}/>)}</View>;
});
