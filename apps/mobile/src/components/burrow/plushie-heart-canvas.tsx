import {memo} from 'react';
import {Canvas,Circle,Group,Path,Skia} from '@shopify/react-native-skia';
import {useDerivedValue,type SharedValue} from 'react-native-reanimated';
import {sameHeartBox} from '@/lib/plushie-heart-pose';
import {usePlushieParticlePose} from '@/lib/use-plushie-particle-pose';
import {rubHeartBubble,type PlushieHearts} from '@/lib/plushie-heart-effects';

// Immutable geometry is parsed once. Gesture/replay only changes transforms
// and alpha; no SVG strings, Fabric path commits, timers or per-hit mounting.
const heart=Skia.Path.MakeFromSVGString('M0 .47C-.16 .34-.53 .08-.53-.18C-.53-.46-.19-.55 0-.28C.19-.55.53-.46.53-.18C.53 .08.16 .34 0 .47Z')!;
const star=Skia.Path.MakeFromSVGString('M0-.55Q.1-.1.47 0Q.1 .1 0 .55Q-.1 .1-.47 0Q-.1-.1 0-.55Z')!;
const shine=Skia.Path.MakeFromSVGString('M-.38-.16Q-.37-.32-.21-.33')!;
type Props={motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;size:number;box:{left:number;top:number;width:number;height:number};width:number;height:number;left:number;top:number;reduced:boolean};
const Slot=memo(function Slot({index,...p}:Props&{index:number}){
 const pose=usePlushieParticlePose(p.motion,p.clock,index,p);
 const transform=useDerivedValue(()=>[{translateX:pose.value.x},{translateY:pose.value.y},{rotate:pose.value.angle},{scale:pose.value.size}]);
 const alpha=useDerivedValue(()=>pose.value.alpha),fill=useDerivedValue(()=>pose.value.color),stroke=useDerivedValue(()=>2/pose.value.size);
 const heartAlpha=useDerivedValue(()=>pose.value.ring||pose.value.star?0:1),starAlpha=useDerivedValue(()=>!pose.value.ring&&pose.value.star?1:0),ringAlpha=useDerivedValue(()=>pose.value.ring?1:0);
 return <Group transform={transform} opacity={alpha}>
  <Group opacity={heartAlpha}><Path path={heart} color={fill}/><Path path={heart} color="#FFF7E8" style="stroke" strokeWidth={stroke}/></Group>
  <Group opacity={starAlpha}><Path path={star} color="#FFE7A8"/></Group>
  <Group opacity={ringAlpha}><Circle cx={0} cy={0} r={1} color="#FFF0DF" style="stroke" strokeWidth={stroke}/></Group>
 </Group>;
});
function Bubble(p:Props){
 const pose=useDerivedValue(()=>rubHeartBubble(p.motion.value,p.reduced?p.motion.value.rubAt:p.clock.value,p.reduced));
 const transform=useDerivedValue(()=>[{translateX:p.box.left-p.left+pose.value.x*p.box.width},{translateY:p.box.top-p.top+pose.value.y*p.box.height},{rotate:pose.value.angle},{scale:pose.value.size*p.size/360}]);
 const alpha=useDerivedValue(()=>p.motion.value.strokes>0?1:0),stroke=useDerivedValue(()=>2/(pose.value.size*p.size/360));
 const sparkle=useDerivedValue(()=>p.motion.value.strokes>=20?1:0);
 const sparkleTransform=useDerivedValue(()=>[{translateX:.53},{translateY:-.30},{scale:21/pose.value.size}]);
 return <Group transform={transform} opacity={alpha}>
  <Path path={heart} color="#F776A9" opacity={.83}/><Path path={heart} color="#FFF4E3" opacity={.83} style="stroke" strokeWidth={stroke}/>
  <Path path={shine} color="#FFF8F2" opacity={.87} style="stroke" strokeWidth={stroke}/>
  <Group opacity={sparkle} transform={sparkleTransform}><Path path={star} color="#FFE7A8"/></Group>
 </Group>;
}
export const PlushieHeartCanvas=memo(function PlushieHeartCanvas(p:Props){
 return <Canvas pointerEvents="none" style={{width:p.width,height:p.height}}>
  {Array.from({length:52},(_,index)=><Slot key={index} index={index} {...p}/>)}
  <Bubble {...p}/>
 </Canvas>;
},(a,b)=>a.motion===b.motion&&a.clock===b.clock&&a.size===b.size&&a.width===b.width&&a.height===b.height&&a.left===b.left&&a.top===b.top&&a.reduced===b.reduced&&sameHeartBox(a.box,b.box));
