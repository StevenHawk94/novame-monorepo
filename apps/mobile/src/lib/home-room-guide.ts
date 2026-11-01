import {useSyncExternalStore} from 'react';
import {randomUUID} from 'expo-crypto';
import {storage} from './storage';
import {kHomeRoomGuide} from '../shared/storage/keys';
import {sessionUserId,subscribeSessionIdentity} from './session-lifecycle';

type Receipt={token:string;owner:string|null;pending:boolean};
const listeners=new Set<()=>void>();
let cached:Receipt|null=null,lastRaw:string|undefined;
const emit=()=>listeners.forEach(fn=>{try{fn();}catch{/* A display observer cannot block dismissal. */}});
function read(){
  try{const raw=storage.getString(kHomeRoomGuide.name);if(raw!==lastRaw){lastRaw=raw;cached=null;
    if(raw){const r=JSON.parse(raw);if(typeof r.token==='string'&&r.token.length>0&&r.token.length<100&&(r.owner===null||typeof r.owner==='string')&&typeof r.pending==='boolean')cached=r;}
  }}catch{/* A display guide must not block Home on unavailable storage. */}
  return cached;
}
function write(receipt:Receipt|null){
  const raw=receipt?JSON.stringify(receipt):undefined;
  try{if(raw)storage.set(kHomeRoomGuide.name,raw);else storage.remove(kHomeRoomGuide.name);lastRaw=raw;}
  catch{/* Retain this process's acknowledgement; never trap a tap on disk failure. */}
  cached=receipt;emit();
}
/** Called only by a fresh, non-restored onboarding completion, before Home. */
export function armHomeRoomGuide(){
  const owner=sessionUserId()??null,previous=read();
  if(previous&&previous.owner===owner)return;
  write({token:randomUUID(),owner,pending:true});
}
export function clearHomeRoomGuide(){write(null);}
export function homeRoomGuideToken(){
  const receipt=read(),owner=sessionUserId();
  return receipt?.pending&&(receipt.owner===null||receipt.owner===owner)?receipt.token:null;
}
export function dismissHomeRoomGuide(token:string){
  const receipt=read();if(!receipt||homeRoomGuideToken()!==token)return;
  write({...receipt,owner:sessionUserId()??receipt.owner,pending:false});
}
export const subscribeHomeRoomGuide=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
const none=()=>null,ignore=()=>()=>{};
export function useHomeRoomGuide(enabled=true){
  return useSyncExternalStore(enabled?subscribeHomeRoomGuide:ignore,enabled?homeRoomGuideToken:none,none);
}
subscribeSessionIdentity(()=>{
  const receipt=read(),owner=sessionUserId();
  if(receipt?.owner===null&&owner)write({...receipt,owner});else emit();
});
