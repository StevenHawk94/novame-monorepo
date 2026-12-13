import * as FS from 'expo-file-system/legacy';
import {randomUUID,CryptoDigestAlgorithm,digestStringAsync} from 'expo-crypto';
import {useSyncExternalStore} from 'react';
import {storage} from './storage';
import {kStudioGiftArchive,kStudioGiftDevice} from '@/shared/storage/keys';
import {SURPRISE_MEDIA_DIRECTORY,waitForSurpriseCleanup} from '@/shared/storage/artifacts';
import {sessionEpoch,sessionUserId} from './session-lifecycle';
import {apiClient} from './api';
import {getBurrowSnapshot,refreshBurrow} from './burrow-store';
import {confirmSentRoomQuest} from './quest-progress-store';
import {projectCoinSpend,rejectCoinSpend,settleCoinSpend} from './coin-reward-store';
import {prepareSurpriseBitmap} from './prepared-surprise-bitmap';
import type {CoinWalletState} from './coin-reward-ledger';

export type StudioDesign={frame:string;background:string;motion:string;caption:string};
export type StudioScope={owner:string;partner:string;version:string};
export type StudioRow=StudioDesign & {key:string;file:string;starter:boolean;expectedPrice?:number;id?:string;sentAt?:string;received:boolean;
  pendingAck?:boolean;opened?:boolean;pendingOpen?:boolean;backedUp?:boolean;rejected?:string};
type Receipt={id:string;sentAt:string;wallet?:{balance:number;version:number};coinState?:CoinWalletState};
type Remote={id:string;sender_id:string;recipient_id:string;sent_at:string;opened_at:string|null;digest:string};
const endpoint='/api/vnext/surprise-studio';
const listeners=new Set<()=>void>();
let revision=0;
const subscribe=(cb:()=>void)=>{listeners.add(cb);return ()=>{listeners.delete(cb);};};
export const useStudioRevision=()=>useSyncExternalStore(subscribe,()=>revision,()=>0);
const scopeKey=(s:StudioScope)=>kStudioGiftArchive.keyFor([s.owner,s.partner,s.version].join(':'));
export function studioRows(s:StudioScope):StudioRow[]{return JSON.parse(storage.getString(scopeKey(s))??'[]');}
function put(s:StudioScope,row:StudioRow){
  if(s.owner!==sessionUserId())throw Error('session_changed');
  const rows=studioRows(s),ix=rows.findIndex(r=>r.key===row.key);
  if(ix<0)rows.unshift(row);else rows[ix]={...rows[ix],...row};
  storage.set(scopeKey(s),JSON.stringify(rows));revision++;listeners.forEach(fn=>fn());
}
function patch(scope:StudioScope,key:string,change:Partial<StudioRow>){
  const latest=studioRows(scope).find(row=>row.key===key);
  if(latest)put(scope,{...latest,...change});
}
function device(){
  let id=storage.getString(kStudioGiftDevice.name);
  if(!id){id=randomUUID();storage.set(kStudioGiftDevice.name,id);}
  return id;
}
export function studioUri(file:string){if(!SURPRISE_MEDIA_DIRECTORY||!/^[-a-f0-9]{36}\.webp$/.test(file))throw Error('invalid_gift_file');return SURPRISE_MEDIA_DIRECTORY+"studio/"+file;}
export async function saveStudioPhoto(photo:string){
  const epoch=sessionEpoch(),file=randomUUID()+'.webp',uri=studioUri(file);
  await waitForSurpriseCleanup();
  await FS.makeDirectoryAsync(SURPRISE_MEDIA_DIRECTORY+"studio/",{intermediates:true});
  await FS.writeAsStringAsync(uri,photo,{encoding:FS.EncodingType.Base64});
  if(epoch!==sessionEpoch()){await FS.deleteAsync(uri,{idempotent:true});throw Error('session_changed');}
  return file;
}
export function enqueueStudio(s:StudioScope,row:StudioRow){
  if(!live(s,sessionEpoch()))throw Error('pair_changed');
  if(!studioRows(s).some(r=>r.key===row.key)){
    put(s,row);
    if(running.has(scopeKey(s)))resync.add(scopeKey(s));
    if(!row.starter)projectCoinSpend('studio:'+row.key,row.expectedPrice??100);
  }
}
export function retryStudioGift(scope:StudioScope,key:string) {
  if (!live(scope,sessionEpoch())) return false;
  const row=studioRows(scope).find(gift=>gift.key===key);
  if (!row || row.id || row.received || row.starter || row.rejected!=='economic_domain_mismatch') return false;
  patch(scope,key,{rejected:undefined});
  if (running.has(scopeKey(scope))) resync.add(scopeKey(scope));
  void syncStudio(scope).catch(()=>{});
  return true;
}
function live(s:StudioScope,epoch:number){
  const {data,pairInvalidated}=getBurrowSnapshot();
  return sessionEpoch()===epoch&&sessionUserId()===s.owner&&!pairInvalidated&&data?.pairAccessVerified
    &&data.partner?.id===s.partner&&data.pairVersion===s.version;
}
const running=new Map<string,Promise<void>>();
const resync=new Set<string>();
export function syncStudio(s:StudioScope){
  const key=scopeKey(s),pending=running.get(key);if(pending)return pending;
  const task=Promise.resolve().then(async()=>{
    try{
      do{
        resync.delete(key);
        await sync(s);
      }while(resync.has(key));
    }finally{
      resync.delete(key);
      running.delete(key);
    }
  });
  running.set(key,task);
  return task;
}
async function sync(s:StudioScope){
  const epoch=sessionEpoch();
  const check=()=>{if(!live(s,epoch))throw Error('pair_changed');};
  check();
  for(const row of studioRows(s)){
    check();
    if(!row.id&&!row.rejected){
      if(!row.starter)projectCoinSpend('studio:'+row.key,row.expectedPrice??100);
      const photo=await FS.readAsStringAsync(studioUri(row.file),{encoding:FS.EncodingType.Base64});check();
      let receipt:Receipt;
      try{
        receipt=await apiClient.post<Receipt>(endpoint,{action:'send',version:1,partnerId:s.partner,pairVersion:s.version,
          key:row.key,starter:row.starter,expectedPrice:row.starter?0:(row.expectedPrice??100),frame:row.frame,background:row.background,motion:row.motion,caption:row.caption,photo});
      }catch(error){
        check();const code=(error as {body?:{error?:string}}).body?.error;
        if(code&&['insufficient_balance','ineligible','not_for_sale','price_changed','plus_required','idempotency_conflict','economic_domain_mismatch'].includes(code)){
          patch(s,row.key,{rejected:code});if(!row.starter)rejectCoinSpend('studio:'+row.key);
          if(['price_changed','plus_required','not_for_sale'].includes(code))void refreshBurrow({silent:true}).catch(()=>{});
        }
        else throw error;
        continue;
      }
      check();if(!receipt.id)throw Error('missing_receipt');
      patch(s,row.key,{id:receipt.id,sentAt:receipt.sentAt});
      if(!row.starter)settleCoinSpend('studio:'+row.key,receipt.wallet,receipt.coinState);
      confirmSentRoomQuest('send_meme',s.owner,s.version,receipt.id,receipt.sentAt);
    }
    if(row.pendingAck&&row.id){await apiClient.post(endpoint,{action:'ack',id:row.id,device:device()});check();patch(s,row.key,{pendingAck:false});}
    if(row.pendingOpen&&row.id){await apiClient.post(endpoint,{action:'open',id:row.id,device:device()});check();patch(s,row.key,{pendingOpen:false});}
    const plus=getBurrowSnapshot().data?.hasPlus;
    if(!plus&&row.backedUp)patch(s,row.key,{backedUp:false});
    if(plus&&row.id&&!row.backedUp){
      const photo=await FS.readAsStringAsync(studioUri(row.file),{encoding:FS.EncodingType.Base64});check();
      await apiClient.post(endpoint,{action:'backup',id:row.id,version:1,frame:row.frame,background:row.background,motion:row.motion,caption:row.caption,photo});
      check();patch(s,row.key,{backedUp:true});
    }
  }
  let cursor='';
  for(;;){
    check();
    const page=await apiClient.get<{items:Remote[]}>(endpoint+cursor);check();
    for(const item of page.items){
      if(studioRows(s).some(r=>r.id===item.id))continue;
      let link:{url:string;digest:string};
      try{
        link=await apiClient.get<typeof link>(endpoint+'?id='+encodeURIComponent(item.id)+'&device='+device());
      }catch(error){
        const code=(error as {body?:{error?:string}}).body?.error;
        if(code==='not_found'||code==='lease_busy')continue;
        throw error;
      }
      check();
      const res=await fetch(link.url);if(!res.ok)throw Error('gift_download_failed');
      const raw=await res.text();
      if(await digestStringAsync(CryptoDigestAlgorithm.SHA256,raw)!==item.digest||link.digest!==item.digest)throw Error('gift_integrity');
      const payload=JSON.parse(raw);check();
      const file=await saveStudioPhoto(payload.photo);
      try{
        await prepareSurpriseBitmap(studioUri(file));check();
        const received=item.recipient_id===s.owner;
        const row={key:item.id,id:item.id,file,starter:false,frame:payload.frame,background:payload.background,motion:payload.motion,
          caption:payload.caption,received,sentAt:item.sent_at,pendingAck:received,opened:!!item.opened_at};
        put(s,row);
      }catch(error){await FS.deleteAsync(studioUri(file),{idempotent:true});throw error;}
      if(item.recipient_id===s.owner){
        await apiClient.post(endpoint,{action:'ack',id:item.id,device:device()});check();
        const row=studioRows(s).find(r=>r.id===item.id)!;patch(s,row.key,{pendingAck:false});
      }
    }
    if(page.items.length<50)return;
    const last=page.items[page.items.length-1];
    cursor='?before='+encodeURIComponent(last.sent_at)+'&beforeId='+last.id;
  }
}
export function markStudioOpened(s:StudioScope,row:StudioRow){
  if(!row.received||studioRows(s).find(r=>r.key===row.key)?.opened)return;
  patch(s,row.key,{opened:true,pendingOpen:true});
  if(running.has(scopeKey(s)))resync.add(scopeKey(s));
  void syncStudio(s).catch(()=>{});
}

// Only prepare local artifacts during the hold. Playback and the read receipt belong to the recipient screen.
export async function warmStudioReceipt(scope:string,id:string,width:number,height:number,reduce:boolean){
  const [owner,partner,version]=scope.split(':');
  const identity={owner,partner,version},epoch=sessionEpoch();
  if(!live(identity,epoch))return;
  const row=studioRows(identity).find(item=>item.received&&item.id===id);
  if(!row)return;
  if(row.background.startsWith('BG-')){
    const {prepareStudioPlayer}=await import('./prepare-studio-player');
    await prepareStudioPlayer();
    return;
  }
  const templates=(await import('@novame/domain/src/studio-templates.json')).default;
  const template=templates.find(item=>item.id===row.background);
  if(!template)return;
  const [photo,{prepareSurpriseCatalogFirstFrame}]=await Promise.all([
    FS.readAsStringAsync(studioUri(row.file),{encoding:FS.EncodingType.Base64}),import('./surprise-catalog-first-frame')
  ]);
  if(live(identity,epoch))await prepareSurpriseCatalogFirstFrame({
    animationId:template.animationId,width,height,reduce,uri:'data:image/webp;base64,'+photo
  });
}

export function latestStudioReceived(scope:string,target?:string){
  const [owner,partner,version]=scope.split(':');
  if(!owner||!partner||!version||owner!==sessionUserId())return undefined;
  const row=studioRows({owner,partner,version}).filter(r=>r.received&&r.id&&r.sentAt&&(!target||r.id===target))
    .sort((a,b)=>b.sentAt!.localeCompare(a.sentAt!))[0];
  return row?{id:row.id!,background:row.background,sent_at:row.sentAt!,opened_at:row.opened?row.sentAt:null}:undefined;
}
