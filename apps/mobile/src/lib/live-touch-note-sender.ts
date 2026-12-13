import {randomUUID} from 'expo-crypto';
import {LIVE_TOUCH,type LiveTouchBeat} from '@novame/domain';
import {kLiveTouchSender} from '../shared/storage/keys';
import {storage} from './storage';
import {sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {appendLiveTouch,recoverLiveTouchReceipt,sealLiveTouch,startLiveTouch,type LiveTouchReceipt} from './live-touch-note-api';

type Job={scope:string;id:string;pair:string;toy:string;photo:string;localStart:number;firstBeat:LiveTouchBeat;
 receipt?:LiveTouchReceipt;next:number;batches:LiveTouchBeat[][];total?:number};
let scope='',job:Job|null=null,timer:ReturnType<typeof setTimeout>|undefined;
let flight:AbortController|undefined;
let queued:LiveTouchBeat[]=[];
let captureOwner:string|undefined;
let captureEnded=false;
let accepted:(()=>void)|undefined;
const jobWindow=LIVE_TOUCH.durationMs+LIVE_TOUCH.graceMs;
const startWindow=8_000;
// The server's window starts when it accepts the first beat, not at the first local touch.
function retryUntil(value:Job){return value.localStart+jobWindow+startWindow;}
let failure:((error:string)=>void)|undefined;

function save(value:Job|null){
 if(value)storage.set(kLiveTouchSender.name,JSON.stringify(value));
 else storage.remove(kLiveTouchSender.name);
 job=value;
}
export function setLiveTouchSenderScope(next:string){
 if(scope===next)return;
 const previous=scope;
 clearTimeout(timer);timer=undefined;flight?.abort();flight=undefined;
 if(previous&&!next)try{storage.remove(kLiveTouchSender.name);}catch{}
 scope=next;job=null;queued=[];failure=undefined;captureOwner=undefined;captureEnded=false;accepted=undefined;
 if(!next)return;
 try{
  const saved=JSON.parse(storage.getString(kLiveTouchSender.name)??'null') as Job|null;
  if(saved?.scope===next&&Date.now()<retryUntil(saved))job=saved;
  else storage.remove(kLiveTouchSender.name);
 }catch{}
 drain();
}
subscribeSessionIdentity(()=>setLiveTouchSenderScope(''));

function schedule(ms:number){
 if(timer)return;
 timer=setTimeout(()=>{timer=undefined;flushLiveTouchSender();},ms);
}
function current(value:Job){return scope===value.scope&&job?.id===value.id&&scope.split(':')[0]===sessionUserId();}
export function flushLiveTouchSender(){
 if(job&&Date.now()>=retryUntil(job)){drain();return;}
 if(job&&(queued.length||captureEnded&&job.total===undefined)){
  const batches=[...job.batches];
  for(let i=0;i<queued.length;i+=LIVE_TOUCH.maxBatch)batches.push(queued.slice(i,i+LIVE_TOUCH.maxBatch));
  const total=captureEnded?(job.next||1)+batches.reduce((n,batch)=>n+batch.length,0):job.total;
  try{save({...job,batches,total});queued=[];}catch{schedule(1_000);return;}
 }
 drain();
}
export function completeLiveTouchSender(recordingKey:string){
 if(!job||captureOwner!==recordingKey)return;
 captureEnded=true;
 flushLiveTouchSender();
}

function stopSending(value:Job,code?:string){
 const onError=failure;
 finishJob();
 if(!value.receipt){
  onError?.(code==='touch_quota_used'?'You’ve already used your Touch Note allowance.':'We couldn’t confirm your Touch Note. Check your connection and try again.');
 }else if(value.batches.length||queued.length){
  onError?.('Some touches couldn’t be sent. Your partner can play the part they received.');
 }
}
function drain(){
 const value=job;
 if(!value||flight||!current(value))return;
 const maximum=retryUntil(value);
 if(Date.now()>=maximum){
  stopSending(value);
  return;
 }
 const batch=value.batches[0];
 const total=value.total;
 if(value.receipt&&!batch){
  if(total===undefined)return;
  if(!value.receipt.sealsArchive){finishJob();return;}
 }
 const controller=new AbortController();flight=controller;
 const startUntil=value.localStart+startWindow;
 const shouldStart=!value.receipt&&Date.now()<startUntil;
 const deadline=setTimeout(()=>controller.abort(),Math.max(1,Math.min(3_500,(shouldStart?startUntil:maximum)-Date.now())));
 const {id,pair,toy,photo}=value;
 const write=!value.receipt?(shouldStart?startLiveTouch({id,pair,toy,photo,beats:[value.firstBeat]},controller.signal)
  :recoverLiveTouchReceipt(pair,id,controller.signal)):
  batch?appendLiveTouch({id,pair,first:value.next,beats:batch},controller.signal):
  sealLiveTouch(id,pair,total!,controller.signal);
 let retry=false;
 void write.then(result=>{
  if(!current(value)||!job)return;
  if(!result){retry=true;return;}
  if('startedAt' in result){save({...job,receipt:result,next:1});accepted?.();}
  else if('total' in result){
   if(result.total!==total)throw Error('invalid_touch_total');
   finishJob();
  }else{
   if(!batch||result.next!==value.next+batch.length)throw Error('invalid_touch_cursor');
   save({...job,next:result.next,batches:job.batches.slice(1)});
  }
 },error=>{
  if(!current(value))return;
  const code=error?.body?.error;
  if([400,401,403,404,409].includes(error?.status)&&!['touch_sequence_changed','touch_batch_early'].includes(code)){
   stopSending(value,code);
   return;
  }
  retry=true;
 }).catch(()=>{retry=true;}).finally(()=>{
  clearTimeout(deadline);
  if(flight!==controller)return;
  flight=undefined;
  if(retry&&current(value)){clearTimeout(timer);timer=undefined;schedule(1_000);}
  else drain();
 });
}
function finishJob(){
 clearTimeout(timer);timer=undefined;queued=[];failure=undefined;captureOwner=undefined;captureEnded=false;accepted=undefined;
 try{save(null);}catch{job=null;}
}

export function recordLiveTouchBeats(expectedScope:string,recordingKey:string,toy:string,photo:string,beats:LiveTouchBeat[],onError:(error:string)=>void,onAccepted:()=>void){
 if(!beats.length||scope!==expectedScope||scope.split(':')[0]!==sessionUserId())return;
 if(job&&Date.now()>=retryUntil(job))stopSending(job);
 if(captureEnded)return;
 if(job&&captureOwner!==recordingKey){
  if(beats[0][0]===0)onError('Your previous Touch Note is still being sent.');
  return;
 }
 if(!job){
  if(beats[0][0]!==0)return;
  const value:Job={scope,id:randomUUID(),pair:scope.split(':')[2],toy,photo,localStart:Date.now(),firstBeat:beats[0],next:0,batches:[]};
  try{save(value);}catch{onError('Could not save your Touch Note on this device.');return;}
  captureOwner=recordingKey;failure=onError;accepted=onAccepted;
  beats=beats.slice(1);
  drain();
 }
 const value=job;
 if(!value)return;
 const count=(value.next||1)+value.batches.reduce((n,batch)=>n+batch.length,0)+queued.length;
 queued.push(...beats.slice(0,Math.max(0,LIVE_TOUCH.maxBeats-count)));
 if(queued.length)schedule(LIVE_TOUCH.batchMs);
}
