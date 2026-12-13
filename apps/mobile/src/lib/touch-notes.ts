import {useSyncExternalStore} from 'react';
import {AppState} from 'react-native';
import {randomUUID} from 'expo-crypto';
import type {LiveTouchBeat} from '@novame/domain';
import {apiClient} from './api';
import {storage} from './storage';
import {kTouchNotes} from '../shared/storage/keys';
import {getBurrowSnapshot} from './burrow-store';
import {sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {showBurrowToast} from './burrow-toast';

export type Note={mood:number;ms:number;beats:LiveTouchBeat[]};
type Row={id:string;created:string;seen:boolean;delivered:boolean};
type Summary=Row&Pick<Note,'ms'|'mood'>;
type Meta={ticket:string;period:string;reset:string;now:string;left:number;plus:boolean;enabled:boolean};
type Job={id:string;ticket:string;start:string;photo:string;toy:string;note:Note};
type Data={scope:string;rows:Summary[];meta?:Meta;queue:Job[];failed:Job[];delta:number};
const path='/api/vnext/plushie-touch/notes';
const key=(s:string,id:string)=>kTouchNotes.keyFor(s+':'+id);
const fresh=(scope=''):Data=>({scope,rows:[],queue:[],failed:[],delta:0});
let data=fresh(),epoch=0,flight:Promise<void>|undefined,again=false,retry:ReturnType<typeof setTimeout>|undefined;
// Foreground UI events are deliberately not replayed on cache hydration.
const arrivals=new Set<(row:Summary)=>void>();
export function subscribeNoteArrival(fn:(row:Summary)=>void){
 arrivals.add(fn);return()=>{arrivals.delete(fn);};
}
const listeners=new Set<()=>void>();
function publish(next:Data){data=next;for(const l of listeners)try{l();}catch{/* A view cannot reverse an accepted send. */}}
export function noteScope(){
 const s=getBurrowSnapshot(),d=s.data;
 return !s.pairInvalidated&&d?.pairAccessVerified&&d.partner&&d.pairVersion&&d.profile.id===sessionUserId()?
  [d.profile.id,d.partner.id,d.pairVersion].join(':'):'';
}
export const noteSnapshot=()=>data;
export function subscribeNotes(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
export function useNotes(){return useSyncExternalStore(subscribeNotes,noteSnapshot,noteSnapshot);}
function store(s:string,id:string,value:unknown){
 const k=key(s,id),raw=JSON.stringify(value);storage.set(k,raw);
 if(storage.getString(k)!==raw)throw Error('storage');
}
function read<T>(s:string,id:string):T|undefined{
 const raw=storage.getString(key(s,id));return raw?JSON.parse(raw):undefined;
}
export function localNote(id:string){
 if(!data.scope||data.scope!==noteScope())return;
 return read<Note>(data.scope,'in:'+id);
}
function reset(s=''){
 epoch++;flight=undefined;again=false;clearTimeout(retry);
 const next=fresh(s);
 if(s){
  next.rows=read<Summary[]>(s,'history')??[];
  next.failed=read<Job[]>(s,'failed')??[];
  next.queue=read<Job[]>(s,'pending')??[];
  const cached=read<{meta:Meta;delta:number}>(s,'budget');
  if(cached)Object.assign(next,cached);
 }
 publish(next);
}
subscribeSessionIdentity(()=>reset());
export function noteLeft(d:Data){
 return Math.max(0,(d.meta?.left??0)-d.queue.reduce((sum,j)=>sum+(j.ticket===d.meta?.ticket?j.note.ms:0),0));
}
export function queueNote(request:Omit<Job,'id'>,scope:string){
 if(!scope||scope!==noteScope()||data.scope!==scope)throw Error('scope');
 if(data.meta?.ticket===request.ticket&&request.note.ms>noteLeft(data))throw Error('touch_quota_used');
 const job={...request,id:randomUUID()},queue=[...data.queue,job];
 store(scope,'pending',queue);publish({...data,queue});void syncNotes();return job.id;
}
export function retryNote(id:string,discard=false){
 const {scope,failed,queue}=data,job=failed.find(x=>x.id===id);
 if(!job||!scope||scope!==noteScope())return;
 const pending=discard||queue.some(j=>j.id===id)?queue:[...queue,job];
 const keep=failed.filter(j=>j.id!==id);
 store(scope,'pending',pending);store(scope,'failed',keep);
 publish({...data,failed:keep,queue:pending});void syncNotes();
}
export function markNote(id:string){
 if(!data.scope||data.scope!==noteScope())return;
 const rows=data.rows.map(r=>r.id===id?{...r,seen:true}:r);
 store(data.scope,'history',rows);publish({...data,rows});void syncNotes();
}
export async function syncNotes():Promise<void>{
 const s=noteScope();
 if(data.scope!==s)reset(s);
 if(!s||AppState.currentState!=='active')return;
 if(flight){again=true;return flight;}
 clearTimeout(retry);
 const gen=epoch,pair=s.split(':')[2];
 const current=()=>epoch===gen&&s===noteScope();
 async function request<T>(action:string,body:object={}){
  if(!current())throw Error('scope');
  const result=await apiClient.post<T>(path,{pair,action,...body});
  if(!current())throw Error('scope');
  return result;
 }
 const run=async()=>{
  for(const job of data.queue){
   let failed=false;
   try{
    const r=await request<{success:boolean;id:string}>('send',job);
    if(!r.success||r.id!==job.id)throw Error('receipt');
   }catch(e){
    if(!current())return;
    if(!['touch_quota_used','touch_period_expired','touch_toy_unavailable','invalid_request','idempotency_conflict','economic_domain_conflict'].includes((e as any)?.body?.error))throw e;
    failed=true;
    const rejected=[...data.failed.filter(x=>x.id!==job.id),job];
    store(s,'failed',rejected);publish({...data,failed:rejected});
    showBurrowToast('Your Touch Note couldn’t be sent. Open Touch Note to try again.',s);
   }
   const queue=data.queue.filter(j=>j.id!==job.id);
   const meta=!failed&&data.meta&&job.ticket===data.meta.ticket?{...data.meta,left:Math.max(0,data.meta.left-job.note.ms)}:data.meta;
   // A local cache error after a receipt may only trigger an idempotent retry.
   store(s,'pending',queue);
   publish({...data,queue,meta});
   if(meta)store(s,'budget',{meta,delta:data.delta});
  }
  const {items,...meta}=await request<Meta&{items:Row[]}>('state');
  const delta=Date.parse(meta.now)-Date.now();
  store(s,'budget',{meta,delta});publish({...data,meta,delta});
  const known=new Map(data.rows.map(r=>[r.id,r]));
  for(const row of items){
   if(!current())return;
   let local=known.get(row.id);
   if(!local||!storage.getString(key(s,'in:'+row.id))){
    const r=await request<{id:string;note:Note}>('get',{id:row.id});
    if(!current()||r.id!==row.id||!r.note?.beats?.length)throw Error('incomplete');
    store(s,'in:'+r.id,r.note);
    local={...row,ms:r.note.ms,mood:r.note.mood};
    const rows=[local,...data.rows.filter(x=>x.id!==row.id)].sort((a,b)=>b.created.localeCompare(a.created));
    store(s,'history',rows);publish({...data,rows});
    if(!known.has(row.id)&&!row.delivered&&!row.seen&&current()&&AppState.currentState==='active'){
     for(const fn of arrivals)try{fn(local);}catch{/* UI failure cannot block delivery acknowledgement. */}
    }
   }else if(row.seen&&!local.seen){
    const rows=data.rows.map(x=>x.id===row.id?{...x,seen:true}:x);
    store(s,'history',rows);publish({...data,rows});
   }
   if(!row.delivered||local.seen&&!row.seen)await request('ack',{id:row.id,seen:local.seen});
  }
  if(items.length===50)again=true;
 };
 flight=run().catch(()=>{
  if(current()){again=false;retry=setTimeout(()=>void syncNotes(),15000);}
 }).finally(()=>{if(gen===epoch){flight=undefined;if(again){again=false;void syncNotes();}}});
 return flight;
}
