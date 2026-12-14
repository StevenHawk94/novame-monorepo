import {useSyncExternalStore} from 'react';
import {AppState} from 'react-native';
import {randomUUID} from 'expo-crypto';
import {ApiError} from '@novame/api-client';
import {kPressPass,kPressPassHistory} from '@/shared/storage';
import {storage} from './storage';
import {apiClient} from './api';
import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {getBurrowSnapshot,useBurrowSelector,refreshBurrow} from './burrow-store';
import {yieldToUi} from './ui-idle';
import {mergePressRound,pendingPressVote,pressUnread,type PressState,type PressPlan,type PressRound,type PressJob,type PressHistorySummary} from './press-pass-model';
export * from './press-pass-model';
const path='/api/vnext/press-pass';
type Scope={key:string;pair:string;epoch:number};
const pairOf=(s:ReturnType<typeof getBurrowSnapshot>)=>!s.pairInvalidated&&s.data?.pairAccessVerified&&s.data?.profile.id===sessionUserId()&&s.data?.partner?s.data.pairVersion??null:null;
export const usePressPair=()=>useBurrowSelector(pairOf);
export const pressScope=():Scope|null=>{const pair=pairOf(getBurrowSnapshot());return pair?{key:`${sessionUserId()}:${pair}`,pair,epoch:sessionEpoch()}:null;};
let denied='';
const current=(s:Scope)=>{const now=pressScope();return !!now&&s.key===now.key&&s.epoch===now.epoch&&denied!==`${s.epoch}:${s.key}`;};
let cache:PressState|null=null;const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(fn=>fn());
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
function savedHistory(){try{const s=JSON.parse(storage.getString(kPressPassHistory.name)??'null');return s?.owner===sessionUserId()?s:null;}catch{return null;}}
function archive(state:PressState){
 const previous=savedHistory(),byId=new Map<string,PressRound>();
 for(const r of [...(previous?.items??[]),...state.history,...Object.values(state.rounds)])if(r.complete)byId.set(r.id,r);
 const items=[...byId.values()].sort((a,b)=>(b.completedAt??'').localeCompare(a.completedAt??''));
 // Bounded offline window. Older pages remain available from the private history API.
 storage.set(kPressPassHistory.name,JSON.stringify({owner:sessionUserId(),items:items.slice(0,180),summary:state.historySummary??previous?.summary}));
}
export function readPress():PressState|null{
 const s=pressScope(),owner=sessionUserId();if(!owner||(s&&!current(s)))return null;
 if(!s){
  const scope=`${owner}:history`;if(cache?.scope===scope)return cache;const saved=savedHistory();
  return cache={scope,plan:null,rounds:{},jobs:[],selected:null,entered:[],viewed:[],tickets:{},rejected:{},offset:0,history:saved?.items??[],historySummary:saved?.summary};
 }
 if(cache?.scope===s.key)return cache;
 try{const saved=JSON.parse(storage.getString(kPressPass.name)??'null');if(saved?.scope===s.key)cache=saved;else cache=null;}catch{cache=null;}
 return cache??(cache={scope:s.key,plan:null,rounds:{},jobs:[],selected:null,entered:[],viewed:[],tickets:{},rejected:{},offset:0,history:savedHistory()?.items??[]});
}
export const usePressState=()=>useSyncExternalStore(subscribe,readPress,()=>null);
function commit(s:Scope,fn:(state:PressState)=>PressState){
 if(!current(s))return false;const state=readPress();if(!state)return false;
 const next=fn(state);storage.set(kPressPass.name,JSON.stringify(next));cache=next;
 try{archive(next);}catch{/* A nonessential history copy cannot revoke a durable answer/receipt. */}
 emit();return true;
}
async function request<T>(s:Scope,job?:PressJob,query=''){
 if(!current(s))throw Error('pair_changed');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
 try{return await(job?apiClient.post<T>(path,{pair:s.pair,...job},{signal:controller.signal}):apiClient.get<T>(`${path}?pair=${s.pair}${query}`,{signal:controller.signal}));}
 finally{clearTimeout(timer);}
}
function reason(error:unknown){return error instanceof ApiError&&[400,403,404,409,422].includes(error.status??0)?String((error.body as {error?:string})?.error??'rejected'):null;}
let revision=0,flight:Promise<boolean>|null=null;
export function refreshPress():Promise<boolean>{
 const s=pressScope();if(!s||!current(s)||AppState.currentState!=='active')return Promise.resolve(false);
 if(flight)return flight;const rev=revision;
 const task=request<PressPlan>(s).then(async plan=>{
  await yieldToUi();if(rev!==revision||!current(s))return false;
  if(!plan||!Array.isArray(plan.unread)||!plan.day||!Number.isFinite(Date.parse(plan.serverNow)))throw Error('invalid_plan');
  return commit(s,state=>{
   const rounds={...state.rounds};for(const r of [...plan.unread,...(plan.round?[plan.round]:[])])rounds[r.id]=mergePressRound(rounds[r.id],r);
   const keep=new Set([...plan.unread.map(r=>r.id),plan.round?.id,state.selected,...state.jobs.map(j=>j.id)]);
   for(const [id,r] of Object.entries(rounds))if(!keep.has(id)&&r.seen)delete rounds[id];
   const retained=new Set(Object.keys(rounds));
   return {...state,plan,rounds,tickets:Object.fromEntries(Object.entries(state.tickets).filter(([id])=>retained.has(id))),viewed:state.viewed.filter(id=>retained.has(id)),entered:state.entered.filter(day=>day>=plan.day),offset:Date.parse(plan.serverNow)-Date.now()};
  });
 }).catch(error=>{if(reason(error)==='pair_changed'&&current(s)){denied=`${s.epoch}:${s.key}`;cache=null;emit();void refreshBurrow({silent:true}).catch(()=>{});}return false;}).finally(()=>{if(flight===task)flight=null;});
 flight=task;return task;
}
let draining=false,retry:ReturnType<typeof setTimeout>|undefined,attempts=0;
export function pausePress(){clearTimeout(retry);}
export async function drainPress(){
 const s=pressScope();if(!s||!current(s)||draining||AppState.currentState!=='active')return;
 draining=true;clearTimeout(retry);let failed=false;
 try{
  // A vote can be queued during start. Read the next durable job after each
  // receipt instead of sending new work through the failure backoff.
  while(current(s)&&AppState.currentState==='active'){
   const job=readPress()?.jobs[0];
   if(!job)break;
   let result:{accepted:boolean;round?:PressRound}|undefined,denial:string|null=null;
   try{result=await request(s,job);if(!result?.accepted)throw Error('invalid_receipt');}
   catch(error){denial=reason(error);if(!denial){failed=true;break;}}
   if(!current(s))break;
   revision++;
   commit(s,state=>({...state,jobs:state.jobs.filter(j=>j.key!==job.key),
    rejected:denial?{...state.rejected,[job.id??job.key]:denial}:state.rejected,
    rejectedVotes:denial&&job.action==='vote'&&job.id?{...state.rejectedVotes,[job.id]:job.vote!}:state.rejectedVotes,
    rejectedJobs:denial?[...(state.rejectedJobs??[]).filter(j=>j.key!==job.key),job]:state.rejectedJobs,
    rounds:result?.round?{...state.rounds,[result.round.id]:mergePressRound(state.rounds[result.round.id],result.round)}:state.rounds}));
   if(denial==='pair_changed'){denied=`${s.epoch}:${s.key}`;cache=null;emit();void refreshBurrow({silent:true});break;}
  }
 }catch{failed=true;}finally{
  draining=false;if(current(s)&&AppState.currentState==='active'&&readPress()?.jobs.length){attempts=failed?attempts+1:0;retry=setTimeout(()=>void drainPress(),Math.min(60000,1500*2**Math.min(attempts,5)));}
  else{attempts=0;flight=null;void refreshPress();if(!current(s)&&pressScope())void drainPress();}
 }
}
function enqueue(job:Omit<PressJob,'key'>,apply:(s:PressState)=>PressState=s=>s){
 const scope=pressScope();if(!scope)return false;
 const saved=commit(scope,s=>{const next=apply(s);return {...next,jobs:[...next.jobs,{...job,key:randomUUID()}]};});
 if(saved){revision++;void drainPress();}return saved;
}
export function startPress(id:string){
 const s=readPress(),scope=pressScope(),r=s?.rounds[id];if(!s||!scope||!r||r.complete||r.mine!==null||pendingPressVote(s,id)!==undefined||s.rejected[id])return false;
 const ticket=s.tickets[id]??(s.plan?.round?.id===id?s.plan.ticket:null);if(!ticket)return false;
 if(!s.tickets[id]&&s.plan&&Date.now()+s.offset>=Date.parse(s.plan.resetAt)){void refreshPress();return false;}
 if(s.tickets[id]){commit(scope,state=>({...state,selected:id}));return true;}
 return enqueue({action:'start',id,ticket},state=>({...state,selected:id,tickets:{...state.tickets,[id]:ticket}}));
}
export function answerPress(id:string,vote:boolean){
 const s=readPress(),r=s?.rounds[id],ticket=s?.tickets[id];
 if(!s||!r||!ticket||r.mine!==null||s.jobs.some(j=>j.action==='vote'&&j.id===id)||s.rejected[id])return false;
 return enqueue({action:'vote',id,ticket,vote});
}
export function enterPress(select=true){
 const s=readPress(),scope=pressScope();if(!s?.plan||!scope)return;
 const selected=pressUnread(s)[0]?.id??s.plan.round?.id??null;
 if(select&&selected!==s.selected)commit(scope,state=>({...state,selected}));
 if(s.plan.entrySeen||s.entered.includes(s.plan.day))return;
 enqueue({action:'entry',day:s.plan.day},state=>({...state,entered:[...state.entered,s.plan!.day]}));
}
export function seePress(id:string){const s=readPress(),r=s?.rounds[id];if(!s||!r?.complete||r.seen||s.viewed.includes(id))return;
 enqueue({action:'seen',id},state=>({...state,viewed:[...state.viewed,id]}));}
export function selectPress(id:string){const s=pressScope();if(s)commit(s,state=>({...state,selected:id}));}
export function nudgePress(id:string){
 const state=readPress(),round=state?.rounds[id];
 if(!state||!round||round.complete||state.rejected[id]||state.jobs.some(j=>j.action==='nudge'&&j.id===id))return false;
 // A pending answer precedes its reminder in the durable FIFO.
 if(round.mine===null&&pendingPressVote(state,id)===undefined)return false;
 return enqueue({action:'nudge',id});
}
export function retryPress(id:string){const scope=pressScope();if(!scope)return;
 const saved=commit(scope,state=>{const jobs=(state.rejectedJobs??[]).filter(j=>j.id===id);const rejected={...state.rejected};delete rejected[id];
  return {...state,jobs:[...state.jobs,...jobs],rejected,rejectedJobs:state.rejectedJobs?.filter(j=>j.id!==id)};});
 if(saved){revision++;void drainPress();}
}
export async function historyPress(more=false){const scope=pressScope(),s=readPress(),owner=sessionUserId(),epoch=sessionEpoch();if(!owner||!s)return;
 const before=more?s.historyBefore:null;if(more&&!before)return;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);
 try{
  const data=await apiClient.get<{items:PressRound[];summary:PressHistorySummary|null;next:string|null}>(`${path}?action=history${scope?`&pair=${scope.pair}`:''}${before?`&before=${encodeURIComponent(before)}`:''}`,{signal:controller.signal});
  await yieldToUi();if(owner!==sessionUserId()||epoch!==sessionEpoch()||scope?.key!==pressScope()?.key)return;
  const apply=(state:PressState)=>({...state,history:[...(more?state.history:[]),...data.items.filter(r=>!more||!state.history.some(x=>x.id===r.id))],historyBefore:data.next,historySummary:data.summary});
  if(scope)commit(scope,apply);else{const state=readPress();if(state){const next=apply(state);archive(next);cache=next;emit();}}
 }finally{clearTimeout(timer);}
}
export function notifyPressChanged(owner:string){if(owner!==sessionUserId())return;revision++;flight=null;void refreshPress();}
subscribeSessionIdentity(()=>{revision++;flight=null;pausePress();cache=null;denied='';emit();});
