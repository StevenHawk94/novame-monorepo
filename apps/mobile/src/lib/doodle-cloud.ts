import { useEffect, useState } from 'react';
import { isDoodle, isDoodleV2, isDoodleV3, type DoodleWork } from '@novame/domain';
import { apiClient } from './api';
import { archiveDoodle, archivedDoodle, doodleArchive, updateArchivedDoodle, type DoodleArchiveItem } from './doodle-archive';
import { sessionEpoch, sessionUserId } from './session-lifecycle';
import { yieldToUi } from './ui-idle';

const path='/api/vnext/doodle';
type CloudAccess={saving:boolean;readable:boolean;graceUntil?:string;generation?:string};
type CloudPage={access:CloudAccess;items:DoodleArchiveItem[]};

const syncing=new Map<string,Promise<void>>();

export function useDoodleBackup(owner:string|null|undefined, enabled:boolean, plus:boolean){
  useEffect(()=>{
    if(!enabled||!plus||!owner)return;
    let active=true;
    const run=()=>{if(active)void backUpDoodles(owner,()=>active).catch(()=>{});};
    const first=setTimeout(run,300);
    const interval=setInterval(run,30_000);
    return()=>{active=false;clearTimeout(first);clearInterval(interval);};
  },[enabled,owner,plus]);
}

function backUpDoodles(owner:string,active:()=>boolean){
  const existing=syncing.get(owner);
  if(existing)return existing;
  const epoch=sessionEpoch();
  const current=()=>active()&&owner===sessionUserId()&&epoch===sessionEpoch();
  const request=(async()=>{
    if(!doodleArchive(owner).length)return;
    const {access}=await apiClient.get<CloudPage>(`${path}?backup=1`);
    if(!current()||!access.saving||!access.generation)return;
    for(const item of doodleArchive(owner).filter(row=>!row.delivery&&row.backedUpGeneration!==access.generation).slice(0,8)){
      await yieldToUi();
      if(!current())return;
      const work=archivedDoodle(owner,item.id);
      if(!work)continue;
      const response=await apiClient.post<{backedUp:boolean}>(path,{action:'backup_write',protocol:3,id:item.id,item,...work});
      if(current()&&response.backedUp)updateArchivedDoodle(owner,item.id,{backedUpGeneration:access.generation});
    }
  })();
  syncing.set(owner,request);
  void request.finally(()=>syncing.delete(owner)).catch(()=>{});
  return request;
}

export function useDoodleCloud(owner:string|null|undefined,enabled:boolean){
  const [page,setPage]=useState<{owner:string;data:CloudPage}|null>(null);
  const [version,refresh]=useState(0);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!owner||!enabled)return;
    let active=true;const epoch=sessionEpoch();
    setFailed(false);
    void apiClient.get<CloudPage>(`${path}?backup=1`).then(data=>{
      if(active&&epoch===sessionEpoch()&&owner===sessionUserId())setPage({owner,data});
    },()=>{if(active)setFailed(true);});
    return()=>{active=false;};
  },[enabled,owner,version]);
  const current=page?.owner===owner?page?.data:undefined;
  async function more(){
    const item=current?.items.at(-1);
    if(!owner||!current||!item||current.items.length%40!==0)return;
    const epoch=sessionEpoch();
    const next=await apiClient.get<CloudPage>(`${path}?backup=1&before=${encodeURIComponent(item.sentAt)}&beforeId=${item.id}`);
    if(sessionUserId()!==owner||sessionEpoch()!==epoch)return;
    setPage({owner,data:{access:next.access,items:[...new Map([...current.items,...next.items].map(row=>[row.id,row])).values()]}});
  }
  const remove=async(id:string)=>{
    if(!owner||owner!==sessionUserId())throw Error('session_changed');
    const epoch=sessionEpoch();
    await apiClient.post(path,{action:'backup_delete',protocol:3,id});
    if(owner!==sessionUserId()||epoch!==sessionEpoch())return;
    // The server also stores the deletion so other paired devices cannot revive it by backfilling.
    updateArchivedDoodle(owner,id,{backedUpGeneration:current?.access.generation});
    refresh(value=>value+1);
  };
  return {page:current,failed,more,remove,refresh:()=>refresh(value=>value+1)};
}

export async function restoreDoodleBackup(owner:string,id:string){
  if(owner!==sessionUserId())throw Error('session_changed');
  const epoch=sessionEpoch();
  const {item,url}=await apiClient.get<{item:DoodleArchiveItem;url:string}>(`${path}?backup=1&id=${encodeURIComponent(id)}`);
  const response=await fetch(url);
  if(!response.ok)throw Error('doodle_download_failed');
  const work=await response.json() as DoodleWork;
  if(item.id!==id||!(isDoodleV3(work.drawing)||isDoodleV2(work.drawing)||isDoodle(work.drawing))
    ||!(work.photo===null||typeof work.photo==='string'&&work.photo.length<=400_000))throw Error('doodle_invalid_response');
  if(work.photo){
    const {decodeNativeImage}=await import('./native-image-decoder');
    const image=await decodeNativeImage({uri:`data:image/jpeg;base64,${work.photo}`},{maxWidth:720,maxHeight:720});
    image.release();
  }
  if(owner!==sessionUserId()||epoch!==sessionEpoch())throw Error('session_changed');
  archiveDoodle(owner,{...item,unread:false},work);
  void apiClient.post(path,{action:'backup_restored',protocol:3,id}).catch(()=>{});
  return work;
}
