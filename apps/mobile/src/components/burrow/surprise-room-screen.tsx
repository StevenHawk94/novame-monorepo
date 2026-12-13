import {GiftReveal,readGiftOrigin} from './sweet-spot-unboxing';
import {GIFT_ROOM_BACKGROUND} from '@/lib/burrow-map-model';
import {readStarter,writeStarter} from '@/lib/onboarding-gifts';
import {normalizeSurpriseDraftFiles} from '@/lib/surprise-api';
import {createSurprisePhotoPreparation} from '@/lib/surprise-photo-preparation';
import { BurrowBackButton } from './burrow-back-button';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert, Pressable } from '@/components/ui/feedback-pressable';
import { Redirect, router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { usePreventRemove } from '@react-navigation/native';
import { AudioModule, setAudioModeAsync } from 'expo-audio';
import {recordingPermissionCheckpoint,recordingPermissionCurrent} from '@/lib/android-recording-permission';
import { useSurpriseAudioResources } from './surprise-audio-resources';
import { randomUUID } from 'expo-crypto';
import { useBurrow, refreshBurrow } from '@/lib/burrow-store';
import { isInsufficientCoins, showInsufficientCoins } from '@/lib/insufficient-coins';
import type { MajorUpdateBootstrap } from '@/lib/app-major-update-api';
import { sessionEpoch, subscribeSessionIdentity } from '@/lib/session-lifecycle';
import { readSurpriseDraft, saveSurpriseDraft, clearSurpriseDraft, keepSurpriseFile, releaseSurpriseFile,
  openSurprise, surpriseTime, type SurpriseDraft, type Surprise } from '@/lib/surprise-api';
import { useSurpriseInbox, refreshSurpriseInbox, markSurpriseOpened } from '@/lib/surprise-inbox';
import { enqueueSurprise, retrySurpriseSend, useSurpriseOutbox, surpriseSendFailure, canEditRejectedSurprise, reviseRejectedSurprise } from '@/lib/surprise-send-queue';
import { prepareSurprisePlayback, preparedSurprise, inspectSurpriseAudio, acquirePreparedSurpriseAudio } from '@/lib/surprise-preparation';
import { prepareSurprisePreview, releaseSurprisePreview, useSurprisePreview } from '@/lib/surprise-preview';
import { pinSurpriseMedia } from '@/lib/surprise-media-cache';
import { acquireBurrowAudioFocus } from './burrow-music';
import { SurprisePortrait } from './surprise-art';
import { RecordingOrb, SurpriseGiftbox, SurpriseCard, SurpriseAction, SURPRISE_CREAM, SURPRISE_INK } from './surprise-composer-ui';
import { SurpriseCamera } from './surprise-camera';
import { SurprisePlaybackOverlay, SurprisePlaybackSurface, SURPRISE_PLAYBACK_BACKGROUND } from './surprise-playback-overlay';
import { SurpriseHistory } from './surprise-history';
import { prepareSurpriseHistoryEntry } from '@/lib/room-history-entry';
import { showBurrowToast } from '@/lib/burrow-toast';
import {stageSpeculativeJobs} from '@/lib/speculative-preload';
import {prepareBurrowImage} from '@/lib/prepared-burrow-images';
import { afterUiSettles } from '@/lib/ui-idle';
import { ROOM_TITLE_STYLE } from '@/lib/room-header-typography';
import { SurpriseFramePicker } from './surprise-frame-picker';
import { burrowProducts } from '@/lib/burrow-products';
import { CoinLabel } from './coin-ui';
import { usePageBackGesture } from '@/lib/use-page-back-gesture';
import { requirePartner } from '@/lib/partner-pairing';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
import { withDeadline } from '@/lib/async-lifecycle';
import { configureSurpriseHistory,canReadCachedSurprise,cachedSurpriseHistory,useSurpriseHistoryRevision } from '@/lib/surprise-history-cache';
import {useCoinPurchaseConfirmation} from '@/lib/use-coin-purchase-confirmation';
import {SurpriseAnimationPicker} from './surprise-animation-picker';
import {selectableSurpriseAnimationId,headSurpriseAnimation} from '@novame/domain';

import {StudioGiftScreen} from './studio-gift-screen';
import {studioRows,useStudioRevision} from '@/lib/studio-gifts';

const headerActions=StyleSheet.create({action:{width:44,height:44,alignItems:'center',justifyContent:'center'}});

type Step='choose'|'camera'|'photo-review'|'record'|'record-review'|'preview'|'sent'|'replay'|'play'|'history';
async function stopRecorderSafely(recorder:{stop:()=>Promise<void>}) {
  // Expo can release its shared object before a navigation cleanup runs. Even
  // invoking stop() may throw synchronously, not just reject its promise.
  try { await recorder.stop(); return true; } catch { return false; /* Already stopped/released. */ }
}
async function restorePlaybackMode() {
  try { await setAudioModeAsync({allowsRecording:false,shouldPlayInBackground:false,playsInSilentMode:true}); }
  catch { /* Cleanup must not prevent navigation or audio-focus release. */ }
}
function Button({title,onPress,disabled=false,light=false}:{title:string;onPress:()=>void;disabled?:boolean;light?:boolean}){
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed})=>[s.button,light&&s.lightButton,{opacity:disabled?.45:pressed?.8:1}]}><CoinLabel iconSize={21} style={[s.buttonText,light&&{color:'#4A2917'}]}>{title}</CoinLabel></Pressable>;
}
function Waveform({level=0,progress=0}:{level?:number;progress?:number}){
  return <View style={s.wave}>{Array.from({length:38},(_,i)=><View key={i} style={{flex:1,minWidth:1,maxWidth:4,borderRadius:3,height:5+(Math.sin(i*2.37)**2)*35*(level||1),backgroundColor:level||i/38<=progress?'#C85D3C':'#E0C4A9'}}/>)}</View>;
}
export function SurpriseRoomScreen(){
  const {data,pairInvalidated}=useBurrow(false,'surprise');
  const params=useLocalSearchParams<{id?:string;receive?:string;history?:string;windowPair?:string;giftCenter?:string;giftSize?:string;legacy?:string;studio?:string}>();
  useStudioRevision();
  const viewingFromWindow=params.windowPair&&(params.receive==='1'||params.history==='1');
  if(params.windowPair&&data&&(pairInvalidated||!data.partner||data.pairVersion!==params.windowPair))
    return <View style={[s.root,s.center,{backgroundColor:SURPRISE_PLAYBACK_BACKGROUND,padding:24}]}>
      <Text style={s.copy}>This surprise is no longer available.</Text>
      <Button title="Back to window" onPress={()=>router.back()}/>
    </View>;
  if(!data||!data.catalogComplete&&!viewingFromWindow||params.windowPair&&!data.pairAccessVerified)return <View style={[s.root,s.center,{backgroundColor:params.receive==='1'?SURPRISE_PLAYBACK_BACKGROUND:GIFT_ROOM_BACKGROUND}]}><ActivityIndicator color={params.receive==='1'?'#FFF0DA':SURPRISE_INK}/><Text style={[s.copy,params.receive!=='1'&&{color:SURPRISE_INK}]}>Preparing your room…</Text><Pressable onPress={()=>void refreshBurrow()}><Text style={[s.link,params.receive!=='1'&&{color:SURPRISE_INK}]}>Retry</Text></Pressable>{params.windowPair&&<Button title="Back to window" onPress={()=>router.back()}/>}</View>;
  const scope=data.partner&&data.pairVersion&&!pairInvalidated&&data.pairAccessVerified?{owner:data.profile.id,partner:data.partner.id,version:data.pairVersion}:undefined;
  const oldHistory=params.legacy==='1'&&params.history==='1';
  const oldReplay=params.receive==='1'&&!params.studio&&!((scope&&studioRows(scope).some(row=>row.id===params.id)));
  if(!oldReplay&&!oldHistory){
    return <StudioGiftScreen key={JSON.stringify([data.profile.id,scope,params.id])} owner={data.profile.id} scope={scope} catalog={data.catalog} hasPlus={data.hasPlus} requestPair={()=>requirePartner(data)} name={data.partner?.display_name??undefined}
      giftOrigin={viewingFromWindow&&params.receive==='1'?readGiftOrigin(params.giftCenter,params.giftSize):undefined} gallery={params.history==='1'} openId={params.receive==='1'?params.id:undefined} onBack={()=>router.back()} onDone={()=>router.back()}/>;
  }
  return <LegacySurpriseRoom key={`${data.profile.id}:${data.partner?.id}:${data.pairVersion}`} data={data} archiveOnly/>;
}
type ComposerData = Pick<MajorUpdateBootstrap,'partner'|'pairVersion'|'hasPlus'|'catalog'> & {profile:{id:string};wallet:{balance:number}};
type IntroControls = {back:()=>void; done:()=>void};
export function OnboardingSurpriseComposer({owner,back,done}:{owner:string}&IntroControls){
  return <StudioGiftScreen key={owner} owner={owner} intro onBack={back} onDone={done}/>;
}
export function LegacySurpriseRoom({data,intro,archiveOnly=false}:({data:MajorUpdateBootstrap;intro?:undefined}|{data:ComposerData;intro:IntroControls})&{archiveOnly?:boolean}){
  const insets=useSafeAreaInsets();const params=useLocalSearchParams<{id?:string;receive?:string;history?:string;windowPair?:string;giftCenter?:string;giftSize?:string}>();
  const homeOverlay=params.receive==='1';
  const fromWindow=!!params.windowPair;
  const windowReceive=homeOverlay&&fromWindow;
  const scope=`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`;
  const historyRevision=useSurpriseHistoryRevision();
  useLayoutEffect(()=>{if(!intro)configureSurpriseHistory(scope,data.hasPlus);},[scope,data.hasPlus]);
  const outbox=useSurpriseOutbox();
  const [startup]=useState(()=>{const candidate=params.id?preparedSurprise(scope,params.id):undefined;
    const allowed=candidate&&(!fromWindow||candidate.item.recipient_id===data.profile.id&&candidate.item.sender_id===data.partner?.id);
    const lease=allowed&&canReadCachedSurprise(scope,candidate.item.id,data.hasPlus)?acquirePreparedSurpriseAudio(scope,candidate.item.id):undefined;
    return candidate&&lease?{prepared:candidate,lease}:undefined;});
  const initial=startup?.prepared;
  const freshDraft=():SurpriseDraft=>({userId:data.profile.id,partnerId:data.partner?.id??'',pairVersion:data.pairVersion??'',key:randomUUID(),frame:intro?'head_pov_you_miss_me':'head_bedazzled',animationId:intro?17:10});
  const [draft,setDraft]=useState<SurpriseDraft>(()=>{
    if(intro){const saved=readStarter(data.profile.id)?.surprise;return saved?normalizeSurpriseDraftFiles(saved):freshDraft();}
    const saved=readSurpriseDraft(data.profile.id,data.partner?.id??'',data.pairVersion??'');
    const queued=outbox.find(j=>j.draft.key===saved?.key);
    if(saved?.sentId||queued?.state==='sent')return freshDraft();
    return queued?{...queued.draft}:saved??freshDraft();
  });
  const [step,setStep]=useState<Step>(()=>params.history==='1'?'history':initial&&homeOverlay?'play':draft.sentId||outbox.some(j=>j.draft.key===draft.key)?'sent':draft.audioUri?'preview':draft.photoUri?'photo-review':intro?'camera':'choose');
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [received,setReceived]=useState<Surprise|null>(initial?.item??null);
  const [openingId,setOpeningId]=useState<string|null>(null);
  const [media,setMedia]=useState<{photoUrl:string;audioUrl:string;portraitUri?:string}|null>(initial?.media??null);
  const [playbackSession,setPlaybackSession]=useState(0);
  const [voiceFinished,setVoiceFinished]=useState(false);
  const [visualSession,setVisualSession]=useState<number|null>(null);
  const [windowRevealed,setWindowRevealed]=useState(false);
  const currentVisualSession=useRef(playbackSession);currentVisualSession.current=playbackSession;
  const playbackReady=useCallback(()=>{
    if(currentVisualSession.current===playbackSession)setVisualSession(playbackSession);
  },[playbackSession]);
  const [audioLease,setAudioLease]=useState(startup?.lease);
  const [source,setSource]=useState<string|null>(initial?.media.audioUrl??null);const [wantPlay,setWantPlay]=useState(!!initial&&homeOverlay);
  const [historyTab,setHistoryTab]=useState<'received'|'sent'>('received');
  const [historyOrigin,setHistoryOrigin]=useState(params.history==='1');
  const [sentConfirmation,setSentConfirmation]=useState(false);
  const selectedAnimation=draft.locked?draft.animationId:selectableSurpriseAnimationId(draft.animationId);
  const [confirming,setConfirming]=useState(false);const confirmLock=useRef(false),confirmationRequest=useRef(0);
  const purchase=useCoinPurchaseConfirmation(scope);
  const finishRef=useRef<()=>void>(()=>{});
  const playbackNeeded=['record-review','preview','replay','play'].includes(step);
  const {player,audio,recorder,recording,resources}=useSurpriseAudioResources(step==='record',playbackNeeded?source:null,playbackNeeded?audioLease?.player:undefined,()=>finishRef.current());
  useEffect(()=>()=>audioLease?.release(),[audioLease]);
  const playerRef=useRef(player);playerRef.current=player;
  const recordingStarted=useRef(0);const recordLock=useRef(false);const sendLock=useRef(false);
  const androidPermission=useRef<{request:number;activity:number}|null>(null);
  const submitted=useRef('');
  const playbackRequest=useRef(0),playbackStarting=useRef(false);
  const playLaunch=useRef(false),openingRef=useRef(''),playbackAllowed=useRef(false);
  const startedPlaying=playbackAllowed.current&&(audio.playing||audio.didJustFinish&&audio.currentTime>0);
  const windowWaiting=windowReceive&&!windowRevealed&&!(step==='play'&&visualSession===playbackSession&&startedPlaying);
  const windowWaitingRef=useRef(windowWaiting);windowWaitingRef.current=windowWaiting;
  const alive=useRef(true);const focused=useRef(true);const epoch=useRef(sessionEpoch());const operation=useRef(0);
  const [focusVersion,setFocusVersion]=useState(0);
  const [photoPreparation]=useState(()=>createSurprisePhotoPreparation());
  useEffect(()=>()=>photoPreparation.reset(),[photoPreparation,draft.photoUri]);
  const cancelFlowPreparation=useRef<(()=>void)|null>(null);
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  const exitRef=useRef<()=>void>(()=>{}),backStep=useRef(step);backStep.current=step;
  const discardPrompt=useRef(false);
  const recordingForeground=useRef<((active:boolean)=>void)|null>(null);
  const audioCleanup=useRef(Promise.resolve());
  const releaseAudioFocus=useRef<(()=>void)|null>(null);
  const list=useSurpriseInbox(scope);const duration=received?.duration_ms??draft.durationMs??0;
  const photo=received?media?.photoUrl:draft.photoUri;const frame=received?.frame??draft.frame;
  const portrait=useSurprisePreview(frame,photo,media?.portraitUri,step==='play');
  // Follow the active composer, never Splash or every animation at once.
  useEffect(()=>{
    if(!foreground||!focused.current)return;
    const jobs:Array<{delayMs:number;run:()=>Promise<unknown>}>=[];
    if(['photo-review','record','record-review','preview'].includes(step)&&draft.photoUri){
      jobs.push({delayMs:32,run:()=>prepareSurprisePreview(draft.frame,draft.photoUri)});
      jobs.push({delayMs:80,run:()=>prepareBurrowImage(require('../../../assets/burrow-webp/surprise-room/giftbox.webp'),512)});
    }
    if(!draft.locked&&draft.photoUri&&['record','record-review','preview'].includes(step)){
      jobs.push({delayMs:160,run:()=>photoPreparation.prepare(draft.photoUri!).catch(()=>{})});
    }
    const cancel=stageSpeculativeJobs(jobs);cancelFlowPreparation.current=cancel;
    return()=>{cancel();if(cancelFlowPreparation.current===cancel)cancelFlowPreparation.current=null;};
  },[step,draft.frame,draft.photoUri,foreground,focusVersion]);
  const name=data.partner?.display_name?.trim()||'your person';
  const offers=burrowProducts(data.catalog??[],'surprise');
  const offer=offers[draft.frame];
  const price=draft.locked?(draft.expectedPrice??300):(offer?.price??300);
  const isCurrent=()=>alive.current&&focused.current&&epoch.current===sessionEpoch();
  const historyOpening=useRef(false);
  useEffect(()=>{if(data.partner)return afterUiSettles(()=>{void prepareSurpriseHistoryEntry(scope).catch(()=>{});});},[scope]);
  async function openHistory(){
    if(historyOpening.current)return;historyOpening.current=true;
    try{
      const pending=outbox.some(job=>job.draft.userId===data.profile.id&&job.draft.partnerId===data.partner?.id&&job.state!=='sent');
      const exists=pending||list.length>0||!!data.partner&&await prepareSurpriseHistoryEntry(scope);
      if(!isCurrent())return;
      if(exists){pause();router.push({pathname:'/(main)/surprise-room',params:{history:'1'}});}
      else showBurrowToast('No history yet');
    }catch{if(isCurrent())showBurrowToast('Could not check history. Please try again.');}
    finally{historyOpening.current=false;}
  }
  // Inner steps (including history/replay) have their own Back semantics. A
  // native pop there would skip the previous step and exit the whole room.
  usePageBackGesture(params.receive!=='1' && ['choose','sent','history'].includes(step)
    && !busy && !recording.isRecording && !recordLock.current && !sendLock.current);
  const persist=(next:SurpriseDraft)=>{if(intro)writeStarter(data.profile.id,{surprise:next});else saveSurpriseDraft(next);setDraft(next);};
  const pause=()=>{playbackAllowed.current=false;playbackRequest.current++;playbackStarting.current=false;playLaunch.current=false;setWantPlay(false);try{playerRef.current?.pause();}catch{}};
  usePreventRemove(sendLock.current||step==='record'&&(recording.isRecording||recordLock.current),()=>exitRef.current());
  useFocusEffect(useCallback(()=>{
    focused.current=true;setFocusVersion(n=>n+1);
    const back=BackHandler?.addEventListener('hardwareBackPress',()=>{
      if(['choose','sent'].includes(backStep.current))return false;
      exitRef.current();return true;
    });
    return()=>{
      focused.current=false;operation.current++;
      cancelFlowPreparation.current?.();cancelFlowPreparation.current=null;
      confirmationRequest.current++;confirmLock.current=false;setConfirming(false);
      back?.remove();discardPrompt.current=false;
      openingRef.current='';setBusy(false);setOpeningId(null);
      pause();
      recordingForeground.current?.(false);
      const needsStop=!!recordingStarted.current||recordLock.current;
      const release=releaseAudioFocus.current;releaseAudioFocus.current=null;
      recordingStarted.current=0;
      try{playerRef.current?.pause();}catch{ /* Player may already be released too. */ }
      // Never query native status during teardown: use JS-owned recording intent.
      // Restore audio mode before allowing Home's ambient soundtrack to resume.
      audioCleanup.current=(async()=>{
        if(needsStop)await stopRecorderSafely(recorder);
      })();
      release?.();
    };
  },[recorder]));
  // Browsing frames/history is silent and must not stop Home's soundtrack or
  // touch the system audio session. Private recording/playback still owns focus.
  const needsAudioFocus=step==='record'||!voiceFinished&&(!!source||!!audioLease);
  useEffect(()=>{
    if(!needsAudioFocus||!focused.current)return;
    const relinquish=acquireBurrowAudioFocus();let released=false;
    const release=()=>{
      if(released)return;released=true;
      void audioCleanup.current.then(restorePlaybackMode).finally(relinquish);
    };
    releaseAudioFocus.current=release;
    return()=>{
      if(releaseAudioFocus.current===release)releaseAudioFocus.current=null;
      release();
    };
  },[needsAudioFocus,focusVersion]);
  useEffect(()=>{alive.current=true;
    const identity=subscribeSessionIdentity(()=>{operation.current++;recordingForeground.current?.(false);pause();router.back();});
    const app=AppState.addEventListener('change',state=>{
      setForeground(state==='active');
      if(state==='active'){if(!playbackAllowed.current)try{playerRef.current?.pause();}catch{}recordingForeground.current?.(true);return;}
      if(state==='background'){
        const pending=androidPermission.current;
        const systemPrompt=pending?.request===operation.current&&recordingPermissionCurrent(pending.activity);
        if(recordLock.current&&!systemPrompt)operation.current++;
        if(!systemPrompt)recordingForeground.current?.(false);
      }
      pause();
      if(windowWaitingRef.current)setError('Playback was interrupted. Try again.');
      if(recordingStarted.current)finishRef.current();
    });
    return()=>{alive.current=false;operation.current++;recordingForeground.current?.(false);identity();app.remove();};
  },[]);
  const requested=useRef(initial?.item.id??'');
  useEffect(()=>{
    let active=true;
    if(intro)return;
    void withDeadline(refreshSurpriseInbox(scope),15000).then(()=>{
      if(!active||!params.id||requested.current===params.id)return;
      const directions=fromWindow?['received'] as const:['received','sent'] as const;
      const found=directions.some(direction=>cachedSurpriseHistory(scope,direction).items.some(row=>row.id===params.id));
      if(!found)setError('This surprise is no longer available in your history.');
    }).catch(()=>{if(active&&params.id&&requested.current!==params.id)setError('Could not check this surprise. Please return and try again.');});
    return()=>{active=false;};
  },[scope,params.id,fromWindow]);
  useEffect(()=>{
    if(!params.id||requested.current===params.id)return;
    const item=initial?.item??preparedSurprise(scope,params.id)?.item??list.find(item=>item.id===params.id)
      ??(fromWindow?cachedSurpriseHistory(scope,'received').items.find(item=>item.id===params.id):undefined);
    if(item&&(!fromWindow||item.recipient_id===data.profile.id&&item.sender_id===data.partner?.id)){
      requested.current=item.id;void loadReceived(item,params.receive==='1');
    }
  },[params.id,params.receive,list,historyRevision]);
  useEffect(()=>{
    if(!wantPlay||!player||!audio.isLoaded||(step==='play'&&visualSession!==playbackSession)||playbackStarting.current||AppState.currentState!=='active'||!focused.current)return;
    playbackStarting.current=true;playLaunch.current=false;const request=playbackRequest.current;
    // seek the CURRENT native player, not the previous source's player. Expo
    // leaves completed clips at EOF; play() alone will not replay them.
    void (async()=>{try{
      await setAudioModeAsync({allowsRecording:false,playsInSilentMode:true,shouldPlayInBackground:false,interruptionMode:'doNotMix'});
      // Warm Receive players already start at zero. Only a replay at EOF (or
      // a partial play) needs a native seek and its asynchronous round trip.
      if(audio.currentTime>0||audio.didJustFinish)await player.seekTo(0);
      if(request!==playbackRequest.current||!isCurrent()||AppState.currentState!=='active')return;
      // A play command is not a native playback acknowledgement. Keep the
      // intent/deadline alive until the status host confirms actual playback.
      playbackAllowed.current=true;player.play();
    }catch{if(request===playbackRequest.current){pause();setStep(received?'replay':'preview');setError('Audio could not start. Please try again.');}}
    })();
  },[wantPlay,audio.isLoaded,player,step,visualSession,playbackSession]);
  useEffect(()=>{
    if(wantPlay&&playbackAllowed.current&&(audio.playing||audio.didJustFinish&&audio.currentTime>0)){
      if(windowReceive)setWindowRevealed(true);
      playbackStarting.current=false;playLaunch.current=false;setWantPlay(false);
    }
  },[wantPlay,audio.playing,audio.didJustFinish,audio.currentTime,windowReceive]);
  // expo-audio Android may auto-resume on Activity foreground. Only a current
  // explicit play/resume intent is allowed to restart this page's player.
  useEffect(()=>{if(audio.playing&&(!playbackAllowed.current||!focused.current||AppState.currentState!=='active'))try{player?.pause();}catch{}},[audio.playing,foreground,player]);
  useEffect(()=>received&&media?pinSurpriseMedia(data.profile.id,data.pairVersion??'',received.id):undefined,[received?.id,media]);
  useEffect(()=>{
    if(audio.didJustFinish&&!wantPlay&&!playbackStarting.current){setWantPlay(false);if(step==='play')setVoiceFinished(true);}
    if(audio.playbackState==='error'){pause();if(step==='play')setStep(received?'replay':'preview');setError('Audio could not be played. Tap play to retry.');}
  },[audio.didJustFinish,audio.playbackState,wantPlay,step]);
  useEffect(()=>{if(!wantPlay)return;const timer=setTimeout(()=>{pause();if(received)setStep('replay');setError('Audio is taking too long. Please try again.');},15000);return()=>clearTimeout(timer);},[wantPlay]);
  useEffect(()=>{if(recording.isRecording&&recording.durationMillis>=60000)finishRef.current();},[recording.durationMillis,recording.isRecording]);
  function waitForRecordingForeground(){
    if(AppState.currentState==='active')return Promise.resolve(true);
    const pending=androidPermission.current;
    const systemPrompt=pending?.request===operation.current&&recordingPermissionCurrent(pending.activity);
    if(AppState.currentState!=='inactive'&&!systemPrompt)return Promise.resolve(false);
    // iOS may resolve the permission prompt while still inactive. Preserve this
    // tap until the prompt closes, but never resume after backgrounding/exiting.
    return new Promise<boolean>(resolve=>{
      const finish=(active:boolean)=>{clearTimeout(timer);if(recordingForeground.current===finish)recordingForeground.current=null;resolve(active);};
      const timer=setTimeout(()=>finish(false),5000);
      recordingForeground.current=finish;
    });
  }
  async function record(){
    if(recordLock.current||recordingStarted.current||draft.locked)return;recordLock.current=true;setError('');pause();
    const request=operation.current;
    const canRecord=()=>isCurrent()&&operation.current===request&&AppState.currentState==='active';
    try{
      if(Platform.OS==='web'){Alert.alert('Use the mobile app','Record your private surprise in the Burrow iOS or Android app.');return;}
      let permission;
      if(Platform.OS==='android'){
        permission=await AudioModule.getRecordingPermissionsAsync();
        if(!isCurrent()||operation.current!==request)return;
        if(!permission.granted){
          const activity=recordingPermissionCheckpoint();
          if(activity!==null)androidPermission.current={request,activity};
          permission=await AudioModule.requestRecordingPermissionsAsync();
        }
      }else permission=await AudioModule.requestRecordingPermissionsAsync();
      if(!isCurrent()||operation.current!==request)return;
      const pending=androidPermission.current;
      if(pending&&!recordingPermissionCurrent(pending.activity))return;
      if(!permission.granted){Alert.alert('Microphone access needed','Allow microphone access in Settings to record your surprise.',[{text:'Cancel',style:'cancel'},{text:'Settings',onPress:()=>void Linking.openSettings()}]);return;}
      if(!await waitForRecordingForeground()||!canRecord())return;
      if(pending&&!recordingPermissionCurrent(pending.activity))return;
      androidPermission.current=null;
      await audioCleanup.current;if(!canRecord())return;
      await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true,shouldPlayInBackground:false,interruptionMode:'doNotMix'});
      if(!canRecord())return;
      await recorder.prepareToRecordAsync();
      if(!canRecord()){await stopRecorderSafely(recorder);return;}
      recordingStarted.current=Date.now();recorder.record({forDuration:60});
    }catch{recordingStarted.current=0;await stopRecorderSafely(recorder);if(canRecord())setError('Recording could not start. Please try again.');}
    finally{androidPermission.current=null;recordLock.current=false;if(!recordingStarted.current)void restorePlaybackMode();}
  }
  async function finishRecording(){
    if(!recordingStarted.current||recordLock.current)return;
    if(AppState.currentState==='active'&&recording.durationMillis<10000){setError('Record at least 10 seconds before continuing.');return;}
    recordLock.current=true;setBusy(true);
    const started=recordingStarted.current;recordingStarted.current=0;
    const request=operation.current;
    const current=()=>isCurrent()&&operation.current===request;
    try{
      // Native reads belong inside the guarded operation, never before try/finally.
      const status=recorder.getStatus();
      if(status.isRecording)await recorder.stop();
      if(!current())return;
      if(!recorder.uri){setError('Record at least 10 seconds before sending.');return;}
      // Native file duration is authoritative, not a stale recorder status or
      // JS wall clock carried across interruptions / a second recording.
      const uri=await keepSurpriseFile(recorder.uri,'audio');if(!current()){void releaseSurpriseFile(uri);return;}
      let ms:number;try{ms=await inspectSurpriseAudio(uri);}catch(error){void releaseSurpriseFile(uri);throw error;}
      if(!current()){void releaseSurpriseFile(uri);return;}
      if(ms<10000||ms>60500){void releaseSurpriseFile(uri);setError('Record between 10 seconds and one minute.');return;}
      persist({...draft,audioUri:uri,durationMs:Math.min(60000,ms)});void releaseSurpriseFile(draft.audioUri);setSource(uri);setStep('record-review');
    }catch{
      const stopped=await stopRecorderSafely(recorder);
      // A transient stop failure must leave Stop retryable, not trap a live mic.
      if(current()){if(!stopped)recordingStarted.current=started;setError('Recording could not be saved. Please record again.');}
    }
    finally{await restorePlaybackMode();recordLock.current=false;if(isCurrent())setBusy(false);}
  }
  finishRef.current=()=>void finishRecording();
  async function loadReceived(item:Surprise,play=false){
    if(!isCurrent()||AppState.currentState!=='active')return;
    if(!canReadCachedSurprise(scope,item.id,data.hasPlus)){setError('Free keeps the latest 5 surprises in each tab. Get Plus to restore older ones within 30 days.');return;}
    if(openingRef.current===item.id)return;openingRef.current=item.id;
    if(homeOverlay)setReceived(item); // Retain the target for Retry if media preparation fails.
    pause();playLaunch.current=play;let launched=false;const request=++operation.current;setBusy(true);setOpeningId(item.id);setError('');
    const intent=playbackRequest.current;
    let accepting=true;
    const work=prepareSurprisePlayback(scope,item).then(value=>{
      if(!accepting||!isCurrent()||operation.current!==request||playbackRequest.current!==intent||AppState.currentState!=='active'){
        value.audioLease.release();throw Error('playback_cancelled');
      }
      return value;
    });
    try{const {prepared:next,audioLease:lease}=await withDeadline(work,15000);if(!isCurrent()||operation.current!==request||playbackRequest.current!==intent||AppState.currentState!=='active'){lease.release();return;}
      setVoiceFinished(false);setAudioLease(lease);setReceived(item);setMedia(next.media);setSource(next.media.audioUrl);setStep(play?'play':'replay');if(play){launched=true;setPlaybackSession(n=>n+1);setWantPlay(true);}}
    catch{if(isCurrent()&&operation.current===request)setError('Could not load this surprise. Tap Retry below.');}
    finally{accepting=false;if(operation.current===request&&openingRef.current===item.id)openingRef.current='';if(operation.current===request&&!launched)playLaunch.current=false;if(isCurrent()&&operation.current===request){setBusy(false);setOpeningId(null);}}
  }
  const opened=useRef(new Set<string>());
  useEffect(()=>{if(received&&!canReadCachedSurprise(scope,received.id,data.hasPlus)){
    pause();operation.current++;setReceived(null);setMedia(null);setSource(null);setAudioLease(undefined);setStep('history');setError('Free keeps the latest 5 surprises in each tab. Get Plus to restore older ones within 30 days.');
  }},[data.hasPlus,received?.id,list,historyRevision]);
  useEffect(()=>{if(windowWaiting||!received||received.opened_at||!audio.playing||!playbackAllowed.current||AppState.currentState!=='active'||!focused.current||received.recipient_id!==data.profile.id||opened.current.has(received.id))return;
    const id=received.id;opened.current.add(id);void openSurprise(id).then(()=>{
      if(epoch.current===sessionEpoch())markSurpriseOpened(scope,id);
    }).catch(()=>{opened.current.delete(id);});
  },[audio.playing,received?.id,windowWaiting]);
  async function play(full:boolean){
    if(busy||playLaunch.current||playbackStarting.current||openingRef.current)return;setError('');pause();playLaunch.current=true;let handedOff=false;
    const intent=playbackRequest.current;
    const preparing=full&&!received;if(preparing)setBusy(true);
    try{
    if(received){await loadReceived(received,full);handedOff=true;return;}
    if(!draft.audioUri)return;
    if(full)await withDeadline(prepareSurprisePreview(draft.frame,draft.photoUri),15000);
    if(intent!==playbackRequest.current||!isCurrent()||AppState.currentState!=='active')return;
    setVoiceFinished(false);setAudioLease(undefined);setSource(draft.audioUri);
    if(full){setStep('play');setPlaybackSession(n=>n+1);}setWantPlay(true);handedOff=true;
    }catch{if(isCurrent()&&intent===playbackRequest.current)setError('Preview could not start. Please try again.');}
    finally{if(intent===playbackRequest.current){if(!handedOff)playLaunch.current=false;if(preparing&&isCurrent())setBusy(false);}}
  }
  async function send(){
    if(sendLock.current||confirmLock.current||busy||submitted.current===draft.key)return;
    if(intro){
      if(!draft.photoUri||!draft.audioUri||!draft.durationMs)return;
      sendLock.current=true;setBusy(true);pause();
      try{
        const photoUri=await photoPreparation.prepare(draft.photoUri);
        if(!isCurrent())return;
        const intent={...draft,photoUri,deliveryVersion:1 as const};
        writeStarter(data.profile.id,{surprise:intent,submitted:true});
        submitted.current=draft.key;photoPreparation.adopt(photoUri);
        if(photoUri!==draft.photoUri)void releaseSurpriseFile(draft.photoUri);
        Alert.alert('Your surprise is ready!', 'Pair with your partner and we’ll send it to them.',[{text:'Continue',onPress:intro.done}],{cancelable:false});
      }catch{setError('Could not save your surprise. Please try again.');}
      finally{sendLock.current=false;setBusy(false);}
      return;
    }
    if(requirePartner(data))return;
    if(!offer){setError('This animation is unavailable. Please choose another animation.');void refreshBurrow({silent:true});return;}
    if(!data.pairVersion){Alert.alert('Connection updating','Your connection is updating. Please try again in a moment. Your draft stays here.');return;}
    if(offer?.plus_only&&!data.hasPlus){router.push('/(main)/(modals)/subscription-paywall');return;}
    if(!draft.locked&&data.wallet.balance<price){showInsufficientCoins();return;}
    confirmLock.current=true;setConfirming(true);pause();
    const request=operation.current,confirmation=++confirmationRequest.current;
    try{
      const accepted=await purchase.confirm({name:'surprise',price,title:`Send ${headSurpriseAnimation(draft.frame)?.name??'this surprise'} for ${price.toLocaleString()} coins?`,confirmLabel:'Send',
        artwork:<SurprisePortrait frame={draft.frame} transparentCenter size={160}/>});
      if(!accepted||!isCurrent()||operation.current!==request||AppState.currentState!=='active')return;
    }catch{if(isCurrent())setError('Could not open confirmation. Please try again.');return;}
    finally{if(confirmationRequest.current===confirmation){confirmLock.current=false;if(isCurrent())setConfirming(false);}}
    sendLock.current=true;
    if(!isCurrent()){sendLock.current=false;return;}
    setError('');pause();
    const next={...draft,...(!draft.locked?{animationId:selectableSurpriseAnimationId(draft.animationId)}:{}),locked:true,expectedPrice:price,deliveryVersion:1 as const};
    try{
      setBusy(true);
      if(!draft.locked&&draft.photoUri){
        const prepared=await photoPreparation.prepare(draft.photoUri);
        if(!isCurrent()||operation.current!==request||AppState.currentState!=='active')return;
        next.photoUri=prepared;
      }
      enqueueSurprise(next);
      if(next.photoUri)photoPreparation.adopt(next.photoUri);
      if(draft.photoUri&&next.photoUri!==draft.photoUri)releaseSurpriseFile(draft.photoUri);
      submitted.current=draft.key;try{persist(next);}catch{setDraft(next);}setStep('sent');setSentConfirmation(true);}
    catch(failure){if(isCurrent()){
      const code=(failure as {body?:{error?:string}}).body?.error;
      if(isInsufficientCoins(failure)){
        // Release the foreground lock before presenting another route. Focus
        // cleanup must not leave the saved draft behind a permanent spinner.
        sendLock.current=false;setBusy(false);showInsufficientCoins();
      }else if(code==='draft_expired'){persist({...next,key:randomUUID(),locked:false});setError('Your upload expired. Your saved photo and recording are ready to send again.');}
      else if(code==='price_changed'||code==='price_confirmation_required'){
        persist({...next,key:randomUUID(),locked:false,expectedPrice:undefined});void refreshBurrow({silent:true});
        setError('The price has changed. Review the updated price before sending again.');
      }else if(code==='plus_required'){router.push('/(main)/(modals)/subscription-paywall');}
      else setError((failure as Error).message==='outbox_full'?'Several surprises are waiting to send. Review Sent history before adding another.':'Could not save this surprise for sending. Your photo and recording are still here. Please retry.');
    }}finally{sendLock.current=false;if(isCurrent())setBusy(false);}
  }
  const job=outbox.find(row=>row.draft.key===draft.key);
  const notifiedReceipt=useRef(draft.sentId??'');
  useEffect(()=>{
    if(job?.state!=='sent'||!job.sentId||notifiedReceipt.current===job.sentId)return;
    notifiedReceipt.current=job.sentId;
    // A background receipt reconciles history/wallet, never reopens the success
    // card after Done or interrupts another task the sender has started.
  },[job?.state,job?.sentId]);
  useEffect(()=>{
    // A definitive send rejection can be revised; an unknown receipt MUST
    // retain its immutable key and files so a retry cannot charge twice.
    if(!job||!canEditRejectedSurprise(job)||!isCurrent())return;
    const next=reviseRejectedSurprise(job.draft.key);if(!next)return;
    pause();setSentConfirmation(false);setDraft(next);setStep('preview');setBusy(false);sendLock.current=false;
    if(job.error==='insufficient_balance')showInsufficientCoins();
    else{
      setError(surpriseSendFailure(job));
      if(['price_changed','price_confirmation_required','not_for_sale','plus_required'].includes(job.error??''))void refreshBurrow({silent:true});
      if(job.error==='plus_required')router.push('/(main)/(modals)/subscription-paywall');
    }
  },[job?.state,job?.error,focusVersion]);
  function editRejected(key:string){
    try{const next=reviseRejectedSurprise(key);if(!next)return;pause();setReceived(null);setMedia(null);setAudioLease(undefined);setDraft(next);setError('');setStep('preview');}
    catch{setError('Could not update the saved draft. Please retry.');}
  }
  function confirmDiscard(photoOnly=false){
    if(discardPrompt.current)return;discardPrompt.current=true;const request=operation.current;
    Alert.alert('Discard this surprise?',photoOnly?'Your photo will not be saved.':'Your photo and voice recording will not be saved.',[
      {text:'Keep editing',style:'cancel',onPress:()=>{discardPrompt.current=false;}},
      {text:'Discard',style:'destructive',onPress:()=>{
        discardPrompt.current=false;if(!isCurrent()||operation.current!==request)return;
        // Invalidate permission/preparation/save callbacks before leaving the
        // recorder. UI returns to selection immediately; native cleanup is
        // awaited only by audio-focus release or a later recording attempt.
        operation.current++;recordingForeground.current?.(false);
        const needsStop=!!recordingStarted.current||recording.isRecording||recordLock.current;
        recordingStarted.current=0;recordLock.current=false;
        if(needsStop)audioCleanup.current=(async()=>{await stopRecorderSafely(recorder);})();
        void newDraft();
      }},
    ],{cancelable:true,onDismiss:()=>{discardPrompt.current=false;}});
  }
  function exit(){if(discardPrompt.current)return;
    if(!homeOverlay&&!received&&!draft.locked&&['photo-review','record','record-review'].includes(step)){
      confirmDiscard(step==='photo-review');return;
    }
    if(sendLock.current||recording.isRecording||recordLock.current){Alert.alert('Please finish first',recording.isRecording?'Tap Stop to keep your recording before leaving.':'Your surprise is being saved.');return;}pause();operation.current++;openingRef.current='';setOpeningId(null);setBusy(false);
    if(homeOverlay&&!historyOrigin){router.back();return;}
    if(step==='play'&&received&&historyOrigin){setReceived(null);setMedia(null);setAudioLease(undefined);setSource(null);setStep('history');return;}
    if(step==='play'){setStep(received?'replay':'preview');return;}if(received){setReceived(null);setMedia(null);setAudioLease(undefined);setSource(draft.audioUri??null);requested.current=params.id??'';setStep(historyOrigin?'history':'choose');return;}
    if(step==='history'){if(params.history==='1'){router.back();return;}setHistoryOrigin(false);setStep('choose');return;}
    if(draft.locked&&step!=='sent'){router.back();return;}
    if(step==='preview'){setStep('record-review');return;}
    if(step==='camera'&&(draft.photoUri||draft.audioUri)){confirmDiscard();return;}
    if(step==='camera'&&intro){intro.back();return;}
    if(step==='camera')setStep('choose');else router.back();}
  exitRef.current=exit;
  async function newDraft(keepHistory=false){if(!alive.current||epoch.current!==sessionEpoch())return;pause();operation.current++;if(!intro)clearSurpriseDraft();void releaseSurprisePreview(draft.frame,draft.photoUri);if(!draft.locked){void releaseSurpriseFile(draft.photoUri);void releaseSurpriseFile(draft.audioUri);}
    const next=freshDraft();persist(next);setReceived(null);setMedia(null);setAudioLease(undefined);setSource(null);setBusy(false);setError('');if(intro){intro.back();return;}setStep(keepHistory?'history':'choose');}
  const playing=audio.playing;
  const togglePlayback=()=>{if(!isCurrent()||AppState.currentState!=='active')return;if(playing)pause();else if(player&&source&&audio.isLoaded&&audio.currentTime<audio.duration){try{playbackAllowed.current=true;player.play();}catch{setError('Audio could not start. Please try again.');}}else void play(step==='play');};
  const audioBar=<View style={s.audioBar}><Pressable accessibilityRole="button" accessibilityLabel={playing?'Pause message':'Play message'} disabled={busy||(!received&&!draft.audioUri)||!!received&&!media} onPress={togglePlayback} style={s.play}><Feather name={playing?'pause':'play'} size={24} color="#4A2917"/></Pressable><Waveform progress={audio.duration?audio.currentTime/audio.duration:0}/><Text style={[s.copy,s.ink]}>{surpriseTime((audio.playing?audio.currentTime*1000:duration))}</Text></View>;
  const playbackPanel=<View pointerEvents="box-none" style={[flow.playbackClock,{bottom:insets.bottom+20,left:24,right:24}]}>
    {voiceFinished?<SurpriseAction title="Replay" onPress={()=>void play(true)}/>:<><Pressable accessibilityRole="button" accessibilityLabel={playing?'Pause surprise':'Resume surprise'} onPress={togglePlayback}><RecordingOrb running={playing} size={60}/></Pressable><Text style={flow.playbackTime}>{surpriseTime(Math.max(0,duration-audio.currentTime*1000))}</Text></>}
    {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </View>;
  const deliveredCard=<SurpriseCard dim={false} title={fromWindow?'Surprise message':'Surprise delivered'}
    copy={fromWindow?undefined:'Say thanks with a hug, or send one back'} onClose={exit}>
    <View style={s.center}><SurpriseGiftbox size={64}/></View>
    {!!error&&<Text accessibilityRole="alert" style={[s.error,s.ink]}>{error}</Text>}
    <SurpriseAction title={fromWindow&&error?'Retry':'Replay'} disabled={busy||!media} onPress={()=>void play(true)}/>
    {fromWindow?<SurpriseAction dark title="Back to window" onPress={exit}/>:
      <SurpriseAction dark title="Send back" onPress={()=>{pause();if(homeOverlay)router.replace('/(main)/surprise-room');else void newDraft();}}/>}
  </SurpriseCard>;
  // Keep the retained Window visible while this same playback canvas prepares its first picture.
  const windowPending=windowWaiting?<>
    <Pressable accessibilityRole="button" accessibilityLabel="Back to window" onPress={exit}
      style={{position:'absolute',left:16,top:insets.top+6,width:44,height:44}}/>
    {!!error&&<View style={[flow.playbackClock,{left:20,right:20,bottom:insets.bottom+16}]}>
      <View style={[s.audioBar,{flexDirection:'column',gap:12}]}>
        <Text accessibilityRole="alert" style={[s.copy,s.ink]}>{error}</Text>
        <Button title={received?'Retry':'Back to window'} onPress={received?()=>void loadReceived(received,true):exit}/>
      </View>
    </View>}
  </>:undefined;
  if(homeOverlay){
    const origin=windowReceive?readGiftOrigin(params.giftCenter,params.giftSize):undefined;
    const surface=<SurprisePlaybackSurface frame={frame} uri={received?media?.photoUrl:undefined} animationId={received?.animation_id??selectedAnimation}
    portraitUri={media?.portraitUri} session={playbackSession} onReady={playbackReady}
    playing={step==='play'&&foreground&&(playing||voiceFinished)} showRain={step==='play'&&!!received&&!!media?.photoUrl} hideClose allowImplicitDismiss={step==='play'&&!windowWaiting} onClose={exit}
    concealed={windowReceive?windowWaiting:undefined} pending={origin?undefined:windowPending}>
    {!received||!media?<View style={{flex:1,justifyContent:'center',padding:32}}><View style={[s.audioBar,{flexDirection:'column',gap:20}]}>
      {busy||!received&&!error?<ActivityIndicator color="#4A2917"/>:null}
      <Text style={[s.copy,s.ink]}>{error||'This surprise is not ready on this device yet. Return to Home; we’ll let you know when it is ready.'}</Text>
      {!busy&&received&&<Button title="Retry loading surprise" onPress={()=>void loadReceived(received,true)}/>}
      <Pressable accessibilityRole="button" onPress={exit}><Text style={[s.link,s.ink]}>{fromWindow?'Back to window':'Back to Home'}</Text></Pressable>
    </View></View>:step==='play'?playbackPanel:deliveredCard}
  </SurprisePlaybackSurface>;
    return <>{resources}{origin?<View style={{flex:1}}><GiftReveal origin={origin} ready={!windowWaiting} waitingActive={foreground&&!error}>{surface}</GiftReveal>{windowPending}</View>:surface}</>;
  }
  if (archiveOnly && step !== 'history' && step !== 'play' && step !== 'replay') {
    return <Redirect href="/(main)/surprise-room"/>;
  }
  if(step==='camera')return <>{resources}<SurpriseCamera frame={draft.frame} onBack={exit} onDone={async uri=>{const request=operation.current;const photoUri=await keepSurpriseFile(uri,'photo');if(!isCurrent()||operation.current!==request){void releaseSurpriseFile(photoUri);return;}persist({...draft,photoUri});void releaseSurprisePreview(draft.frame,draft.photoUri);void releaseSurpriseFile(draft.photoUri);setStep('photo-review');void prepareSurprisePreview(draft.frame,photoUri).catch(()=>{});}}/></>;
  const visibleStep=sentConfirmation?'preview':step==='play'?(received?'replay':'preview'):step;
  const composing=['photo-review','record','record-review','preview'].includes(visibleStep);
  const titles:Record<Step,string>={choose:'Surprise Your Partner',camera:'Take a photo','photo-review':'',record:'','record-review':'',preview:'',sent:'Gift Room',replay:'Gift Room',play:'Surprise',history:'Surprise History'};
  return <View style={[s.root,composing&&{backgroundColor:SURPRISE_CREAM}]}>
    {resources}
    <View style={{flex:1}} importantForAccessibility={step==='play'||sentConfirmation?'no-hide-descendants':'auto'}>
    <View style={[s.header,{paddingTop:insets.top+12}]}>
      <BurrowBackButton light={!composing} accessibilityLabel="Back" onPress={exit} />
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.8} style={[s.title,ROOM_TITLE_STYLE,{flex:1}]}>{titles[visibleStep]}</Text>
      {visibleStep==='choose'||visibleStep==='sent'?<Pressable accessibilityRole="button" accessibilityLabel="Surprise history" style={headerActions.action} hitSlop={4} onPress={()=>void openHistory()}><Feather name="clock" size={26} color="#FFF0DA"/></Pressable>:<View style={headerActions.action}/>}
    </View>
    {visibleStep==='history'?<SurpriseHistory key={scope} scope={scope} userId={data.profile.id} name={name} hasPlus={data.hasPlus} initialTab={historyTab} onTabChange={setHistoryTab} initial={list} openingId={openingId} error={error} onEditRejected={params.history==='1'?undefined:editRejected} onSelect={item=>void loadReceived(item,true)}/>:
    visibleStep==='choose'?<SurpriseFramePicker userId={data.profile.id} frame={draft.frame} photoUri={draft.photoUri} locked={draft.locked} offers={offers} hasPlus={data.hasPlus}
      continueTitle={draft.sentId?'View sent surprise':draft.locked?'Continue sending':draft.photoUri?'Continue your surprise':'Use This Frame'}
      onSelect={frame=>{if(draft.locked||frame===draft.frame)return;persist({...draft,frame,animationId:headSurpriseAnimation(frame)?.id??10});}}
      onContinue={()=>{if(!draft.sentId&&offer?.plus_only&&!data.hasPlus){router.push('/(main)/(modals)/subscription-paywall');return;}setStep(draft.sentId?'sent':draft.photoUri?(draft.audioUri?'preview':'photo-review'):'camera');}}/>:
    visibleStep==='preview'&&intro?<View style={[flow.content,{flex:1,padding:24,paddingBottom:insets.bottom+16}]}>
      <Text style={flow.title}>Preview Your Surprise</Text><Text style={flow.copy}>Tap to see your surprise</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Preview surprise" onPress={()=>void play(true)} style={[s.center,{flex:1}]}><SurpriseGiftbox wobble/></Pressable>
      {!!error&&<Text accessibilityRole="alert" style={flow.copy}>{error}</Text>}
      <SurpriseAction dark title="Send when paired" disabled={busy} onPress={()=>void send()}/>
    </View>:
    visibleStep==='preview'?<SurpriseAnimationPicker selected={selectedAnimation} onSelect={animationId=>{
      if(draft.locked||busy||confirmLock.current)return;
      try{persist({...draft,animationId});setError('');}catch{setError('Could not save your selection. Please try again.');}
    }} onPreview={()=>void play(true)} onSend={()=>void send()} disabled={busy||confirming||sentConfirmation||step==='play'}
      price={offer||draft.locked?price:undefined} active={foreground&&focused.current&&step==='preview'&&!busy&&!confirming&&!sentConfirmation} preparing={busy&&step==='preview'} bottom={insets.bottom} error={error}/>:
    <ScrollView contentContainerStyle={[s.content,composing&&flow.content,{paddingBottom:insets.bottom+28}]} showsVerticalScrollIndicator={false}>
      {['photo-review','record','record-review'].includes(visibleStep)&&<>
        <View style={flow.intro}>{visibleStep==='photo-review'?<Text style={flow.reviewCopy}>Cute! Keep it?</Text>:<><Text style={flow.title}>Record a message</Text><Text style={flow.copy}>Say something sweet or funny to your babe, or sing a silly song!</Text></>}</View>
        <Pressable accessible={visibleStep!=='photo-review'} accessibilityRole={visibleStep==='photo-review'?undefined:'button'} accessibilityLabel={visibleStep==='photo-review'?undefined:visibleStep==='record-review'?'Play recording':recording.isRecording?'Stop recording':'Start recording'} disabled={visibleStep==='photo-review'||busy||!!draft.locked} onPress={()=>{if(visibleStep==='record-review')togglePlayback();else void(recording.isRecording?finishRecording():record());}} style={flow.hero}>
          <View pointerEvents="none" accessibilityElementsHidden={visibleStep==='photo-review'} importantForAccessibility={visibleStep==='photo-review'?'no-hide-descendants':'auto'} style={{opacity:visibleStep==='photo-review'?0:1,height:visibleStep==='photo-review'?245:315,width:315}}>
            <RecordingOrb size={315} running={visibleStep!=='photo-review'&&foreground&&focused.current&&(recording.isRecording||playing)} time={visibleStep==='photo-review'?undefined:surpriseTime(visibleStep==='record-review'?(playing?audio.currentTime*1000:duration):Math.min(60000,recording.durationMillis))}/>
          </View>
          {visibleStep==='photo-review'&&<View pointerEvents="none" style={[StyleSheet.absoluteFill,s.center]}><SurprisePortrait frame={draft.frame} uri={draft.photoUri} size={245}/></View>}
        </Pressable>
        <View style={flow.actions}>{visibleStep==='photo-review'?<>
          <SurpriseAction dark title="Retake photo" onPress={()=>setStep('camera')}/><SurpriseAction title="Continue" onPress={()=>setStep(draft.audioUri?'record-review':'record')}/>
        </>:visibleStep==='record-review'?<>
          <SurpriseAction title="Record again" onPress={()=>{pause();setStep('record');}}/>
          <SurpriseAction dark title="Continue" onPress={()=>{pause();setStep('preview');}}/>
        </>:<>
          <Text style={flow.caption}>{recording.isRecording?recording.durationMillis<10000?`${Math.ceil((10000-recording.durationMillis)/1000)} seconds until you can stop`:'Tap to stop recording':'10 seconds to 1 minute'}</Text>
          <SurpriseAction title={recording.isRecording?'Recording':'Start'} disabled={busy||!!draft.locked} onPress={()=>void(recording.isRecording?finishRecording():record())}/>
          {!!draft.audioUri&&!recording.isRecording&&<Pressable onPress={()=>setStep('record-review')}><Text style={flow.caption}>Keep previous recording</Text></Pressable>}
        </>}</View>
      </>}
      {visibleStep==='sent'&&<View style={s.success}><Text style={s.sentTitle}>{draft.sentId||job?.state==='sent'?'Surprise sent!':job?.state==='failed'?'Your surprise is saved':'Your surprise is on its way'}</Text>
        <Text accessibilityRole={job?.state==='failed'?'alert':undefined} style={s.copy}>{job?.state==='failed'?surpriseSendFailure(job):draft.sentId||job?.state==='sent'?`${name} can view your surprise once it’s ready.`:'You can keep exploring. We’ll finish sending in the background.'}</Text>
        {job?.state==='failed'&&<Button title="Retry send" onPress={()=>retrySurpriseSend(draft.key)}/>}
        {job&&canEditRejectedSurprise(job)&&<Button title="Edit surprise" onPress={()=>editRejected(draft.key)}/>}
        <View style={{height:70}}/><Button title="Back to room" onPress={()=>router.back()}/><Pressable accessibilityRole="button" onPress={()=>void newDraft()}><Text style={s.link}>Make another surprise</Text></Pressable></View>}
      {visibleStep==='replay'&&received&&<>
        <View style={s.center}><SurprisePortrait frame={frame} uri={photo} size={260}/></View><Text style={s.sentTitle}>A little love {received.sender_id===data.profile.id?`for ${name}`:`from ${name}`}</Text><Text style={s.copy}>Made just for you.</Text>
        {busy?<ActivityIndicator color="#FFF0DA"/>:media?audioBar:<Button title="Retry loading surprise" onPress={()=>void loadReceived(received)}/>}
        <Button title="Replay" disabled={!media||busy} onPress={()=>void play(true)}/><Pressable onPress={exit}><Text style={s.link}>Back to room</Text></Pressable>
      </>}
      {!!error&&<Text accessibilityRole="alert" style={[s.error,composing&&{color:'#A8442C'}]}>{error}</Text>}
    </ScrollView>}
    </View>
    {step==='play'&&!!photo&&<SurprisePlaybackOverlay visible frame={frame} uri={photo} animationId={received?.animation_id??selectedAnimation}
    portraitUri={portrait} session={playbackSession} onReady={playbackReady}
      playing={foreground&&(playing||voiceFinished)} hideClose allowImplicitDismiss onClose={exit}>{playbackPanel}</SurprisePlaybackOverlay>}
    {sentConfirmation&&<ScreenOverlay visible transparent onRequestClose={()=>{setSentConfirmation(false);void newDraft();}}>
      <SurpriseCard title="Surprise Sent!" copy={`${name} can view your surprise once it’s ready.`}>
        <View style={s.center}><View style={{padding:8}}><SurprisePortrait frame={draft.frame} uri={draft.photoUri} size={104}/></View></View>
        <SurpriseAction dark title="Done" onPress={()=>{setSentConfirmation(false);void newDraft();}}/>
      </SurpriseCard>
    </ScreenOverlay>}
  </View>;
}
const serif=Platform.OS==='ios'?'Georgia':'serif';
const flow=StyleSheet.create({content:{paddingHorizontal:26,gap:18},intro:{paddingTop:32,gap:26},title:{fontSize:30,lineHeight:37,fontWeight:'800',textAlign:'center',color:SURPRISE_INK},copy:{fontSize:18,lineHeight:27,textAlign:'center',color:SURPRISE_INK},reviewCopy:{fontSize:30,lineHeight:37,fontWeight:'700',textAlign:'center',color:'#261A12'},hero:{flex:1,minHeight:240,alignItems:'center',justifyContent:'center',paddingVertical:26},actions:{gap:18,paddingTop:12},caption:{fontSize:17,lineHeight:24,textAlign:'center',color:SURPRISE_INK},playbackClock:{position:'absolute',left:0,right:0,alignItems:'center',gap:6},playbackTime:{color:'#FFF',fontSize:18,fontWeight:'700',textAlign:'center'},stopPreview:{...StyleSheet.absoluteFillObject,justifyContent:'flex-end',paddingBottom:38}});
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#492817'},center:{alignItems:'center',justifyContent:'center'},header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',padding:20,gap:12},title:{fontFamily:serif,fontWeight:'700',fontSize:23,color:'#FFF5E5',textAlign:'center'},content:{padding:20,gap:16,flexGrow:1,maxWidth:520,width:'100%',alignSelf:'center'},ink:{color:'#573C2B'},copy:{fontSize:15,lineHeight:22,color:'#FFF0DA',textAlign:'center'},small:{fontSize:12,lineHeight:18,color:'#E9CFB1',textAlign:'center'},sectionTitle:{fontFamily:serif,fontSize:23,fontWeight:'700',color:'#FFF0DA',textAlign:'center'},grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:10},frame:{width:'31%',alignItems:'center',borderWidth:1.5,borderColor:'transparent',borderRadius:17,paddingBottom:8,backgroundColor:'#F6EAD8'},selected:{borderColor:'#FDC56D'},check:{position:'absolute',right:5,top:5,backgroundColor:'#4A2917',borderRadius:12,padding:4},button:{backgroundColor:'#FFF0DA',minHeight:56,borderRadius:30,alignItems:'center',justifyContent:'center',paddingHorizontal:20},lightButton:{backgroundColor:'#F9EAD6'},buttonText:{fontFamily:serif,fontWeight:'700',fontSize:18,color:'#4A2917',textAlign:'center'},link:{fontSize:15,color:'#FFD0A4',textAlign:'center',padding:10},audioBar:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:'#F3E6D3',borderRadius:24,padding:14},play:{padding:6},wave:{flex:1,minHeight:45,minWidth:112,alignSelf:'stretch',flexDirection:'row',alignItems:'center',justifyContent:'center',gap:2},record:{width:82,height:82,borderRadius:41,backgroundColor:'#FFF0DA',alignItems:'center',justifyContent:'center',alignSelf:'center',marginTop:10},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-around'},preview:{height:175,borderRadius:22,overflow:'hidden'},success:{flex:1,alignItems:'stretch',justifyContent:'center',gap:24},sentTitle:{fontFamily:serif,fontSize:30,fontWeight:'700',textAlign:'center',color:'#FFF0DA'},history:{flexDirection:'row',alignItems:'center',gap:10,padding:12,borderRadius:20,backgroundColor:'#F4E7D4'},historyTitle:{fontWeight:'700',color:'#54331F',fontSize:15},error:{color:'#FFAD99',textAlign:'center',fontSize:14,lineHeight:21},playPanel:{position:'absolute',bottom:0,left:0,right:0,backgroundColor:'#FFF8EC',borderTopLeftRadius:32,borderTopRightRadius:32,padding:22,gap:10},progress:{height:4,borderRadius:2,backgroundColor:'#E7D2BC',overflow:'hidden'},progressFill:{height:4,backgroundColor:'#C96040'}});
