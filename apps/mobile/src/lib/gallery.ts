import * as FS from 'expo-file-system/legacy';
import { Image } from 'react-native';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { randomUUID, digestStringAsync,CryptoDigestAlgorithm } from 'expo-crypto';
import {decode} from 'base64-arraybuffer';
import { BURROW_ROOM_PHOTO_DIRECTORY,waitForRoomPhotoCleanup } from '@/shared/storage/artifacts';
import {kGallery} from '@/shared/storage/keys';
import {galleryScope,galleryDisplayScope,cachedGalleryFrameVersion} from './gallery-scope';
import {apiClient} from './api';
import {sessionEpoch,sessionUserId} from './session-lifecycle';
import {verifyPhotoFile,cachedRoomPhotoUri} from './burrow-room-photo-cache';
import {readJournalPhoto} from './journal-photos';
import {storage} from './storage';
import {supabase} from './supabase';
import {validDay,type GalleryStyle,photoDay,type Exhibit,type GalleryDates} from './gallery-model';

export type Scope={owner:string;generation:string;epoch:number};
type Presentation={crop?:GalleryStyle['crop'];ratio?:number|null;hidden?:true};
type Stored=Exhibit & {generation:string;local?:boolean;hidden?:boolean;presentation?:Presentation};
type Job={id:string;generation:string;taken:string;width:number;height:number;fingerprint:string};
type DateIntent={action:'setup'|'date';input:Record<string,unknown>};
type Archive={layouts?:Record<string,string[][]>;edits?:Record<string,PhotoEdit>;theme?:string;personalRecaps?:Record<string,Stored>;openedAt?:Record<string,string>;hiddenSources?:Record<string,boolean>;items:Record<string,Stored>;dates:Record<string,GalleryDates>;jobs:Job[];intent?:Record<string,DateIntent|DateIntent[]>;remaining:Record<string,number>};
type Picture=Exhibit & {generation:string;presentation?:Presentation;hidden?:boolean};
type StyleIntent={generation:string;key:string;patch:Presentation};
type PhotoEdit=GalleryStyle & {day?:string;pending?:{generation:string;key:string;taken:string};styles?:StyleIntent[];
 archived?:{generation:string;style:Presentation;day?:string}};
export function photoKey(p:Picture){
 return p.source==='frame'?p.generation+':frame:'+Date.parse(p.published):p.id;
}
export function galleryPresentation<T extends Picture>(a:Archive,p:T){
 const edit=a.edits?.[photoKey(p)];
 // Old device-only choices remain private until a shared edit supersedes them.
 const style:Presentation={...p.presentation};
 for(const intent of edit?.styles??[])if(intent.generation===p.generation)Object.assign(style,intent.patch);
 const archived=edit?.archived?.generation===p.generation?edit.archived:undefined;
 if(archived)Object.assign(style,archived.style);
 return {...p,hidden:!!(p.hidden||edit?.hidden||style.hidden),
  ratio:'ratio' in style?style.ratio??undefined:edit?.ratio,crop:style.crop??edit?.crop,
  taken:archived?.day??(edit?.pending?.generation===p.generation?edit.pending.taken:undefined)??edit?.day??p.taken};
}
export function editGalleryPhoto(s:Scope,p:Picture,patch:GalleryStyle & {day?:string}){
 if(patch.day&&!validDay(patch.day))throw Error('invalid_date');
 update(s,a=>{
  const edits=a.edits??={},key=photoKey(p),edit=edits[key]??={};
  const {day,...style}=patch;
  const local=a.personalRecaps?.[p.id];
  const presentation:Presentation=style.hidden?{hidden:true}:{
    ...('ratio' in style?{ratio:style.ratio??null}:{}),...(style.crop?{crop:style.crop}:{})
  };
  // A retained copy can still be adjusted over its last shared framing.
  if(!local&&p.generation!==s.generation){
   const copy=edit.archived??={generation:p.generation,style:{}};
   Object.assign(copy.style,presentation);
   if(day)copy.day=day;
   return;
  }
  if(local||s.generation.startsWith('solo:'))Object.assign(edit,style);
  else if(Object.keys(presentation).length){
   (edit.styles??=[]).push({generation:s.generation,key:randomUUID(),patch:presentation});
  }
  if(day){
   if(local)edit.day=day;
   else edit.pending={generation:s.generation,key:randomUUID(),taken:day};
  }
 },true);
}
// A Home preview is keyed by the local timestamp until the server adopts it.
export function adoptGalleryFrame(s:Scope,preview:string,published:string){
 current(s);
 const from=s.generation+':frame:'+Date.parse(preview),to=s.generation+':frame:'+Date.parse(published);
 if(from!==to&&readArchive(s.owner).edits?.[from])update(s,a=>{
  a.edits![to]=a.edits![from];delete a.edits![from];
 });
 return refreshGalleryAfterSource(s);
}
export function saveGalleryLayout(s:Scope,groups:string[][]){
 update(s,a=>{(a.layouts??={})[s.generation]=groups;},true);
}

function withdraw(a:Archive,item:Picture){
 const hidden=a.hiddenSources??={};
 hidden[item.generation+':'+item.id]=true;
 if(item.source==='frame')hidden[item.generation+':frame-time:'+Date.parse(item.published)]=true;
 // A lost upload response may leave a job for a published, now withdrawn photo.
 if(item.source==='import'&&a.jobs.length)a.jobs=a.jobs.filter(j=>j.id!==item.id||j.generation!==item.generation);
 delete a.items[item.id];
 delete a.personalRecaps?.[item.id];
 delete a.edits?.[photoKey(item)];
}
async function flushPhotoEdits(s:Scope){
 const a=readArchive(s.owner);
 if(!a.edits)return;
 const items=new Map(Object.values(a.items).map(p=>[photoKey(p),p]));
 for(const [key,edit] of Object.entries(a.edits)){
  const pending=edit.pending,item=items.get(key);
  if(item?.generation!==s.generation||a.jobs.some(j=>j.id===item.id))continue;
  for(const intent of edit.styles??[]){
   if(intent.generation!==s.generation)continue;
   try{
    const receipt=await call<{presentation:Presentation}>(s,'photoStyle',{id:item.id,key:intent.key,patch:intent.patch});
    if(!receipt.presentation)break;
    update(s,data=>{
     const target=data.items[item.id],saved=data.edits?.[key];
     if(target&&receipt.presentation.hidden){withdraw(data,target);return;}
     if(target)target.presentation=receipt.presentation;
     if(saved)saved.styles=saved.styles?.filter(i=>i.key!==intent.key);
    });
    if(receipt.presentation.hidden){
     // Only the Gallery copy. Recap originals use the separate journal directory.
     await FS.deleteAsync(localPhoto(s.owner,{source:'import',id:item.id}),{idempotent:true});
     break;
    }
   }catch{current(s);break;} // Never let a later gesture overtake an uncertain write.
  }
  if(!pending||pending.generation!==s.generation||edit.styles?.some(i=>i.patch.hidden))continue;
  try{
   const receipt=await call<{taken:string}>(s,'photoDate',{id:item.id,key:pending.key,taken:pending.taken});
   if(!validDay(receipt.taken))continue;
   update(s,data=>{
    const target=data.items[item.id];
    if(target)target.taken=receipt.taken;
    const saved=data.edits?.[key];
    if(saved?.pending?.key===pending.key)delete saved.pending;
   });
  }catch{current(s);/* Retry this immutable intent on the next sync. */}
 }
}

const key=(owner:string)=>kGallery.keyFor(owner);
export function galleryVisitorSeed(owner:string,now=new Date()){
  const name=kGallery.keyFor('visitors:'+owner);
  const until=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime();
  let prior:{seed:number;until:number;daily?:boolean}|undefined;
  try{prior=JSON.parse(storage.getString(name)??'null');}catch{}
  if(prior?.daily&&prior.until===until&&Number.isInteger(prior.seed))return prior;
  const seed=prior&&Number.isInteger(prior.seed)?(prior.seed+3)%120:Math.floor(Math.random()*120);
  const next={seed,until,daily:true};
  storage.set(name,JSON.stringify(next));return next;
}
export function subscribeGalleryArchive(owner:string,changed:()=>void){
  const archiveKey=key(owner);
  const listener=storage.addOnValueChangedListener(k=>{if(k===archiveKey)changed();});
  return ()=>listener.remove();
}
export function readArchive(owner:string):Archive {
  const raw=storage.getString(key(owner));
  const archive:Archive=raw?JSON.parse(raw):{items:{},dates:{},jobs:[],remaining:{}};
  for(const gen of Object.keys(archive.intent??{})){
    const dates=projectDates(archive.dates[gen],dateQueue(archive,gen));
    if(dates)archive.dates[gen]=dates;
  }
  return archive;
}
function current(s:Scope) {
  if(s.owner!==sessionUserId()||s.epoch!==sessionEpoch()||galleryScope()!==s.generation)throw Error('pair_changed');
}
function update(s:Scope,edit:(data:Archive)=>void,localOnly=false) {
  if(localOnly){
    if(s.owner!==sessionUserId()||s.epoch!==sessionEpoch()||galleryDisplayScope()!==s.generation)throw Error('pair_changed');
  }else current(s);
  const data=readArchive(s.owner);edit(data);
  const value=JSON.stringify(data);
  if(storage.getString(key(s.owner))!==value)storage.set(key(s.owner),value);
}
export function setGalleryTheme(s:Scope,theme:string){update(s,a=>{a.theme=theme;},true);}
const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
function directory(owner:string){
  if(!uuid.test(owner)||!BURROW_ROOM_PHOTO_DIRECTORY)throw Error('storage_unavailable');
  return BURROW_ROOM_PHOTO_DIRECTORY+'gallery/'+owner+'/';
}
export function localPhoto(owner:string,item:{id:string;source:string}){
  if(!uuid.test(item.id)||!uuid.test(owner))throw Error('invalid_photo');
  return item.source==='recap'?BURROW_ROOM_PHOTO_DIRECTORY+'journal/'+owner+'/'+item.id+'.jpg':directory(owner)+item.id+'.jpg';
}
async function call<T>(s:Scope,action:string,values:Record<string,unknown>={}){
  current(s);
  const result=await apiClient.post<T & {error?:string}>('/api/vnext/gallery',{...values,action,owner:s.owner,generation:s.generation});
  current(s);
  if(result.error)throw Error(result.error);
  return result;
}
async function saveFile(s:Scope,id:string,write:(path:string)=>Promise<unknown>) {
  await waitForRoomPhotoCleanup();current(s);
  const dir=directory(s.owner);
  await FS.makeDirectoryAsync(dir,{intermediates:true});
  const dest=localPhoto(s.owner,{id,source:'import'}),temp=dest+'.'+randomUUID()+'.part.jpg';
  try {
    await write(temp);await verifyPhotoFile(temp,s.epoch);current(s);
    await FS.moveAsync({from:temp,to:dest});
    current(s);
    return dest;
  }finally{await FS.deleteAsync(temp,{idempotent:true}).catch(()=>{});}
}
async function fetchExhibit(s:Scope,item:Exhibit) {
  const local=localPhoto(s.owner,item);
  if((await FS.getInfoAsync(local)).exists){
    try{await verifyPhotoFile(local,s.epoch);return local;}catch{current(s);}
  }
  if(item.source==='recap')return readJournalPhoto(s.owner,item.id);
  if(item.source==='frame'){
    const uri=cachedRoomPhotoUri({id:item.id,updatedAt:item.published})??cachedRoomPhotoUri(cachedGalleryFrameVersion(item.published));
    if(uri&&(await FS.getInfoAsync(uri)).exists){
      try{return await saveFile(s,item.id,path=>FS.copyAsync({from:uri,to:path}));}catch{current(s);}
    }
  }
  const {url}=await call<{url:string}>(s,'read',{id:item.id});
  return saveFile(s,item.id,async path=>{
    const result=await FS.downloadAsync(url,path);
    if(result.status!==200)throw Error('download_failed');
  });
}
function dateQueue(a:Archive,gen:string):DateIntent[]{
  const pending=a.intent?.[gen];
  return Array.isArray(pending)?pending:pending?[pending]:[];
}
function projectDates(base:GalleryDates|undefined,intents:DateIntent[]){
  for(const {action,input} of intents){
    if(action==='setup')base??=input.dates as GalleryDates;
    else if(base)base={...base,[String(input.key)]:input.date as {day:string;label:string}};
  }
  return base;
}
export function setDates(s:Scope,action:'setup'|'date',input:Record<string,unknown>) {
  update(s,a=>{
    if(action==='setup')(a.openedAt??={})[s.generation]??=new Date().toISOString();
    const intents=[...dateQueue(a,s.generation),{action,input}];
    (a.intent??={})[s.generation]=intents;
    const dates=projectDates(a.dates[s.generation],intents);
    if(dates)a.dates[s.generation]=dates;
  },true);
}
const dateFlushes=new Map<string,Promise<void>>();
function flushDates(s:Scope){
 const token=s.owner+":"+s.generation+":"+s.epoch;
 const prior=dateFlushes.get(token);if(prior)return prior;
 const task=flushDateQueue(s).finally(()=>dateFlushes.delete(token));
 dateFlushes.set(token,task);return task;
}
async function flushDateQueue(s:Scope){
  for(;;){
    const next=dateQueue(readArchive(s.owner),s.generation)[0];
    if(!next)return;
    const receipt=await call<{dates:GalleryDates}>(s,next.action,next.input);
    update(s,a=>{
      const rest=dateQueue(a,s.generation).slice(1);
      if(rest.length)a.intent![s.generation]=rest;
      else delete a.intent![s.generation];
      a.dates[s.generation]=projectDates(receipt.dates,rest)!;
    });
  }
}
// First open/recovery in each session reconciles the full wall; foreground refreshes
// then request only newer metadata. Unfinished downloads stay in the private manifest.
const checkpoints=new Map<string,{after:string;afterId:string}>();
const retryAfter=new Map<string,number>();
// A receipt can land while an older list request is still in flight.
const dirty=new Set<string>();
const scopeToken=(s:Scope)=>s.owner+':'+s.generation+':'+s.epoch;
export function refreshGalleryAfterSource(s:Scope){
  current(s);
  const token=scopeToken(s);
  if(syncing.has(token))dirty.add(token);
  else return syncGallery(s);
}
const syncing=new Map<string,Promise<void>>();
export async function syncGallery(s:Scope,changed:()=>void=()=>{}) {
  current(s);
  const token=s.owner+':'+s.generation+':'+s.epoch;
  const prior=syncing.get(token);
  if(prior){await prior;changed();return;}
  const run=async()=>{
    const local=readArchive(s.owner);
    const ids=Object.keys(local.items).filter(id=>!local.jobs.some(j=>j.id===id));
    for(let i=0;i<ids.length;i+=100){
      const removed=await call<{ids:string[];datesById?:Record<string,string>;stylesById?:Record<string,Presentation>}>(s,'removed',{ids:ids.slice(i,i+100)});
      if(removed.ids.length||removed.datesById||removed.stylesById){
        update(s,a=>{
          for(const [id,style] of Object.entries(removed.stylesById??{})){
            if(a.items[id]?.generation===s.generation)a.items[id].presentation=style;
          }
          for(const [id,day] of Object.entries(removed.datesById??{})){
            if(a.items[id]?.generation===s.generation&&validDay(day))a.items[id].taken=day;
          }
          for(const id of removed.ids){
            const item=a.items[id];
            if(item)withdraw(a,item);
          }
        });
        for(const id of removed.ids)await FS.deleteAsync(localPhoto(s.owner,{source:'import',id}),{idempotent:true});
        changed();
      }
    }
    if(!s.generation)return;
    await flushDates(s);
    const since=checkpoints.get(token);
    let firstPair=false;
    let newest:Exhibit|undefined;
    let cursor:Record<string,unknown>={};
    do{
      const page=await call<{firstPair?:boolean;items:(Exhibit&{presentation?:Presentation})[];dates:GalleryDates|null;remaining:number}>(s,'list',{...since,...cursor,includeWithdrawn:true});
      firstPair=page.firstPair===true;
      newest??=page.items[0];
      update(s,a=>{
        a.remaining[s.generation]=page.remaining;
        const dates=projectDates(page.dates??undefined,dateQueue(a,s.generation));
        if(dates)a.dates[s.generation]=dates;
        // An older list response must not erase a locally completed setup.
        for(const item of page.items){
          if(item.presentation?.hidden){
            withdraw(a,{...item,generation:s.generation});
            continue;
          }
          const prev=a.items[item.id];
          if(item.source==='handoff'&&a.personalRecaps?.[item.id]){
            if(a.personalRecaps[item.id].hidden)(a.edits??={})[item.id]={...a.edits[item.id],hidden:true};
            delete a.personalRecaps[item.id];
            if(a.edits?.[item.id])delete a.edits[item.id].day;
          }
          a.items[item.id]={...prev,...item,width:item.width||prev?.width,height:item.height||prev?.height,generation:s.generation};
        }
      });
      changed();

      const last=page.items.at(-1);
      if(page.items.length<64||!last)break;
      cursor={before:last.published,beforeId:last.id};
    }while(true);
    if(newest){if(checkpoints.size>8)checkpoints.clear();checkpoints.set(token,{after:newest.published,afterId:newest.id});}
    await flushPhotoEdits(s);
    const refreshed=readArchive(s.owner);
    const saved=Object.values(refreshed.items);
    const needsFiles=saved.filter(p=>p.generation===s.generation&&!galleryPresentation(refreshed,p).hidden&&(!p.local||!since)
      && (retryAfter.get(token+p.id)??0)<=Date.now());
    if(retryAfter.size>2000)retryAfter.clear();
    // Keep download concurrency bounded, but publish small bursts as one wall revision.
    const staged:{id:string;local:boolean;width?:number;height?:number}[]=[];
    const flush=()=>{
      if(!staged.length)return;
      update(s,a=>{for(const entry of staged)if(a.items[entry.id])Object.assign(a.items[entry.id],entry);});
      staged.length=0;
      changed();
    };
    let lastPublish=Date.now();
    for(let i=0;i<needsFiles.length;i+=2){
      // Reconcile a live edit before waiting for the rest of a large download.
      // The queued pass resumes missing files, including cold-start checks.
      if(dirty.has(token)){
        flush();
        if(!since)checkpoints.delete(token);
        return;
      }
      const changes=await Promise.all(needsFiles.slice(i,i+2).map(async item=>{
        const retryKey=token+item.id;
        try{
          if(item.local&&(await FS.getInfoAsync(localPhoto(s.owner,item))).exists)return;
          const uri=await fetchExhibit(s,item);
          if(uri){
            const size=item.width&&item.height?{width:item.width,height:item.height}:await Image.getSize(uri);
            retryAfter.delete(retryKey);
            return {id:item.id,...size,local:true};
          }
          retryAfter.set(retryKey,Date.now()+300000);
        }catch(error){
          current(s);
          retryAfter.set(retryKey,Date.now()+(error instanceof Error&&error.message==='unavailable'?300000:15000));
        }
        return item.local?{id:item.id,local:false}:undefined;
      }));
      for(const entry of changes)if(entry)staged.push(entry);
      if(Date.now()-lastPublish>=600||staged.length>=12){flush();lastPublish=Date.now();}
    }
    flush();
    if(firstPair)await handoffSoloPhotos(s);
  };
  const task=run().finally(()=>{
    syncing.delete(token);
    if(dirty.delete(token))void syncGallery(s).catch(()=>{});
  });
  syncing.set(token,task);return task;
}
export async function pickGalleryBatch(s:Scope,limit:number) {
  if(limit<1)throw Error('quota_reached');
  const result=await launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:Math.min(50,limit),quality:1,exif:true});
  if(result.canceled)return;
  const pickedAt=new Date();
  for(const image of result.assets.slice(0,limit)){
    const taken=photoDay(image.exif,pickedAt);
    current(s);
    const dimension=image.width>=image.height?'width':'height';
    const id=randomUUID();
    let accepted=false;
    for(const [size,quality] of [[1600,.74],[1280,.62],[960,.52],[720,.45]]){
      const photo=await manipulateAsync(image.uri,[{resize:{[dimension]:Math.min(size,Math.max(image.width,image.height))}}],{compress:quality,format:SaveFormat.JPEG});
      try{
        const info=await FS.getInfoAsync(photo.uri);
        if(!info.exists||info.size>524288||(size>960&&info.size>350*1024))continue;
        const bytes=await FS.readAsStringAsync(photo.uri,{encoding:FS.EncodingType.Base64});
        const fingerprint=await digestStringAsync(CryptoDigestAlgorithm.SHA256,bytes);
        current(s);
        if(!readArchive(s.owner).jobs.some(j=>j.generation===s.generation&&j.fingerprint===fingerprint)){
          await saveFile(s,id,path=>FS.copyAsync({from:photo.uri,to:path}));
          update(s,a=>{a.jobs.push({id,generation:s.generation,width:photo.width,height:photo.height,taken,fingerprint});a.items[id]={id,generation:s.generation,source:'import',width:photo.width,height:photo.height,taken,published:new Date().toISOString(),local:true};});
        }
        accepted=true;break;
      }finally{await FS.deleteAsync(photo.uri,{idempotent:true}).catch(()=>{});}
    }
    if(!accepted)throw Error('invalid_photo');
  }
}
const sending=new Map<string,Promise<void>>();
export async function deliverBatch(s:Scope) {
  current(s);
  const key=s.epoch+':'+s.generation;
  if(sending.has(key))return sending.get(key);
  async function send(job:Job){
    const reservation=await call<{done?:boolean;id:string;path:string;token:string}>(s,'reserve',job);
    if(!reservation.done){
      const file=await FS.readAsStringAsync(localPhoto(s.owner,{id:job.id,source:'import'}),{encoding:FS.EncodingType.Base64});
      current(s);
      const result=await supabase.storage.from('burrow-gallery').uploadToSignedUrl(reservation.path,reservation.token,decode(file),{contentType:'image/jpeg',upsert:false});
      // A lost success response leaves an existing immutable object. Commit verifies its digest.
      if(result.error && !/already exists|duplicate|409/i.test(result.error.message))throw result.error;
      await call(s,'commit',{id:reservation.id});
    }
    if(job.id!==reservation.id)await saveFile(s,reservation.id,path=>FS.copyAsync({from:localPhoto(s.owner,{id:job.id,source:'import'}),to:path}));
    update(s,a=>{
      a.jobs=a.jobs.filter(j=>j.id!==job.id);
      if(job.id!==reservation.id){
        a.items[reservation.id]={...a.items[job.id],...a.items[reservation.id],id:reservation.id,local:true};
        if(a.edits?.[job.id]){
          const prior=a.edits[reservation.id],incoming=a.edits[job.id];
          a.edits[reservation.id]={...prior,...incoming,styles:[...prior?.styles??[],...incoming.styles??[]]};
          delete a.edits[job.id];
        }
        delete a.items[job.id];
      }
    });
    if(job.id!==reservation.id)await FS.deleteAsync(localPhoto(s.owner,{id:job.id,source:'import'}),{idempotent:true});
  }
  const run=async()=>{
    await flushDates(s);
    const jobs=readArchive(s.owner).jobs.filter(j=>j.generation===s.generation);
    for(let i=0;i<jobs.length;i+=2){
      const result=await Promise.allSettled(jobs.slice(i,i+2).map(send));
      for(const task of result)if(task.status==='rejected')throw task.reason;
    }
  };
  const task=run().finally(()=>sending.delete(key));sending.set(key,task);return task;
}

// The server advertises this only for the owner's first mutual generation.
// A solo journal stays in its original store. Only the JPEG enters Gallery.
async function handoffSoloPhotos(s:Scope){
 const archive=readArchive(s.owner);
 for(const p of Object.values(archive.personalRecaps??{})){
  const {id,width,height}=p;
  if(!p.local||p.hidden||archive.edits?.[id]?.hidden||archive.items[id]||p.generation!=='solo:'+s.owner)continue;
  try{
   current(s);
   const uri=localPhoto(s.owner,p);
   if(!(await FS.getInfoAsync(uri)).exists)continue;
   const file=await FS.readAsStringAsync(uri,{encoding:FS.EncodingType.Base64});
   const fingerprint=await digestStringAsync(CryptoDigestAlgorithm.SHA256,file);
   const latest=readArchive(s.owner);
   if(!latest.personalRecaps?.[id]||latest.edits?.[id]?.hidden||latest.personalRecaps[id].hidden)continue;
   const taken=galleryPresentation(latest,p).taken;
   const ticket=await call<{done?:boolean;path:string;token:string}>(s,'handoff',{id,width,height,taken,fingerprint});
   if(!ticket.done){
    const response=await supabase.storage.from('burrow-gallery').uploadToSignedUrl(ticket.path,ticket.token,decode(file),{contentType:'image/jpeg',upsert:false});
    if(response.error&&!/already exists|duplicate|409/i.test(response.error.message))throw response.error;
    const now=readArchive(s.owner);
    if(!now.personalRecaps?.[id]||now.edits?.[id]?.hidden||now.personalRecaps[id].hidden)continue;
    await call(s,'commit',{id});
   }
   await saveFile(s,id,path=>FS.copyAsync({from:uri,to:path}));
   update(s,a=>{
    a.items[id]={...p,source:'handoff',generation:s.generation,local:true,taken};
    delete a.personalRecaps?.[id];
    const edit=a.edits?.[id];
    if(edit?.day){
     if(edit.day!==taken)edit.pending={generation:s.generation,key:randomUUID(),taken:edit.day};
     delete edit.day;
    }
   });
   dirty.add(scopeToken(s));
  }catch(e){
   current(s);
   if(!(e instanceof Error&&['unavailable','conflict','invalid_photo'].includes(e.message)))break;
  }
 }
}


export async function rememberSoloGalleryRecap(s:Scope,id:string,published:string,taken:string){
  if(!uuid.test(id)||s.owner!==sessionUserId()||s.epoch!==sessionEpoch())return;
  const uri=localPhoto(s.owner,{id,source:'recap'});
  if(!(await FS.getInfoAsync(uri)).exists)return;
  const size=await Image.getSize(uri);
  update(s,a=>{
    if(a.items[id]||a.hiddenSources?.[s.generation+':'+id])return;
    (a.personalRecaps??={})[id]??={id,generation:'solo:'+s.owner,source:'recap',published,taken,...size,local:true};
  },true);
}
/** A shared Recap receipt authorizes the existing private JPEG for this wall. */
export async function rememberGalleryRecap(owner:string,generation:string,id:string,published:string,taken:string){
  const s={owner,generation,epoch:sessionEpoch()};current(s);
  if(!uuid.test(id))return;
  const uri=localPhoto(owner,{id,source:'recap'});
  if(!(await FS.getInfoAsync(uri)).exists)return;
  const size=await Image.getSize(uri);
  update(s,a=>{
    if(a.hiddenSources?.[generation+':'+id])return;
    if(a.items[id])Object.assign(a.items[id],size,{local:true});
    else a.items[id]={id,generation,source:'recap',published,taken,...size,local:true};
  });
}
export function hideExhibit(s:Scope,id:string,localFrameDate?:string){
  update(s,a=>{
    if(a.personalRecaps?.[id])a.personalRecaps[id].hidden=true;
    else if(a.items[id])a.items[id].hidden=true;
    else{
      const hidden=a.hiddenSources??={};
      hidden[s.generation+':'+id]=true;
      if(localFrameDate)hidden[s.generation+':frame-time:'+Date.parse(localFrameDate)]=true;
    }
  });
}

export async function recoverExhibit(s:Scope,item:Stored){
  current(s);
  if(item.generation!==s.generation)return false;
  const uri=localPhoto(s.owner,item);
  // A cancelled image view is not evidence of corrupt private bytes.
  if((await FS.getInfoAsync(uri)).exists){
    try{const size=await Image.getSize(uri);if(size.width>0&&size.height>0)return true;}catch{current(s);}
    await FS.deleteAsync(uri,{idempotent:true});
  }
  checkpoints.delete(s.owner+':'+s.generation+':'+s.epoch);
  return !!await fetchExhibit(s,item);
}
