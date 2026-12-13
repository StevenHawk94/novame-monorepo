import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { ApiError } from '@novame/api-client';
import { DOODLE_PAID_COINS, isDoodleV3, type DoodleHistoryItem, type DoodleQuote, type DoodleQuoteV3, type DoodleWork } from '@novame/domain';
import { confirmSentRoomQuest } from './quest-progress-store';
import { apiClient } from './api';
import { getBurrowSnapshot, subscribeBurrowSnapshot, useBurrowSelector } from './burrow-store';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { storage } from './storage';
import { kDoodleHistory, kDoodleOutbox, kDoodleSaved, kDoodleWork } from '@/shared/storage';
import { syncCoinWallet } from './coin-reward-store';
import type { CoinWallet } from './coin-reward-ledger';
import { cachedRoomPhotoUri, invalidateRoomPhotoCache, keepRoomPhotoPreview } from './burrow-room-photo-cache';
import { archiveDoodle, archivedDoodle, doodleArchive, updateArchivedDoodle } from './doodle-archive';
import { showBurrowToast } from './burrow-toast';
import { clearDoodleDraft } from './doodle-draft';

const path='/api/vnext/doodle';
const jpeg='data:image/jpeg;base64,';
export type LocalDoodle = DoodleWork & { photoUri?:string };
export type SavedDoodle = DoodleWork & { id:string; savedAt:string; owner:string };

export function readSavedDoodle(owner:string|null|undefined):SavedDoodle|null{
  const saved=readStored<SavedDoodle>(kDoodleSaved.name);
  return owner&&saved?.owner===owner?saved:null;
}
export function savePrivateDoodle(saved:SavedDoodle){
  if(saved.owner!==sessionUserId())throw Error('session_changed');
  if(saved.drawing.version===3){
    archiveDoodle(saved.owner,{id:saved.id,sentAt:saved.savedAt,direction:'sent',private:true,
      pair:'',partner:'',hasPhoto:!!saved.photo,unread:false,mode:saved.drawing.mode},saved);
    return;
  }
  storage.set(kDoodleSaved.name,JSON.stringify(saved));
}
function photoKey(scope:string,id:string){
  return {id:`doodle-${scope}-${id}`,updatedAt:'1'};
}
function removeWork(scope:string,id:string){
  try{
    storage.remove(workKey(scope,id));
    const key=photoKey(scope,id);
    if(cachedRoomPhotoUri(key))invalidateRoomPhotoCache(key);
  }catch{ /* History membership still controls access if disk cleanup fails. */ }
}
async function prepareWorkPhoto(scope:DoodleScope,id:string,work:DoodleWork,epoch:number):Promise<LocalDoodle>{
  if(!work.photo)return work;
  const {decodeNativeImage}=await import('./native-image-decoder');
  if(!isCurrent(scope,epoch))throw Error('pair_changed');
  const key=photoKey(identity(scope),id);
  const photoUri=await keepRoomPhotoPreview(key,jpeg+work.photo);
  try{
    if(!isCurrent(scope,epoch))throw Error('pair_changed');
    const decoded=await decodeNativeImage({uri:photoUri},{maxWidth:720,maxHeight:720});
    decoded.release();
    if(!isCurrent(scope,epoch))throw Error('pair_changed');
    return {drawing:work.drawing,photo:null,photoUri};
  }catch(error){
    if(epoch===sessionEpoch())invalidateRoomPhotoCache(key);
    throw error;
  }
}

export type DoodleScope={owner:string;partner:string;pair:string};
type History={scope:string;items:DoodleHistoryItem[];quote:DoodleQuote;v3?:DoodleQuoteV3;ready:string[];seenPending:string[]};
export type DoodleIntent=DoodleWork & DoodleScope & {id:string;price:number;editorDraftId?:string};
type Receipt={id:string;sentAt:string;quote?:DoodleQuoteV3;price?:number;wallet?:CoinWallet|null};

const identity=(scope:DoodleScope)=>[scope.owner,scope.partner,scope.pair].join(':');
const stateScope=(state:ReturnType<typeof getBurrowSnapshot>)=>{
  const d=state.data;
  return state.pairInvalidated||!d?.partner?.id||!d.pairVersion||d.profile.id!==sessionUserId()
    ?null:{owner:d.profile.id,partner:d.partner.id,pair:d.pairVersion};
};
const scopeEqual=(a:DoodleScope|null,b:DoodleScope|null)=>a?.owner===b?.owner&&a?.partner===b?.partner&&a?.pair===b?.pair;
export const useDoodleScope=()=>useBurrowSelector(stateScope,scopeEqual);
function isCurrent(scope:DoodleScope,epoch:number){
  return sessionEpoch()===epoch&&scopeEqual(stateScope(getBurrowSnapshot()),scope);
}
function readStored<T>(key:string):T|null{
  try {return JSON.parse(storage.getString(key)??'null');} catch{return null;}
}

let cache:History|null=null;
let hydrated=false;
let fetching:{scope:string;promise:Promise<void>}|null=null;
let sending:{id:string;promise:Promise<Receipt>}|null=null;
let lastFetch=0;
const watchers=new Set<()=>void>();
function notify(){watchers.forEach(watcher=>watcher());}
function subscribe(watcher:()=>void){watchers.add(watcher);return()=>{watchers.delete(watcher);};}
function historyFor(scope:DoodleScope|null){
  if(!scope)return null;
  if(!hydrated){cache=readStored<History>(kDoodleHistory.name);hydrated=true;}
  return cache?.scope===identity(scope)?cache:null;
}
function remember(next:History){
  cache=next;
  notify();
  try{storage.set(kDoodleHistory.name,JSON.stringify(next));}catch{ /* Existing visible content stays usable if disk is full. */ }
}
function workKey(scope:string,id:string){return kDoodleWork.keyFor(`${scope}:${id}`);}
function clearForeignCache(){
  if(!getBurrowSnapshot().data)return;
  const scope=stateScope(getBurrowSnapshot());
  const stored=hydrated?cache:readStored<History>(kDoodleHistory.name);
  if(stored&&stored.scope!==(scope&&identity(scope))){
    for(const id of stored.ready)removeWork(stored.scope,id);
    storage.remove(kDoodleHistory.name);
    cache=null;hydrated=true;lastFetch=0;notify();
  }
  const pending=readStored<DoodleIntent>(kDoodleOutbox.name);
  if(pending&&!scopeEqual(scope,pending)&&!getBurrowSnapshot().pairInvalidated)storage.remove(kDoodleOutbox.name);
}
subscribeSessionIdentity(()=>{
  cache=null;hydrated=false;lastFetch=0;fetching=null;sending=null;notify();
});
let observedScope=stateScope(getBurrowSnapshot());
subscribeBurrowSnapshot(()=>{
  const next=stateScope(getBurrowSnapshot());
  if(scopeEqual(next,observedScope))return;
  observedScope=next;
  if(hydrated||sending)clearForeignCache();
});

async function scopedRequest<T>(fn:(signal:AbortSignal)=>Promise<T>){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12_000);
  try{return await fn(controller.signal);}finally{clearTimeout(timeout);}
}
function roomUrl(scope:DoodleScope,id?:string,version=2){
  return `${path}?v=${version}&pair=${scope.pair}${id?`&id=${encodeURIComponent(id)}`:'&cap=3&budget=1'}`;
}

function archiveItem(scope:DoodleScope,item:DoodleHistoryItem,work:DoodleWork){
  const partnerName=getBurrowSnapshot().data?.partner?.display_name?.trim();
  const pending=doodleArchive(scope.owner).find(row=>row.id===item.id&&row.delivery);
  if (pending && item.direction==='sent') {
    updateArchivedDoodle(scope.owner,item.id,{...item,delivery:undefined,sendPrice:undefined,editorDraftId:undefined});
    return;
  }
  archiveDoodle(scope.owner,{...item,pair:scope.pair,partner:scope.partner,partnerName,
    downloadPending:item.protocol===3&&item.direction==='received'},work);
}

async function preserveLegacyDownloads(scope:DoodleScope,previous:History|null){
  if(!previous||previous.v3)return;
  const epoch=sessionEpoch(),ready=new Set(previous.ready);
  for(const item of previous.items){
    if(!ready.has(item.id)||archivedDoodle(scope.owner,item.id))continue;
    const work=readStored<LocalDoodle>(workKey(previous.scope,item.id));
    if(!work)continue;
    try{
      let photo=work.photo;
      if(work.photoUri){
        const files=await import('expo-file-system/legacy');
        photo=await files.readAsStringAsync(work.photoUri,{encoding:files.EncodingType.Base64});
      }
      if(!isCurrent(scope,epoch))return;
      archiveItem(scope,item,{drawing:work.drawing,photo});
    }catch{ /* Preserve the legacy preview if migration couldn't read it. */ }
  }
}

export function fetchDoodleHistory(scope:DoodleScope,force:boolean|'upgrade'=false):Promise<void>{
  const key=identity(scope),epoch=sessionEpoch();
  if(fetching?.scope===key){
    if(force!=='upgrade')return fetching.promise;
    // A pre-checkout read may return a Free quote after verification. Join
    // it, then coalesce a single follow-up only if the quote is still stale.
    return fetching.promise.catch(()=>{}).then(()=>{
      if(!isCurrent(scope,epoch))return;
      const row=historyFor(scope);
      if(!(row?.v3?.plus??row?.quote.plus))return fetchDoodleHistory(scope,true);
    });
  }
  if(!force&&historyFor(scope)&&Date.now()-lastFetch<15_000)return Promise.resolve();
  const pendingId=pendingDoodle(scope)?.id;
  const url=roomUrl(scope)+(pendingId?`&receipt=${encodeURIComponent(pendingId)}`:'');
  const request=scopedRequest(signal=>apiClient.get<{items:DoodleHistoryItem[];quote:DoodleQuote;v3?:DoodleQuoteV3;receipt?:Receipt|null}>(url,{signal}))
    .then(async result=>{
      if(fetching?.promise!==request||!isCurrent(scope,epoch))return;
      if (!Array.isArray(result.items) || ![0, DOODLE_PAID_COINS].includes(result.quote?.price) ||
        typeof result.quote?.liveAvailable !== 'boolean') throw Error('doodle_invalid_response');
      const previous=historyFor(scope);
      if(result.v3)await preserveLegacyDownloads(scope,previous);
      if(!isCurrent(scope,epoch))return;
      const pending=result.v3?pendingDoodle(scope):null;
      const delivered:DoodleHistoryItem|null=pending&&result.receipt?.id===pending.id?{
        id:pending.id,sentAt:result.receipt.sentAt,direction:'sent',hasPhoto:!!pending.photo,unread:false,protocol:3,
        mode:pending.drawing.version===1?'replay':pending.drawing.mode,
      }:pending&&result.items.find(item=>item.id===pending.id&&item.direction==='sent')||null;
      if(pending&&delivered){
        try{
          confirmSentRoomQuest('send_doodle', scope.owner, scope.pair, delivered.id, delivered.sentAt);
          archiveItem(scope,delivered,{drawing:pending.drawing,photo:pending.photo});
          clearDoodleDraft(scope.owner,pending.editorDraftId);
          releaseOutbox(scope,pending.id,result.v3?.replayRemaining===0);
        }catch{ /* Leave the durable intent for recovery if the local archive is unavailable. */ }
      }
      const archive=result.v3?doodleArchive(scope.owner):[];
      const readyOnDisk=new Set(archive.filter(item=>item.pair===scope.pair).map(item=>item.id));
      const items=result.v3?[...new Map([...result.items,...(delivered?[delivered]:[]),...archive.filter(item=>item.pair===scope.pair&&item.unread)]
        .map(item=>[item.id,item])).values()]:result.items;
      const available=new Set(items.map(item=>item.id));
      const seenPending=(previous?.seenPending??[]).filter(id=>available.has(id));
      const ready=(previous?.ready??[]).filter(id=>{
        if(available.has(id)&&(readyOnDisk.has(id)||cachedDoodle(scope,id)))return true;
        removeWork(key,id);
        return false;
      });
      const alreadyReady=new Set(ready);
      if(result.v3)for(const item of items){
        if(readyOnDisk.has(item.id)&&!alreadyReady.has(item.id))ready.push(item.id);
      }
      remember({scope:key,items:items.map(item=>seenPending.includes(item.id)?{...item,unread:false}:item),
        quote:result.quote,v3:result.v3,ready,seenPending});
      lastFetch=Date.now();
      const next=result.items.find(item=>item.unread&&!seenPending.includes(item.id)&&!ready.includes(item.id));
      if(next)void loadDoodle(scope,next.id).catch(()=>{});
      for(const id of seenPending)void syncSeen(scope,id).catch(()=>{});
      if(result.v3)for(const item of archive){
        if(item.pair!==scope.pair)continue;
        if(item.downloadPending)void acknowledgeDownload(scope,item.id).catch(()=>{});
        else if(item.seenPending)void syncSeen(scope,item.id).catch(()=>{});
      }
    });
  fetching={scope:key,promise:request};
  void request.finally(()=>{if(fetching?.promise===request)fetching=null;}).catch(()=>{});
  return request;
}
export function useDoodleHistory(scope:DoodleScope|null,active:boolean){
  const current=useSyncExternalStore(subscribe,()=>historyFor(scope),()=>null);
  const owner=scope?.owner,partner=scope?.partner,pair=scope?.pair;
  useEffect(()=>{
    if(!owner||!partner||!pair||!active)return;
    const currentScope={owner,partner,pair};
    clearForeignCache();
    const refresh=()=>{
      if(AppState.currentState!=='active')return;
      void fetchDoodleHistory(currentScope).then(()=>{
        const intent=pendingDoodle(currentScope);
        if(intent&&!sending)void sendDoodle(intent).catch(()=>{});
      }).catch(()=>{});
    };
    refresh();
    const timer=setInterval(refresh,30_000);
    const app=AppState.addEventListener('change',status=>{if(status==='active'){lastFetch=0;refresh();}});
    return()=>{clearInterval(timer);app.remove();};
  },[active,owner,pair,partner]);
  return current;
}

const loadingWorks=new Map<string,Promise<LocalDoodle>>();
export function cachedDoodle(scope:DoodleScope,id:string){
  const archived=doodleArchive(scope.owner).find(item=>item.id===id&&item.pair===scope.pair&&item.partner===scope.partner);
  if(archived){
    const work=archivedDoodle(scope.owner,id);
    if(work)return work;
  }
  const history=historyFor(scope);
  if(!history?.items.some(item=>item.id===id))return null;
  const work=readStored<LocalDoodle>(workKey(history.scope,id));
  if(!work?.photoUri)return work;
  const photoUri=cachedRoomPhotoUri(photoKey(history.scope,id));
  return photoUri?{...work,photoUri}:null;
}
const downloadAcks=new Map<string,Promise<void>>();
function acknowledgeDownload(scope:DoodleScope,id:string){
  const epoch=sessionEpoch(),key=`${epoch}:${scope.pair}:${id}`;
  const pending=downloadAcks.get(key);
  if(pending)return pending;
  const request=scopedRequest(signal=>apiClient.post(path,{action:'downloaded',pair:scope.pair,id,protocol:3},{signal}))
    .catch(error=>{if(doodleError(error)!=='not_found')throw error;})
    .then(()=>{
      if(isCurrent(scope,epoch))updateArchivedDoodle(scope.owner,id,{downloadPending:false});
    });
  downloadAcks.set(key,request);
  void request.finally(()=>downloadAcks.delete(key)).catch(()=>{});
  return request;
}
async function downloadWork(scope:DoodleScope,id:string,version:number){
  if(version!==3)return scopedRequest(signal=>apiClient.get<DoodleWork>(roomUrl(scope,id),{signal}));
  const link=await scopedRequest(signal=>apiClient.get<{url:string}>(roomUrl(scope,id,3),{signal}));
  const payload=await scopedRequest(async signal=>{
    const response=await fetch(link.url,{signal});
    if(!response.ok)throw Error('doodle_download_failed');
    return await response.json() as DoodleWork;
  });
  if(!isDoodleV3(payload.drawing)||!(payload.photo===null||typeof payload.photo==='string'&&payload.photo.length<=400_000))
    throw Error('doodle_invalid_response');
  return payload;
}
export function loadDoodle(scope:DoodleScope,id:string){
  const epoch=sessionEpoch();
  if(!isCurrent(scope,epoch))return Promise.reject(Error('pair_changed'));
  const found=cachedDoodle(scope,id);
  if(found)return Promise.resolve(found);
  const key=`${epoch}:${identity(scope)}:${id}`;
  const existing=loadingWorks.get(key);
  if(existing)return existing;
  const item=historyFor(scope)?.items.find(item=>item.id===id);
  const request=downloadWork(scope,id,item?.protocol??2).then(async value=>{
    if(!historyFor(scope)?.items.some(item=>item.id===id))throw Error('doodle_not_in_history');
    const work=await prepareWorkPhoto(scope,id,value,epoch);
    if(!isCurrent(scope,epoch))throw Error('pair_changed');
    const previous=historyFor(scope);
    if(previous?.items.some(item=>item.id===id)){
      if(item&&previous.v3){
        archiveItem(scope,item,value);
        if(item.protocol===3)void acknowledgeDownload(scope,id).catch(()=>{});
        if(!previous.ready.includes(id))remember({...previous,ready:[...previous.ready,id]});
        return value;
      }
      try{
        storage.set(workKey(previous.scope,id),JSON.stringify(work));
        if(!previous.ready.includes(id))remember({...previous,ready:[...previous.ready,id]});
      }catch{ /* Continue with the fetched work even if the device is low on storage. */ }
    }else{
      if(work.photoUri)removeWork(identity(scope),id);
      throw Error('doodle_not_in_history');
    }
    return work;
  });
  loadingWorks.set(key,request);
  void request.finally(()=>loadingWorks.delete(key)).catch(()=>{});
  return request;
}
export function reloadDoodle(scope:DoodleScope,id:string){
  if(!isCurrent(scope,sessionEpoch()))return Promise.reject(Error('pair_changed'));
  const previous=historyFor(scope);
  if(!previous?.items.some(item=>item.id===id))return Promise.reject(Error('doodle_not_in_history'));
  removeWork(previous.scope,id);
  if(previous.ready.includes(id))remember({...previous,ready:previous.ready.filter(item=>item!==id)});
  return loadDoodle(scope,id);
}
const seenJobs=new Map<string,Promise<void>>();
function syncSeen(scope:DoodleScope,id:string){
  const epoch=sessionEpoch(),key=`${epoch}:${identity(scope)}:${id}`;
  const pending=seenJobs.get(key);
  if(pending)return pending;
  const protocol=historyFor(scope)?.items.find(item=>item.id===id)?.protocol
    ??doodleArchive(scope.owner).find(item=>item.id===id&&item.pair===scope.pair&&item.partner===scope.partner)?.protocol??2;
  const send=()=>scopedRequest(signal=>apiClient.post(path,{action:'seen',pair:scope.pair,id,protocol},{signal}));
  const pendingDownload=protocol===3&&doodleArchive(scope.owner).some(item=>item.id===id&&item.downloadPending);
  const task=(pendingDownload?acknowledgeDownload(scope,id).then(send):send())
    .catch(error=>{if(protocol!==3||doodleError(error)!=='not_found')throw error;}).then(()=>{
    const previous=historyFor(scope);
    if(protocol===3&&isCurrent(scope,epoch))updateArchivedDoodle(scope.owner,id,{seenPending:false});
    if(previous&&isCurrent(scope,epoch))remember({...previous,seenPending:previous.seenPending.filter(item=>item!==id)});
  });
  seenJobs.set(key,task);
  void task.finally(()=>seenJobs.delete(key)).catch(()=>{});
  return task;
}
export function markDoodlePlayed(scope:DoodleScope,id:string){
  if(!isCurrent(scope,sessionEpoch()))return;
  const previous=historyFor(scope);
  if(!previous?.items.some(item=>item.id===id&&item.unread)){
    if(doodleArchive(scope.owner).some(item=>item.id===id&&item.pair===scope.pair
      &&item.partner===scope.partner&&item.unread)){
      updateArchivedDoodle(scope.owner,id,{unread:false,seenPending:true});
      void syncSeen(scope,id).catch(()=>{});
    }
    return;
  }
  if(previous.v3)updateArchivedDoodle(scope.owner,id,{unread:false,seenPending:true});
  remember({...previous,items:previous.items.map(item=>item.id===id?{...item,unread:false}:item),
    seenPending:[...previous.seenPending,id]});
  void syncSeen(scope,id).catch(()=>{});
}

type DeliveryListener=(scope:DoodleScope,id:string,exhaustedReplay?:DoodleIntent)=>void;
const deliveryListeners=new Set<DeliveryListener>();
export function subscribeDoodleSettlement(listener:DeliveryListener){
  deliveryListeners.add(listener);
  return ()=>{deliveryListeners.delete(listener);};
}
function releaseOutbox(scope:DoodleScope,id:string,replayExhausted=false){
  const intent=pendingDoodle(scope);
  if(intent?.id!==id)return;
  storage.remove(kDoodleOutbox.name);
  const replay=intent.drawing.version===1||intent.drawing.mode==='live'||intent.drawing.mode==='replay';
  for(const listener of deliveryListeners)listener(scope,id,replay&&replayExhausted?intent:undefined);
}

export function pendingDoodle(scope:DoodleScope|null){
  const draft=readStored<DoodleIntent>(kDoodleOutbox.name);
  return draft&&scopeEqual(scope,draft)?draft:null;
}
export function doodleError(error:unknown){
  if(error instanceof ApiError&&error.body&&typeof error.body==='object'&&'error' in error.body)return String(error.body.error);
  return '';
}
const rejected=new Set(['price_changed','plus_required','insufficient_balance','invalid_request','invalid_photo',
  'pair_changed','idempotency_conflict','economy_not_available','feature_disabled','live_limit_reached',
  'doodle_limit_reached','doodle_too_long','partner_update_required']);
export function sendDoodle(draft:DoodleIntent){
  if(sending?.id===draft.id)return sending.promise;
  if(sending)return Promise.reject(Error('doodle_already_sending'));
  const epoch=sessionEpoch();
  if(!isCurrent(draft,epoch))return Promise.reject(Error('pair_changed'));
  try {
    const prior=pendingDoodle(draft);
    if(prior&&prior.id!==draft.id)throw Error('doodle_already_sending');
    storage.set(kDoodleOutbox.name,JSON.stringify(draft));
    archiveDoodle(draft.owner,{id:draft.id,sentAt:new Date().toISOString(),pair:draft.pair,partner:draft.partner,
      partnerName:getBurrowSnapshot().data?.partner?.display_name??undefined,delivery:'sending',sendPrice:draft.price,
      editorDraftId:draft.editorDraftId,direction:'sent',hasPhoto:!!draft.photo,unread:false,
      mode:draft.drawing.version===1?'live':draft.drawing.mode}, {drawing:draft.drawing,photo:draft.photo});
    updateArchivedDoodle(draft.owner,draft.id,{delivery:'sending'});
    clearDoodleDraft(draft.owner,draft.editorDraftId);
  } catch(error){return Promise.reject(error);}
  const {id,partner,pair,price,drawing,photo}=draft;
  const action=drawing.version===3&&drawing.mode==='live'?'live_finish':'send';
  const request=scopedRequest(signal=>apiClient.post<Receipt>(path,{action,id,partner,pair,price,drawing,photo,
    ...(drawing.version>1?{protocol:drawing.version}:{})},{signal}))
    .then(receipt=>{
      if(!isCurrent(draft,epoch))return receipt;
      // A delivered note stays successful if local cache/refresh fails.
      try{
        confirmSentRoomQuest('send_doodle', draft.owner, draft.pair, id, receipt.sentAt);
        const previous=historyFor(draft);
        {
          const mode=drawing.version!==1?drawing.mode:'replay';
          const item:DoodleHistoryItem={id,sentAt:receipt.sentAt,mode,protocol:drawing.version===3?3:undefined,
            direction:'sent',hasPhoto:!!photo,unread:false};
          archiveItem(draft,item,{drawing,photo});
        }
        clearDoodleDraft(draft.owner,draft.editorDraftId);
        releaseOutbox(draft,id,receipt.quote?.replayRemaining===0);
        if(receipt.wallet)syncCoinWallet(receipt.wallet);
        if(previous?.v3){
          if(receipt.quote)remember({...previous,v3:{...previous.v3,...receipt.quote}});
          void fetchDoodleHistory(draft,true).catch(()=>{});
          return receipt;
        }
        if(previous){
          const mode=drawing.version===2?drawing.mode:'live';
          const sent:DoodleHistoryItem={id,direction:'sent',sentAt:receipt.sentAt,hasPhoto:!!photo,unread:false,mode};
          const items=[sent,...previous.items.filter(item=>item.id!==id)];
          const recent=new Set(items.filter(item=>item.direction==='sent').slice(0,previous.quote.plus?5:1).map(item=>item.id));
          for(const item of previous.items)if(item.direction==='sent'&&!recent.has(item.id))removeWork(previous.scope,item.id);
          if(!photo)storage.set(workKey(previous.scope,id),JSON.stringify({drawing,photo}));
          const visible=items.filter(item=>item.direction==='received'||recent.has(item.id));
          const ready=previous.ready.filter(other=>visible.some(item=>item.id===other));
          remember({...previous,items:visible,ready:!photo?[...new Set([id,...ready])]:ready,
            quote:drawing.version===2&&drawing.mode==='live'
              ?{...previous.quote,liveAvailable:false}:{...previous.quote,price:100}});
          if(photo)void loadDoodle(draft,id).catch(()=>{});
        }
      }catch{ /* A durable receipt supports safe recovery on the next attempt. */ }
      void fetchDoodleHistory(draft,true).catch(()=>{});
      return receipt;
    },error=>{
      if(isCurrent(draft,epoch)){
        const code=doodleError(error);
        // A legacy API can hash the same work without newer drawing fields.
        // Check the authoritative receipt before discarding its durable intent.
        const formatConflict=code==='idempotency_conflict'&&((drawing.version!==1&&drawing.staticPrefix!==undefined)||drawing.strokes.some(stroke=>stroke.glow||stroke.highlight||stroke.motif||stroke.noEffect));
        if(rejected.has(code)&&!formatConflict&&pendingDoodle(draft)?.id===id){
          updateArchivedDoodle(draft.owner,id,{delivery:'saved'});
          const limit=code==='live_limit_reached'||(code==='doodle_limit_reached' && error instanceof ApiError &&
            (error.body as {quote?:DoodleQuoteV3}|null)?.quote?.replayRemaining===0);
          releaseOutbox(draft,id,limit);
          showBurrowToast('Couldn’t send your doodle. Saved in History.','doodle-delivery');
        }
        else void fetchDoodleHistory(draft,true).catch(()=>{});
      }
      throw error;
    });
  sending={id,promise:request};
  void request.finally(()=>{if(sending?.promise===request)sending=null;}).catch(()=>{});
  return request;
}
