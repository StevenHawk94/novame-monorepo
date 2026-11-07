import {useAnimatedReaction,useSharedValue,type SharedValue} from 'react-native-reanimated';
import type {PlushieHearts} from './plushie-heart-effects';
import {EMPTY_PARTICLE_POSE,plushieParticlePose,type HeartViewport} from './plushie-heart-pose';
/** Expired/unused slots retain their final native pose instead of waking every
 * downstream transform/color/path mapper on every Rub frame. */
export function usePlushieParticlePose(motion:SharedValue<PlushieHearts>,clock:SharedValue<number>,index:number,viewport:HeartViewport){
 const pose=useSharedValue(EMPTY_PARTICLE_POSE);
 useAnimatedReaction(()=>{const p=motion.value.slots[index];return {id:p?.id??0,end:p?p.start+p.life:0,time:clock.value};},(next,previous)=>{
  if(next.id===previous?.id&&(next.id===0||next.time>=next.end&&previous.time>=next.end))return;
  pose.value=plushieParticlePose(motion.value,next.time,index,viewport);
 },[motion,clock,index,viewport.size,viewport.width,viewport.height,viewport.left,viewport.top,viewport.box.left,viewport.box.top,viewport.box.width,viewport.box.height]);
 return pose;
}
