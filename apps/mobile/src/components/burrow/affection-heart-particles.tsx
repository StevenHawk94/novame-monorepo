import {memo,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {StyleSheet,View} from 'react-native';
import {Canvas,Group,Path,Skia} from '@shopify/react-native-skia';
import {cancelAnimation,Easing,runOnJS,runOnUI,useDerivedValue,useFrameCallback,useReducedMotion,useSharedValue,withTiming,type SharedValue} from 'react-native-reanimated';
import {burstHeartPose,floatingHeartPose,gatheredHeartPose,HEART_PATH,HEART_COLORS,HEART_FLOAT_COUNT,HEART_GATHER_COUNT,HEART_COLLECT_MS,type HeartPoint} from '@/lib/affection-heart-motion';
const heart=Skia.Path.MakeFromSVGString(HEART_PATH)!;
const Particle=memo(function Particle({index,kind,clock,floating,collecting,source,target,width,height}:{index:number;kind:'burst'|'receive';clock:SharedValue<number>;floating:SharedValue<number>;collecting:SharedValue<boolean>;source:HeartPoint;target:HeartPoint;width:number;height:number}){
 const pose=useDerivedValue(()=>kind==='burst'?burstHeartPose(index,clock.value,source,width):collecting.value?gatheredHeartPose(index,clock.value,floating.value,source,target,width,height):floatingHeartPose(index,floating.value,source));
 const transform=useDerivedValue(()=>[{translateX:pose.value.x},{translateY:pose.value.y},{rotate:pose.value.angle},{scale:Math.max(.001,pose.value.size)}]);
 const opacity=useDerivedValue(()=>pose.value.opacity);
 return <Group transform={transform} opacity={opacity}><Path path={heart} color={HEART_COLORS[index%HEART_COLORS.length]}/></Group>;
});
const HeartCanvas=memo(function HeartCanvas({kind,clock,floating,collecting,source,target,onReady}:{kind:'burst'|'receive';clock:SharedValue<number>;floating:SharedValue<number>;collecting:SharedValue<boolean>;source?:HeartPoint;target?:HeartPoint;onReady?:()=>void}){
 const [area,setArea]=useState({width:0,height:0});
 useEffect(()=>{if(area.width>0&&area.height>0)onReady?.();},[area.width,area.height,onReady]);
 const origin=source??{x:area.width/2,y:area.height/2},destination=target??origin;
 return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill} onLayout={e=>{const {width,height}=e.nativeEvent.layout;setArea(old=>old.width===width&&old.height===height?old:{width,height});}}>
  {area.width>0&&<Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>{Array.from({length:kind==='burst'?24:HEART_FLOAT_COUNT+HEART_GATHER_COUNT},(_,index)=><Particle key={index} index={index} kind={kind} clock={clock} floating={floating} collecting={collecting} source={origin} target={destination} {...area}/>)}</Canvas>}
 </View>;
});
export function BurstHeartCanvas({clock,source,onReady}:{clock:SharedValue<number>;source?:HeartPoint;onReady?:()=>void}){
 const floating=useSharedValue(0),collecting=useSharedValue(false);
 return <HeartCanvas kind="burst" clock={clock} floating={floating} collecting={collecting} source={source} onReady={onReady}/>;
}
/** One canvas per visible modal. Freeze its floating clock to gather the same hearts. */
export function ReceiveHeartMotion({active,receiving,collectionId,presentation,source,target,clock,onComplete}:{active:boolean;receiving:boolean;collectionId:number;presentation:number;source?:HeartPoint;target?:HeartPoint;clock:SharedValue<number>;onComplete:(id:number)=>void}){
 const floating=useSharedValue(0),collecting=useSharedValue(false),reduced=useReducedMotion();
 const complete=useRef(onComplete);complete.current=onComplete;const done=useRef((id:number)=>complete.current(id)).current;
 const timer=useFrameCallback(f=>{if(!collecting.value)floating.value+=Math.max(0,f.timeSincePreviousFrame??0);},false);
 useLayoutEffect(()=>{if(!receiving)runOnUI(()=>{'worklet';cancelAnimation(clock);clock.value=0;floating.value=0;collecting.value=false;})();},[presentation,receiving,clock,floating,collecting]);
 useLayoutEffect(()=>{
  if(!receiving||!active)return;
  if(reduced){clock.value=HEART_COLLECT_MS;done(collectionId);return;}
  runOnUI((id:number)=>{'worklet';collecting.value=true;cancelAnimation(clock);clock.value=0;
   clock.value=withTiming(HEART_COLLECT_MS,{duration:HEART_COLLECT_MS,easing:Easing.linear},finished=>{if(finished)runOnJS(done)(id);});
  })(collectionId);
  return()=>cancelAnimation(clock);
 },[receiving,collectionId,active,reduced,clock,collecting,done]);
 useEffect(()=>{timer.setActive(active&&!receiving&&!reduced);return()=>timer.setActive(false);},[active,receiving,reduced,timer]);
 if(!active||reduced||!source||!target)return null;
 return <HeartCanvas kind="receive" clock={clock} floating={floating} collecting={collecting} source={source} target={target}/>;
}
