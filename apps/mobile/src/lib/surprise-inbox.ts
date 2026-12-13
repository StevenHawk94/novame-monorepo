import { useSyncExternalStore } from 'react';
import { listSurprises, listSurpriseHistory, type Surprise } from './surprise-api';
import { sessionEpoch, subscribeSessionIdentity } from './session-lifecycle';
import type { MajorUpdateBootstrap } from './app-major-update-api';
import { cachedSurpriseHistory, rememberSurpriseOpened, rememberSurpriseInbox, saveSurpriseHistoryPage, surpriseHistoryRevision, canReadCachedSurprise } from './surprise-history-cache';
const empty: Surprise[] = [];
let items=empty;let scope='';let pending:Promise<void>|null=null;let invalidation=0;
let status: 'idle'|'loading'|'ready'|'error' = 'idle';
const listeners=new Set<()=>void>();const emit=()=>listeners.forEach(fn=>fn());
const refreshListeners=new Set<()=>void>();
export function subscribeSurpriseRefresh(fn:()=>void){refreshListeners.add(fn);return()=>{refreshListeners.delete(fn);};}
export function notifySurpriseChanged(){invalidation++;refreshListeners.forEach(fn=>fn());}
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
subscribeSessionIdentity(()=>{items=empty;scope='';pending=null;status='idle';emit();});
export function useSurpriseInbox(expectedScope?:string){
  return useSyncExternalStore(subscribe,()=>expectedScope===undefined||expectedScope===scope?items:empty,()=>empty);
}
export function useSurpriseInboxStatus(expectedScope:string){
  return useSyncExternalStore(subscribe,()=>expectedScope===scope?status:'idle',()=>'idle');
}
export function verifiedSurpriseScope(data:MajorUpdateBootstrap|null|undefined){
  return data?.pairAccessVerified&&data.partner&&data.pairVersion?`${data.profile.id}:${data.partner.id}:${data.pairVersion}`:'';
}
export function latestReceivedSurprise(expectedScope:string,rows:readonly Surprise[],requestedId?:string){
  if(!expectedScope)return undefined;
  const [owner,partner]=expectedScope.split(':');
  let latest:Surprise|undefined;
  for(const item of rows){
    if(item.recipient_id!==owner||item.sender_id!==partner)continue;
    if(requestedId){
      if(item.id===requestedId)return item;
      continue;
    }
    if(!latest||item.sent_at>latest.sent_at||item.sent_at===latest.sent_at&&item.id>latest.id)latest=item;
  }
  return latest;
}
export function refreshSurpriseInbox(nextScope:string):Promise<void>{
  if(scope!==nextScope){scope=nextScope;items=empty;pending=null;status='idle';}
  if(pending)return pending;
  const epoch=sessionEpoch(),requested=invalidation,historyRevision=surpriseHistoryRevision();
  const current=()=>epoch===sessionEpoch()&&scope===nextScope&&requested===invalidation;
  // A background read must not invalidate a previously confirmed inbox, including an empty one.
  if(status!=='ready'){status='loading';emit();}
  const task=listSurprises().then(async result=>{
    if(!current())return;
    const [owner,partner]=nextScope.split(':');
    // Plus can send 100 messages after the last received one. The mixed inbox
    // alone cannot tell whether Received is empty in that case.
    const hasReceived=result.items.some(item=>item.recipient_id===owner&&item.sender_id===partner);
    const received=!hasReceived&&result.items.length>=100?await listSurpriseHistory('received'):null;
    if(!current())return;
    rememberSurpriseInbox(nextScope,result.items,result.historyLimit,historyRevision);
    if(received)saveSurpriseHistoryPage(nextScope,'received',received,false,historyRevision);
    else if(!hasReceived){
      const cached=cachedSurpriseHistory(nextScope,'received');
      if(!cached.loaded||cached.items.length)saveSurpriseHistoryPage(nextScope,'received',{
        items:[],nextCursor:null,historyLimit:result.historyLimit,
      },false,historyRevision);
    }
    const byId=new Map(result.items.map(item=>[item.id,item]));
    for(const item of cachedSurpriseHistory(nextScope,'received').items){
      if(!hasReceived||byId.has(item.id))byId.set(item.id,item);
    }
    items=[...byId.values()].filter(item=>canReadCachedSurprise(nextScope,item.id));
    status='ready';emit();
  }).catch(error=>{if(current()&&status!=='ready'){status='error';emit();}throw error;}).finally(()=>{
    if(pending!==task)return;pending=null;
    // A broadcast may arrive while a pre-send snapshot is in flight. Do not
    // lose it to request deduplication or wait for the next 60-second poll.
    if(epoch===sessionEpoch()&&scope===nextScope&&requested!==invalidation)void refreshSurpriseInbox(nextScope).catch(()=>{});
  });
  pending=task;return task;
}
export function markSurpriseOpened(expectedScope:string,id:string){
  if(!expectedScope||expectedScope!==scope)return;
  items=items.map(item=>item.id===id&&!item.opened_at?{...item,opened_at:new Date().toISOString()}:item);
  rememberSurpriseOpened(expectedScope,id);emit();
}
