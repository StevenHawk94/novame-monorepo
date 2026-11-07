import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AppState,View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {runOnJS,runOnUI,useSharedValue,useReducedMotion,type FrameInfo} from 'react-native-reanimated';
import {TOUCH_RULES,touchDuration,type TouchClip,type TouchEvent,type TouchVersion} from '@novame/domain';
import {createTouchRecorder} from '@/lib/plushie-touch-recorder';
import type {BurrowArtAsset} from '@/lib/burrow-art-assets';
import type {MajorUpdateBootstrap} from '@/lib/app-major-update-api';
import type {ToyMotion} from '@/lib/squishy-toy-motion';
import {restoreHeartSequence,type HeartSequence} from '@/lib/plushie-heart-effects';
import {queueTouchHeartBursts} from '@/lib/touch-heart-motion';
import {PlushieTouchToy} from './plushie-touch-toy';
import {TouchHeartMeter,TouchFlyingHearts} from './plushie-touch-heart';

export type RecordingStatus={started:boolean;seconds:number;count:number};
/** Unsent capture is memory-only. Navigation/background discards it at the
 * screen boundary; a transient system inactive state can pause this instance.
 * Only Send hands a completed clip to the existing durable command queue. */
export function PlushieTouchRecording({asset,photo,size,scope,onComplete,onInterrupted,onStatus,version=TOUCH_RULES.version,width=size,height=size+290,bottom=24}:{
 asset:BurrowArtAsset;photo:MajorUpdateBootstrap['roomPhotos'][number];size:number;scope:string;version?:TouchVersion;
 onComplete:(clip:TouchClip)=>void;onInterrupted:()=>void;
 onStatus?:(status:RecordingStatus)=>void;width?:number;height?:number;bottom?:number;
}){
 const duration=touchDuration(version);
 const [status,setStatus]=useState<RecordingStatus>({started:false,seconds:Math.ceil(duration/1000),count:0}),shown=useRef(status);
 const focused=useIsFocused(),reduced=useReducedMotion();
 const recorder=useRef(createTouchRecorder(null,version)),live=useRef(true),accepting=useRef(false),done=useRef(false),elapsedJS=useRef(0);
 const handlers=useRef({onComplete,onInterrupted,onStatus});handlers.current={onComplete,onInterrupted,onStatus};
 const heartResume=useSharedValue<(HeartSequence&{revision:number})|null>(null),resumeRevision=useRef(0);
 const feedback=useSharedValue(0),start=useSharedValue(-1),offset=useSharedValue(0),clock=useSharedValue(0),
  elapsedUI=useSharedValue(0),sent=useSharedValue(false),enabled=useSharedValue(false),resuming=useSharedValue(false),lastSecond=useSharedValue(Math.ceil(duration/1000)),
  bursts=useSharedValue<number[]>([-1e6,-1e6,-1e6,-1e6,-1e6,-1e6]);
 const publish=useCallback(()=>{
  const next={started:recorder.current.started,seconds:Math.max(0,Math.ceil((duration-elapsedJS.current)/1000)),count:recorder.current.touches};
  const previous=shown.current;
  if(next.started!==previous.started||next.seconds!==previous.seconds||next.count!==previous.count){shown.current=next;setStatus(next);}
 },[duration]);
 const pause=useCallback(()=>{
  if(done.current)return;
  // No disk checkpoint. Close held pointers only in this mounted in-memory
  // recorder so a short system interruption never counts background time.
  accepting.current=false;enabled.value=false;
  elapsedJS.current=Math.max(elapsedJS.current,Math.floor(elapsedUI.value));
  recorder.current.pause(elapsedJS.current);
 },[elapsedUI,enabled]);
 const resume=useCallback(()=>{
  if(done.current)return;accepting.current=true;const at=elapsedJS.current,wasStarted=recorder.current.started;
  const seed=wasStarted&&version>=4?{...restoreHeartSequence(recorder.current.checkpoint(at).events,version),revision:++resumeRevision.current}:null;
  runOnUI(()=>{'worklet';heartResume.value=seed;offset.value=at;elapsedUI.value=at;start.value=-1;lastSecond.value=Math.max(0,Math.ceil((duration-at)/1000));resuming.value=wasStarted;enabled.value=true;})();
 },[offset,elapsedUI,start,lastSecond,resuming,enabled,heartResume,version,duration]);
 useLayoutEffect(()=>{
  live.current=true;if(focused&&AppState.currentState==='active')resume();
  return()=>{live.current=false;accepting.current=false;enabled.value=false;};
 },[focused,resume,enabled]);
 useEffect(()=>{const app=AppState.addEventListener('change',state=>{
  if(state==='active'&&focused)resume();else pause();
 });return()=>app.remove();},[focused,resume,pause]);
 useEffect(()=>{handlers.current.onStatus?.(status);},[status]);
 useEffect(()=>{runOnUI((n:number)=>{'worklet';if(n>feedback.value)bursts.value=queueTouchHeartBursts(bursts.value,clock.value,n-feedback.value);feedback.value=n;})(status.count);},[status.count,feedback,bursts,clock]);
 const input=useCallback((batch:TouchEvent[])=>{
  if(!live.current||!accepting.current||done.current)return;
  for(const e of batch)recorder.current.input(e);
  elapsedJS.current=Math.max(elapsedJS.current,batch.at(-1)?.[0]??0);
  recorder.current.advance(elapsedJS.current);publish();
 },[publish]);
 const tick=useCallback((elapsed:number,finish:boolean)=>{
  if(!live.current||!accepting.current||done.current)return;
  elapsedJS.current=Math.max(elapsedJS.current,Math.floor(elapsed));
  recorder.current.advance(elapsedJS.current);publish();
  if(finish){
   // useSquishyToy flushes terminal input before this callback. Finish and
   // strict validation happen once, outside the active interaction hot path.
   const clip=recorder.current.finishElapsed(duration);done.current=true;accepting.current=false;
   if(clip)handlers.current.onComplete(clip);else handlers.current.onInterrupted();
  }
 },[publish,duration]);
 const frame=useCallback((_m:ToyMotion,f:FrameInfo)=>{
  'worklet';if(!enabled.value||sent.value)return;
  if(resuming.value&&start.value<0)start.value=f.timestamp;
  if(start.value<0)return;
  const elapsed=Math.min(duration,Math.max(elapsedUI.value,offset.value+Math.max(0,f.timestamp-start.value)));
  elapsedUI.value=elapsed;clock.value=elapsed;
  if(elapsed>=duration){sent.value=true;runOnJS(tick)(duration,true);}
  else {const seconds=Math.max(0,Math.ceil((duration-elapsed)/1000));if(seconds!==lastSecond.value){lastSecond.value=seconds;runOnJS(tick)(elapsed,false);}}
 },[clock,enabled,sent,resuming,start,offset,elapsedUI,lastSecond,tick,duration]);
 const toyTop=height*.27,meterSize=Math.min(width*.39,height*.23);
 return <View testID="touch-recording-stage" style={{width,height}}>
  <View pointerEvents="none" style={{position:'absolute',top:height*.035,alignSelf:'center'}}><TouchHeartMeter count={status.count} size={meterSize} clock={clock} bursts={bursts} reduced={reduced}/></View>
  <View style={{position:'absolute',top:toyTop,left:0,width,height:height-toyTop}}>
   <PlushieTouchToy asset={asset} photo={photo} size={size} quality="full" scope={scope} recording onInput={input} inputStart={start} inputOffset={offset} inputDuration={duration} inputVersion={version} onFrame={frame} heartMode={version>=4?'touch':undefined} heartViewport={{width,height,toyTop}} heartResume={heartResume}
    containerStyle={{width,height:height-toyTop}} actionsStyle={{position:'absolute',top:height-bottom-78-toyTop,left:24,width:width-48}}/>
   {version<4&&!reduced&&<View pointerEvents="none" style={{position:'absolute',top:0,left:(width-size)/2,width:size,height:size}}><TouchFlyingHearts clock={clock} bursts={bursts} size={size} travelY={height*.035+meterSize/2-toyTop-size*.42}/></View>}</View>
 </View>;
}
