import {memo,useEffect,useLayoutEffect,useState} from 'react';
import {AccessibilityInfo,AppState,StyleSheet,View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {Canvas,Group,Image,useImage,type SkImage} from '@shopify/react-native-skia';
import {useDerivedValue,useFrameCallback,useSharedValue,type SharedValue} from 'react-native-reanimated';
import {SurprisePortrait} from './surprise-art';
import {useSurprisePreview} from '@/lib/surprise-preview';
import {SURPRISE_RAIN_COUNT,surpriseRainProgress} from '@/lib/surprise-rain-motion';
import {SURPRISE_ANIMATIONS,surpriseAnimationId} from '@novame/domain';
import {surpriseAvatarPose} from '@/lib/surprise-avatar-motion';
import {SurpriseCatalogCanvas, SurpriseCollectionCanvas} from './surprise-collection-canvas';
import type {SurpriseCatalogFirstFrame} from '@/lib/surprise-catalog-first-frame';
const TemplateFace=memo(function TemplateFace({index,width,height,image,clock,effect}:{index:number;width:number;height:number;image:SkImage;clock:SharedValue<number>;effect:string}){
 const scale=Math.min(width/390,height/780);
 const transform=useDerivedValue(()=>{
  const p=surpriseAvatarPose(effect,index,clock.value/1000),size=p.width*scale;
  return [{translateX:p.x*width/390},{translateY:p.y*height/780},{rotate:p.angle},
   {scaleX:p.sx*size},{scaleY:p.sy*size}];
 });
 const opacity=useDerivedValue(()=>surpriseAvatarPose(effect,index,clock.value/1000).opacity);
 return <Group transform={transform} opacity={opacity}><Image image={image} x={-.5} y={-.5} width={1} height={1} fit="fill"/></Group>;
});
const FallingFace=memo(function FallingFace({index,width,height,image,clock}:{index:number;width:number;height:number;image:SkImage;clock:SharedValue<number>}){
 const size=width*(.17+(index*31%65)/650),left=(index*.61803398875%1)*(width+size)-size*.7;
 const transform=useDerivedValue(()=>{
  const {phase,travel}=surpriseRainProgress(clock.value,index);
  return [{translateX:left+Math.sin(phase*Math.PI*2)*11},{translateY:-size+travel*(height+size*2)},
   {translateX:size/2},{translateY:size/2},{rotate:((index%2?-20:15)+(index%2?45:-30)*phase)*Math.PI/180},{translateX:-size/2},{translateY:-size/2}];
 });
 return <Group transform={transform} opacity={.95}><Image image={image} x={0} y={0} width={size} height={size} fit="fill"/></Group>;
});
/** One native canvas and one bitmap decoder, instead of twenty animated native
 * view/image hierarchies. The immutable portrait key prevents old-image reuse. */
const FallingCanvas=memo(function FallingCanvas({portrait,width,height,playing,onReady,animationId=0}:{portrait:string;width:number;height:number;playing:boolean;onReady?:()=>void;animationId?:number}){
 const image=useImage(portrait),clock=useSharedValue(0),last=useSharedValue(-1);
 const template=SURPRISE_ANIMATIONS[surpriseAnimationId(animationId)];
 useLayoutEffect(()=>{if(image)onReady?.();},[image,onReady]);
 const animation=useFrameCallback(f=>{if(last.value>=0)clock.value+=Math.max(0,f.timestamp-last.value);last.value=f.timestamp;},false);
 useEffect(()=>{last.value=-1;animation.setActive(!!image&&playing);return()=>animation.setActive(false);},[image,playing,animation,last]);
 return image?<Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
  {Array.from({length:template.id===0?SURPRISE_RAIN_COUNT:template.count},(_,index)=>template.id===0
   ?<FallingFace key={index} index={index} width={width} height={height} image={image} clock={clock}/>
   :<TemplateFace key={index} index={index} width={width} height={height} image={image} clock={clock} effect={template.key}/>)}
 </Canvas>:null;
});
export const SurpriseRain=memo(function SurpriseRain({frame,uri,playing,portraitUri,onReady,animationId=10,replay=0,catalogFrame}:{frame:string;uri?:string;playing:boolean;transparent?:boolean;portraitUri?:string;onReady?:()=>void;animationId?:number;replay?:number;catalogFrame?:SurpriseCatalogFirstFrame}){
 const portrait=useSurprisePreview(frame,uri,catalogFrame?.uri??portraitUri),focused=useIsFocused();
 const [area,setArea]=useState({width:0,height:0}),[reduce,setReduce]=useState(catalogFrame?.reduce??false),[active,setActive]=useState(AppState.currentState==='active');
 useEffect(()=>{let live=true;void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(live)setReduce(value);});
  const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduce),app=AppState.addEventListener('change',v=>setActive(v==='active'));
  return()=>{live=false;sub.remove();app.remove();};},[]);
 return <View pointerEvents="none" style={s.root} onLayout={e=>{const {width,height}=e.nativeEvent.layout;setArea(a=>a.width===width&&a.height===height?a:{width,height});}}>
  {catalogFrame?<SurpriseCatalogCanvas frame={catalogFrame} width={area.width||catalogFrame.width} height={area.height||catalogFrame.height} playing={playing&&focused&&active&&area.width>0&&area.height>0} reduce={reduce}/>:portrait&&(animationId>=10?area.width>0&&<SurpriseCollectionCanvas uri={portrait} {...area} playing={playing&&focused&&active} animationId={animationId} replay={replay} onReady={onReady} reduce={reduce}/>:reduce?<View style={s.still}><SurprisePortrait frame={frame} uri={uri} portraitUri={portrait} onLoad={onReady} size={230}/></View>:area.width>0&&<FallingCanvas key={`${portrait}:${animationId}`} portrait={portrait} {...area} animationId={animationId} onReady={onReady} playing={playing&&focused&&active}/>)}
 </View>;
});
const s=StyleSheet.create({root:{...StyleSheet.absoluteFillObject,backgroundColor:'transparent',overflow:'hidden'},still:{flex:1,justifyContent:'center',alignItems:'center'}});
