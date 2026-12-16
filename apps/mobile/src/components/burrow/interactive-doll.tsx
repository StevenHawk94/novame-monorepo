import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { Image } from './burrow-image';
import type { BurrowArtAsset } from '@/lib/burrow-art-assets';
import type { MajorUpdateBootstrap } from '@/lib/app-major-update-api';
import { dollFaceBounds, dollFaceRect } from '@/lib/burrow-doll-face';
import { toyAxes, type ToyMotion } from '@/lib/squishy-toy-motion';
import { useSquishyToy, type ToyMotionHandle } from '@/lib/use-squishy-toy';
import { SquishyToyControls } from './squishy-toy-controls';
import {PlushieHeartEffects} from './plushie-heart-effects';
import {useRoomPhotoUri} from '@/lib/use-room-photo-uri';
import {sessionEpoch} from '@/lib/session-lifecycle';
import {PlushieFaceMask} from './plushie-face-mask';

type DollPhoto=MajorUpdateBootstrap['roomPhotos'][number]|undefined;
export type DollAction={kind:'squeeze'|'punch';token:number};

/** Same controller on binaries without Skia; only local warping is degraded. */
export function NativeDollSurface({asset,photo,artStyle,state,padding=0,room=false,showEmptyPhotoDecoration=false,anchorPulls=false,recordingMotion=false,costumeLayer}:{
  asset:BurrowArtAsset;photo?:DollPhoto;artStyle:StyleProp<ViewStyle>;state:SharedValue<ToyMotion>;
  costumeLayer?:import('react').ReactNode;padding?:number;room?:boolean;showEmptyPhotoDecoration?:boolean;anchorPulls?:boolean;recordingMotion?:boolean;
}) {
  const flat=StyleSheet.flatten(artStyle),width=typeof flat?.width==='number'?flat.width:300;
  const height=typeof flat?.height==='number'?flat.height:width*asset.height/asset.width,scale=width/asset.width;
  const motion=useAnimatedStyle(()=>{
    const value=state.value,axes=toyAxes(value);
    // The native fallback has no mesh. Map the same tap and pull springs
    // to a squash/stretch around the feet, without moving the hit area.
    if(recordingMotion&&!value.reduced){
      const head=Math.max(1,value.geometry.headWidth);
      let horizontal=0,vertical=0,tap=0;
      for(const p of value.pulls){
        horizontal+=Math.abs(p.dx.x)/head;
        vertical-=p.dy.x/head;
      }
      for(const r of value.rubs)tap+=r.spring.x;
      const stretch=Math.max(-.12,Math.min(.12,.4*vertical-.25*horizontal-.13*tap));
      axes.x=Math.max(.7,Math.min(1.18,axes.x-.65*stretch));
      axes.y=Math.max(.7,Math.min(1.18,axes.y+stretch));
    }
    const dx=anchorPulls?0:value.pulls.reduce((sum,p)=>sum+p.dx.x,0)*scale*.25;
    const dy=anchorPulls?0:value.pulls.reduce((sum,p)=>sum+p.dy.x,0)*scale*.25;
    return {transform:[{translateX:dx+(1-axes.x)*((value.geometry.baseX-padding)*scale-width/2)},
      {translateY:dy+(1-axes.y)*((value.geometry.baseY-padding)*scale-height/2)},
      {scaleX:axes.x},{scaleY:axes.y}]};
  });
  if(room&&photo)return <RoomDollArt key={`${sessionEpoch()}:${photo.ownerId}`} {...{asset,photo,artStyle,motion,costumeLayer}}/>;
  return <Animated.View pointerEvents="none" style={[artStyle,motion]}>
    <View style={[styles.photo,dollFaceRect(asset)]}><PlushieFaceMask asset={asset} photo={photo} placeholder={showEmptyPhotoDecoration}/></View>
    {costumeLayer??<Image source={asset.source} contentFit="fill" style={styles.fill}/>}
    {photo&&<View style={[styles.photo,dollFaceRect(asset)]}><PlushieFaceMask asset={asset} photo={photo} edgeOnly/></View>}
  </Animated.View>;
}

type RoomArt={asset:BurrowArtAsset;artStyle:StyleProp<ViewStyle>;costumeLayer?:import('react').ReactNode};
// Keep a single gesture controller. Only the outgoing artwork survives a
// swap, with its own mask, geometry and immutable file, until SVG decodes.
function RoomDollArt({asset,photo,artStyle,motion,costumeLayer}:RoomArt&{photo:NonNullable<DollPhoto>;motion:ViewStyle}){
  const uri=useRoomPhotoUri(photo);
  const key=JSON.stringify([photo.toyId,asset.name,uri]);
  const current={key,asset,uri,artStyle,costumeLayer};
  const active=useRef(key);
  const [loadedKey,setLoadedKey]=useState<string|null>(null);
  const displayed=useRef<typeof current|null>(null);
  // Skin and layout can change without decoding a new photo. Preserve the
  // most recently committed pose, not the costume from the original load.
  useLayoutEffect(()=>{
    active.current=key;
    if(loadedKey===key)displayed.current=current;
  },[key,loadedKey,current]);
  const previous=displayed.current;
  const pending=!!previous&&loadedKey!==key;
  const layers=pending?[previous,current]:[current];
  return <>{layers.map(layer=>{
    const front=layer.key===key;
    const face=[styles.photo,dollFaceRect(layer.asset)];
    return <Animated.View key={layer.key} pointerEvents="none" style={[layer.artStyle,motion,front&&pending&&{opacity:0}]}>
      <View style={face}><PlushieFaceMask asset={layer.asset} sourceUri={layer.uri??undefined}
        onPhotoLoad={()=>{if(uri&&front&&active.current===key)setLoadedKey(key);}}/></View>
      {layer.costumeLayer??<Image source={layer.asset.source} contentFit="fill" style={styles.fill}/>}
      <View style={face}><PlushieFaceMask asset={layer.asset} sourceUri={layer.uri??undefined} edgeOnly/></View>
    </Animated.View>;
  })}</>;
}

export function InteractiveDoll({asset,photo,style,artStyle,onInteract,action,disabled=false,room=false,showEmptyPhotoDecoration=false,onControllerReady,showActions=false,interactionScope,fillStage=false,onStageLayout,actionsStyle,containerStyle,heartEffects=false,anchorPulls=false}:{
  asset:BurrowArtAsset;photo?:DollPhoto;style:StyleProp<ViewStyle>;artStyle:StyleProp<ViewStyle>;
  onInteract?:()=>void;onEditPhoto?:()=>void;action?:DollAction;pulse?:number;disabled?:boolean;room?:boolean;showEmptyPhotoDecoration?:boolean;
  onControllerReady?:(handle:ToyMotionHandle|null)=>void;
  showActions?:boolean;heartEffects?:boolean;anchorPulls?:boolean;
  fillStage?:boolean;
  onStageLayout?:(height:number)=>void;
  interactionScope?:string;
  actionsStyle?:StyleProp<ViewStyle>;containerStyle?:StyleProp<ViewStyle>;
}) {
  const flat=StyleSheet.flatten(artStyle),width=typeof flat?.width==='number'?flat.width:300,scale=width/asset.width;
  const left=typeof flat?.left==='number'?flat.left:0,top=typeof flat?.top==='number'?flat.top:0;
  const face=dollFaceBounds(asset);
  const geometry=useMemo(()=>({baseX:(asset.bounds[0]+asset.bounds[2])/2,baseY:asset.bounds[3],
    headX:(face[0]+face[2])/2,headTop:asset.bounds[1],
    headWidth:face[2]-face[0],scale,bounds:[...asset.bounds]}),[asset.bounds[0],asset.bounds[1],asset.bounds[2],asset.bounds[3],scale,face[0],face[2]]);
  const {state,gesture,handle,performHit,record,identity,hearts,heartClock,reduced}=useSquishyToy({geometry,left,top,disabled,onInteract,action,onControllerReady,interactionScope,heartMode:heartEffects?'daily':undefined});
  const stage=<GestureDetector gesture={gesture}><View collapsable={false} style={style} accessibilityRole="button"
    accessibilityLabel="Play with our plushies" accessibilityHint="Tap or drag to make the plushie spring back.">
    <NativeDollSurface asset={asset} photo={photo} artStyle={artStyle} state={state} room={room} showEmptyPhotoDecoration={showEmptyPhotoDecoration} anchorPulls={anchorPulls}/>
    {heartEffects&&<PlushieHeartEffects motion={hearts} clock={heartClock} size={width} reduced={reduced} full={false}
      box={{left:left+asset.bounds[0]*scale,top:top+asset.bounds[1]*scale,width:(asset.bounds[2]-asset.bounds[0])*scale,height:(asset.bounds[3]-asset.bounds[1])*scale}}/>}
  </View></GestureDetector>;
  const controls=showActions&&!disabled?<SquishyToyControls onHit={performHit} onRecord={record} handle={handle} identity={identity} bodyGesture={gesture}/>:null;
  if(fillStage)return <View style={{flex:1}}><View testID="plushie-centered-stage" onLayout={event=>onStageLayout?.(event.nativeEvent.layout.height)} style={{flex:1,justifyContent:'center'}}>{stage}</View>{controls}</View>;
  return controls||containerStyle?<View style={containerStyle}>{stage}{actionsStyle?<View style={actionsStyle}>{controls}</View>:controls}</View>:stage;
}
const styles=StyleSheet.create({fill:{width:'100%',height:'100%'},photo:{position:'absolute',overflow:'hidden'}});
