import {canPresentRestoredRoomAppearance,getBurrowSnapshot,useBurrowSelector} from './burrow-store';
import {sessionUserId} from './session-lifecycle';

function selectGeneration(state:ReturnType<typeof getBurrowSnapshot>) {
  const data=state.data;
  if(!data || data.profile.id!==sessionUserId() || state.pairInvalidated || (data.partner && !data.pairAccessVerified))return null;
  return data.partner ? data.pairVersion??null : 'solo:'+data.profile.id;
}
export const galleryScope=()=>selectGeneration(getBurrowSnapshot());
export const useGalleryScope=()=>useBurrowSelector(selectGeneration);

function displayGeneration(state:ReturnType<typeof getBurrowSnapshot>){
  const data=state.data;
  if(!data||data.profile.id!==sessionUserId()||(state.pairInvalidated&&!canPresentRestoredRoomAppearance(data)))return null;
  return data.partner?data.pairVersion??null:'solo:'+data.profile.id;
}
export const galleryDisplayScope=()=>displayGeneration(getBurrowSnapshot());
export const useGalleryDisplayScope=()=>useBurrowSelector(displayGeneration);

// A private, content-free wakeup. Only a focused Museum subscribes.
const listeners=new Set<(owner:string)=>void>();
export function notifyGalleryChanged(owner:string){
  if(owner===sessionUserId())for(const listener of listeners)listener(owner);
}
export function subscribeGalleryChanges(listener:(owner:string)=>void){
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
}

export function cachedGalleryFrameVersion(published:string){
  const data=getBurrowSnapshot().data;
  const matches=data?.roomPhotos.filter(photo=>photo.kind==='frame'&&Date.parse(photo.updatedAt)===Date.parse(published));
  return matches?.length===1?matches[0]:undefined;
}
