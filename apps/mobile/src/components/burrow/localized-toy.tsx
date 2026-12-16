import {PlushieHeartEffects} from './plushie-heart-effects';
import type {HeartSequence} from '@/lib/plushie-heart-effects';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Canvas, Image as CanvasImage, ClipOp, Fill, Group, ImageShader, PaintStyle, Path, Shader, Skia, StrokeJoin, useImage, useCanvasRef, type SkImage } from '@shopify/react-native-skia';
import { useIsFocused } from '@react-navigation/native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useDerivedValue, type SharedValue,type FrameInfo } from 'react-native-reanimated';
import type {TouchQuality,TouchEvent,TouchVersion} from '@novame/domain';
import { resolveBurrowImageSource } from './burrow-image';
import type { BurrowArtAsset } from '@/lib/burrow-art-assets';
import type { MajorUpdateBootstrap } from '@/lib/app-major-update-api';
import { dollFaceBounds } from '@/lib/burrow-doll-face';
import { sessionEpoch, subscribeSessionIdentity } from '@/lib/session-lifecycle';
import { TOY_TEXTURE_PADDING, TOY_WARP_SKSL } from '@/lib/burrow-toy-warp';
import { toyShaderUniforms, type ToyMotion } from '@/lib/squishy-toy-motion';
import { useSquishyToy, type ToyMotionHandle } from '@/lib/use-squishy-toy';
import { useRoomPhotoUri } from '@/lib/use-room-photo-uri';
import { NativeDollSurface, type DollAction } from './interactive-doll';
import { SquishyToyControls } from './squishy-toy-controls';
import {PLUSHIE_FACE_EDGE_COLOR,PLUSHIE_FACE_FEATHER,plushieFaceMask} from '@/lib/plushie-face-mask';

type DollPhoto=MajorUpdateBootstrap['roomPhotos'][number]|undefined;
type Texture={key:string;target:string;faceToken:string;image:SkImage};
/** Each decoder instance owns one immutable source. Skia useImage deliberately
 * retains its prior result while loading; a keyed resource cannot label that
 * old image as a new photo revision. No second visual/interactive tree. */
function ToyImageResource({source,token,kind,onReady}:{source:string|number;token:string;kind:'costume'|'face';onReady:(kind:'costume'|'face',token:string,image:SkImage)=>void}){
 const image=useImage(source);
 useEffect(()=>{if(image)onReady(kind,token,image);},[image,kind,token,onReady]);
 return null;
}
const textureCache=new Map<string,SkImage>();
subscribeSessionIdentity(()=>{textureCache.clear();});
const warpEffect=Skia.RuntimeEffect.Make(TOY_WARP_SKSL);
const heartPath=Skia.Path.MakeFromSVGString('M12 21 C10 19 0 12 0 6 C0 -1 9 -2 12 4 C15 -2 24 -1 24 6 C24 12 14 19 12 21 Z');

function composeTexture(costume:SkImage,face:SkImage|null,asset:BurrowArtAsset,padding:number):SkImage|null {
  try {
    const width=asset.width+padding*2,height=asset.height+padding*2;
    const resolution=Math.min(1,1024/Math.max(width,height));
    // Compose once on a bounded CPU surface. No live-view/Metal readback is
    // needed, including while a native-stack transition destroys the drawable.
    const surface=Skia.Surface.Make(Math.ceil(width*resolution),Math.ceil(height*resolution));
    if(!surface)return null;
    const canvas=surface.getCanvas();canvas.clear(Skia.Color('transparent'));canvas.scale(resolution,resolution);
    if(face) {
      const [left,top,right,bottom]=dollFaceBounds(asset),aspect=(right-left)/(bottom-top);
      const mask=plushieFaceMask(asset),clip=mask?Skia.Path.MakeFromSVGString(mask.path):null;
      canvas.save();
      if(clip){clip.offset(padding+left,padding+top);canvas.clipPath(clip,ClipOp.Intersect,true);}
      const sourceWidth=Math.min(face.width(),face.height()*aspect),sourceHeight=sourceWidth/aspect;
      canvas.drawImageRect(face,{x:(face.width()-sourceWidth)/2,y:(face.height()-sourceHeight)/2,width:sourceWidth,height:sourceHeight},
        {x:padding+left,y:padding+top,width:right-left,height:bottom-top},Skia.Paint());
      canvas.restore();
    }
    canvas.drawImage(costume,padding,padding);
    const faceMask=plushieFaceMask(asset);
    const edge=faceMask?.edgePath;
    if(face&&edge){
      const [left,top,right,bottom]=dollFaceBounds(asset),aspect=(right-left)/(bottom-top);
      const clip=Skia.Path.MakeFromSVGString(edge);
      if(clip){canvas.save();clip.offset(padding+left,padding+top);canvas.clipPath(clip,ClipOp.Intersect,true);
        const sw=Math.min(face.width(),face.height()*aspect),sh=sw/aspect;
        canvas.drawImageRect(face,{x:(face.width()-sw)/2,y:(face.height()-sh)/2,width:sw,height:sh},
          {x:padding+left,y:padding+top,width:right-left,height:bottom-top},Skia.Paint());canvas.restore();}
    }
    if(face&&asset.softFaceEdge&&faceMask?.featherPath){
      const path=Skia.Path.MakeFromSVGString(faceMask.featherPath);
      if(path){
        const [left,top]=dollFaceBounds(asset);
        path.offset(padding+left,padding+top);
        const stroke=Skia.Paint();
        stroke.setColor(Skia.Color(PLUSHIE_FACE_EDGE_COLOR));
        stroke.setStyle(PaintStyle.Stroke);
        stroke.setStrokeJoin(StrokeJoin.Round);
        stroke.setAntiAlias(true);
        canvas.save();
        canvas.clipPath(path,ClipOp.Intersect,true);
        for(const {width,opacity} of PLUSHIE_FACE_FEATHER){
          stroke.setAlphaf(opacity); stroke.setStrokeWidth(width);
          canvas.drawPath(path,stroke);
        }
        canvas.restore();
        stroke.dispose();
        path.dispose();
      }
    }
    surface.flush();
    // One composition per photo revision, not per touch / React render.
    return surface.makeImageSnapshot().makeNonTextureImage();
  }catch{return null;}
}

function ToyHeart({state,index,scale}:{state:SharedValue<ToyMotion>;index:number;scale:number}) {
  const opacity=useDerivedValue(()=>{
    const p=state.value.particles[index],t=p.age/p.life;
    return t<0||t>=1?0:Math.min(1,t*8,(1-t)*4);
  });
  const transform=useDerivedValue(()=>{
    const p=state.value.particles[index],t=Math.max(0,Math.min(1,p.age/p.life));
    return [{translateX:(p.x+p.dx*t)*scale},{translateY:(p.y+p.dy*t)*scale},{scale:scale*1.5*(1.2+.4*Math.sin(t*Math.PI))}];
  });
  return heartPath?<Group opacity={opacity} transform={transform}><Path path={heartPath} color="#F16A82"/></Group>:null;
}

function ToyCanvas({state,texture,left,top,width,height,scale,onPainted,painted,previewing}:{
  state:SharedValue<ToyMotion>;texture:SkImage;
  left:number;top:number;width:number;height:number;scale:number;
  onPainted:()=>void;painted:boolean;previewing:boolean;
}) {
  const uniforms=useDerivedValue(()=>toyShaderUniforms(state.value,scale));
  const canvas=useCanvasRef(),focused=useIsFocused();
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  useEffect(()=>{const sub=AppState.addEventListener('change',value=>setForeground(value==='active'));return()=>sub.remove();},[]);
  useEffect(()=>{
    // While previewing, the retained canvas still contains the old shade.
    if(previewing||painted||!focused||!foreground||width<=0||height<=0)return;
    let live=true,frame=0,attempts=0;
    // Same bounded native readiness protocol as the room bunny. Layout and
    // JS RAF alone do not prove Skia submitted a frame. No RN child snapshot,
    // synchronous Metal capture or unsafe onSize mapper is involved.
    const verify=()=>{frame=requestAnimationFrame(()=>{
      if(!live)return;
      const view=canvas.current;
      const registry=(globalThis as typeof globalThis&{SkiaViewApi?:{size(id:number):{width:number;height:number}}}).SkiaViewApi;
      try{
        const size=view&&registry?.size(view.getNativeId());
        if(!size||size.width<=0||size.height<=0){if(++attempts<30)verify();return;}
        void view!.makeImageSnapshotAsync().then(image=>{
          image.dispose();if(live)onPainted();
        }).catch(()=>{if(live&&++attempts<30)verify();});
      }catch{if(++attempts<30)verify();}
    });};
    verify();return()=>{live=false;cancelAnimationFrame(frame);};
  },[previewing,painted,focused,foreground,width,height,texture,onPainted,canvas]);
  // The native underlay stays visible until the frame is confirmed. Showing
  // both layers at once doubles the soft outline and moving face for a frame.
  return <View pointerEvents="none" collapsable={false} style={{position:'absolute',left,top,width,height,opacity:painted?1:0}}>
      <Canvas ref={canvas} style={{width,height}}>
        <Fill><Shader source={warpEffect!} uniforms={uniforms}><ImageShader image={texture} fit="fill" rect={{x:0,y:0,width,height}}/></Shader></Fill>
      </Canvas>
    </View>;
}

/** Particles must not share the costume's bounded shader viewport. Extending
 * this cheap transparent layer preserves the body texture/warp dimensions and
 * lets the complete two-second flight pass above the instruction text. */
function ToyHeartLayer({state,left,top,width,height,scale}:{
  state:SharedValue<ToyMotion>;left:number;top:number;width:number;height:number;scale:number;
}){
  const rise=Math.ceil(240*scale);
  return <View testID="plushie-heart-overlay" pointerEvents="none" style={{position:'absolute',left,top:top-rise,width,height:height+rise,zIndex:2}}>
    <Canvas style={{width,height:height+rise}}>
      <Group transform={[{translateY:rise}]}>
        {Array.from({length:12},(_,index)=><ToyHeart key={index} state={state} index={index} scale={scale}/>)}
      </Group>
    </Canvas>
  </View>;
}

export function CostumeLayer({costume,width,height}:{costume:import('@/lib/plushie-appearance').LivePlushieCostume;width:number;height:number}) {
  return <Canvas pointerEvents="none" style={{width,height}}><CanvasImage image={costume.image} x={0} y={0} width={width} height={height} fit="fill"/></Canvas>;
}

export function LocalizedToy({asset,liveCostume,editingCostume=false,photo,room=false,size,artStyle,action,onInteract,onControllerReady,showActions=false,interactionScope,textureScope,costumeIdentity,fillStage=false,onStageLayout,
 quality='full',onInput,inputStart,inputOffset,inputDuration,onFrame,frameEnabled,readOnly=false,hideHearts=false,suppressTouchParticles=false,retainTexture=true,actionsStyle,containerStyle,heartMode,heartViewport,heartResume,inputVersion,customTouchHaptics,anchorPulls=true}:{
  asset:BurrowArtAsset & {costumeRevision?:string};liveCostume?:import('@/lib/plushie-appearance').LivePlushieCostume;photo?:DollPhoto;size:number;artStyle:StyleProp<ViewStyle>;action?:DollAction;
  onInteract:()=>void;onControllerReady?:(handle:ToyMotionHandle|null)=>void;
  showActions?:boolean;
  fillStage?:boolean;
  onStageLayout?:(height:number)=>void;
  interactionScope?:string;
  textureScope?:string;room?:boolean;
  costumeIdentity?:string;editingCostume?:boolean;
  anchorPulls?:boolean;inputVersion?:TouchVersion;customTouchHaptics?:boolean;quality?:TouchQuality;onInput?:(batch:TouchEvent[],requestedAt?:number)=>void;inputStart?:SharedValue<number>;inputDuration?:number;
  inputOffset?:SharedValue<number>;actionsStyle?:StyleProp<ViewStyle>;containerStyle?:StyleProp<ViewStyle>;
  onFrame?:(motion:ToyMotion,frame:FrameInfo)=>void|boolean;readOnly?:boolean;hideHearts?:boolean;retainTexture?:boolean;
  frameEnabled?:SharedValue<boolean>;suppressTouchParticles?:boolean;heartMode?:'daily'|'touch';heartViewport?:{width:number;height:number;toyTop:number};heartResume?:SharedValue<(HeartSequence&{revision:number})|null>;
}) {
  const photoUri=useRoomPhotoUri(photo),costumeSource=resolveBurrowImageSource(asset.source);
  const source=typeof costumeSource==='number'?costumeSource:
    costumeSource&&typeof costumeSource==='object'&&'uri' in costumeSource?costumeSource.uri:undefined;
  const faceBounds=dollFaceBounds(asset);
  const padding=Math.max(TOY_TEXTURE_PADDING,Math.ceil(Math.min(asset.width,asset.height)*.18+(faceBounds[2]-faceBounds[0])*.18));
  const target=`${sessionEpoch()}:${costumeIdentity??JSON.stringify(asset.source)}:${photo?.ownerId??''}:${photo?.toyId??''}:${textureScope??interactionScope??''}`;
  // A confirmed upload adopts the exact immutable private file. Its new row
  // ID must not decode that same file again or replace an already painted toy.
  const costumeToken=liveCostume?.revision??JSON.stringify(source),faceToken=JSON.stringify(photoUri?[photo?.ownerId,photo?.toyId,photoUri]:[photo?.id,photo?.updatedAt,null]);
  const tokens=useRef({costume:costumeToken,face:faceToken});tokens.current={costume:costumeToken,face:faceToken};
  const [decoded,setDecoded]=useState<Partial<Record<'costume'|'face',{token:string;image:SkImage}>>>({});
  const acceptImage=useCallback((kind:'costume'|'face',token:string,image:SkImage)=>{
    if(tokens.current[kind]===token)setDecoded(value=>value[kind]?.token===token&&value[kind]?.image===image?value:{...value,[kind]:{token,image}});
  },[]);
  const costume=liveCostume?.image??(decoded.costume?.token===costumeToken?decoded.costume.image:null);
  const face=decoded.face?.token===faceToken?decoded.face.image:null;
  const appearance=liveCostume?.revision??asset.costumeRevision??costumeToken;
  const key=`squishy-v5-face-mask:${target}:${asset.width}:${asset.height}:${faceBounds.join(',')}:${padding}:${faceToken}${costumeIdentity?`:${appearance}`:''}`;
  const [texture,setTexture]=useState<Texture|null>(()=>{
    const image=retainTexture?textureCache.get(key):null;return image?{key,target,faceToken,image}:null;
  });
  const readyTexture=texture?.key===key?texture.image:retainTexture?textureCache.get(key)??null:null;
  const retainedTexture=!readyTexture&&photo&&texture?.target===target?texture:null;
  const renderTexture=readyTexture??retainedTexture?.image;
  const renderKey=retainedTexture?.key??key;
  const [paintedKey,setPaintedKey]=useState<string|null>(null);
  const [unavailableKey,setUnavailableKey]=useState<string|null>(null);
  const warpUnavailable=quality!=='full'||!warpEffect||unavailableKey===key;
  const flattened=StyleSheet.flatten(artStyle);
  const artLeft=typeof flattened?.left==='number'?flattened.left:0,artTop=typeof flattened?.top==='number'?flattened.top:0;
  const artWidth=typeof flattened?.width==='number'?flattened.width:size,scale=artWidth/asset.width;
  const canvasLeft=artLeft-padding*scale,canvasTop=artTop-padding*scale;
  const canvasWidth=(asset.width+padding*2)*scale,canvasHeight=(asset.height+padding*2)*scale;
  const paintKey=`${renderKey}:${canvasLeft}:${canvasTop}:${canvasWidth}:${canvasHeight}`;
  // A warm canvas can still hold the previous shade. Show the in-memory
  // preview immediately, but never mix it with another photo's retained art.
  const previewing=!!liveCostume&&retainedTexture?.faceToken===faceToken;
  const canvasVisible=paintedKey===paintKey&&!previewing;
  const onPainted=useCallback(()=>setPaintedKey(paintKey),[paintKey]);
  const geometry=useMemo(()=>({baseX:padding+(asset.bounds[0]+asset.bounds[2])/2,baseY:padding+asset.bounds[3],
    headX:padding+(faceBounds[0]+faceBounds[2])/2,headTop:padding+asset.bounds[1],
    headWidth:faceBounds[2]-faceBounds[0],scale,bounds:asset.bounds.map(n=>n+padding)}),
    [asset.bounds[0],asset.bounds[1],asset.bounds[2],asset.bounds[3],padding,scale,faceBounds[0],faceBounds[2]]);
  const mode=heartMode;
  const {state,gesture,handle,performHit,record,identity,hearts,heartClock,reduced}=useSquishyToy({geometry,left:canvasLeft,top:canvasTop,onInteract,onControllerReady,action,interactionScope,onInput,inputStart,inputOffset,inputDuration,onFrame,frameEnabled,readOnly,heartMode:mode,heartResume,inputVersion,customTouchHaptics});

  useEffect(()=>{
    if(quality!=='full'){setTexture(null);return;}
    if(readyTexture){
      setTexture(current=>current?.key===key&&current.image===readyTexture?current:{key,target,faceToken,image:readyTexture});
      return;
    }
    if(!costume||(photo&&(!photoUri||!face)))return;
    const composite=composeTexture(costume,photo?face:null,asset,padding);
    if(!composite){setUnavailableKey(key);return;}
    if(retainTexture)textureCache.set(key,composite);
    if(textureCache.size>4){const old=textureCache.keys().next().value!;textureCache.delete(old);}
    setTexture({key,target,faceToken,image:composite});
  },[key,target,faceToken,costume,face,photoUri,asset,padding,!!photo,quality,retainTexture,readyTexture]);

  const stage=<GestureDetector gesture={gesture}><View collapsable={false} style={{width:size,height:size,alignSelf:'center',overflow:'visible'}}>
    {/* A warm remount needs neither decoder. Keep already mounted resources
        stable across local-to-server receipts that adopt the same file. */}
    {quality==='full'&&!liveCostume&&source!=null&&(!readyTexture||decoded.costume?.token===costumeToken)&&<ToyImageResource key={`costume:${costumeToken}`} source={source} token={costumeToken} kind="costume" onReady={acceptImage}/>}
    {quality==='full'&&photoUri&&(editingCostume||!readyTexture||decoded.face?.token===faceToken)&&<ToyImageResource key={`face:${faceToken}`} source={photoUri} token={faceToken} kind="face" onReady={acceptImage}/>}
    <View pointerEvents="none" style={[StyleSheet.absoluteFillObject,{opacity:warpUnavailable||!renderTexture||!canvasVisible?1:0}]}>
      {/* Cold ordinary play uses the same fixed anchor as the local shader.
          A whole-body pull here would snap back when the canvas is painted. */}
      <NativeDollSurface asset={asset} photo={photo} artStyle={artStyle} state={state} room={room} costumeLayer={liveCostume&&<CostumeLayer costume={liveCostume} width={artWidth} height={asset.height*scale}/>} padding={padding} anchorPulls={anchorPulls} recordingMotion={!readOnly&&mode==='touch'&&!!onInput}/>
    </View>
    {!warpUnavailable&&renderTexture&&<ToyCanvas state={state} texture={renderTexture}
      left={canvasLeft} top={canvasTop} width={canvasWidth} height={canvasHeight} scale={scale} onPainted={onPainted} painted={canvasVisible} previewing={previewing}/>}
    {mode&&!suppressTouchParticles&&<PlushieHeartEffects motion={hearts} clock={heartClock} size={size} reduced={reduced} full={mode==='touch'} viewport={heartViewport}
      box={{left:artLeft+asset.bounds[0]*scale,top:artTop+asset.bounds[1]*scale,width:(asset.bounds[2]-asset.bounds[0])*scale,height:(asset.bounds[3]-asset.bounds[1])*scale}}/>}
    {!hideHearts&&!mode&&<ToyHeartLayer state={state} left={canvasLeft} top={canvasTop} width={canvasWidth} height={canvasHeight} scale={scale}/>}
  </View></GestureDetector>;
  return <View pointerEvents={suppressTouchParticles?'box-none':'auto'} style={containerStyle?[fillStage?{flex:1,overflow:'visible' as const}:undefined,containerStyle]:fillStage?{flex:1,overflow:'visible'}:undefined}>{fillStage?<View testID="plushie-centered-stage" onLayout={event=>onStageLayout?.(event.nativeEvent.layout.height)} style={{flex:1,justifyContent:'center',overflow:'visible'}}>{stage}</View>:stage}
    {showActions&&(actionsStyle?<View style={actionsStyle}><SquishyToyControls onHit={performHit} onRecord={record} handle={handle} identity={identity} bodyGesture={gesture}/></View>:
     <SquishyToyControls onHit={performHit} onRecord={record} handle={handle} identity={identity} bodyGesture={gesture}/>)}</View>;
}
