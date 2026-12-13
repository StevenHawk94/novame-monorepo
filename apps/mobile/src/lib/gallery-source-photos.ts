import {useEffect} from 'react';
import {archivedMoments} from './moments-archive';
import type {HistoryCursor} from './burrow-history';
import {useGalleryScope} from './gallery-scope';
import {useBurrowSelector} from './burrow-store';
import {currentFramePhotoFor} from './current-room-photo';
import {cachedRoomPhotoUri} from './burrow-room-photo-cache';
import {useAdventureJournalJobs} from './adventure-journal-jobs';
import {localPhoto,readArchive,rememberSoloGalleryRecap,rememberGalleryRecap,type Scope} from './gallery';
import type {Exhibit} from './gallery-model';

export type LocalPiece=Exhibit & {generation:string;uri?:string;local?:boolean;hidden?:boolean};

export function useGallerySourcePhotos(scope:Scope,peer:string|null|undefined,since?:string){
 const mine=useBurrowSelector(s=>currentFramePhotoFor(s.data?.roomPhotos??[],scope.owner));
 const theirs=useBurrowSelector(s=>peer&&s.data?.partner?.id===peer&&s.data.pairVersion===scope.generation
   ?currentFramePhotoFor(s.data.roomPhotos,peer):undefined);
 const jobs=useAdventureJournalJobs();
 const verified=useGalleryScope();
 const {owner,generation,epoch}=scope;
 useEffect(()=>{
   if(!generation)return;
   let active=true;
   const soloScope=owner+':solo:';
   async function restoreSolo(){
     const archive=readArchive(owner);
     const known=new Set([...Object.keys(archive.personalRecaps??{}),...Object.keys(archive.items)]);
     async function remember(id:string,published:string,taken:string){
       if(!active||known.has(id))return;
       known.add(id);
       await rememberSoloGalleryRecap({owner,generation,epoch},id,published,taken).catch(()=>{});
     }
     for(const job of jobs){
       if(!active)return;
       if(job.owner===owner&&job.scope===soloScope&&!job.blocked&&job.input.journalPhotoId&&!job.input.journalPair)
         await remember(job.input.journalPhotoId,job.savedAt??job.localDate,job.input.journalCaptureDay??job.localDate);
     }
     let cursor:HistoryCursor=null;
     do{
       if(!active)return;
       const page=archivedMoments(soloScope,'UTC',cursor);
       if(!page)break;
       for(const row of page.rows){
         if(!active)return;
         if('event_type' in row&&row.event_type==='adventure_record_saved'&&row.actor_id===owner&&row.record?.photoId)
           await remember(row.record.photoId,row.created_at,row.localDate);
       }
       cursor=page.hasMore?page.next:null;
       if(cursor)await new Promise(resolve=>setTimeout(resolve,0));
     }while(cursor);
   }
   void restoreSolo().catch(()=>{});
   return ()=>{active=false;};
 },[owner,generation,epoch,jobs]);
 useEffect(()=>{
   if(!peer||!generation||verified!==generation)return;
   let active=true;
   const restore=async()=>{
     const archive=readArchive(owner);
     for(const job of jobs){
       if(!active)return;
       const id=job.input.journalPhotoId;
       if(!id||job.owner!==owner||job.scope!==owner+':'+peer+':'+generation||job.blocked||
          !job.input.shareToPartner||!(job.snapshot||job.confirmedRecordId)||archive.items[id]?.local||
          archive.hiddenSources?.[generation+':'+id])continue;
       await rememberGalleryRecap(owner,generation,id,job.savedAt??job.localDate,job.input.journalCaptureDay??job.localDate).catch(()=>{});
     }
   };
   void restore().catch(()=>{});
   return ()=>{active=false;};
 },[owner,peer,generation,epoch,verified,jobs]);
 const photos:LocalPiece[]=[];
 if(!scope.generation)return photos;
 // Older Home frames can predate the exhibit index. Both partners have the
 // authorized room snapshot, even when only one of them owns the frame.
 for(const frame of [mine,theirs]){
   if(!frame||(!peer&&since&&!(Date.parse(frame.updatedAt)>=Date.parse(since))))continue;
   const uri=cachedRoomPhotoUri(frame);
   if(!uri)continue;
   photos.push({id:'frame:'+frame.id+':'+frame.updatedAt,generation:scope.generation,source:'frame',uri,
    published:frame.updatedAt,taken:('captureDay' in frame&&typeof frame.captureDay==='string'?frame.captureDay:frame.updatedAt.slice(0,10)),width:201,height:290,local:true});
 }
 for(const job of jobs){
  const id=job.input.journalPhotoId;
  if(!peer||!id||job.owner!==scope.owner||job.blocked||!job.input.shareToPartner||
    job.scope!==scope.owner+':'+peer+':'+scope.generation)continue;
  photos.push({id,source:'recap',generation:scope.generation,taken:job.input.journalCaptureDay??job.localDate,
    published:job.savedAt??job.localDate,uri:localPhoto(scope.owner,{id,source:'recap'}),width:1,height:1,local:true});
 }
 return photos;
}
