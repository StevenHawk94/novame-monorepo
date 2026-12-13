import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, BackHandler, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync, type ImagePickerOptions } from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { DOODLE_BACKGROUND, DOODLE_LIVE_MS, DOODLE_MAX_POINTS, DOODLE_MAX_STROKES, DOODLE_REPLAY_FREE_MS, DOODLE_REPLAY_PLUS_MS,
  doodleBaseBrush, makeDoodleDrawing, makeDoodleDrawingV3, type DoodleModeV3, type DoodleStroke } from '@novame/domain';
import { Pressable } from '@/components/ui/feedback-pressable';
import { useAppViewport } from '@/lib/app-viewport';
import { useBurrowSelector } from '@/lib/burrow-store';
import { requirePartner } from '@/lib/partner-pairing';
import { showInsufficientCoins } from '@/lib/insufficient-coins';
import { sessionUserId, subscribeSessionIdentity } from '@/lib/session-lifecycle';
import { useDoodleBackup } from '@/lib/doodle-cloud';
import { clearDoodleDraft, readDoodleDraft, readDoodleDraftPhoto, subscribeDoodleDraft, writeDoodleDraft,
  writeDoodleDraftPhoto, readFinishedBoard, writeFinishedBoard, clearFinishedBoard, type FinishedBoard, readDoodlePen, writeDoodlePen, type DoodlePen, type DoodleDraft } from '@/lib/doodle-draft';
import { useDoodleTogether } from '@/lib/doodle-together';
import { UserAvatar } from '@/components/ui/user-avatar';
import {
  cachedDoodle, doodleError, fetchDoodleHistory, loadDoodle, markDoodlePlayed, pendingDoodle, subscribeDoodleSettlement, reloadDoodle, savePrivateDoodle,
  sendDoodle, useDoodleHistory, useDoodleScope, type DoodleIntent, type DoodleScope, type LocalDoodle,
} from '@/lib/doodle-room';
import { DoodleCanvas, exportDoodleJpeg } from './doodle-canvas';
import { DoodleClock } from './doodle-clock';
import { DoodleBackgroundArt } from './doodle-background-art';
import {
  DEFAULT_DOODLE_TEMPLATE, DOODLE_TEMPLATE_ASPECT, doodleBackgroundBase, doodleBackgrounds,
  prepareDoodleBackground, type DoodleBackground,
} from './doodle-backgrounds';
import { DoodleBoard, DoodlePlayback, DoodleThumbnail, fitDoodle, useDoodleActive } from './doodle-work-view';
import {
  DoodleBrushes, DoodleBrushTools, DoodleButton, DoodleIcon, DoodleModePicker, DoodleSheet,
  DOODLE_BROWN, DOODLE_FLOATING_DISABLED_INK, DOODLE_FLOATING_INK, DOODLE_SHEET_GUTTER,
  doodleFloatingSurface,
} from './doodle-room-controls';

type Sheet = 'brush'|'background'|'live'|'clear'|'confirm'|'received'|null;
type Photo = { coverPreview?:boolean; id:string; uri:string; bytes:Promise<string|null> };
const templateGap = 8;
const headerTextActionWidth = 88;
const savedNotice = 'Saved to this device.';
const sendingNotice = 'Sending your doodle…';
const errorCopy:Record<string,string>={
  price_changed:'Your allowance changed. Check the updated price before sending.',
  plus_required:'This doodle uses a Plus brush. Undo those strokes or get Plus to send it.',
  pair_changed:'Your partner connection changed. Reopen Doodle Room to continue.',
  economy_not_available:'This pair can’t spend coins to send a doodle.',
  insufficient_balance:'You need more coins to send this doodle.',
  invalid_photo:'That photo couldn’t be prepared. Try another one.',
  feature_disabled:'Doodle Room is unavailable right now.',
  live_limit_reached:'You’ve used your Live Message for this period.',
  doodle_limit_reached:'This mode’s sending allowance has been used.',
  doodle_too_long:'This replay is longer than your current allowance.',
  partner_update_required:'Ask your partner to update and open Doodle Room.',
  doodle_live_reserved:'A Live session is using this allowance.',
  doodle_live_ended:'This Live session ended before it could be sent.',
};
const doodlePhotoOptions:ImagePickerOptions={mediaTypes:['images'],allowsEditing:false,quality:.9,exif:false};

function emptyDraft():DoodleDraft {
  return {id:'',strokes:[],redo:[],aspect:0,template:DEFAULT_DOODLE_TEMPLATE,photoId:null,
    mode:'doodle',startedAt:0,replayDuration:DOODLE_LIVE_MS,ended:false};
}

function draftPhoto(id:string,bytes:string):Photo {
  return {id,uri:`data:image/jpeg;base64,${bytes}`,bytes:Promise.resolve(bytes)};
}

async function photoBytes(asset:{uri:string;width:number;height:number},aspect:number){
  // Bake the width-fit into new photos so older readers can keep using contain.
  const height=Math.min(asset.height,Math.max(1,Math.floor(asset.width/aspect)));
  const crop=height<asset.height?[{crop:{originX:0,originY:Math.floor((asset.height-height)/2),width:asset.width,height}}]:[];
  const targetHeight=Math.min(720,height);
  // Round outward horizontally so JPEG pixel quantization cannot reintroduce side gutters.
  const resize=asset.width>=height
    ?{width:Math.min(720,asset.width)}
    :{width:Math.ceil(asset.width*targetHeight/height),height:targetHeight};
  for(const quality of [.8,.64]){
    const result=await manipulateAsync(asset.uri,[...crop,{resize}],{format:SaveFormat.JPEG,compress:quality,base64:true});
    if(result.base64&&result.base64.length<=400_000)return result.base64;
  }
  throw Error('invalid_photo');
}

function RecordingDeadline({startedAt,duration,confirmElapsedMs,onExpired}:{
  startedAt:number;duration:number;confirmElapsedMs?:number;onExpired:(start:number)=>void;
}){
  useEffect(()=>{
    if(confirmElapsedMs!==undefined)return;
    const end=startedAt+duration;
    const expire=()=>{if(Date.now()>=end)onExpired(startedAt);};
    const timer=setTimeout(expire,Math.max(0,end-Date.now()));
    const app=AppState.addEventListener('change',state=>{if(state==='active')expire();});
    return()=>{clearTimeout(timer);app.remove();};
  },[duration,onExpired,startedAt,confirmElapsedMs]);
  return null;
}

const savingBoards=new Map<string,Promise<void>>();
function archiveFinishedBoard(board:FinishedBoard,settlement?:Promise<unknown>){
  const previous=savingBoards.get(board.id);
  if(previous)return previous;
  const task=(async()=>{
    await settlement;
    const latest=readFinishedBoard(board.owner,board.pair);
    if(!latest||latest.id!==board.id||!latest.save)return;
    const {local,peer,aspect,owner,partner,id,savedAt}=latest;
    const [bottom,top]=owner>partner?[peer,local]:[local,peer];
    if(bottom.length||top.length){
      let bytes=latest.template?await prepareDoodleBackground(latest.template,aspect):latest.photo;
      if(bottom.length&&top.length)bytes=await exportDoodleJpeg(bottom,aspect/1000,DOODLE_BACKGROUND,
        bytes?`data:image/jpeg;base64,${bytes}`:null,{maxEdge:720,maxBytes:400_000});
      if(readFinishedBoard(owner,latest.pair)?.id!==id)return;
      savePrivateDoodle({owner,id,savedAt,photo:bytes,drawing:makeDoodleDrawingV3('drawing',aspect,DOODLE_BACKGROUND,top.length?top:bottom)});
    }
    clearDoodleDraft(owner,latest.draftId);
    clearFinishedBoard(latest);
  })().finally(()=>savingBoards.delete(board.id));
  savingBoards.set(board.id,task);
  return task;
}

export function DoodleRoomScreen(){
  const owner=useSyncExternalStore(subscribeSessionIdentity,sessionUserId,sessionUserId);
  const scope=useDoodleScope();
  return <Room key={owner??'guest'} owner={owner} scope={scope}/>;
}

function Room({scope,owner}:{scope:DoodleScope|null;owner:string|null|undefined}){
  const safe=useSafeAreaInsets();
  const {width:viewportWidth,height:viewportHeight}=useAppViewport();
  const active=useDoodleActive();
  const history=useDoodleHistory(scope,active);
  const partnerName=useBurrowSelector(state=>state.data?.partner?.display_name?.trim()||'your partner');
  const cachedPlus=useBurrowSelector(state=>!!state.data?.hasPlus);
  const quotedPlus=history?.v3?.plus??history?.quote.plus;
  const plus=quotedPlus??cachedPlus;
  // A still-warm Free quote predates the upgrade. Reprice through the usual
  // authenticated endpoint without modifying a submitted drawing or charge.
  useEffect(()=>{
    if(!scope||!cachedPlus||quotedPlus!==false)return;
    void fetchDoodleHistory(scope,'upgrade').catch(()=>{});
  },[scope,cachedPlus,quotedPlus]);
  const [area,setArea]=useState({width:0,height:0});
  const [showClock,setShowClock]=useState(false);
  const [realTimeClockOverride,setRealTimeClockOverride]=useState<boolean|null>(null);
  const [stage,setStage]=useState<'draw'|'play'>('draw');
  const [openSheet,setSheet]=useState<Sheet>(null);
  const [backgroundPickerMounted,setBackgroundPickerMounted]=useState(false);
  const [draft,setDraft]=useState(()=>readDoodleDraft(owner)??emptyDraft());
  const currentDraft=useRef(draft);
  const [pending,setPending]=useState(()=>pendingDoodle(scope));
  const [archivedLimit,setArchivedLimit]=useState<DoodleIntent|null>(null);
  const together=useDoodleTogether(scope,active&&stage==='draw',!history||history.v3?.replayMillis!==undefined);
  const realtimeMode=together.selected;
  const [finished,setFinished]=useState<FinishedBoard|null>(()=>scope?readFinishedBoard(scope.owner,scope.pair):null);
  const finishedBoard=finished?.owner===owner&&finished?.pair===scope?.pair?finished:null;
  const finalizing=useRef<Promise<unknown>|undefined>(undefined);
  const normalSheet=openSheet??(!realtimeMode&&!pending&&draft.confirmElapsedMs!==undefined?'confirm':null);
  const shared=together.session?.phase==='drawing'||together.session?.phase==='finishing'||together.session?.phase==='finished';
  const clockVisible=realtimeMode ? realTimeClockOverride??(showClock||shared&&!!together.peerSetup?.clock) : showClock;
  const toggleClock=()=>{
    if(realtimeMode)setRealTimeClockOverride(!clockVisible);
    else setShowClock(value=>!value);
  };
  const [togetherStrokes,setTogetherStrokes]=useState<DoodleStroke[]>([]);
  const [togetherRedo,setTogetherRedo]=useState<DoodleStroke[]>([]);
  const realTimeSavedId=useRef('');
  const realTimeDraftId=useRef('');
  const mode=realtimeMode?'doodle':draft.mode;
  const solo=!!together.parked;
  const inkLocked=shared&&!solo&&together.exhausted;
  const strokes=inkLocked?together.finalStrokes():realtimeMode?togetherStrokes:draft.strokes;
  const redo=realtimeMode?togetherRedo:draft.redo;
  const retainedLayer=draft.partnerLayer?.pair===scope?.pair&&draft.partnerLayer?.partner===scope?.partner?draft.partnerLayer?.strokes:undefined;
  const peerOpening=useMemo(()=>{
    const setup=together.peerSetup?.strokes??[];
    const seeds=new Set(setup.map(stroke=>stroke.seed));
    return [...(together.peerBase??[]).filter(stroke=>!seeds.has(stroke.seed)),...setup];
  },[together.peerBase,together.peerSetup]);
  const visiblePeer=realtimeMode?peerOpening:retainedLayer;
  const replayDuration=draft.replayDuration;
  const startedAt=draft.startedAt;
  const ended=realtimeMode?!solo&&shared&&together.session?.phase!=='drawing':
    draft.ended||(mode!=='doodle'&&pending?.editorDraftId===draft.id);
  const [selectedMode,setSelectedMode]=useState<DoodleModeV3>('drawing');
  const [revision,setRevision]=useState(0);
  const [draftRun,setDraftRun]=useState(0);
  const template=draft.template??undefined;
  const [photo,setPhoto]=useState<Photo|null>(()=>{
    const bytes=readDoodleDraftPhoto(owner,draft.photoId);
    return draft.photoId&&bytes?draftPhoto(draft.photoId,bytes):null;
  });
  const [pen,setPen]=useState(()=>readDoodlePen(owner));
  const penRef=useRef(pen);
  const {color,width,tool}=pen;
  const brush=plus || doodleBaseBrush(pen.brush)===0 ? pen.brush : 0;
  function selectPen(change: Partial<DoodlePen>) {
    const next={...penRef.current,...change};
    penRef.current=next;
    setPen(next);
    try { writeDoodlePen(owner,next); } catch { setNotice('Couldn’t keep these brush settings on this device.'); }
  }
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState<'save'|'send'|null>(null);
  const [incoming,setIncoming]=useState<string|null>(null);
  const [review,setReview]=useState<{work:LocalDoodle|null;id:string;pair:string;failed?:boolean}|null>(null);
  const currentDraftRun=useRef(0);
  const generation=useRef(0);
  const mounted=useRef(true);
  const activeOperation=useRef(false);
  const imagePicker=useRef(false);
  const prompted=useRef(new Set<string>());
  const composeAspect=useRef(draft.aspect);
  const preparedTemplate=useRef<{id:DoodleBackground;aspect:number;bytes:Promise<string>}|null>(null);
  const backAction=useRef<()=>void>(()=>{});
  const exactScope=useRef(scope);
  exactScope.current=scope;
  const quote=history?.quote;
  const quoteV3=history?.v3;
  useDoodleBackup(owner,active&&!!quoteV3,!!quoteV3?.plus);
  const me=useBurrowSelector(state=>state.data?.profile??null);
  const peer=useBurrowSelector(state=>state.data?.partner??null);
  const timed=mode!=='doodle';
  const {exit:exitRealTime,finish:finishRealTime}=together;
  const duration=mode==='replay'?replayDuration:DOODLE_LIVE_MS;
  const modeAllowance=mode==='doodle'?quoteV3?.drawingRemaining:quoteV3?.replayRemaining;
  const unavailable=quoteV3?modeAllowance===0:quote?.liveAvailable===false;
  const archivedBreak=!!archivedLimit && archivedLimit.pair===scope?.pair && archivedLimit.partner===scope?.partner;
  const resetAt=quoteV3?.replayResetsAt;
  const currentLimit=unavailable&&(!resetAt||Date.parse(resetAt)>Date.now());
  const quotaBreak=archivedBreak||inkLocked||(!pending&&timed&&currentLimit);
  const sheet=quotaBreak||finishedBoard?null:normalSheet;
  const canClear=(!busy&&!ended&&!inkLocked)&&(strokes.length>0||redo.length>0);
  const modeChangeBlocked=!!busy||!!pending||realtimeMode;
  const canStartLegacyReplay=!!history&&!quoteV3&&quote?.liveAvailable===true;
  // Recording starts on this device while the paired account's quote is refreshed.
  const provisionalReplay=!quoteV3&&quote?.liveAvailable!==false;


  useEffect(()=>{
    mounted.current=true;
    return()=>{mounted.current=false;generation.current++;};
  },[]);
  useEffect(()=>{
    if(notice!==savedNotice&&notice!==sendingNotice)return;
    const timer=setTimeout(()=>setNotice(current=>current===notice?'':current),1_500);
    return()=>clearTimeout(timer);
  },[notice]);
  useEffect(()=>{
    exitRealTime();
    setPending(pendingDoodle(scope));
    setArchivedLimit(null);
    prompted.current.clear();
    setIncoming(null);
    setSheet(value=>value==='received'?null:value);
    setReview(null);
    setStage(value=>value==='play'?'draw':value);
  },[exitRealTime,scope?.owner,scope?.partner,scope?.pair]); // The editor draft belongs to the author.
  useEffect(()=>{
    if(!active||stage!=='draw'||finishedBoard||quotaBreak||sheet||imagePicker.current||realtimeMode||busy||!scope)return;
    const item=history?.items.find(row=>row.direction==='received'&&row.unread
      &&history.ready.includes(row.id)&&!prompted.current.has(row.id));
    if(!item||!cachedDoodle(scope,item.id))return;
    prompted.current.add(item.id);
    setIncoming(item.id);
    setSheet('received');
  },[active,history,scope,sheet,stage,realtimeMode,busy,quotaBreak]);
  const incomingWork=useMemo(()=>incoming&&scope?cachedDoodle(scope,incoming):null,[scope,incoming]);
  const incomingLive=!!incomingWork&&(incomingWork.drawing.version===1||['replay','live'].includes(incomingWork.drawing.mode));
  useEffect(()=>{
    if(!incoming||history?.items.some(item=>item.id===incoming))return;
    setIncoming(null);
    setSheet(value=>value==='received'?null:value);
  },[history,incoming]);
  useEffect(()=>{
    if(review&&scope&&review.pair===scope.pair&&history
      &&!history.items.some(item=>item.id===review.id)&&!cachedDoodle(scope,review.id)){
      setReview(null);setStage('draw');setNotice('This doodle is no longer in your history.');
    }
  },[history,review,scope]);

  const changeDraft=useCallback((changes:Partial<Omit<DoodleDraft,'id'>>, keepId=false)=>{
    const current=currentDraft.current;
    const updated={...current,aspect:composeAspect.current,...changes,id:keepId&&current.id?current.id:randomUUID()};
    try{
      if(owner)writeDoodleDraft(owner,updated);
    }catch{
      setNotice('Couldn’t keep this draft on this device.');
    }
    currentDraft.current=updated;
    setDraft(updated);
  },[owner]);
  useEffect(()=>{
    if(!solo||!scope)return;
    changeDraft({mode:'doodle',strokes:[...(together.localBase??[]),...togetherStrokes],redo:togetherRedo,
      partnerLayer:{pair:scope.pair,partner:scope.partner,strokes:peerOpening},
      staticPrefix:0,startedAt:0,confirmElapsedMs:undefined,ended:false},true);
    realTimeDraftId.current=currentDraft.current.id;
  },[solo,scope?.pair,scope?.partner,changeDraft,togetherStrokes,togetherRedo,peerOpening,together.localBase]);
  useEffect(()=>{
    if(!quoteV3||currentDraft.current.mode!=='replay'||!currentDraft.current.provisionalReplay)return;
    const limit=quoteV3.replayMillis??(quoteV3.plus?(quoteV3.partnerReady?DOODLE_REPLAY_PLUS_MS:DOODLE_LIVE_MS):DOODLE_REPLAY_FREE_MS);
    changeDraft({replayDuration:limit,provisionalReplay:false},true);
  },[changeDraft,quoteV3]);
  const onStroke=useCallback((stroke:DoodleStroke)=>{
    if(!mounted.current||draftRun!==currentDraftRun.current)return;
    if(realtimeMode){
      setTogetherStrokes(current=>[...current,stroke]);
      together.completeOpening(stroke);
      setTogetherRedo([]);
      return;
    }
    const draft=currentDraft.current;
    changeDraft({strokes:[...draft.strokes,stroke],redo:[],
      staticPrefix:Math.min(draft.staticPrefix??0,draft.strokes.length)});
  },[changeDraft,draftRun,realtimeMode,together.completeOpening]);
  const firstStroke=useCallback((stamp:number)=>{
    if(!mounted.current||draftRun!==currentDraftRun.current)return;
    changeDraft({startedAt:stamp},true);
  },[changeDraft,draftRun]);
  const expire=useCallback((start:number)=>{
    const current=currentDraft.current;
    if(!current.ended&&current.confirmElapsedMs===undefined&&current.startedAt===start){
      changeDraft({ended:true},true);
      setSheet('confirm');
    }
  },[changeDraft]);
  const restartCanvas=useCallback(()=>{
    // Invalidate callbacks already queued by the old native gesture.
    setDraftRun(++currentDraftRun.current);
  },[]);
  function clearCanvas(){
    if(!canClear)return;
    if(realtimeMode){
      setTogetherStrokes([]);together.replace([]);
      setTogetherRedo([]);
    }else changeDraft({strokes:[],redo:[],staticPrefix:0,partnerLayer:undefined});
    restartCanvas();
    setSheet(null);
  }
  const resetEditor=useCallback(()=>{
    currentDraft.current=emptyDraft();
    setDraft(currentDraft.current);
    setPhoto(null);restartCanvas();
    preparedTemplate.current=null;
  },[restartCanvas]);
  useEffect(()=>subscribeDoodleDraft(event=>{
    if(event.owner!==owner)return;
    if(event.type==='clear'&&event.id===currentDraft.current.id){
      resetEditor();
      setSheet(value=>value==='confirm'?null:value);
    }
    if(event.type==='photo'&&event.photo.id===currentDraft.current.photoId){
      const {id,bytes}=event.photo;
      setPhoto(value=>value?.id===id?value:draftPhoto(id,bytes));
    }
  }),[owner,resetEditor]);
  useEffect(()=>subscribeDoodleSettlement((settled,id,exhaustedReplay)=>{
    if(scope?.owner===settled.owner&&scope.pair===settled.pair&&scope.partner===settled.partner){
      setPending(current=>current?.id===id?null:current);
      if(exhaustedReplay&&!currentDraft.current.strokes.length)setArchivedLimit(exhaustedReplay);
    }
  }),[scope]);
  const closeReview=useCallback(()=>{setReview(null);setStage('draw');},[]);
  const onSeen=useCallback(()=>{
    if(scope&&review?.pair===scope.pair)markDoodlePlayed(scope,review.id);
  },[review,scope]);
  function dismissSheet(){
    if(busy)return;
    const current=currentDraft.current;
    if(sheet==='confirm'&&current.confirmElapsedMs!==undefined){
      const elapsed=current.confirmElapsedMs;
      changeDraft({confirmElapsedMs:undefined,startedAt:Date.now()-elapsed,ended:elapsed>=duration},true);
      // The gesture recorder reads its timeline origin when the canvas mounts.
      restartCanvas();
    }
    setSheet(null);
  }
  const leaving=useRef(false);
  function leaveSavedBoard(){
    if(leaving.current)return;
    leaving.current=true;
    router.back();
  }
  const back=()=>{
    if(quotaBreak||finishedBoard)return;
    if(sheet){dismissSheet();return;}
    if(stage==='play'){closeReview();return;}
    if(realtimeMode){
      if(solo){leaveSavedBoard();return;}
      if(shared)openFinishedBoard();
      else exitRealTime();
      return;
    }
    router.back();
  };
  backAction.current=back;
  useEffect(()=>{
    if(!active||(stage==='draw'&&!sheet&&!realtimeMode&&!quotaBreak))return;
    const handler=BackHandler.addEventListener('hardwareBackPress',()=>{backAction.current();return true;});
    return()=>handler.remove();
  },[active,sheet,stage,realtimeMode,quotaBreak]);
  function updateGeometry(value:{width:number;height:number}){
    if(value.width<=0||value.height<=0)return;
    if(!composeAspect.current)composeAspect.current=Math.max(250,Math.min(3000,Math.round(value.width*1000/value.height)));
    setArea(current=>current.width===value.width&&current.height===value.height?current:{width:value.width,height:value.height});
  }
  function applyHistory(next:DoodleStroke[],nextRedo:DoodleStroke[]){
    if(realtimeMode){
      setTogetherStrokes(next);together.replace(next);
      setTogetherRedo(nextRedo);
    }else changeDraft({strokes:next,redo:nextRedo});
    setRevision(value=>value+1);
  }
  function undo(){
    const last=strokes.at(-1);
    if(last)applyHistory(strokes.slice(0,-1),[...redo,last]);
  }
  function restore(){
    const next=redo.at(-1);
    if(next)applyHistory([...strokes,next],redo.slice(0,-1));
  }
  function templateBytes(id:DoodleBackground,aspect:number){
    const cached=preparedTemplate.current;
    if(cached?.id===id&&cached.aspect===aspect)return cached.bytes;
    const prepared={id,aspect,bytes:prepareDoodleBackground(id,aspect)};
    preparedTemplate.current=prepared;
    void prepared.bytes.catch(()=>{if(preparedTemplate.current===prepared)preparedTemplate.current=null;});
    return prepared.bytes;
  }
  function selectBackground(id?:DoodleBackground){
    setPhoto(null);setSheet(null);setNotice('');
    changeDraft({template:id??null,photoId:null});
    if(id&&composeAspect.current)void templateBytes(id,composeAspect.current);
    else preparedTemplate.current=null;
  }
  async function pickPhoto(source:'camera'|'library'){
    if(imagePicker.current)return;
    imagePicker.current=true;setSheet(null);setNotice('');
    const own=generation.current;
    try{
      if(source==='camera'&&!(await requestCameraPermissionsAsync()).granted)throw Error('camera_permission_denied');
      const result=await (source==='camera'?launchCameraAsync(doodlePhotoOptions):launchImageLibraryAsync(doodlePhotoOptions));
      const asset=result.canceled?null:result.assets[0];
      if(!asset||own!==generation.current)return;
      const id=randomUUID();
      const aspect=board.width/board.height;
      const bytes=photoBytes(asset,Math.max(aspect,composeAspect.current/1000));
      preparedTemplate.current=null;
      changeDraft({template:null,photoId:id});
      setPhoto({id,uri:asset.uri,bytes,coverPreview:asset.width/asset.height<aspect});
      void bytes.then(value=>{if(owner&&value)writeDoodleDraftPhoto(owner,id,value);}).catch(()=>{
        if(own===generation.current&&currentDraft.current.photoId===id)setNotice(errorCopy.invalid_photo);
      });
    }catch(error){
      if(own===generation.current)setNotice(error instanceof Error&&error.message==='camera_permission_denied'
        ?'Allow camera access in Settings to take a photo.':errorCopy.invalid_photo);
    }finally{imagePicker.current=false;}
  }
  function startLiveMessage(nextMode:'replay'|'legacy-live',replayDuration:number,provisionalReplay=false){
    if(timed){setSheet(null);return;}
    setSheet(null);setNotice('');
    const {strokes,redo}=currentDraft.current;
    const base=makeDoodleDrawing('doodle',composeAspect.current,DOODLE_BACKGROUND,[...strokes,...redo]).strokes;
    changeDraft({mode:nextMode,strokes:base.slice(0,strokes.length),redo:base.slice(strokes.length),
      staticPrefix:base.length,replayDuration,provisionalReplay,startedAt:0,ended:false});
    restartCanvas();
  }
  const {invitation,invitePair}=useLocalSearchParams<{invitation?:string;invitePair?:string}>();
  const joinedInvite=useRef('');
  function enterBoard(invitedId?:string){
    setSheet(null);setReview(null);setStage('draw');setNotice('');
    const base=makeDoodleDrawing('doodle',composeAspect.current,DOODLE_BACKGROUND,currentDraft.current.strokes).strokes;
    setTogetherStrokes(base);setTogetherRedo([]);setRealTimeClockOverride(null);
    realTimeSavedId.current=randomUUID();
    realTimeDraftId.current=base.length?currentDraft.current.id:'';
    together.enter(base,showClock,invitedId);
  }
  useEffect(()=>{
    if(!invitation||!active||!scope||invitePair!==scope.pair||!area.width||!composeAspect.current||joinedInvite.current===invitation)return;
    joinedInvite.current=invitation;
    enterBoard(invitation);
    router.setParams({invitation:undefined,invitePair:undefined});
  },[invitation,invitePair,scope,active,area.width]);
  function startMode(){
    if(modeChangeBlocked)return;
    if(selectedMode==='replay'&&quoteV3?.replayMillis===0&&!quoteV3.plus){
      setSheet(null);
      router.push('/(main)/(modals)/subscription-paywall' as Href);
      return;
    }
    if(!quoteV3&&selectedMode==='replay'){
      if(canStartLegacyReplay)startLiveMessage('legacy-live',DOODLE_LIVE_MS);
      else if(provisionalReplay)startLiveMessage('replay',plus?DOODLE_REPLAY_PLUS_MS:DOODLE_REPLAY_FREE_MS,true);
      return;
    }
    if(selectedMode==='live'){
      if(!scope)return;
      if(!plus){
        setSheet(null);
        router.push('/(main)/(modals)/subscription-paywall' as Href);
      }else if((!history||quoteV3?.canDrawLive&&quoteV3.canDrawTogether&&(quoteV3.togetherAvailable??(quoteV3.replayRemaining>0)))&&composeAspect.current){
        enterBoard();
      }
      return;
    }
    if((selectedMode==='drawing'?quoteV3?.drawingRemaining:quoteV3?.replayRemaining)===0)return;
    const replayDuration=quoteV3?.replayMillis??(quoteV3?.plus?(quoteV3.partnerReady?DOODLE_REPLAY_PLUS_MS:DOODLE_LIVE_MS):DOODLE_REPLAY_FREE_MS);
    if(selectedMode==='replay'){startLiveMessage('replay',replayDuration);return;}
    setSheet(null);setNotice('');
    changeDraft({mode:'doodle',staticPrefix:0,replayDuration,startedAt:0,ended:false});
    restartCanvas();
  }
  function modePickerFooter(){
    if(modeChangeBlocked)return <>
      <Text style={styles.confirmCopy}>{pending?'Finish sending to switch modes.'
        :'Send, save, or clear this drawing to switch modes.'}</Text>
      <DoodleButton label="Keep drawing" onPress={()=>setSheet(null)}/>
    </>;
    if(quoteV3)return undefined;
    if(selectedMode==='drawing')return <DoodleButton label="Start" onPress={startMode}/>;
    if(selectedMode==='replay'&&(canStartLegacyReplay||provisionalReplay))return <DoodleButton label={timed?'Keep drawing':'Start'}
      onPress={timed?()=>setSheet(null):startMode}/>;
    if(selectedMode==='replay')return <DoodleButton label={plus?'Available again tomorrow':'Available again next month'} disabled onPress={startMode}/>;
    if(!scope)return <DoodleButton label="Pair to use Real Time" disabled onPress={startMode}/>;
    return <DoodleButton label={!plus?'Join Plus':history?'Real Time unavailable':'Start Real Time'} disabled={plus&&!!history} onPress={startMode}/>;
  }
  function openFinishedBoard(){
    if(!scope||!together.session||finalizing.current||finishedBoard)return;
    const {owner,pair,partner}=scope;
    const board:FinishedBoard={id:realTimeSavedId.current,owner,pair,partner,aspect:composeAspect.current,
      local:together.captureStrokes(),peer:together.session.peerFinal??[...peerOpening,...together.peerInk.strokes],
      savedAt:new Date().toISOString(),save:false,draftId:realTimeDraftId.current,
      template:template??null,photo:readDoodleDraftPhoto(owner,currentDraft.current.photoId)};
    try{writeFinishedBoard(board);}catch{setNotice('Couldn’t keep the drawing. Try Finish again.');return;}
    setFinished(board);setSheet(null);
    finalizing.current=Promise.all([solo?Promise.resolve(null):finishRealTime(),photo?.bytes]).then(([peer,bytes])=>{
      const latest=readFinishedBoard(owner,pair);
      if(latest?.id===board.id&&(peer||bytes))writeFinishedBoard({...latest,peer:peer??latest.peer,photo:bytes??latest.photo});
    }).catch(()=>{/* The local snapshot remains available. */});
  }
  useEffect(()=>{
    if(!solo&&!inkLocked&&!together.session?.peerExited&&(together.session?.phase==='finishing'||together.session?.phase==='finished'))openFinishedBoard();
  },[inkLocked,solo,together.session?.phase]);
  useEffect(()=>{setFinished(scope?readFinishedBoard(scope.owner,scope.pair):null);},[scope?.owner,scope?.pair]);
  useEffect(()=>{
    if(finishedBoard?.save)void archiveFinishedBoard(finishedBoard,finalizing.current).then(()=>{
      if(mounted.current)setFinished(null);
    },()=>{if(mounted.current)setNotice('Couldn’t save this drawing. Try Save again.');});
  },[finishedBoard?.id,finishedBoard?.save]);
  function chooseFinished(save:boolean){
    if(!finishedBoard||leaving.current)return;
    try{
      const board=readFinishedBoard(finishedBoard.owner,finishedBoard.pair)??finishedBoard;
      if(save){
        const chosen={...board,save:true};
        writeFinishedBoard(chosen);
        void archiveFinishedBoard(chosen,finalizing.current).catch(()=>{
          // A durable Save choice retries on the next visit.
        });
      }else if(!board.save)clearFinishedBoard(board);
      exitRealTime();leaveSavedBoard();
    }catch{setNotice('Couldn’t keep your choice. Try again.');}
  }
  async function saveRealTime(leaveRoom=false){
    const session=together.session;
    if(!owner||!session||(session.phase!=='finished'&&!(leaveRoom&&inkLocked))||activeOperation.current)return;
    const own=generation.current;
    const archiveId=realTimeSavedId.current;
    const aspect=composeAspect.current;
    const localStrokes=together.finalStrokes();
    const peerStrokes=session.peerFinal??[...peerOpening,...together.peerInk.strokes];
    if(!localStrokes.length&&!peerStrokes.length){exitRealTime();if(leaveRoom)leaveSavedBoard();return;}
    const localOnTop=!!scope&&scope.owner>scope.partner;
    const [bottom,top]=localOnTop?[peerStrokes,localStrokes]:[localStrokes,peerStrokes];
    activeOperation.current=true;setBusy('save');setNotice('');
    try{
      let bytes=template!==undefined?await templateBytes(template,aspect):photo?await photo.bytes:null;
      if(bottom.length&&top.length){
        bytes=await exportDoodleJpeg(bottom,aspect/1000,DOODLE_BACKGROUND,
          bytes?`data:image/jpeg;base64,${bytes}`:null,{maxEdge:720,maxBytes:400_000});
      }
      if(own!==generation.current||archiveId!==realTimeSavedId.current||exactScope.current?.pair!==scope?.pair)return;
      const drawing=makeDoodleDrawingV3('drawing',aspect,DOODLE_BACKGROUND,top.length?top:bottom);
      savePrivateDoodle({owner,id:archiveId,savedAt:new Date().toISOString(),drawing,photo:bytes});
      if(realTimeDraftId.current&&realTimeDraftId.current===currentDraft.current.id){
        changeDraft({strokes:[],redo:[],staticPrefix:0,mode:'doodle',startedAt:0,confirmElapsedMs:undefined,ended:false});
        restartCanvas();
      }
      exitRealTime();
      setNotice(savedNotice);
      if(leaveRoom)leaveSavedBoard();
    }catch{if(own===generation.current)setNotice('Couldn’t save the finished drawing. Try again.');}
    finally{
      activeOperation.current=false;
      if(own===generation.current)setBusy(null);
    }
  }
  function confirm(){
    if((!strokes.length&&!retainedLayer?.length)||busy)return;
    const current=currentDraft.current;
    if(timed&&current.startedAt&&!current.ended&&current.confirmElapsedMs===undefined){
      const elapsed=Math.max(0,Date.now()-current.startedAt);
      changeDraft(elapsed>=duration?{ended:true}:{confirmElapsedMs:elapsed},true);
    }
    setNotice('');setSheet('confirm');
    if(template&&composeAspect.current)void templateBytes(template,composeAspect.current);
    if(scope)void fetchDoodleHistory(scope).catch(()=>{});
  }
  async function settle(intent:DoodleIntent,own:number){
    const delivery=sendDoodle(intent);
    const persisted=pendingDoodle(intent);
    setPending(persisted);
    if(persisted){setSheet(null);setNotice(sendingNotice);setBusy(null);}
    try{
      await delivery;
      if(own!==generation.current||exactScope.current?.pair!==intent.pair)return;
      setPending(null);
    }catch(error){
      if(own!==generation.current||exactScope.current?.pair!==intent.pair)return;
      const code=doodleError(error);
      setPending(pendingDoodle(intent));
      if(code==='insufficient_balance')showInsufficientCoins();
      setNotice(persisted?'':errorCopy[code]??'Couldn’t save the send request. Try again.');
      if(code==='price_changed'||code==='plus_required'||code==='live_limit_reached'||code==='doodle_limit_reached'||code==='partner_update_required')
        void fetchDoodleHistory(intent,true).catch(()=>{});
    }
  }
  async function submit(action:'send'|'save',leaveRoom=false){
    if(activeOperation.current)return;
    if(action==='send'&&(requirePartner()||!scope))return;
    if(!owner||(!strokes.length&&!retainedLayer?.length)||!composeAspect.current)return;
    const existing=action==='send'?pendingDoodle(scope):null;
    if(existing)return;
    const price=!history?0:quoteV3?(modeAllowance?0:undefined):timed&&history?.quote.liveAvailable===true?0:
      mode==='doodle'?history?.quote.price:undefined;
    if(action==='send'&&price===undefined)return;
    const own=generation.current;
    const editorDraftId=currentDraft.current.id;
    const staticPrefix=action==='save'||quoteV3?.canReplayStaticPrefix ? currentDraft.current.staticPrefix??0 : 0;
    const other=retainedLayer??[];
    const [bottom,top]=scope&&scope.owner>scope.partner?[other,strokes]:[strokes,other];
    const flatten=!timed&&other.length>0;
    const content=flatten?(top.length?top:bottom):strokes;
    const draft=(action==='save'||quoteV3?.partnerReady)
      ?makeDoodleDrawingV3(timed?'replay':'drawing',composeAspect.current,DOODLE_BACKGROUND,content,staticPrefix)
      :makeDoodleDrawing(timed?'live':'doodle',composeAspect.current,DOODLE_BACKGROUND,content,staticPrefix);
    activeOperation.current=true;setBusy(action);setNotice('');
    try{
      let bytes=template!==undefined?await templateBytes(template,draft.aspect):photo?await photo.bytes:null;
      if(flatten&&top.length&&bottom.length){
        bytes=await exportDoodleJpeg(bottom,draft.aspect/1000,DOODLE_BACKGROUND,bytes?`data:image/jpeg;base64,${bytes}`:null,
          {maxEdge:720,maxBytes:400_000});
      }
      if(own!==generation.current)return;
      if(action==='save'){
        savePrivateDoodle({owner,id:leaveRoom?editorDraftId:randomUUID(),savedAt:new Date().toISOString(),drawing:draft,photo:bytes});
        setSheet(null);setNotice(savedNotice);
        try{clearDoodleDraft(owner,editorDraftId);}catch{setNotice('Saved, but couldn’t clear the draft.');}
        if(leaveRoom)leaveSavedBoard();
      }else if(scope&&exactScope.current?.pair===scope.pair){
        await settle({...scope,id:randomUUID(),drawing:draft,photo:bytes,price:price!,editorDraftId},own);
      }
    }catch(error){
      if(own===generation.current)setNotice(action==='save'?'Couldn’t save this doodle. Try again.':errorCopy.invalid_photo);
    }finally{
      activeOperation.current=false;
      if(own===generation.current)setBusy(null);
    }
  }
  function check(){
    if(!scope||!incoming)return;
    const id=incoming, pair=scope.pair;
    const work=cachedDoodle(scope,id);
    setSheet(null);
    setReview({work,id,pair});setStage('play');
    if(!work){
      const finish=(loaded:LocalDoodle|null)=>setReview(current=>current?.id===id&&current.pair===pair
        ?{id,pair,work:loaded,failed:!loaded}:current);
      void loadDoodle(scope,id).then(finish,()=>finish(null));
    }
  }
  function retryReviewPhoto(){
    if(!scope||!review||review.pair!==scope.pair)return;
    const {id,pair}=review;
    setReview({id,pair,work:null});
    const own=generation.current;
    const finish=(work:LocalDoodle|null)=>{
      if(own!==generation.current)return;
      setReview(current=>current?.id===id&&current.pair===pair?{id,pair,work,failed:!work}:current);
    };
    void reloadDoodle(scope,id).then(finish,()=>finish(null));
  }
  // The full-bleed editor already knows its viewport on the first commit.
  // Keep onLayout authoritative for the saved drawing aspect and resized cards.
  const boardWidth=area.width||viewportWidth, boardHeight=area.height||viewportHeight;
  const board=composeAspect.current
    ? fitDoodle(boardWidth,boardHeight,composeAspect.current/1000)
    : {width:boardWidth,height:boardHeight};
  const templateWidth=Math.max(1,((area.width||viewportWidth)-DOODLE_SHEET_GUTTER*2-templateGap*(doodleBackgrounds.length-1))/doodleBackgrounds.length);
  const templateHeight=templateWidth/DOODLE_TEMPLATE_ASPECT;
  const sheetBottom=Math.max(12,safe.bottom+8);
  const atLimit=strokes.length>=DOODLE_MAX_STROKES||strokes.reduce((total,stroke)=>total+stroke.points.length,0)>=DOODLE_MAX_POINTS;
  const canvasReady=board.width>0&&board.height>0;
  const headerInset=Math.max(safe.left,safe.right)+12;

  const compactToolbar=(area.width||viewportWidth)-safe.left-safe.right<346;
  const toolbarInset=compactToolbar?6:12;
  const bothPresent=together.session?.phase==='drawing'&&together.session.ready&&together.connected;
  const localOnTop=!!scope&&scope.owner>scope.partner;
  const partnerInk=((realtimeMode&&(shared||solo))||(!realtimeMode&&!!retainedLayer))&&<View style={StyleSheet.absoluteFill} pointerEvents="none">
    <DoodleCanvas size={board.width} height={board.height} strokes={realtimeMode?together.peerInk.strokes:[]}
      staticStrokes={visiblePeer} liveInk={realtimeMode?together.peerInk:undefined} active={active&&!ended}/>
  </View>;
  const presenceTop=clockVisible?safe.top+Math.min(220,area.width*.57):safe.top+65;
  const openHistory=()=>{setSheet(null);router.push('/(main)/doodle-history' as Href);};
  return <View style={styles.root}>
    {active&&<StatusBar style={template==='glow'?'light':'dark'}/>}
    {stage==='play'&&review?
      <DoodlePlayback work={review.work} active={active} auto onBack={closeReview} onSeen={onSeen}
        onRetry={review.failed?retryReviewPhoto:undefined} onPhotoRetry={retryReviewPhoto}/>:<>
        <View accessibilityElementsHidden={quotaBreak} importantForAccessibility={quotaBreak?'no-hide-descendants':'auto'} style={[styles.editor,template&&{backgroundColor:doodleBackgroundBase[template]}]}
          onLayout={({nativeEvent:{layout}})=>updateGeometry(layout)}>
          {canvasReady&&<DoodleBoard {...board} coverPreview={!archivedBreak&&photo?.coverPreview} background={DOODLE_BACKGROUND} photo={archivedBreak?(archivedLimit.photo?`data:image/jpeg;base64,${archivedLimit.photo}`:null):photo?.uri??null} template={archivedBreak?undefined:template}>
            {localOnTop&&partnerInk}
            <DoodleCanvas key={realtimeMode?`together:${draftRun}`:draftRun}
              size={board.width} height={board.height} strokes={archivedBreak?archivedLimit.drawing.strokes:strokes} revision={revision} staticStrokes={realtimeMode?together.localBase:undefined}
              active={active&&!finishedBoard&&!sheet&&!busy&&!ended&&!quotaBreak} live={timed||realtimeMode}
              recordingLimit={realtimeMode&&(!shared||together.session?.metered)?Number.MAX_SAFE_INTEGER:shared?DOODLE_REPLAY_PLUS_MS:duration}
              editor={{brush:doodleBaseBrush(brush),noEffect:brush==='none',motif:typeof brush==='string'&&brush!=='none'?brush:undefined,color,width,erase:tool==='erase',glow:tool==='highlight',onStroke,onFirstStroke:timed?firstStroke:undefined,
                liveStartedAt:timed?startedAt:0,onDelta:realtimeMode?together.publish:undefined}}/>
            {!localOnTop&&partnerInk}
          </DoodleBoard>}
          {clockVisible&&<DoodleClock active={active}/>}
          <View style={[styles.editorHeader,{top:safe.top+5,left:headerInset,right:headerInset}]} pointerEvents="box-none">
            <DoodleIcon name="chevron-left" label="Back" appearance="floating" onPress={back}/>
            {timed&&!!startedAt&&!ended&&!quotaBreak&&<RecordingDeadline startedAt={startedAt} duration={duration}
              confirmElapsedMs={draft.confirmElapsedMs} onExpired={expire}/>}
            {realtimeMode?<Pressable accessibilityRole="button"
              disabled={!!busy||(!solo&&together.session?.phase==='finishing')}
              onPress={()=>{if(solo||shared)openFinishedBoard();else together.exit();}}
              style={({pressed})=>[styles.confirm,pressed&&styles.pressed]}>
              <Text style={[styles.confirmText,busy&&styles.confirmDisabled]} numberOfLines={1} adjustsFontSizeToFit>
                {busy?'Saving…':solo?'Save':shared?'Finish':'Cancel'}
              </Text>
            </Pressable>:strokes.length>0||!!retainedLayer?.length
              ?<Pressable accessibilityRole="button" accessibilityLabel="Confirm" disabled={!!busy||!!pending}
                accessibilityState={{disabled:!!busy||!!pending}} onPress={confirm}
                style={({pressed})=>[styles.confirm,pressed&&styles.pressed]}>
                <Text style={[styles.confirmText,(busy||pending)&&styles.confirmDisabled]} numberOfLines={1} adjustsFontSizeToFit>Confirm</Text>
              </Pressable>
              :<DoodleIcon name="history" label="History" appearance="floating" onPress={openHistory}/>}
          </View>
          {realtimeMode&&!ended&&<View pointerEvents="none" style={[styles.presence,{top:presenceTop}]}>
            <RealTimeAvatar person={me} otherId={peer?.id} local present/>
            <RealTimeAvatar person={peer} otherId={me?.id} present={!solo&&(bothPresent||!!together.session?.peerPresent)}/>
          </View>}
          <View style={[styles.toolbar,{bottom:safe.bottom+9,left:safe.left+toolbarInset,right:safe.right+toolbarInset}]} pointerEvents="box-none">
            <View style={[styles.pill,compactToolbar&&styles.compactPill]}>
              <DoodleIcon name={tool==='erase'?'eraser':tool==='highlight'?'marker':'brush'} label="Brush" appearance="toolbar" disabled={ended} onPress={()=>setSheet('brush')}/>
              <DoodleIcon name="image-outline" label="Photos and backgrounds" appearance="toolbar" disabled={ended||(realtimeMode&&!solo)}
                onPress={()=>{setBackgroundPickerMounted(true);setSheet('background');}}/>
              <DoodleIcon name="message-video" label="Doodle mode" appearance="toolbar" selected={timed||realtimeMode} disabled={!!busy||realtimeMode}
                onPress={()=>{setSelectedMode(mode==='doodle'?'drawing':'replay');setSheet('live');}}/>
              <DoodleIcon name="clock-outline" label={clockVisible?'Hide clock':'Show clock'} appearance="toolbar" selected={clockVisible} onPress={toggleClock}/>
            </View>
            <View style={[styles.pill,compactToolbar&&styles.compactPill]}>
              <DoodleIcon name="trash-can-outline" label="Clear canvas" appearance="toolbar" disabled={!canClear} onPress={()=>setSheet('clear')}/>
              <DoodleIcon name="undo" label="Undo" appearance="toolbar" disabled={!strokes.length||ended||inkLocked} onPress={undo}/>
              <DoodleIcon name="redo" label="Redo" appearance="toolbar" disabled={!redo.length||ended||inkLocked} onPress={restore}/>
            </View>
          </View>
          {!!(notice||atLimit||(realtimeMode&&(together.problem||!solo&&together.session?.phase==='finished')))&&<View style={[styles.toast,{bottom:safe.bottom+62}]}>
            <Text accessibilityLiveRegion="polite" style={styles.toastText}>
              {notice||(realtimeMode&&(together.problem||!solo&&together.session?.phase==='finished')
                ?together.problem||'Your finished drawing is ready to save.'
                :'This doodle is full. Undo a stroke or send it.')}
            </Text>

          </View>}
        </View>
        {finishedBoard&&!quotaBreak&&<DoodleSheet title="Save this doodle?" center centerTitle bottom={16}>
          <DoodleButton label="Save" onPress={()=>chooseFinished(true)}/>
          <DoodleButton label="Leave" kind="plain" onPress={()=>chooseFinished(false)}/>
        </DoodleSheet>}
        {quotaBreak&&<View style={styles.breakMask} accessibilityViewIsModal>
          <View style={styles.breakCard}>
            <Text style={styles.breakTitle} accessibilityRole="header">TAKE A BREAK</Text>
            <Text style={styles.breakText}>You’ve drawn a lot today.</Text>
            {!!notice&&notice!==sendingNotice&&notice!==savedNotice&&<Text accessibilityLiveRegion="polite" style={styles.confirmCopy}>{notice}</Text>}
            <DoodleButton label={busy==='save'?'Saving…':'Save Doodle'} kind="dark" disabled={!!busy}
              onPress={()=>{
                if(leaving.current)return;
                if(archivedBreak)leaveSavedBoard();
                else if(realtimeMode)void saveRealTime(true);
                else if(strokes.length)void submit('save',true);
                else {
                  changeDraft({mode:'doodle',startedAt:0,confirmElapsedMs:undefined,ended:false});
                  leaveSavedBoard();
                }
              }}/>
          </View>
        </View>}
        {backgroundPickerMounted&&!quotaBreak&&<DoodleSheet title="Background & Photos" bottom={sheetBottom}
          visible={sheet==='background'} onClose={()=>setSheet(null)}>
          <View style={styles.templateRow}>
            {doodleBackgrounds.map(({id,label})=><Pressable key={id} accessibilityRole="button" accessibilityLabel={label}
              accessibilityState={{selected:template===id}} onPress={()=>selectBackground(id)}
              style={[styles.template,{width:templateWidth,height:templateHeight}]}>
              <DoodleBackgroundArt id={id} width={templateWidth} height={templateHeight} thumbnail/>
              {template===id&&<View pointerEvents="none" style={styles.templateSelected}>
                <MaterialCommunityIcons name="check-circle" size={20} color="#ffbf43" style={styles.templateCheck}/>
              </View>}
            </Pressable>)}
          </View>
          <DoodleButton label="Take a photo" kind="plain" onPress={()=>void pickPhoto('camera')}/>
          <DoodleButton label="Choose from photos" kind="plain" onPress={()=>void pickPhoto('library')}/>
          <DoodleButton label="Use plain background" kind="plain" disabled={!photo&&!template} onPress={()=>selectBackground()}/>
        </DoodleSheet>}
        {!!sheet&&sheet!=='background'&&<DoodleSheet bottom={sheet==='received'||sheet==='live'||sheet==='clear'?16:sheetBottom}
          centerTitle={sheet==='live'||sheet==='received'} center={sheet==='received'||sheet==='live'||sheet==='clear'}
          beforeScroll={sheet==='brush'?<DoodleBrushTools width={width} tool={tool} onTool={tool=>selectPen({tool})} onWidth={width=>selectPen({width})}/>:undefined}
          title={{brush:'Brush',live:'Doodle mode',clear:'Clear canvas?',confirm:`Send this doodle to ${partnerName}?`,
            received:`${partnerName} sent you a ${incomingLive?'live doodle':'doodle'}`}[sheet]} onClose={dismissSheet}>
          {sheet==='brush'&&<DoodleBrushes brush={brush} color={color} hasPlus={plus}
            onBrush={value=>{if(doodleBaseBrush(value)===0||plus){selectPen({brush:value});}else{
              setSheet(null);router.push('/(main)/(modals)/subscription-paywall' as Href);
            }}} onColor={color=>selectPen({color})}/>}
          {sheet==='live'&&<DoodleModePicker selected={selectedMode} onSelect={setSelectedMode} quote={quoteV3} hasPlus={quoteV3?.plus??plus}
            onStart={startMode} footer={modePickerFooter()}/>}
          {sheet==='clear'&&<>
            <Text style={styles.confirmCopy}>This will remove all strokes from your drawing. Your background will stay.</Text>
            <DoodleButton label="Clear canvas" onPress={clearCanvas}/>
            <DoodleButton label="Cancel" kind="plain" onPress={()=>setSheet(null)}/>
          </>}
          {sheet==='confirm'&&<>
            <View style={styles.sheetArt}><MaterialCommunityIcons name="heart-outline" size={34} color="#f07564"/></View>
            <Text style={styles.confirmCopy}>{timed?'They can replay the strokes you recorded.':'They’ll see your finished drawing.'}</Text>
            {(quoteV3||timed)&&unavailable&&<Text style={styles.confirmCopy}>{quoteV3?errorCopy.doodle_limit_reached:errorCopy.live_limit_reached}</Text>}
            {!!notice&&<Text accessibilityLiveRegion="polite" style={styles.confirmCopy}>{notice}</Text>}
            <DoodleButton label={!quoteV3&&mode==='doodle'&&quote?.price===100?'Yes, send · 100 coins':'Yes, send'}
              disabled={!!busy||((!!quoteV3||timed)&&unavailable)} onPress={()=>void submit('send')}/>
            <DoodleButton label={busy==='save'?'Saving…':'Save only'} kind="plain" disabled={!!busy||!owner}
              onPress={()=>void submit('save')}/>
            <DoodleButton label={ended&&strokes.length===0?'Start over':ended?'Close':'Keep drawing'}
              kind="dark" disabled={!!busy} onPress={()=>{
                dismissSheet();
                if(ended&&!strokes.length){changeDraft({mode:'doodle',startedAt:0,ended:false});restartCanvas();}
              }}/>
          </>}
          {sheet==='received'&&<>
            <View style={{alignSelf:'center',width:110,marginVertical:12}}>
              <DoodleThumbnail work={incomingWork}/>
              {incomingLive&&<View pointerEvents="none" style={[StyleSheet.absoluteFill,{alignItems:'center',justifyContent:'center'}]}>
                <Text style={{color:'#fff',backgroundColor:'#4a302acf',borderRadius:18,padding:6}}>▶</Text>
              </View>}
            </View>
            <DoodleButton label="View" onPress={check}/>
          </>}
        </DoodleSheet>}
    </>}
  </View>;
}

type DoodlePerson={id:string;display_name:string|null;avatar_url?:string|null;is_default_avatar?:boolean|null};

function RealTimeAvatar({person,otherId,local=false,present}:{
  person:DoodlePerson|null;otherId?:string;local?:boolean;present:boolean;
}){
  const name=local?'You':person?.display_name||'Partner';
  return <View accessible accessibilityLabel={`${name}, ${present?'in Real Time':'not in Real Time'}`} style={styles.presenceAvatar}>
    <UserAvatar userId={person?.id} otherUserId={otherId} name={name}
      avatarUrl={person?.avatar_url} isDefaultAvatar={person?.is_default_avatar??undefined} size={36}/>
    <View style={[styles.presenceDot,present&&styles.presenceOn]}/>
  </View>;
}

const styles=StyleSheet.create({
  presence:{position:'absolute',left:0,right:0,flexDirection:'row',justifyContent:'center',gap:10},
  presenceAvatar:{...doodleFloatingSurface,padding:3,borderRadius:22},
  presenceDot:{position:'absolute',width:12,height:12,borderRadius:6,borderWidth:2,borderColor:'#fff',
    top:0,left:0,backgroundColor:'#e45962'},
  presenceOn:{backgroundColor:'#329968'},
  root:{flex:1,backgroundColor:DOODLE_BROWN},
  editorHeader:{position:'absolute',height:44,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  confirm:{...doodleFloatingSurface,minHeight:44,maxWidth:headerTextActionWidth,borderRadius:22,paddingHorizontal:12,justifyContent:'center'},
  confirmText:{fontSize:14,fontWeight:'800',color:DOODLE_FLOATING_INK,textAlign:'center'},
  confirmDisabled:{color:DOODLE_FLOATING_DISABLED_INK},
  pressed:{opacity:.72},
  editor:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:DOODLE_BACKGROUND},
  breakMask:{...StyleSheet.absoluteFillObject,backgroundColor:'#21130fb5',alignItems:'center',justifyContent:'center',padding:24},
  breakCard:{width:'100%',maxWidth:360,backgroundColor:'#fffaf4',padding:22,borderRadius:24,gap:21},
  breakTitle:{alignSelf:'center',backgroundColor:'#ffc448',color:'#24160f',fontWeight:'800',borderRadius:7,overflow:'hidden',paddingVertical:6,paddingHorizontal:10},
  breakText:{textAlign:'center',color:'#24160f',fontSize:17},
  toolbar:{position:'absolute',flexDirection:'row',justifyContent:'space-between'},
  pill:{...doodleFloatingSurface,borderRadius:24,flexDirection:'row',paddingHorizontal:4},
  compactPill:{paddingHorizontal:0},
  toast:{...doodleFloatingSurface,position:'absolute',left:14,right:14,borderRadius:16,padding:10,gap:7},
  toastText:{color:DOODLE_FLOATING_INK,fontSize:13,textAlign:'center'},
  confirmCopy:{color:'#6e5449',textAlign:'center',fontSize:15,lineHeight:20,marginBottom:4},
  sheetArt:{alignSelf:'center',padding:7},
  templateRow:{flexDirection:'row',gap:templateGap},
  template:{borderRadius:12,overflow:'hidden'},
  templateSelected:{...StyleSheet.absoluteFillObject,borderRadius:12,borderColor:'#ffbf43',borderWidth:2},
  templateCheck:{position:'absolute',right:4,bottom:4},
});
