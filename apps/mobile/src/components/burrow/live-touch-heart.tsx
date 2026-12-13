import {memo} from 'react';
import {PlaybackHeart} from './touch-note-heart';
import {StyleSheet,Text,View} from 'react-native';
import {Canvas,Circle,Group,RadialGradient,LinearGradient,Path,Skia,vec} from '@shopify/react-native-skia';
import Animated,{useAnimatedReaction,useDerivedValue,useAnimatedStyle,useSharedValue,type SharedValue} from 'react-native-reanimated';
import {LIVE_TOUCH_ACTIONS} from '@novame/domain';
import {REST_HEART,TOUCH_EFFECT_SLOTS,heartPose,touchParticle,type TouchAction,type TouchEffect,type TouchEffects} from './live-touch-motion';

const heart=Skia.Path.MakeFromSVGString('M220 57 C179 11 149 2 118 2 C47 2 2 49 2 119 C2 215 97 308 206 389 Q220 401 234 389 C343 308 438 215 438 119 C438 49 393 2 322 2 C291 2 261 11 220 57Z')!;
const star=Skia.Path.MakeFromSVGString('M50 0 L57 31 65 41 76 46 100 50 76 54 65 59 57 69 50 100 43 69 35 59 24 54 0 50 24 46 35 41 43 31Z')!;
const stars=[[14,9,5.5],[39,8.5,5.7],[89,7.3,5.6],[16.5,22,5.4],[50,22.6,5.4],[84,21,3.1],
 [30,27.2,3.6],[69,25.8,4.8],[89,30.1,3.4],[10,33.5,3.8],[13.5,64,1.4],[78.5,67,3.9],
 [24.2,73.2,5.7],[56,72.4,2.9],[88,79.1,5.4],[45,82.3,5.1],[13.5,85.4,5.2],[72.8,91,2.8],[17.6,94,3.2]];
const wave=Skia.Path.MakeFromSVGString('M105 8 C43 32 7 75 7 122 C7 169 43 212 105 236 M255 8 C317 32 353 75 353 122 C353 169 317 212 255 236')!;
const outline=Skia.Path.MakeFromSVGString('M50 0 L64 36 100 50 64 64 50 100 36 64 0 50 36 36Z M50 25 L43 43 25 50 43 57 50 75 57 57 75 50 57 43Z')!;
const burst=Skia.Path.MakeFromSVGString('M50 0 L60 29 85 15 71 40 100 50 71 60 85 85 60 71 50 100 40 71 15 85 29 60 0 50 29 40 15 15 40 29Z')!;
const particlePaths={star,outline,burst,heart};
const effectSlots=Array.from({length:TOUCH_EFFECT_SLOTS},(_,index)=>index);
const particleSlots=[0,1,2,3,4,5];
export const LiveTouchStars=memo(function LiveTouchStars({width,height,time,reduced}:{width:number;height:number;time:SharedValue<number>;reduced:boolean}){
 return <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>{stars.map(([x,y,relative],i)=>
  <Star key={i} x={width*x/100} y={height*y/100} size={width*relative/100} index={i} time={time} reduced={reduced}/>)}</Canvas>;
});
function Star({x,y,size,index,time,reduced}:{x:number;y:number;size:number;index:number;time:SharedValue<number>;reduced:boolean}){
 const brightness=useDerivedValue(()=>{
  const phase=(time.value+index*370)/(2100+index%6*270);
  return reduced?.45:(1-Math.cos(phase*2*Math.PI))/2;
 });
 const opacity=useDerivedValue(()=>.38+brightness.value*.62);
 const transform=useDerivedValue(()=>{
  const scale=(.58+brightness.value*.56)*size/100;
  return [{translateX:x-50*scale},{translateY:y-50*scale},{scale}];
 });
 return <Group opacity={opacity} transform={transform}><Path path={star} color="#ff71af"/></Group>;
}

export const LiveTouchHeart=memo(function LiveTouchHeart({width,action,count,time,effects,reduced,mood,glow,onLayout}:{mood?:number;glow?:string;onLayout?:()=>void;width:number;action:TouchAction|null;count?:number;
 time:SharedValue<number>;effects:SharedValue<TouchEffects>;reduced:boolean}){
 const size=width*.48,h=size/1.1;
 // The effects are positioned in a 72%-wide design area, but the Bonk
 // particles travel beyond it. Give their rotated paths room to finish.
 const effectHeight=width;
 const motion=useSharedValue<{effect:TouchEffect;from:typeof REST_HEART}|null>(null);
 useAnimatedReaction(()=>effects.value.count,(count,previous)=>{
  if(!count){motion.value=null;return;}
  if(count===previous)return;
  const effect=effects.value.slots[(count-1)%TOUCH_EFFECT_SLOTS];
  if(!effect)return;
  const current=motion.value;
  const from=current?heartPose(current.effect.action,effect.at-current.effect.at,current.from,reduced):REST_HEART;
  motion.value={effect,from};
 });
 // Keep the surface at device density. Transform the vector commands inside it
 // instead of resampling a finished view (especially visible during Squeeze).
 const pose=useDerivedValue(()=>{
  const current=motion.value;
  return current?heartPose(current.effect.action,time.value-current.effect.at,current.from,reduced):REST_HEART;
 });
 const transform=useDerivedValue(()=>{
  const [x,y,rotation,scaleX,scaleY]=pose.value;
  return [{translateX:width/2+x*size},{translateY:effectHeight/2+y*h},{scaleX},{scaleY},{rotate:rotation*Math.PI/180}];
 });
 // Squeeze has no translation. Mirror the complete heart pose on the native label.
 const caption=useAnimatedStyle(()=>{
  const [x,y,rotation,scaleX,scaleY]=pose.value;
  return {transform:[{translateX:x*size},{translateY:y*h},{scaleX},{scaleY},{rotate:rotation+'deg'}]};
 });
 const label=action===null?count:LIVE_TOUCH_ACTIONS[action];
 return <View pointerEvents="none" onLayout={onLayout} style={[styles.center,{height:effectHeight,marginTop:-effectHeight/2},mood!==undefined&&{top:'50%'}]}>
  <Canvas colorSpace="srgb" style={{width,height:effectHeight}}>
   <Group transform={transform}>
    {glow&&<Circle cx={0} cy={0} r={size*.69}>
     <RadialGradient c={vec(0,0)} r={size*.69} colors={[glow+'66',glow+'4a',glow+'00']} positions={[0,.54,1]}/>
    </Circle>}
    {mood!==undefined?<PlaybackHeart mood={mood} size={size}/>:
     <Group transform={[{scale:size/440},{translateX:-220},{translateY:-200}]}>
      <Path path={heart} color="#ff62ad"/>
     </Group>}
   </Group>
  </Canvas>
  {label!==undefined&&<Animated.View style={[styles.heart,{width:size*.62,height:h},caption]}>
   <Text testID="touch-note-action" allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit
    style={[styles.label,{fontSize:mood===undefined?width*.0445:size*.127-3},
     mood===2&&{color:'#853450',textShadowColor:'#ffffff88'}]}>{label}</Text>
  </Animated.View>}
  <Canvas style={[styles.effects,{width,height:effectHeight}]}>{effectSlots.map(slot=>
   <Group key={slot}>
    <Wave tint={glow} slot={slot} delay={0} width={width} height={effectHeight} time={time} effects={effects} reduced={reduced}/>
    <Wave tint={glow} slot={slot} delay={120} width={width} height={effectHeight} time={time} effects={effects} reduced={reduced}/>
    {particleSlots.map(index=><GestureParticle tint={glow} key={index} slot={slot} index={index} width={width} height={effectHeight}
     time={time} effects={effects} reduced={reduced}/>)}
   </Group>)}</Canvas>
 </View>;
});
type EffectProps={tint?:string;slot:number;width:number;height:number;time:SharedValue<number>;effects:SharedValue<TouchEffects>;reduced:boolean};
function Wave({tint='#ff81ba',slot,delay,width,height,time,effects,reduced}:EffectProps&{delay:number}){
 const progress=useDerivedValue(()=>{
  const effect=effects.value.slots[slot];
  return effect?.action===0?(time.value-effect.at-delay)/(reduced?300:760):-1;
 });
 const opacity=useDerivedValue(()=>{
  const p=progress.value;
  return p<0||p>=1?0:p<.17?.8*p/.17:.8*(1-p)/.83;
 });
 const transform=useDerivedValue(()=>{
  const scale=(.68+.38*(1-(1-Math.max(0,Math.min(1,progress.value)))**2))*width*.84/360;
  return [{translateX:width/2-180*scale},{translateY:height/2-122*scale},{scale}];
 });
 return <Group opacity={opacity} transform={transform}><Path path={wave} style="stroke" strokeWidth={3.4} strokeCap="round">
  <LinearGradient start={vec(0,8)} end={vec(0,236)} colors={[tint+'00',tint,tint,tint+'00']} positions={[0,.22,.78,1]}/>
 </Path></Group>;
}

function GestureParticle({tint,slot,index,width,height,time,effects,reduced}:EffectProps&{index:number}){
 const pose=useDerivedValue(()=>touchParticle(effects.value.slots[slot],index,time.value,reduced));
 const opacity=useDerivedValue(()=>pose.value?.opacity??0);
 const color=useDerivedValue(()=>tint??pose.value?.color??'#ffd0e8');
 const path=useDerivedValue(()=>particlePaths[pose.value?.shape??'star']);
 const transform=useDerivedValue(()=>{
  const point=pose.value;
  if(!point)return [];
  const unit=width/100, source=point.shape==='heart'?440:100;
  return [{translateX:width/2+point.x*unit},{translateY:height/2+point.y*unit},
   {rotate:point.rotation},{scale:point.size*unit/source},
   {translateX:-source/2},{translateY:point.shape==='heart'?-200:-50}];
 });
 return <Group opacity={opacity} transform={transform}><Path path={path} color={color}/></Group>;
}

const styles=StyleSheet.create({
 center:{position:'absolute',top:'52%',left:0,right:0,alignItems:'center',justifyContent:'center'},
 effects:{position:'absolute',top:0,zIndex:1},
 heart:{position:'absolute',alignItems:'center',justifyContent:'center'},
 label:{width:'100%',textAlign:'center',includeFontPadding:false,color:'#FFFFFF',fontWeight:'800',
  textShadowColor:'#60163488',textShadowRadius:2,textShadowOffset:{width:0,height:1}},
});
