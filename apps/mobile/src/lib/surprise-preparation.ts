import { useSyncExternalStore } from 'react';
import { createAudioPlayer } from 'expo-audio';
import { loadSurpriseMedia, type Surprise } from './surprise-api';
import { sessionEpoch, subscribeSessionIdentity } from './session-lifecycle';
import { prepareBurrowImages } from './prepared-burrow-images';
import { SURPRISE_FRAME_OPTIONS } from './surprise-frame-assets';
import {headSurpriseAnimation, surpriseAnimationId, SURPRISE_SEASONAL_FIRST_ID} from '@novame/domain';
import { clearSurpriseMediaScope, invalidateSurpriseMedia, pinSurpriseMedia, rememberSurprisePortrait,removeLegacySurpriseMedia, type SurpriseMedia } from './surprise-media-cache';
import { renderSurprisePortrait } from './surprise-portrait-renderer';
import { canReadCachedSurprise } from './surprise-history-cache';
import { prepareSurpriseBitmap } from './prepared-surprise-bitmap';
import { prepareSurpriseSeasonalArt } from './surprise-seasonal-assets';

export const SURPRISE_STARTUP_WINDOW_MS=5000;
type NativePlayer=ReturnType<typeof createAudioPlayer>;
type WarmAudio={player:NativePlayer;users:number;retired:boolean};
type Prepared={item:Surprise;media:SurpriseMedia;audio?:WarmAudio;windowAnimation?:number};
const ready=new Map<string,Prepared>(),flights=new Map<string,Promise<Prepared>>();
const reservations=new Map<string,number>();
const listeners=new Set<()=>void>();let scope='',generation=0,revision=0;
const emit=()=>{revision++;listeners.forEach(fn=>fn());};
const reservationKey=(expected:string,id:string)=>`${generation}:${expected}:${id}`;
function audioReady(audio:WarmAudio|undefined){try{
 if(!audio||audio.retired)return false;
 const status=audio.player.currentStatus;
 // Android's isLoaded getter becomes false at EOF, but its native status
 // correctly reports the finished local clip as loaded and seekable.
 return status?.playbackState!=='error'&&(audio.player.isLoaded||status?.isLoaded)&&audio.player.duration>0;
}catch{return false;}}
function retire(audio:WarmAudio|undefined){if(!audio)return;audio.retired=true;try{audio.player.pause();}catch{}if(!audio.users)try{audio.player.remove();}catch{}}
/** A leased player survives cache eviction until its view unsubscribes. It is
 * already loaded at Receive, rather than throwing away the validation player
 * and making the route construct/decode the same clip again. */
export function acquirePreparedSurpriseAudio(expected:string,id:string){
  const audio=preparedSurprise(expected,id)?.audio;if(!audioReady(audio))return undefined;
  audio!.users++;let released=false;
  return{player:audio!.player,release(){if(released)return;released=true;audio!.users--;
    if(!audio!.users){try{audio!.player.pause();}catch{}if(audio!.retired)try{audio!.player.remove();}catch{}}
  }};
}
/** Reserve before preparation/eviction, then hand a live lease to this tap.
 * Cached media is not a promise that a native player still exists. */
export async function prepareSurprisePlayback(expected:string,item:Surprise){
 if(expected!==scope)throw Error('pair_changed');
 if(!canReadCachedSurprise(expected,item.id))throw Error('history_limit');
 const key=reservationKey(expected,item.id),own=generation,epoch=sessionEpoch();
 const [user,,pair]=expected.split(':'),unpin=pinSurpriseMedia(user,pair,item.id);let retained=false;
 reservations.set(key,(reservations.get(key)??0)+1);
 try{
  const prepared=await prepareSurprise(expected,item);
  if(own!==generation||epoch!==sessionEpoch()||scope!==expected)throw Error('pair_changed');
  const audioLease=acquirePreparedSurpriseAudio(expected,item.id);
  if(!audioLease)throw Error('audio_not_ready');
  retained=true;let released=false;
  return {prepared,audioLease:{player:audioLease.player,release(){if(released)return;released=true;audioLease.release();unpin();}}};
 }finally{if(!retained)unpin();const count=(reservations.get(key)??1)-1;if(count>0)reservations.set(key,count);else reservations.delete(key);}
}
export function useSurprisePreparation(){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn);};},()=>revision,()=>revision);}
export function setSurprisePreparationScope(next:string){
  if(next===scope)return;
  const previous=scope;scope=next;generation++;reservations.clear();for(const row of ready.values())retire(row.audio);ready.clear();emit();
  if(next){const [user,,pair]=next.split(':');void removeLegacySurpriseMedia(user,pair).catch(()=>{});}
  if(previous){const [user,,pair]=previous.split(':');void clearSurpriseMediaScope(user,pair).catch(()=>{});}
}
export const preparedSurprise=(expected:string,id:string)=>scope===expected?ready.get(id):undefined;
export function isSurpriseWindowReady(expected:string,id:string){
 const row=preparedSurprise(expected,id);
 return !!row&&row.windowAnimation===surpriseAnimationId(row.item.animation_id)&&audioReady(row.audio);
}

/** Only the latest incoming Window message also warms its actual scene decoder. */
export async function prepareSurpriseWindowOpening(expected:string,item:Surprise){
 const prepared=await prepareSurprise(expected,item);
 const animation=surpriseAnimationId(prepared.item.animation_id);
 if(prepared.windowAnimation===animation)return;
 if(animation>=10)await Promise.all([
  prepareSurpriseBitmap(prepared.media.portraitUri??prepared.media.photoUrl),
  prepareSurpriseSeasonalArt(animation-SURPRISE_SEASONAL_FIRST_ID),
 ]);
 if(preparedSurprise(expected,item.id)!==prepared||surpriseAnimationId(prepared.item.animation_id)!==animation)return;
 prepared.windowAnimation=animation;emit();
}
/** Decode without playing or stealing audio focus. A truncated/unplayable file
 * must never produce a Receive prompt followed by an empty surprise. */
export async function inspectSurpriseAudio(uri:string):Promise<number>{
  const player=createAudioPlayer(uri,{keepAudioSessionActive:false});
  try{return await audioDuration(player);}finally{try{player.remove();}catch{}}
}
async function audioDuration(player:NativePlayer):Promise<number>{
    return await new Promise<number>((resolve,reject)=>{
      let listener:{remove:()=>void}|undefined,settled=false;
      const finish=(error?:Error)=>{if(settled)return;settled=true;clearTimeout(timer);listener?.remove();error?reject(error):resolve(Math.round(player.duration*1000));};
      const timer=setTimeout(()=>finish(Error('audio_not_ready')),4000);
      listener=player.addListener('playbackStatusUpdate',status=>{
        if(status.playbackState==='error')finish(Error('audio_invalid'));
        else if(status.isLoaded&&status.duration>0)finish();
      });
      if(player.isLoaded&&player.duration>0)finish();
    });
}
export function prepareSurprise(expected:string,item:Surprise):Promise<Prepared>{
  if(expected!==scope)return Promise.reject(Error('pair_changed'));
  const cached=ready.get(item.id);
  // Metadata can arrive after old disk/bootstrap data. Refresh the identifier
  // without discarding the same immutable photo, decoded portrait or player.
  if(cached)cached.item={...cached.item,...item,animation_id:item.animation_id??cached.item.animation_id,opened_at:item.opened_at??cached.item.opened_at};
  if(audioReady(cached?.audio))return Promise.resolve(cached!);
  const token=`${expected}:${item.id}`;const pending=flights.get(token);if(pending)return pending;
  const [user,,pair]=expected.split(':'),own=generation,epoch=sessionEpoch();
  const unpin=pinSurpriseMedia(user,pair,item.id);
  const task=(async()=>{
    const media=cached?.media??await loadSurpriseMedia(user,pair,item.id);
    if(cached?.audio)retire(cached.audio);
    const frame=SURPRISE_FRAME_OPTIONS.find(f=>f.id===item.frame);
    let portraitUri:string|undefined;const audio:WarmAudio={player:createAudioPlayer(media.audioUrl,{updateInterval:100,keepAudioSessionActive:false}),users:0,retired:false};
    let retained=false;
    try{
      [portraitUri]=await Promise.all([headSurpriseAnimation(item.frame)?media.photoUrl:media.portraitUri??renderSurprisePortrait(item.frame,media.photoUrl,()=>own===generation),audioDuration(audio.player)]);
      if(frame&&!portraitUri)throw Error('portrait_not_ready');
      await prepareBurrowImages(portraitUri?[{uri:portraitUri}]:[{uri:media.photoUrl},...(frame?[frame.source]:[])],512);
    if(own!==generation||epoch!==sessionEpoch()||scope!==expected)throw Error('pair_changed');
    if(portraitUri){media.portraitUri=portraitUri;if(!headSurpriseAnimation(item.frame))void rememberSurprisePortrait(user,pair,item.id).catch(()=>{});}
    const result={item,media,audio};ready.delete(item.id);ready.set(item.id,result);retained=true;
    // Native decoded images already have their own bounded shared cache.
    while(ready.size>12){const oldest=[...ready.keys()].find(id=>!reservations.has(reservationKey(expected,id))&&!ready.get(id)?.audio?.users);if(!oldest)break;retire(ready.get(oldest)?.audio);ready.delete(oldest);}
    let idle=[...ready.values()].filter(row=>row.audio&&!row.audio.users&&!reservations.has(reservationKey(expected,row.item.id)))
      .sort((a,b)=>Number(a.item.recipient_id===user&&!a.item.opened_at)-Number(b.item.recipient_id===user&&!b.item.opened_at));
    while(idle.length>3){const row=idle.shift()!;retire(row.audio);row.audio=undefined;}
    emit();return result;
    }finally{if(!retained)retire(audio);}
  })().catch(async error=>{
    // A slow native decoder is not evidence that the durable photo/voice pair
    // is damaged. Retrying must reuse those files instead of downloading again.
    if(error?.message==='audio_invalid'&&own===generation)await invalidateSurpriseMedia(user,pair,item.id).catch(()=>{});
    throw error;
  }).finally(()=>{unpin();if(flights.get(token)===task)flights.delete(token);});
  flights.set(token,task);return task;
}
subscribeSessionIdentity(()=>{scope='';generation++;reservations.clear();for(const row of ready.values())retire(row.audio);ready.clear();flights.clear();emit();});
