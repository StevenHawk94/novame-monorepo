import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,AppState,StyleSheet,Text,View} from 'react-native';
import {router,useLocalSearchParams} from 'expo-router';
import {useIsFocused} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAnimatedReaction,useFrameCallback,useReducedMotion,useSharedValue,runOnJS} from 'react-native-reanimated';
import {legacyTouchBeats,LIVE_TOUCH,rubTouchPoints,TOUCH_RULES,validLiveTouchBeats,type LiveTouchBeat} from '@novame/domain';
import {burrowPairGeneration,useBurrowSelector} from '@/lib/burrow-store';
import {sessionEpoch} from '@/lib/session-lifecycle';
import {useAppViewport} from '@/lib/app-viewport';
import {subscribePlushieTouchSignal} from '@/lib/plushie-touch-signals';
import {isLiveTouchArchive,readLiveTouch,type LiveTouchDetail} from '@/lib/live-touch-note-api';
import {markLiveTouchPlayed,markTouchPlayed,plushieTouchScopeVerified,preparedLiveTouch,prepareTouchMessage,rememberLiveTouchArchive,touchMessage,usePlushieTouches} from '@/lib/plushie-touch-store';
import {createLiveTouchHaptics,touchCapabilities,touchVisualOnly} from '@/lib/touch-note-runtime';
import {BurrowBackButton} from './burrow-back-button';
import {TouchNoteButton} from './touch-note-ui';
import {LiveTouchHeart,LiveTouchStars} from './live-touch-heart';
import {TOUCH_EFFECT_SLOTS,type TouchAction,type TouchEffects} from './live-touch-motion';

type Phase='loading'|'settling'|'ready'|'playing'|'done'|'unavailable'|'retry';
const STREAM_BUFFER_MS=1_500;

function archivedTouchCount(beats:LiveTouchBeat[]){
 let discrete=0,rubMs=0;
 for(const [,action,,activeMs] of beats){
  if(action===1)rubMs+=activeMs;
  else discrete++;
 }
 return Math.min(TOUCH_RULES.maxTouches,discrete+rubTouchPoints(rubMs));
}

export function LiveTouchReceiver({legacy=false}:{legacy?:boolean}){
 const {messageId='',pairVersion,source}=useLocalSearchParams<{messageId:string;pairVersion?:string;source?:string}>();
 const {width,height}=useAppViewport(),safe=useSafeAreaInsets(),focused=useIsFocused(),reduced=useReducedMotion();
 const user=useBurrowSelector(s=>s.data?.profile.id??'');
 const pair=useBurrowSelector(s=>!s.pairInvalidated&&s.data?.pairAccessVerified===true?s.data?.pairVersion??'':'');
 const revoked=useBurrowSelector(s=>!s.pairInvalidated&&!!s.data?.pairAccessVerified&&!s.data?.partner);
 const name=useBurrowSelector(s=>s.data?.partner?.display_name?.trim()||'Your partner');
 const state=usePlushieTouches();
 const [cached]=useState(()=>legacy?undefined:preparedLiveTouch(messageId));
 const [phase,setPhase]=useState<Phase>(cached?'ready':'loading'),[detail,setDetail]=useState<LiveTouchDetail|undefined>(cached);
 const [action,setAction]=useState<TouchAction|null>(null),[attempt,setAttempt]=useState(0);
 const active=useSharedValue(focused&&AppState.currentState==='active'),clock=useSharedValue(0),lastFrame=useSharedValue(0);
 const position=useSharedValue(0),limit=useSharedValue(0),nextAt=useSharedValue(Infinity),dispatching=useSharedValue(false);
 const effects=useSharedValue<TouchEffects>({count:0,slots:Array(TOUCH_EFFECT_SLOTS).fill(null)});
 const queue=useRef<LiveTouchBeat[]>([]),played=useRef(false);
 const stream=useRef({cursor:0,beats:[] as LiveTouchBeat[],complete:false,started:false});
 const needsPull=useRef(false);
 const duration=useRef<number>(LIVE_TOUCH.durationMs);
 const interactive=useRef(focused),canVibrate=useRef(false);
 const close=()=>router.canGoBack()?router.back():router.replace('/(main)/(tabs)');
 const openedScope=useRef<{user:string;pair:string;epoch:number;generation:number}|null>(null);
 const invalidated=useRef(false);
 const opened=openedScope.current;
 const epoch=sessionEpoch(),generation=burrowPairGeneration();
 const wrongPair=!!pair&&!!pairVersion&&pairVersion!==pair;
 if(opened&&(revoked||wrongPair||epoch!==opened.epoch||generation!==opened.generation
  ||!!user&&user!==opened.user||!!pair&&pair!==opened.pair))invalidated.current=true;
 const available=!!user&&!!pair&&!!messageId&&!wrongPair&&!revoked&&!invalidated.current;
 if(available&&!opened)openedScope.current={user,pair,epoch,generation};
 const inboxVerified=available&&!!state.meta&&state.meta.pairVersion===pair&&plushieTouchScopeVerified(state.scope);
 const cacheStillRetained=inboxVerified&&!!state.meta?.items.some(item=>item.id===messageId&&item.clip_version===6);
 // A generic relationship invalidation can evict the disk copy. This
 // mounted route can resume its verified archive once its inbox retains it.
 const cachedAllowed=!cached||cacheStillRetained;
 const canDrive=available&&cachedAllowed;
 const tactile=useMemo(createLiveTouchHaptics,[user,pair,messageId]);
 const playbackAllowed=useRef(canDrive);playbackAllowed.current=canDrive;

 useEffect(()=>{let current=true;void touchCapabilities().then(caps=>{if(current)canVibrate.current=!touchVisualOnly(caps)&&caps?.systemHaptics!=='disabled';});return()=>{current=false;};},[]);
 useEffect(()=>{
  interactive.current=focused&&AppState.currentState==='active';
  if(!available&&stream.current.started&&!stream.current.complete)needsPull.current=true;
  active.value=interactive.current&&canDrive&&(!stream.current.started||stream.current.complete)&&!needsPull.current;
  if(interactive.current&&canDrive&&!legacy)tactile.prepare();
  const sub=AppState.addEventListener('change',status=>{
   interactive.current=focused&&status==='active';
   active.value=interactive.current&&canDrive&&(!stream.current.started||stream.current.complete)&&!needsPull.current;
   if(!interactive.current){lastFrame.value=0;setAction(null);tactile.stop();}
   else {
    if(canDrive&&!legacy)tactile.prepare();
    if(legacy||!cached&&!stream.current.complete)setAttempt(n=>n+1);
   }
  });
  return()=>{interactive.current=false;active.value=false;lastFrame.value=0;tactile.stop();sub.remove();};
 },[focused,active,lastFrame,legacy,cached,available,canDrive,tactile]);
 const beatAt=useCallback((beat:LiveTouchBeat,at:number)=>{
  if(!interactive.current||AppState.currentState!=='active'||!playbackAllowed.current)return;
  const [,kind]=beat;
  effects.modify(current=>{
   'worklet';
   current.slots[current.count%TOUCH_EFFECT_SLOTS]={at,action:kind};
   current.count+=1;
   return current;
  },true);
  setAction(kind);
  if(canVibrate.current)tactile.play(beat,!legacy);
  if(!played.current){
   try{if(legacy)markTouchPlayed(messageId);else markLiveTouchPlayed(messageId);played.current=true;}catch{/* retry on the next beat */}
  }
 },[legacy,messageId,effects,tactile]);
 const drainScheduled=useCallback((elapsed:number)=>{
  dispatching.value=false;
  if(!interactive.current||AppState.currentState!=='active'||!playbackAllowed.current)return;
  const visualTime=clock.value;
  while(queue.current.length&&queue.current[0][0]<=elapsed)beatAt(queue.current.shift()!,visualTime);
  if(elapsed>=duration.current){
   tactile.stop();nextAt.value=Infinity;setAction(null);setPhase('done');
  }else nextAt.value=queue.current[0]?.[0]??duration.current;
 },[beatAt,clock,dispatching,nextAt,tactile]);
 useFrameCallback(frame=>{
  if(!active.value){lastFrame.value=0;return;}
  const delta=lastFrame.value?Math.max(0,frame.timestamp-lastFrame.value):0;
  lastFrame.value=frame.timestamp;
  clock.value+=delta;
  // Hold at the buffered horizon or pending beat. A slow frame cannot skip
  // a touch or bunch later haptics together while JS is catching up.
  position.value=Math.min(limit.value,nextAt.value,position.value+delta);
 });
 useAnimatedReaction(()=>active.value&&!dispatching.value&&position.value>=nextAt.value?position.value:null,elapsed=>{
  if(elapsed!==null){dispatching.value=true;runOnJS(drainScheduled)(elapsed);}
 },[drainScheduled]);
 const enqueue=useCallback((beats:LiveTouchBeat[])=>{
  if(!beats.length)return;
  queue.current.push(...beats);
  const next=queue.current[0][0];
  // If a retry delivers a batch behind the estimated horizon, only unplayed
  // silence is rewound. Always play the late batch in original order.
  if(next<position.value)position.value=next;
  nextAt.value=next;
 },[nextAt,position]);

 useEffect(()=>{
  if(!available||!focused||legacy||cached||stream.current.complete)return;
  let valid=true,timer:ReturnType<typeof setTimeout>|undefined,read:AbortController|undefined,running=false,again=false;
  const playback=stream.current;
  const current=()=>valid&&playbackAllowed.current&&interactive.current&&AppState.currentState==='active';
  const schedule=(ms:number)=>{clearTimeout(timer);timer=setTimeout(pull,ms);};
  const pull=()=>{
   if(playback.complete||!current())return;
   if(running){again=true;return;}
   const controller=new AbortController();read=controller;running=true;
   const timeout=setTimeout(()=>controller.abort(),3500);
   void readLiveTouch(pair,messageId,playback.cursor,controller.signal).then(value=>{
    if(!current())return;
    if(value.id!==messageId||value.beats.length&&(!validLiveTouchBeats(value.beats)||
      value.beats[0][0]<(playback.beats.at(-1)?.[0]??0)))throw Error('invalid_touch_beats');
    if(value.next!==playback.cursor+value.beats.length)throw Error('invalid_touch_cursor');
    const beats=value.beats.length?[...playback.beats,...value.beats]:playback.beats;
    const archive={...value,beats};
    if(value.next>LIVE_TOUCH.maxBeats||value.status==='complete'&&(beats.length||value.archive==='sealed')&&!isLiveTouchArchive(archive))
     throw Error('invalid_touch_archive');
    needsPull.current=false;playback.beats=beats;playback.cursor=value.next;
    if(!playback.started&&value.status==='live'&&playback.beats.length){
     playback.started=true;setDetail(value);setPhase('playing');
     enqueue(playback.beats);
    }else if(playback.started)enqueue(value.beats);
    if(value.status==='complete'){
     playback.complete=true;clearTimeout(timer);
     if(validLiveTouchBeats(playback.beats)){
      setDetail(archive);
      rememberLiveTouchArchive(user,pair,archive);
      if(playback.started)limit.value=duration.current;
      else setPhase('ready');
     }else {limit.value=0;nextAt.value=Infinity;queue.current=[];setPhase('unavailable');}
     active.value=true;
     return;
    }
    const elapsed=Math.max(0,Date.parse(value.serverNow)-Date.parse(value.startedAt));
    if(playback.started){
     const newest=playback.beats.at(-1)?.[0]??0;
     limit.value=Math.max(limit.value,newest,Math.min(duration.current-1,elapsed-STREAM_BUFFER_MS));
    }else if(value.status==='settling'&&playback.beats.length){
     setDetail({...value,beats:playback.beats});setPhase('ready');
    }else setPhase(value.status==='settling'?'settling':'loading');
    active.value=true;
    const deadline=LIVE_TOUCH.durationMs+(value.status==='settling'?LIVE_TOUCH.graceMs:0);
    schedule(Math.max(120,Math.min(2000,deadline-elapsed)));
   }).catch(error=>{
    if(!current())return;
    if(error.status===404||error.body?.error==='pair_changed'){
     tactile.stop();playback.complete=true;clearTimeout(timer);nextAt.value=Infinity;queue.current=[];setPhase('unavailable');
    }else {setPhase(p=>p==='loading'?'retry':p);schedule(1800);}
   }).finally(()=>{clearTimeout(timeout);running=false;if(again){again=false;pull();}});
  };
  const remove=subscribePlushieTouchSignal(user,pull,messageId);
  pull();
  return()=>{valid=false;clearTimeout(timer);read?.abort();remove();};
 },[available,focused,legacy,!!cached,pair,user,messageId,attempt,active,limit,nextAt,enqueue,tactile]);
 useEffect(()=>{
  if(!available||!legacy||!state.scope)return;
  let live=true;
  void prepareTouchMessage(messageId,{direct:true}).then(()=>{if(live)setPhase(touchMessage(messageId)?'ready':'retry');})
   .catch(error=>{if(live)setPhase(error.status===404||error.body?.error==='pair_changed'?'unavailable':'retry');});
  return()=>{live=false;};
 },[available,legacy,messageId,attempt,state.scope]);
 useEffect(()=>{
  if(invalidated.current){queue.current=[];nextAt.value=Infinity;}
  if(invalidated.current||revoked||wrongPair)setPhase('unavailable');
 },[available,revoked,wrongPair,epoch,generation,nextAt]);
 const old=legacy?state.prepared[messageId]:undefined;
 const missingCached=!!cached&&inboxVerified&&!cacheStillRetained;
 const replayBlocked=!canDrive;
 const fromHistory=source==='history';
 const archivedCount=useMemo(()=>fromHistory&&detail?.archive==='sealed'&&isLiveTouchArchive(detail)
  ?archivedTouchCount(detail.beats):undefined,[detail,fromHistory]);
 const showPlaybackControl=!replayBlocked&&(phase==='ready'||phase==='done');
 const count=fromHistory&&showPlaybackControl?(old?.clip.touches??archivedCount):undefined;
 function replay(){
  const beats=old?legacyTouchBeats(old.clip):detail?.beats;
  if(replayBlocked||!beats?.length)return;
  if(!legacy)tactile.prepare();
  queue.current=[];
  if(!played.current){
   try{if(legacy)markTouchPlayed(messageId);else markLiveTouchPlayed(messageId);played.current=true;}catch{/* first beat retries */}
  }
  duration.current=old?.clip.durationMs??LIVE_TOUCH.durationMs;
  position.value=0;
  if(!legacy&&!cached&&!stream.current.complete){
   stream.current.started=true;limit.value=beats.at(-1)?.[0]??0;
  }else limit.value=duration.current;
  setPhase('playing');enqueue(beats);
 }
 const date=fromHistory&&canDrive?(detail?.startedAt??old?.created_at):undefined;
 const rechecking=!available&&!revoked&&!wrongPair&&!invalidated.current&&!!messageId&&phase!=='unavailable';
 const waiting=phase!=='unavailable'&&(rechecking||available&&(phase==='loading'||phase==='settling'||!!cached&&!cachedAllowed&&!missingCached));
 return <View testID="touch-receiver" style={styles.screen}>
  <LiveTouchStars width={width} height={height} time={clock} reduced={reduced}/>
  <View style={[styles.close,{top:safe.top+10}]}><BurrowBackButton light onPress={close}/></View>
  <View style={styles.header}>
   <Text accessibilityRole="header" style={[styles.title,{fontSize:width*.052}]}>{`Touch From ${name}`}</Text>
   {date?<Text style={styles.date}>{new Date(date).toLocaleDateString('sv-SE').replace(/-/g,'.')}</Text>:null}
  </View>
  <LiveTouchHeart width={width} action={canDrive?action:null} count={count} time={clock} effects={effects} reduced={reduced}/>
  <View style={[styles.controls,{bottom:safe.bottom+24}]}>
   {waiting?<ActivityIndicator color="#fff8f4" accessibilityLabel="Preparing Touch Note"/>:null}
   {canDrive&&detail?.archive==='partial'&&(phase==='ready'||phase==='done')?<Text style={styles.date}>Some touches may be missing.</Text>:null}
   {showPlaybackControl?<TouchNoteButton label={phase==='done'?'Replay':'Play'} onPress={replay}/>:null}
   {available&&phase==='retry'?<TouchNoteButton label="Retry" onPress={()=>setAttempt(n=>n+1)}/>:null}
   {phase==='unavailable'||missingCached?<Text style={styles.date}>This Touch Note is no longer available.</Text>:null}
  </View>
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#402219'},close:{position:'absolute',left:16,zIndex:2},
 header:{position:'absolute',top:'14.2%',left:24,right:24,alignItems:'center',gap:8},
 title:{color:'#fff8f4',fontWeight:'800',textAlign:'center'},
 date:{color:'#fff8f4',fontSize:13,fontWeight:'600',textAlign:'center'},
 controls:{position:'absolute',left:36,right:36,alignItems:'center',gap:8},
});
