import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type DoodleWork, DOODLE_BACKGROUND, DOODLE_LONG_REPLAY_MS, doodleIsStill } from '@novame/domain';
import { Image } from './burrow-image';
import { DoodleBackgroundArt } from './doodle-background-art';
import { doodleBackgroundBase, type DoodleBackground } from './doodle-backgrounds';
import { DoodleCanvas, makeDoodleThumbnail } from './doodle-canvas';
import { DoodleClock } from './doodle-clock';
import { DoodleButton, DoodleIcon, DOODLE_BROWN, DOODLE_FLOATING_INK, DOODLE_PAPER,
  doodleFloatingSurface } from './doodle-room-controls';
import { type LocalDoodle } from '@/lib/doodle-room';
import type { DoodleLiveBoard, DoodleLiveInk } from '@/lib/doodle-live';

export function useDoodleActive(){
  const focus=useIsFocused();
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>setForeground(state==='active'));
    return()=>sub.remove();
  },[]);
  return focus&&foreground;
}

export const doodleAspect=(work:DoodleWork)=>work.drawing.version!==1?work.drawing.aspect/1000:1;
const backgroundFor=(work:DoodleWork)=>work.drawing.version!==1?work.drawing.background:DOODLE_BACKGROUND;
export const doodlePhotoUri=(work:LocalDoodle)=>work.photoUri??(work.photo?`data:image/jpeg;base64,${work.photo}`:null);

export function DoodleBoard({width,height,background,photo,coverPreview,template,children,onPhotoShown,onPhotoError}:{
  width:number;height:number;background:string;photo:string|null;children:ReactNode;
  template?:DoodleBackground;coverPreview?:boolean;
  onPhotoShown?:()=>void;onPhotoError?:()=>void;
}){
  return <View style={{width,height,backgroundColor:template?doodleBackgroundBase[template]:background,overflow:'hidden'}}>
    {template?<DoodleBackgroundArt id={template} width={width} height={height}/>:!!photo&&<Image source={{uri:photo}}
      contentFit={coverPreview?'cover':'contain'} transition={0}
      cachePolicy="memory" style={StyleSheet.absoluteFill} pointerEvents="none"
      onDisplay={onPhotoShown} onError={onPhotoError}/>}
    {children}
  </View>;
}

export function fitDoodle(width:number,height:number,aspect:number){
  // A saved aspect is rounded to thousandths. Avoid a pixel gutter on the original viewport.
  if(height>0&&Math.round(width*1000/height)===Math.round(aspect*1000))return {width,height};
  const w=Math.min(width,height*aspect);
  return {width:w,height:w/aspect};
}

export function DoodleLiveViewer({board,ink,active,connected,onReady,onClose,showClock,onToggleClock}:{
  board:DoodleLiveBoard;ink:DoodleLiveInk;active:boolean;connected:boolean;onReady:()=>void;onClose:()=>void;
  showClock:boolean;onToggleClock:()=>void;
}){
  const safe=useSafeAreaInsets();
  const [area,setArea]=useState({width:0,height:0});
  const fit=fitDoodle(area.width,area.height,board.aspect/1000);
  const hasArea=fit.width>0&&fit.height>0;
  const photo=board.photo?`data:image/jpeg;base64,${board.photo}`:null;
  const inset=Math.max(safe.left,safe.right)+12;
  useEffect(()=>{if(active&&hasArea&&!photo)onReady();},[active,hasArea,onReady,photo]);
  return <View style={[styles.area,{backgroundColor:board.template?doodleBackgroundBase[board.template]:board.background}]}
    onLayout={({nativeEvent:{layout}})=>setArea(current=>current.width===layout.width&&current.height===layout.height
      ?current:{width:layout.width,height:layout.height})}>
      {hasArea&&<DoodleBoard {...fit} background={board.background} photo={photo}
        template={board.template??undefined} onPhotoShown={onReady}>
        <DoodleCanvas size={fit.width} height={fit.height} strokes={ink.strokes} liveInk={ink} active={active}/>
      </DoodleBoard>}
      {showClock&&<DoodleClock active={active}/>}
      <View style={[styles.liveHeader,{top:safe.top+5,left:inset,right:inset}]} pointerEvents="box-none">
        <DoodleIcon name="chevron-left" label="Leave Live" appearance="floating" onPress={onClose}/>
        <View style={styles.liveStatus} pointerEvents="none">
          <View style={styles.livePlate}><Text style={styles.liveLabel} accessibilityRole="header">Live</Text></View>
        </View>
      </View>
      <View style={[styles.liveTools,{left:safe.left+12,bottom:safe.bottom+9}]}>
        <DoodleIcon name="clock-outline" label={showClock?'Hide clock':'Show clock'} appearance="toolbar"
          selected={showClock} onPress={onToggleClock}/>
      </View>
      {!connected&&<View pointerEvents="none" style={[styles.liveNotice,{bottom:safe.bottom+62}]}>
        <Text accessibilityLiveRegion="polite" style={styles.liveLabel}>
          {ink.strokes.length?'Reconnecting…':'Waiting for the first stroke…'}
        </Text>
      </View>}
    </View>;
}

export function DoodlePlayback({work,active,auto,onBack,onSeen,onRetry,onPhotoRetry,actions,footer}:{
  work:LocalDoodle|null;active:boolean;auto:boolean;onBack:()=>void;onSeen:()=>void;onRetry?:()=>void;onPhotoRetry?:()=>void;
  actions?:ReactNode;footer?:ReactNode;
}){
  const safe=useSafeAreaInsets();
  const [area,setArea]=useState({width:0,height:0});
  const [photoReady,setPhotoReady]=useState(false);
  const [photoFailed,setPhotoFailed]=useState(false);
  const [requested,setRequested]=useState(auto);
  const [played,setPlayed]=useState(false);
  const [playing,setPlaying]=useState(false);
  const swipeStart=useRef<{x:number;y:number;time:number;id:string}|null>(null);
  const photo=work?doodlePhotoUri(work):null;
  const staticPrefix=work&&work.drawing.version!==1 ? work.drawing.staticPrefix??0 : 0;
  const still=!!work&&(doodleIsStill(work.drawing)||staticPrefix===work.drawing.strokes.length);
  const hasBoard=area.width>0&&area.height>0&&!!work;
  const ready=hasBoard&&(!photo||(photoReady&&!photoFailed));
  useEffect(()=>{
    if(!active||!ready||!still)return;
    const frame=requestAnimationFrame(onSeen);
    return()=>cancelAnimationFrame(frame);
  },[active,onSeen,ready,still]);
  useEffect(()=>{
    if(!active||!ready||still||!requested)return;
    setRequested(false);
    setPlaying(true);
    setPlayed(true);
  },[active,ready,requested,still]);
  const board=work?fitDoodle(area.width,area.height,doodleAspect(work)):null;
  return <View style={styles.playback}>
    <View style={[styles.area,work&&{backgroundColor:backgroundFor(work)}]}
      onLayout={({nativeEvent:{layout}})=>setArea(current=>current.width===layout.width&&current.height===layout.height
        ?current:{width:layout.width,height:layout.height})}
      onTouchStart={({nativeEvent:touch})=>{
        swipeStart.current=active&&touch.touches.length===1
          ?{x:touch.pageX,y:touch.pageY,time:touch.timestamp,id:touch.identifier}:null;
      }}
      onTouchCancel={()=>{swipeStart.current=null;}}
      onTouchEnd={({nativeEvent:touch})=>{
        const start=swipeStart.current;swipeStart.current=null;
        if(!active||!start||touch.identifier!==start.id)return;
        const dy=touch.pageY-start.y,dx=Math.abs(touch.pageX-start.x);
        if(dy>dx*1.5&&(dy>100||dy>40&&touch.timestamp-start.time<250))onBack();
      }}>
        {board&&work&&hasBoard&&<DoodleBoard {...board} photo={photo} background={backgroundFor(work)}
          onPhotoShown={()=>{setPhotoReady(true);setPhotoFailed(false);}} onPhotoError={()=>setPhotoFailed(true)}>
          <DoodleCanvas size={board.width} height={board.height} strokes={work.drawing.strokes}
            active={active} live={work.drawing.version!==1} staticPrefix={staticPrefix}
            recordingLimit={work.drawing.version===3?DOODLE_LONG_REPLAY_MS:undefined}
            playing={playing} onStart={onSeen} onDone={()=>setPlaying(false)}/>
        </DoodleBoard>}
        {photoFailed?<View style={styles.loading}>
          <Text style={styles.loadingText}>Couldn’t open the photo.</Text>
          {!!onPhotoRetry&&<DoodleButton label="Retry" onPress={()=>{setPhotoReady(false);setPhotoFailed(false);onPhotoRetry();}}/>}
        </View>:!ready&&<View style={styles.loading}>
          {onRetry?<DoodleButton label="Retry" onPress={onRetry}/>:<ActivityIndicator color={DOODLE_PAPER}/>}
        </View>}
    </View>
    <View pointerEvents="box-none"
      style={[styles.playbackHeader,{top:safe.top+5,left:safe.left+12,right:safe.right+12}]}>
      <DoodleIcon name="chevron-left" label="Back" appearance="floating" onPress={onBack}/>
      <View pointerEvents="box-none" style={styles.playbackActions}>
        {work&&!still&&<DoodleIcon name={played?'replay':'play'} label={playing?'Playing':played?'Replay':'Play'}
          appearance="floating" disabled={!ready||playing} onPress={()=>setRequested(true)}/>}
        {actions}
      </View>
    </View>
    {footer&&<View style={{position:'absolute',left:safe.left+16,right:safe.right+16,bottom:safe.bottom+12}}>{footer}</View>}
  </View>;
}

const thumbnailCache=new WeakMap<LocalDoodle,string>();
export const DoodleThumbnail=memo(function DoodleThumbnail({work}:{work:LocalDoodle|null}){
  const [uri,setUri]=useState<string|null>(()=>work?thumbnailCache.get(work)??null:null);
  useEffect(()=>{
    if(!work){setUri(null);return;}
    const cached=thumbnailCache.get(work);
    if(cached){setUri(cached);return;}
    const frame=requestAnimationFrame(()=>{
      try{
        const size=fitDoodle(192,192,doodleAspect(work));
        const data=makeDoodleThumbnail(work.drawing.strokes,Math.max(1,Math.round(size.width)),Math.max(1,Math.round(size.height)));
        if(data){const result=`data:image/png;base64,${data}`;thumbnailCache.set(work,result);setUri(result);}
      }catch{setUri(null);}
    });
    return()=>cancelAnimationFrame(frame);
  },[work]);
  const photo=work?doodlePhotoUri(work):null;
  return <View style={styles.thumb}>
    {work&&(uri||photo)?<View style={{height:'100%',aspectRatio:doodleAspect(work),maxWidth:'100%',backgroundColor:backgroundFor(work)}}>
      {!!photo&&<Image source={{uri:photo}} contentFit="contain" style={StyleSheet.absoluteFill} transition={0} cachePolicy="memory"/>}
      {!!uri&&<Image source={{uri}} contentFit="contain" style={StyleSheet.absoluteFill} transition={0} cachePolicy="memory"/>}
    </View>:<MaterialCommunityIcons name="draw" size={38} color="#e77862"/>}
  </View>;
});

const styles=StyleSheet.create({
  playback:{flex:1},
  playbackHeader:{position:'absolute',height:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  playbackActions:{flexDirection:'row',gap:8},
  area:{flex:1,alignItems:'center',justifyContent:'center',overflow:'hidden',backgroundColor:'#442216'},
  liveHeader:{position:'absolute',height:44,flexDirection:'row',alignItems:'center'},
  liveStatus:{position:'absolute',left:52,right:52,alignItems:'center',justifyContent:'center'},
  livePlate:{...doodleFloatingSurface,borderRadius:18,paddingHorizontal:10,paddingVertical:5},
  liveLabel:{color:DOODLE_FLOATING_INK,fontSize:13,fontWeight:'600',textAlign:'center'},
  liveTools:{...doodleFloatingSurface,position:'absolute',borderRadius:24,paddingHorizontal:4},
  liveNotice:{...doodleFloatingSurface,position:'absolute',left:14,right:14,borderRadius:16,padding:10},
  loading:{...StyleSheet.absoluteFillObject,justifyContent:'center',alignItems:'center',gap:12,backgroundColor:DOODLE_BROWN},
  loadingText:{fontSize:14,color:DOODLE_PAPER},
  thumb:{height:95,alignItems:'center',justifyContent:'center',backgroundColor:DOODLE_PAPER,borderRadius:10,overflow:'hidden'},
});
