import * as FS from 'expo-file-system/legacy';
import { Image } from 'react-native';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import { apiClient } from './api';
import { sessionEpoch, sessionUserId } from './session-lifecycle';
import { BURROW_ROOM_PHOTO_DIRECTORY, waitForRoomPhotoCleanup } from '@/shared/storage/artifacts';
import { verifyPhotoFile } from './burrow-room-photo-cache';

import { kJournalPhotoDevice } from '@/shared/storage/keys';
import { storage } from './storage';

export type JournalPhotoPreview = { uri:string; width:number; height:number };
export type JournalPhotoDraft = JournalPhotoPreview & { id:string; captureDay?:string };
type ArchiveRow = import('./burrow-history').HistoryRow;
type Work = {send:{id:string;received:boolean}[]; moments?:Record<string,{scope:string;row:ArchiveRow}>; receive:string[]};
const listeners=new Set<(owner:string,id:string,uri:string)=>void>();
// Only recently verified immutable file locations. Authority comes from the
// current journal intent or authorized history row, never from this index.
const verifiedLocations = new Map<string, string>();
let verifiedEpoch = -1;
export function readyJournalPhoto(owner: string, id: string) {
  if (verifiedEpoch !== sessionEpoch()) { verifiedLocations.clear(); verifiedEpoch = sessionEpoch(); }
  return owner === sessionUserId() ? verifiedLocations.get(id) : undefined;
}
function rememberPhoto(owner: string, id: string, uri: string) {
  if (readyJournalPhoto(owner, id) === uri || owner !== sessionUserId()) return;
  verifiedLocations.set(id, uri);
  if (verifiedLocations.size > 128) verifiedLocations.delete(verifiedLocations.keys().next().value!);
  for (const listener of listeners) listener(owner, id, uri);
}
export function onJournalPhotoSaved(listener:(owner:string,id:string,uri:string)=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}
export function releaseJournalDraft(uri:string){
  if(FS.cacheDirectory && uri.startsWith(FS.cacheDirectory))void FS.deleteAsync(uri,{idempotent:true}).catch(()=>{});
}

function device(){
  let token=storage.getString(kJournalPhotoDevice.name);
  if(!token){token=randomUUID();storage.set(kJournalPhotoDevice.name,token);}
  return token;
}
const api='/api/vnext/journal-photos';
const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const encoding={encoding:FS.EncodingType.Base64};
function location(owner:string,id:string){
  if(!uuid.test(owner)||!uuid.test(id)||!BURROW_ROOM_PHOTO_DIRECTORY)throw Error('Invalid journal photo');
  return BURROW_ROOM_PHOTO_DIRECTORY+'journal/'+owner+'/'+id+'.jpg';
}

export async function pickJournalPhoto(source: 'camera' | 'library' = 'library', onPicked?: (photo: JournalPhotoPreview) => void):Promise<JournalPhotoDraft|null>{
  if (source === 'camera' && !(await requestCameraPermissionsAsync()).granted) throw Error('camera_permission');
  const picker = source === 'camera' ? launchCameraAsync : launchImageLibraryAsync;
  const result = await picker({mediaTypes:['images'],quality:1,exif:true});
  if(result.canceled)return null;
  const image=result.assets[0];
  const {width,height}=image.width>0&&image.height>0?image:await Image.getSize(image.uri);
  onPicked?.({uri:image.uri,width,height});
  const dimension=width>=height?'width':'height';
  const size=Math.min(960,Math.max(width,height));
  let photo=await manipulateAsync(image.uri,[{resize:{[dimension]:size}}],{format:SaveFormat.JPEG,compress:.66});
  const info=await FS.getInfoAsync(photo.uri);
  if(info.exists&&info.size>245760){
    const smaller=await manipulateAsync(photo.uri,[{resize:{[dimension]:Math.min(720,size)}}],{format:SaveFormat.JPEG,compress:.52});
    await FS.deleteAsync(photo.uri,{idempotent:true}); photo=smaller;
  }
  const taken=image.exif?(await import('./gallery-model')).captureDay(image.exif):undefined;
  return {id:randomUUID(),uri:photo.uri,width:photo.width,height:photo.height,...(taken?{captureDay:taken}:{})};
}
async function writePhoto(owner:string,id:string,source:{base64:string}|{uri:string}){
  const epoch=sessionEpoch();
  const current=()=>owner===sessionUserId()&&epoch===sessionEpoch();
  if(!current())throw Error('session_changed');
  const path=location(owner,id);
  await waitForRoomPhotoCleanup();
  const temp=path+'.'+randomUUID()+'.part.jpg';
  try{
    await FS.makeDirectoryAsync(path.slice(0,path.lastIndexOf('/')),{intermediates:true});
    if('base64' in source)await FS.writeAsStringAsync(temp,source.base64,encoding);
    else await FS.copyAsync({from:source.uri,to:temp});
    await verifyPhotoFile(temp,epoch);
    if(!current())throw Error('session_changed');
    await FS.moveAsync({from:temp,to:path});
    if(!current()){await FS.deleteAsync(path,{idempotent:true});throw Error('session_changed');}
    rememberPhoto(owner,id,path);
    return path;
  }finally{await FS.deleteAsync(temp,{idempotent:true}).catch(()=>{});}
}
export async function keepJournalPhoto(photo:JournalPhotoDraft){
  const owner=sessionUserId();
  if(!owner)throw Error('session_changed');
  const path=location(owner,photo.id);
  if((await FS.getInfoAsync(path)).exists){await verifyPhotoFile(path,sessionEpoch());rememberPhoto(owner,photo.id,path);return path;}
  return writePhoto(owner,photo.id,photo);
}
const downloads=new Map<string,Promise<string|null>>();
/** Both the background recipient and the visible card use this same atomic file. */
export function readJournalPhoto(owner:string,id:string){
  const epoch=sessionEpoch(),key=epoch+':'+owner+':'+id;
  const active=downloads.get(key);
  if(active)return active;
  const read=async()=>{
    if(owner!==sessionUserId())return null;
    await waitForRoomPhotoCleanup();
    const path=location(owner,id);
    if((await FS.getInfoAsync(path)).exists){
      try{await verifyPhotoFile(path,epoch);if(epoch!==sessionEpoch())return null;rememberPhoto(owner,id,path);return path;}catch{if(epoch!==sessionEpoch())return null;}
    }
    const result=await apiClient.post<{available:boolean;photo?:string;digest?:string}>(api,{action:'read',id,owner,device:device()});
    if(!result.available||!result.photo||epoch!==sessionEpoch())return null;
    const digest=await digestStringAsync(CryptoDigestAlgorithm.SHA256,result.photo);
    if(digest!==result.digest||epoch!==sessionEpoch())throw Error('journal_photo_incomplete');
    return writePhoto(owner,id,{base64:result.photo});
  };
  const task=read().finally(()=>downloads.delete(key));
  downloads.set(key,task);
  return task;
}
let flight:Promise<void>|undefined;
let repeat=false;
export async function syncJournalPhotos(){
  if(flight){repeat=true;return flight;}
  const sync=async()=>{
    do {
      repeat=false;
      const owner=sessionUserId(),epoch=sessionEpoch();
      if(!owner)return;
      const work=await apiClient.post<Work>(api,{action:'sync',owner});
      for(const {id,received} of work.send){
        if(epoch!==sessionEpoch())return;
        const path=location(owner,id);
        if((await FS.getInfoAsync(path)).exists){
          const photo=await FS.readAsStringAsync(path,encoding);
          if(epoch!==sessionEpoch())return;
          await apiClient.post(api,{action:'upload',owner,id,photo,received});
        }
      }
      let received=0;
      for(const id of work.receive){
        if(epoch!==sessionEpoch())return;
        if(await readJournalPhoto(owner,id)&&epoch===sessionEpoch()){
          const entry=work.moments?.[id];
          if(work.moments){
            if(!entry?.row.record||entry.row.record.photoId!==id||!entry.scope.startsWith(owner+':'))continue;
            const {archiveMoments}=await import('./moments-archive');
            if(epoch!==sessionEpoch())return;
            archiveMoments(entry.scope,[entry.row]);
            const row=entry.row;
            if(row.record?.shared&&'actor_id' in row&&row.actor_id!==owner){
              const prefix=owner+':'+row.actor_id+':';
              if(entry.scope.startsWith(prefix)){
                const generation=entry.scope.slice(prefix.length);
                void import('./gallery').then(gallery=>gallery.rememberGalleryRecap(owner,generation,id,
                  row.created_at,row.localDate)).catch(()=>{});
              }
            }
          }
          await apiClient.post(api,{action:'ack',id,owner,device:device()});
          received++;
        }
      }
      if(received===24)repeat=true;
    }while(repeat);
  };
  flight=sync().finally(()=>{flight=undefined;});
  return flight;
}
