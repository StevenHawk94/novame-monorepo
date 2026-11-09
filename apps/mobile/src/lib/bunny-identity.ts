import {useSyncExternalStore} from 'react';
import {randomUUID} from 'expo-crypto';
import {apiClient} from './api';
import {storage} from './storage';
import {kBunnyIdentity} from '../shared/storage/keys';
import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {isBunnyVariant,type BunnyIdentity,type BunnyVariant} from './bunny-identity-model';
export type {BunnyIdentity,BunnyVariant} from './bunny-identity-model';
type Saved={owner:string;applied?:BunnyVariant;confirmed?:BunnyIdentity;intent?:{variant:BunnyVariant;key:string}};
let saved:Saved|null=null,loaded:string|null=null,flight:Promise<void>|null=null;
const listeners=new Set<()=>void>();
const notify=()=>{for(const fn of listeners)try{fn();}catch{}};
function read(){
 const owner=sessionUserId()??null;if(loaded===owner)return saved;
 loaded=owner;saved=null;
 if(owner)try{const value=JSON.parse(storage.getString(kBunnyIdentity.name)??'null');
  if(value?.owner===owner&&(value.applied===undefined||isBunnyVariant(value.applied)))saved=value;
 }catch{}
 return saved;
}
function write(next:Saved){storage.set(kBunnyIdentity.name,JSON.stringify(next));saved=next;loaded=next.owner;}
export function bunnyVariant(owner=sessionUserId()??''):BunnyVariant{
 const value=read();
 if(value?.owner===owner)return value.applied??value.intent?.variant??value.confirmed?.variant??'biscuit';
 return value?.confirmed?.partnerId===owner?value.confirmed.partnerVariant??'biscuit':'biscuit';
}
export function useBunnyVariant(owner?:string){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn);};},()=>bunnyVariant(owner),()=>bunnyVariant(owner));}
/** Journey portraits are identity, not the staged Home animation skin. Unknown
 * identities stay unknown instead of briefly impersonating Biscuit. */
export function adventureBunnyVariant(owner=sessionUserId()??'',identity?:BunnyIdentity):BunnyVariant|null{
 const value=read(),self=sessionUserId()??'';
 // A page can receive fresh Bootstrap props before the sync gate's layout
 // effect publishes them. Read that exact identity on the first render.
 const incoming=identity?.userId===self&&Number.isSafeInteger(identity.revision)&&identity.revision>=0
  &&(identity.variant===null||isBunnyVariant(identity.variant))?identity:undefined;
 const confirmed=incoming&&(!value?.confirmed||incoming.revision>=value.confirmed.revision)?incoming:value?.confirmed;
 if(owner!==self)return confirmed?.partnerId===owner?confirmed.partnerVariant:null;
 return confirmed?.finalized&&confirmed.variant?confirmed.variant:
  value?.intent?.variant??confirmed?.variant??null;
}
export function useAdventureBunnyVariant(owner?:string,identity?:BunnyIdentity){return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn);};},()=>adventureBunnyVariant(owner,identity),()=>adventureBunnyVariant(owner,identity));}
export function knownBunnyIdentity(){return read()?.confirmed;}
export function subscribeBunnyIdentity(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
export function useBunnyIdentity(){return useSyncExternalStore(subscribeBunnyIdentity,knownBunnyIdentity,knownBunnyIdentity);}
export function queueBunnySelection(variant:BunnyVariant){
 const owner=sessionUserId();if(!owner)throw Error('session_changed');
 const value=read();if(value?.confirmed?.finalized)return;
 if(value?.intent?.variant===variant)return; // retry replays original immutable key
 write({owner,applied:variant,confirmed:value?.confirmed,intent:{variant,key:randomUUID()}});notify();
}
export function observeBunnyIdentity(identity:BunnyIdentity){
 if(identity.userId!==sessionUserId())return;
 const value=read();if(value?.confirmed&&identity.revision<value.confirmed.revision)return;
 if(value?.confirmed&&JSON.stringify(value.confirmed)===JSON.stringify(identity))return;
 write({owner:identity.userId,applied:value?.applied??identity.variant??undefined,intent:value?.intent,confirmed:identity});
 // Metadata may change silently; only applied colour subscribers repaint.
 notify();
}
export function syncBunnyIdentity(finalize=false):Promise<void>{
 const owner=sessionUserId(),epoch=sessionEpoch();if(!owner)return Promise.resolve();
 if(flight)return flight.then(()=>{
  if(owner!==sessionUserId()||epoch!==sessionEpoch())return;
  return finalize||read()?.intent?syncBunnyIdentity(finalize):undefined;
 });
 const current=()=>owner===sessionUserId()&&epoch===sessionEpoch();
 const task=(async()=>{
  const intent=read()?.intent;
  if(intent){
   try{
    const receipt=await apiClient.post<BunnyIdentity&{error?:string}>('/api/vnext/bunny',intent);
    if(!current())return;if(receipt.error)throw Error(receipt.error);
    observeBunnyIdentity(receipt);
   }catch(error){
    const code=(error as {body?:{error?:string}})?.body?.error;
    if(!current())return;
    if(code!=='bunny_finalized')throw error;
    // The partner paired first and the server resolved a same-colour clash.
    // This is an authoritative selection, not a request to retry the old colour.
    const receipt=await apiClient.get<BunnyIdentity>('/api/vnext/bunny');
    if(!current())return;observeBunnyIdentity(receipt);
   }
   const value=read();if(value?.intent?.key===intent.key)write({...value,intent:undefined});
  }
  const identity=await apiClient.get<BunnyIdentity>(`/api/vnext/bunny${finalize?'?finalize=1':''}`);
  if(current())observeBunnyIdentity(identity);
 })().finally(()=>{if(flight===task)flight=null;});
 flight=task;return task;
}
/** Only an outstanding local selection needs I/O; confirmed accounts do not
 * add an identity request to every journey. Runs inside the durable worker. */
export function syncPendingBunnySelection():Promise<void>{return read()?.intent?syncBunnyIdentity():Promise.resolve();}
/** Connected owns this explicit safe visual handoff. Preparation starts before
 * dismissal; commit is synchronous when warm and remains session/revision scoped. */
export function prepareBunnyHandoff(prepare:(variant:BunnyVariant)=>Promise<unknown>,current:()=>boolean){
 const owner=sessionUserId(),epoch=sessionEpoch(),identity=read()?.confirmed;
 let ready=false,requested=false;
 const commit=()=>{
  if(!requested||!ready||!current()||owner!==sessionUserId()||epoch!==sessionEpoch()
    ||read()?.confirmed?.revision!==identity?.revision)return;
  const value=read();if(value&&identity?.variant){write({...value,applied:identity.variant});notify();}
 };
 if(owner&&identity?.variant&&bunnyVariant()!==identity.variant){
  void prepare(identity.variant).then(()=>{ready=true;commit();}).catch(()=>{});
 }
 return ()=>{requested=true;commit();};
}
/** Called only on a NEW Home entry. No incoming message swaps a visible bunny. */
export async function adoptBunnyOnHome(prepare:(variant:BunnyVariant)=>Promise<unknown>,current:()=>boolean){
 const owner=sessionUserId(),epoch=sessionEpoch();
 const identity=read()?.confirmed;
 if(!owner||!identity?.variant||bunnyVariant()===identity.variant)return;
 await prepare(identity.variant);
 if(!current()||epoch!==sessionEpoch()||owner!==sessionUserId()||read()?.confirmed?.revision!==identity.revision)return;
 const value=read();if(value){write({...value,applied:identity.variant});notify();}
}
subscribeSessionIdentity(()=>{saved=null;loaded=null;flight=null;notify();});
