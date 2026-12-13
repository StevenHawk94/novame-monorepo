import {memo,useCallback,useState} from 'react';
import {Platform,StyleSheet,TurboModuleRegistry,View} from 'react-native';
import Svg,{Path,G,Defs,ClipPath} from 'react-native-svg';
import Animated,{runOnJS,useAnimatedReaction,useAnimatedProps,useAnimatedStyle,type SharedValue} from 'react-native-reanimated';
import {plushieFeedbackPose,sameHeartBox,type HeartViewport} from '@/lib/plushie-heart-pose';
import {usePlushieParticlePose} from '@/lib/use-plushie-particle-pose';
import {FALLBACK_PLUSHIE_PARTICLES,PLUSHIE_GEM_FACETS,PLUSHIE_GEM_SHINE,PLUSHIE_PARTICLE_HEART,PLUSHIE_PARTICLE_STAR,PLUSHIE_STICKER,RUB_LABELS,rubHeartBubble,type PlushieHearts} from '@/lib/plushie-heart-effects';

const AnimatedG=Animated.createAnimatedComponent(G);
let HeartCanvas:typeof import('./plushie-heart-canvas').PlushieHeartCanvas|null=null;
if(Platform.OS==='web'||(globalThis as {SkiaApi?:unknown}).SkiaApi||TurboModuleRegistry.get('RNSkiaModule')){
 try{HeartCanvas=require('./plushie-heart-canvas').PlushieHeartCanvas;}catch{}
}

const heart='M0 .47C-.16 .34-.53 .08-.53-.18C-.53-.46-.19-.55 0-.28C.19-.55.53-.46.53-.18C.53 .08.16 .34 0 .47Z';
const gemClipId='plushie-particle-gem';
function SvgSlot({motion,clock,index,...viewport}:HeartViewport&{motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;index:number}){
 const pose=usePlushieParticlePose(motion,clock,index,viewport);
 const props=useAnimatedProps(()=>{const p=pose.value,c=Math.cos(p.angle)*p.size,s=Math.sin(p.angle)*p.size;return {opacity:p.alpha,matrix:[c,s,-s,c,p.x,p.y]};});
 const heartProps=useAnimatedProps(()=>({opacity:pose.value.star?0:1,fill:pose.value.color,stroke:pose.value.outline?PLUSHIE_STICKER:'transparent'}));
 const starProps=useAnimatedProps(()=>({opacity:pose.value.star?1:0,fill:pose.value.color}));
 const gemProps=useAnimatedProps(()=>({opacity:pose.value.gem?1:0,fill:pose.value.accent}));
 const trailProps=useAnimatedProps(()=>{
  const p=pose.value,r=p.size*.26;
  return {opacity:p.trailAlpha,fill:p.accent,matrix:[r,0,0,r,p.trailX,p.trailY]};
 });
 return <>
  <AnimatedG animatedProps={props}>
   <AnimatedG animatedProps={heartProps}><Path d={PLUSHIE_PARTICLE_HEART} strokeWidth={.12}/></AnimatedG>
   <AnimatedG animatedProps={starProps}><Path d={PLUSHIE_PARTICLE_STAR}/></AnimatedG>
   <AnimatedG animatedProps={gemProps} clipPath={`url(#${gemClipId})`}>
    <Path d={PLUSHIE_GEM_FACETS}/><Path d={PLUSHIE_GEM_SHINE} fill="#fff" opacity={.43}/>
   </AnimatedG>
  </AnimatedG>
  <AnimatedG animatedProps={trailProps}><Path d={PLUSHIE_PARTICLE_STAR}/></AnimatedG>
 </>;
}
function SvgBubble({motion,clock,reduced,...v}:HeartViewport&{motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;reduced:boolean}){
 const props=useAnimatedProps(()=>{const b=rubHeartBubble(motion.value,reduced?motion.value.rubAt:clock.value,reduced),r=b.size*v.size/360,c=Math.cos(b.angle)*r,s=Math.sin(b.angle)*r;return {opacity:motion.value.strokes?1:0,matrix:[c,s,-s,c,v.box.left-v.left+b.x*v.box.width,v.box.top-v.top+b.y*v.box.height]};});
 return <AnimatedG animatedProps={props}><Path d={heart} fill="#F776A9" opacity={.83} stroke="#FFF4E3" strokeWidth={.02}/></AnimatedG>;
}
function Feedback({index,motion,clock,reduced}:{index:number;motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;reduced:boolean}){
 const animated=useAnimatedStyle(()=>{
  const state=motion.value;
  // Only the one visible phrase animates. Updating transforms on every hidden
  // label creates needless Android Fabric commits throughout the whole clip.
  if(state.label!==index)return {opacity:0,transform:[{rotate:'-8deg'},{scale:1}]};
  return plushieFeedbackPose(clock.value-state.labelAt,reduced);
 });
 return <Animated.Text style={[styles.label,animated]}>{RUB_LABELS[index]??''}</Animated.Text>;
}
export const PlushieHeartEffects=memo(function PlushieHeartEffects({motion,clock,size,box,reduced,full,viewport}:{
 motion:SharedValue<PlushieHearts>;clock:SharedValue<number>;size:number;box:{left:number;top:number;width:number;height:number};
 reduced:boolean;full:boolean;viewport?:{width:number;height:number;toyTop:number};
}){
 // Keep one native Text mounted. Only a phrase change crosses to JS; its
 // bounce/fade, like all particles, remains on the existing UI clock.
 const [label,setLabel]=useState(-1),acceptLabel=useCallback((next:number)=>setLabel(next),[]);
 useAnimatedReaction(()=>full?motion.value.label:-1,(next,previous)=>{
  if(next!==previous)runOnJS(acceptLabel)(next);
 },[full,motion,acceptLabel]);
 const width=viewport?.width??size*1.9,height=viewport?.height??size*1.95,top=viewport?-viewport.toyTop:-size*.55;
 const left=(size-width)/2;
 return <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
  style={{position:'absolute',width,height,left,top,zIndex:3}}>
  {HeartCanvas?<HeartCanvas motion={motion} clock={clock} size={size} box={box} width={width} height={height} left={left} top={top} reduced={reduced}/>:<Svg width={width} height={height}>
   <Defs><ClipPath id={gemClipId}><Path d={PLUSHIE_PARTICLE_HEART}/></ClipPath></Defs>
   {Array.from({length:FALLBACK_PLUSHIE_PARTICLES},(_,index)=><SvgSlot key={index} index={index} motion={motion} clock={clock} size={size} box={box} width={width} height={height} left={left} top={top}/>)}
   <SvgBubble motion={motion} clock={clock} size={size} box={box} width={width} height={height} left={left} top={top} reduced={reduced}/>
  </Svg>}
  {full&&<Feedback index={label} motion={motion} clock={clock} reduced={reduced}/>}
 </View>;
},(a,b)=>a.motion===b.motion&&a.clock===b.clock&&a.size===b.size&&a.reduced===b.reduced&&a.full===b.full&&sameHeartBox(a.box,b.box)
 &&a.viewport?.width===b.viewport?.width&&a.viewport?.height===b.viewport?.height&&a.viewport?.toyTop===b.viewport?.toyTop);
const styles=StyleSheet.create({label:{position:'absolute',top:'35%',left:8,right:8,textAlign:'center',
 fontSize:22,fontWeight:'900',color:'#FFF9F2',textShadowColor:'#294336',textShadowRadius:4,textShadowOffset:{width:0,height:2}}});
