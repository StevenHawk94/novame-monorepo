import {syncAnniversary} from './relationship-anniversary';
import {AppState} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {apiClient} from './api';
import {withDeadline} from './async-lifecycle';
import {getBurrowSnapshot,subscribeBurrowSnapshot,enqueuePlushiePhoto,refreshBurrowAfterCurrent} from './burrow-store';
import {sessionUserId,sessionEpoch} from './session-lifecycle';
import {readStarter,writeStarter} from './onboarding-gifts';
import {invalidateRoomPhotoCache,loadRoomPhoto} from './burrow-room-photo-cache';
import {sendSurprise,normalizeSurpriseDraftFiles,releaseSurpriseFile} from './surprise-api';
import {uploadSurpriseInBackground} from './surprise-send-transport';
import {keepSentSurpriseMedia} from './surprise-media-cache';
import {rememberSurprises} from './surprise-history-cache';
import {syncProfileAvatar} from './avatar-upload-queue';

const running=new Map<string,Promise<void>>();
export function deliverStarter(owner:string){
  const existing=running.get(owner);
  if(existing)return existing;
  const work=deliver(owner).finally(()=>running.delete(owner));
  running.set(owner,work);
  return work;
}
async function deliver(owner:string){
  const epoch=sessionEpoch();
  const current=()=>epoch===sessionEpoch()&&owner===sessionUserId();
  const gift=readStarter(owner);
  if(!gift||!current())return;
  const snapshot=getBurrowSnapshot(),data=snapshot.data;
  const paired=data?.profile.id===owner&&data.pairAccessVerified&&!snapshot.pairInvalidated&&data.partner?.id&&data.pairVersion;
  if(paired&&!gift.destination&&(gift.photo||gift.submitted)){
    gift.destination={partner:data.partner!.id,version:data.pairVersion!};
    writeStarter(owner,{destination:gift.destination});
  }
  if(!gift.confirmed){
    const receipt=await withDeadline(apiClient.post<{toyId:string}>('/api/vnext/onboarding',{action:'starter',toyId:gift.toyId}));
    if(!current())return;
    if(!receipt.toyId)throw Error('starter_receipt_missing');
    writeStarter(owner,{confirmed:true,toyId:receipt.toyId,...(gift.toyId!==receipt.toyId?{photo:undefined,photoKey:undefined}:{})});
    void refreshBurrowAfterCurrent().catch(()=>{});
    if(gift.toyId!==receipt.toyId)return;
  }
  const matches=()=>{
    const state=getBurrowSnapshot(),live=state.data;
    return current()&&!state.pairInvalidated&&live?.pairAccessVerified&&live.profile.id===owner&&live.partner?.id===gift.destination?.partner&&live.pairVersion===gift.destination?.version;
  };
  if(!paired||!matches())return;
  const results=await Promise.allSettled([
    (async()=>{
      if(!gift.photo||!gift.photoKey)return;
      const latest=data.roomPhotos.find(p=>p.ownerId===owner&&p.kind==='doll'&&p.toyId===gift.toyId);
      if(latest&&latest.id!==gift.photo.id){
        // A pending replacement can still roll back to the starter face.
        if(latest.id.startsWith('local-plushie-'))return;
        writeStarter(owner,{photo:undefined,photoKey:undefined});
        invalidateRoomPhotoCache(gift.photo);
        return;
      }
      const file=await loadRoomPhoto(gift.photo);
      const bytes=await FileSystem.readAsStringAsync(file,{encoding:FileSystem.EncodingType.Base64});
      if(!matches())return;
      await enqueuePlushiePhoto(data!,owner,gift.toyId,bytes,gift.photoKey);
      // Keep the independent starter original until a server photo appears.
      // A durable outbox handoff is not a remote media receipt.
    })(),
    (async()=>{
      if(gift.submitted&&!gift.delivered&&gift.studio&&matches()){
        const {enqueueStudio,syncStudio,studioRows}=await import('./studio-gifts');
        const destination={owner,...gift.destination!};
        if(!matches())return;
        enqueueStudio(destination,gift.studio);
        await syncStudio(destination);
        if(matches()&&studioRows(destination).some(row=>row.key===gift.studio!.key&&row.id))writeStarter(owner,{delivered:true,studio:undefined});
        return;
      }
      if(!gift.submitted||gift.delivered||!gift.surprise||!matches())return;
      const draft=normalizeSurpriseDraftFiles({...gift.surprise,partnerId:gift.destination!.partner,pairVersion:gift.destination!.version});
      const receipt=await sendSurprise(draft,async (body,key)=>{
        try {
          return await uploadSurpriseInBackground(body,key);
        } catch (error) {
          // A native background session may fail before the HTTP response. Replay
          // the identical payload only while this account and relationship are live.
          if ((error as {status?:number})?.status || AppState.currentState!=='active' || !matches()) throw error;
          return withDeadline(apiClient.post<{id:string;sentAt?:string}>('/api/vnext/surprise',body),60_000);
        }
      },undefined,false,true);
      if(!receipt.id)throw Error('surprise_receipt_missing');
      if(!current())return;
      writeStarter(owner,{delivered:true,surprise:undefined});
      if(matches()){
        await keepSentSurpriseMedia(owner,draft.pairVersion,receipt.id,draft.photoUri!,draft.audioUri!).catch(()=>{});
        if(matches())rememberSurprises([owner,draft.partnerId,draft.pairVersion].join(':'),[{id:receipt.id,sender_id:owner,recipient_id:draft.partnerId,frame:draft.frame,animation_id:17,duration_ms:draft.durationMs!,sent_at:receipt.sentAt??new Date().toISOString(),opened_at:null}]);
      }
      await Promise.all([releaseSurpriseFile(draft.photoUri),releaseSurpriseFile(draft.audioUri)]);
    })(),
  ]);
  for(const result of results)if(result.status==='rejected')throw result.reason;
}
export function startStarterDelivery(){
  let scope='';
  const run=()=>{
    const owner=sessionUserId();
    if(AppState.currentState!=='active'||!owner)return;
    const {data,pairInvalidated}=getBurrowSnapshot();
    if(!pairInvalidated&&data?.profile.id===owner&&data.pairAccessVerified&&data.partner&&data.pairVersion){
      const scope={owner,partner:data.partner.id,version:data.pairVersion};
      void import('./studio-gifts').then(module=>module.syncStudio(scope)).catch(()=>{});
    }
    void syncAnniversary(owner).catch(()=>{});
    void deliverStarter(owner).catch(()=>{});
  };
  const changed=()=>{
    const {data,pairInvalidated}=getBurrowSnapshot();
    const next=data?.pairAccessVerified&&!pairInvalidated?JSON.stringify([data.profile.id,data.partner?.id,data.pairVersion]):'';
    if(next===scope)return;
    scope=next;run();
    if(data?.pairAccessVerified&&data.partner&&!pairInvalidated)void syncProfileAvatar(data.profile.id);
  };
  const off=subscribeBurrowSnapshot(changed);
  const app=AppState.addEventListener('change',state=>{if(state==='active')run();});
  const timer=setInterval(run,30000);
  changed();run();
  return ()=>{off();app.remove();clearInterval(timer);};
}
