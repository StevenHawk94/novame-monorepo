import {memo,useCallback,useEffect,useId,useMemo,useRef,useState} from 'react';
import {Platform,StyleSheet,Text,View} from 'react-native';
import {Pressable} from '@/components/ui/feedback-pressable';
import {useAppViewport} from '@/lib/app-viewport';
import Animated,{runOnJS,runOnUI,useAnimatedProps,useAnimatedReaction,useDerivedValue,useFrameCallback,useReducedMotion,useSharedValue,type SharedValue} from 'react-native-reanimated';
import Svg,{Circle,ClipPath,Defs,Ellipse,G,LinearGradient,Path,RadialGradient,Rect,Stop} from 'react-native-svg';
import type {RoomCareAction} from '@novame/domain';
import reference from '@/lib/garden-care-art.json';
import {preparedGardenParticles,gardenFrame,gardenFlowerLayout,gardenToolTransform,gardenFoodClips,GARDEN_DURATION} from '@/lib/garden-care-motion';
import type { FlowerArrangement } from '@/lib/flower-arrangement';
import type { MajorUpdateCatalogItem } from '@/lib/app-major-update-api';
import { burrowArtForItem } from '@/lib/burrow-art-assets';
import { homeAnchoredBox } from '@/lib/burrow-home-layout';
import { FlowerArrangementArtwork } from './flower-arrangement-artwork';
import { Image } from './burrow-image';
import {useCareHoldFeedback} from './care-interaction';
import {CareProgress} from './care-progress';
const MovingPath=Animated.createAnimatedComponent(Path),MovingG=Animated.createAnimatedComponent(G<{matrix?:number[]}>);
type Frame=ReturnType<typeof gardenFrame>;
type Node={tag:string;props:Record<string,string|undefined>;children:Node[]};
const elements:Record<string,React.ElementType>={svg:Svg,defs:Defs,rect:Rect,g:G,path:Path,circle:Circle,ellipse:Ellipse,
 linearGradient:LinearGradient,radialGradient:RadialGradient,stop:Stop};
function FoodClip({frame}:{frame:SharedValue<Frame>}){
 const props=useAnimatedProps(()=>({d:frame.value.mask}));return <MovingPath animatedProps={props}/>;
}
function AndroidFoodGroup({frame,action,id,props,children}:{frame:SharedValue<Frame>;action:'carrot'|'leaf';id:string;props:Record<string,unknown>;children:React.ReactNode}){
 const clips=gardenFoodClips(action);
 // Defs-only animated Path changes do not invalidate Android's consuming
 // clip. Change the consumer's reference only at the original 18 bite edges.
 const [bite,setBite]=useState(0);
 // Only 18 bite edges cross to React (never per-frame). Keep the public SVG
 // prop extraction path: raw animated strings otherwise bypass/duplicate it.
 useAnimatedReaction(()=>Math.max(0,clips.indexOf(frame.value.mask)),(next,previous)=>{
  if(next!==previous)runOnJS(setBite)(next);
 },[clips]);
 return <G {...props} clipPath={`url(#${id}-${bite})`}>{children}</G>;
}
function RotatingArt({frame,water,children}:{frame:SharedValue<Frame>;water:boolean;children:React.ReactNode}){
 const tool=gardenToolTransform(water?'water':'fertilizer');
 const props=useAnimatedProps(()=>{const a=frame.value.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a),x=water?180:210,y=water?175:150;
  return {matrix:[c,s,-s,c,x-x*c+y*s,y-x*s-y*c]};});
 return <G transform={`translate(${tool.x} ${tool.y}) scale(${tool.scale})`}><MovingG animatedProps={props}>{children}</MovingG></G>;
}
const colors={leaf:['#7ec51b','#a7d959'],carrot:['#ed8a3c','#88ad49'],fertilizer:['#57382a','#57382a'],water:['#79c4d8','#b1e0e9']};
function Particles({frame,action,index}:{frame:SharedValue<Frame>;action:RoomCareAction;index:number}){
 const props=useAnimatedProps(()=>({d:frame.value.paths[index]}));
 return <MovingPath fill={colors[action][Math.floor(index/8)]} opacity={(index%8+1)/8} animatedProps={props}/>;
}
function Jet({frame,index}:{frame:SharedValue<Frame>;index:number}){
 const props=useAnimatedProps(()=>({d:frame.value.jets[index],opacity:frame.value.jetOpacity}));
 return <MovingPath fill="none" stroke="#81c9db" strokeLinecap="round" strokeWidth={index===0?1.7:1.35} animatedProps={props}/>;
}
function ReferenceNode({node,prefix,frame,action,root,size}:{node:Node;prefix:string;frame:SharedValue<Frame>;action:RoomCareAction;root?:boolean;size:number}){
 const id=node.props.id;
 const androidFood=Platform?.OS==='android'&&(action==='carrot'||action==='leaf');
 if(node.tag==='mask')return androidFood?gardenFoodClips(action as 'carrot'|'leaf').map((d,i)=><ClipPath key={i} id={`${prefix}${id}-${i}`}><Path d={d}/></ClipPath>):<ClipPath id={prefix+id}><FoodClip frame={frame}/></ClipPath>;
 const children=node.children.map((n,i)=><ReferenceNode key={i} node={n} prefix={prefix} frame={frame} action={action} size={size}/>);
 if(['crumbs','carrotCrumbs','grains','waterDrops'].includes(id??''))return <G>{Array.from({length:16},(_,i)=><Particles key={i} action={action} frame={frame} index={i}/>)}</G>;
 if(id==='waterJets')return <G><Jet frame={frame} index={0}/><Jet frame={frame} index={1}/></G>;
 if(id==='bagRotate'||id==='waterRotate')return <RotatingArt frame={frame} water={id==='waterRotate'}>{children}</RotatingArt>;
 const props:Record<string,unknown>={};for(const [key,value]of Object.entries(node.props))if(value!==undefined)props[key==='mask'?'clipPath':key]=key==='id'?prefix+value:value.replace(/url\(#([^)]*)\)/g,(_,v)=>`url(#${prefix}${v})`);
 if(androidFood&&node.tag==='g'&&node.props.mask){
  const maskId=node.props.mask.match(/url\(#([^)]*)\)/)?.[1];
  if(maskId)return <AndroidFoodGroup frame={frame} action={action as 'carrot'|'leaf'} id={prefix+maskId} props={props}>{children}</AndroidFoodGroup>;
 }
 // react-native-svg extracts stop.props directly before React renders them;
 // a recursive wrapper here would silently turn every gradient stop black.
 if(node.tag==='linearGradient'||node.tag==='radialGradient'){
  const Gradient=elements[node.tag];return <Gradient {...props}>{node.children.map((stop,i)=><Stop key={i} {...stop.props}/>)}</Gradient>;
 }
 // Browser SVG IDs span nested <svg> viewports; native SVG definition lookup
 // does not. Flatten the reference's two square inner viewports to equivalent
 // transforms so their masks share the one native root definition registry.
 if(node.tag==='svg'&&!root){
  const [vx,vy,vw,vh]=String(node.props.viewBox).split(/\s+/).map(Number),w=Number(node.props.width),h=Number(node.props.height);
  const scale=Math.min(w/vw,h/vh),x=Number(node.props.x??0)+(w-vw*scale)/2,y=Number(node.props.y??0)+(h-vh*scale)/2;
  return <G transform={`translate(${x} ${y}) scale(${scale}) translate(${-vx} ${-vy})`}>{children}</G>;
 }
 if(root){props.width=size;props.height=size*(action==='water'||action==='fertilizer'?480/420:1);props.viewBox=action==='water'||action==='fertilizer'?'0 0 420 480':props.viewBox;props.accessible=false;props.pointerEvents='none';}
 const Element=elements[node.tag];return <Element {...props}>{children}</Element>;
}
const Artwork=memo(function Artwork({action,frame,size,prefix}:{action:RoomCareAction;frame:SharedValue<Frame>;size:number;prefix:string}){
 return <ReferenceNode node={reference.art[action]} frame={frame} action={action} prefix={prefix} size={size} root/>;
});

const BASKETS = {
 carrot: require('../../../assets/burrow-webp/carrot.webp'),
 leaf: require('../../../assets/burrow-webp/lettuce.webp'),
};

function CareFurniture({table,rug,action,width,scale,surfaceY}:{
 table?:MajorUpdateCatalogItem;rug?:MajorUpdateCatalogItem;action:RoomCareAction;width:number;scale:number;surfaceY:number;
}){
 const tableArt=burrowArtForItem(table,'tables'),rugArt=burrowArtForItem(rug,'rugs');
 // Reference coordinates are measured from the tabletop contact point. Home
 // art placement accounts for the transparent padding in each decor asset.
 const center=width/(2*scale),surface=surfaceY/scale;
 return <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
  {rugArt&&<Image testID="garden-care-rug" source={rugArt.source} contentFit="fill"
   style={homeAnchoredBox(rugArt,{category:'rugs',slot:'rug',key:'rug',x:center-301,anchorY:surface+185,visibleWidth:602,anchor:'bottom'},scale)}/>}
  {tableArt&&<Image testID="garden-care-table" source={tableArt.source} contentFit="fill"
   style={homeAnchoredBox(tableArt,{category:'tables',slot:'table',key:'table',x:center-148,anchorY:surface-50,visibleWidth:296,anchor:'top'},scale)}/>}
  {(action==='carrot'||action==='leaf')&&<Image testID={`garden-care-basket-${action}`} source={BASKETS[action]} contentFit="contain"
   style={{position:'absolute',width:288*scale,height:288*scale,left:(center-144)*scale,top:surfaceY-252*scale}}/>}
 </View>;
}

/** Shared four-action hold controller. Release/background/focus loss freeze
 * the SAME elapsed time, mask and particle paths. No WebView/JS frame renders. */
export function GardenCareInteraction({action,arrangement,table,rug,onComplete,complete,availableHeight}:{
 action:RoomCareAction;arrangement?:FlowerArrangement;table?:MajorUpdateCatalogItem;rug?:MajorUpdateCatalogItem;
 onComplete:()=>void;complete:boolean;availableHeight?:number;
}){
 const {width,height}=useAppViewport(),[measured,setMeasured]=useState<number|null>(null),reduced=useReducedMotion();
 const body=Math.max(1,measured??availableHeight??height-140);
 const scale=Math.min(width/900,body/1716);
 const surfaceY=body*.765;
 const pouring=action==='water'||action==='fertilizer',ratio=pouring?480/420:1;
 const size=(pouring?756:650)*scale;
 const flower=arrangement?.flower,vase=arrangement?.vase;
 const flowerLayout=useMemo(()=>gardenFlowerLayout(flower,vase),[flower,vase]),artScale=size/420;
 const prefix=useId().replace(/[^a-z0-9]/gi,'')+'garden';
 const elapsed=useSharedValue(complete?GARDEN_DURATION[action]:0),holding=useSharedValue(false),delivered=useSharedValue(complete);
 const callback=useRef(onComplete);callback.current=onComplete;
 const finishRef=useRef<()=>void>(()=>{});
 const deliver=useCallback(()=>finishRef.current(),[]);
 const alive=useRef(true),finished=useRef(complete);
 const feedback=useCareHoldFeedback(()=>stop());
 const particles=useMemo(()=>preparedGardenParticles(action),[action]);
 const landing=flowerLayout.landing;
 const frame=useDerivedValue(()=>gardenFrame(action,elapsed.value,particles,reduced,landing),[action,particles,reduced,landing]);
 const progress=useDerivedValue(()=>elapsed.value/GARDEN_DURATION[action],[action]);
 function stop(){runOnUI(()=>{'worklet';holding.value=false;})();ticker.setActive(false);feedback.stop();}
 function finish(){
  if(!alive.current||!feedback.canStart()||finished.current)return;
  finished.current=true;stop();callback.current();
 }
 finishRef.current=finish;
 const tick=useCallback((info:{timeSincePreviousFrame:number|null})=>{
  'worklet';
  if(!holding.value||delivered.value)return;
  elapsed.value=Math.min(GARDEN_DURATION[action],elapsed.value+Math.max(0,info.timeSincePreviousFrame??0));
  if(elapsed.value>=GARDEN_DURATION[action]){holding.value=false;delivered.value=true;runOnJS(deliver)();}
 },[action,holding,delivered,elapsed,deliver]);
 const ticker=useFrameCallback(tick,false);
 function start(){
  if(complete||finished.current||!feedback.canStart())return;
  if(delivered.value){finish();return;}
  feedback.start();runOnUI(()=>{'worklet';holding.value=true;})();ticker.setActive(true);
 }
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;stop();};},[]);
 useEffect(()=>{if(complete){finished.current=true;stop();runOnUI(()=>{'worklet';elapsed.value=GARDEN_DURATION[action];delivered.value=true;})();}},[complete,action]);
 const label={carrot:'Hold to feed your bunny a carrot',water:'Hold to water your flower',leaf:'Hold to feed your partner’s bunny',fertilizer:'Hold to fertilize your partner’s flower'}[action];
 return <View style={s.root} testID={`garden-care-${action}`} onLayout={event=>{const next=event.nativeEvent.layout.height;
  if(next>0&&Math.abs(next-body)>1)setMeasured(next);}}>
  <CareFurniture table={table} rug={rug} action={action} width={width} scale={scale} surfaceY={surfaceY}/>
  <View pointerEvents="none" style={[s.meter,{top:body*.073,gap:Math.max(8,29*scale)}]}>
   <Text style={[s.hint,{fontSize:Math.max(11,27*scale),paddingHorizontal:22*scale,paddingVertical:Math.max(4,12*scale)}]}>Press and Hold</Text>
   <CareProgress progress={progress} label={action==='water'?'Watering':action==='fertilizer'?'Fertilizing':'Feeding'} color="#FFBD3D"
    trackSize={{width:603*scale,height:35*scale}}/>
  </View>
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Release to pause. Hold again to continue."
   disabled={complete} onPressIn={start} onPressOut={stop} onAccessibilityTap={start}
   style={[s.art,{width:size,height:size*ratio,left:(width-size)/2,top:pouring?surfaceY-465*artScale:body*.373-size/2}]}>
   <Artwork action={action} frame={frame} prefix={prefix} size={size}/>
   {pouring&&arrangement&&<View pointerEvents="none" testID="garden-care-flower" style={{position:'absolute',overflow:'hidden',
    left:flowerLayout.left*artScale,top:flowerLayout.top*artScale,width:flowerLayout.width*artScale,height:flowerLayout.height*artScale}}>
    <FlowerArrangementArtwork arrangement={arrangement} style={{position:'absolute',left:flowerLayout.image.left*artScale,top:flowerLayout.image.top*artScale,
     width:flowerLayout.image.width*artScale,height:flowerLayout.image.height*artScale}}/>
   </View>}
  </Pressable>
 </View>;
}
const s=StyleSheet.create({
 root:{flex:1},
 art:{position:'absolute'},
 hint:{borderRadius:8,overflow:'hidden',backgroundColor:'#FFBD3D',color:'#21150C',fontWeight:'800',textAlign:'center'},
 meter:{position:'absolute',left:0,right:0,alignItems:'center'},
});
