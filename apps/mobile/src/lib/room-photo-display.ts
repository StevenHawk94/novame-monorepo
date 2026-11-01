import {storage} from './storage';
import {kBurrowRoomPhotoDisplay} from '../shared/storage/keys';
import {sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {cachedRoomPhotoUri,retainRoomPhoto,roomPhotoVersionKey,type RoomPhotoVersion} from './burrow-room-photo-cache';
import {currentFramePhotoFor} from './current-room-photo';

export type DisplayPhoto=RoomPhotoVersion&{ownerId?:string;kind?:'frame'|'doll';toyId?:string};
type RoomPhoto=DisplayPhoto&{ownerId:string;kind:'frame'|'doll'};
type Access={profile:{id:string};partner?:{id:string}|null;pairVersion?:string|null;pairAccessVerified?:boolean;roomPhotos:RoomPhoto[]};
type Entry={scope:string;target:string;photo:RoomPhoto};
let scope='',photos:readonly RoomPhoto[]=[],previousPhotos:readonly RoomPhoto[]|null=null,loaded=false,entries:Entry[]=[];
const pins=new Map<string,()=>void>(),listeners=new Set<()=>void>();
let refresh:()=>void=()=>{},lastRefresh=0;
const target=(p:DisplayPhoto)=>p.ownerId&&p.kind?`${p.ownerId}:${p.kind}:${p.toyId??''}`:'';
const emit=()=>listeners.forEach(fn=>{try{fn();}catch{}});
const save=()=>{try{storage.set(kBurrowRoomPhotoDisplay.name,JSON.stringify(entries));}catch{/* read acceleration never changes upload results */}};
function read(){
 if(loaded)return;loaded=true;
 try{const raw=JSON.parse(storage.getString(kBurrowRoomPhotoDisplay.name)??'[]');
  if(Array.isArray(raw))entries=raw.filter(e=>e&&typeof e.scope==='string'&&typeof e.target==='string'&&e.photo
   &&typeof e.photo.id==='string'&&Number.isFinite(Date.parse(e.photo.updatedAt))&&target(e.photo)===e.target).slice(-40);
 }catch{entries=[];}
}
export const subscribeRoomPhotoDisplay=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
/** Projection of the existing authenticated room DTO, not another authority.
 * Cache restoration alone cannot verify a relationship. */
export function configureRoomPhotoDisplay(data:Access|null,invalidated=false,onConflict?:()=>void){
 if(onConflict)refresh=onConflict;
 const next=data&&data.profile.id===sessionUserId()&&!invalidated&&(!data.partner||data.pairAccessVerified===true)
  ?`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`:'';
 if(next===scope&&data?.roomPhotos===previousPhotos)return;
 const hadScope=!!scope;scope=next;previousPhotos=data?.roomPhotos??null;
 photos=next?(data?.roomPhotos??[]).filter(p=>p.ownerId===data!.profile.id||p.ownerId===data!.partner?.id):[];
 read();
 const before=entries.length;
 // Preserve an unopened persisted index only during initial cold bootstrap.
 // Real invalidation, deletion and scope replacement revoke pointers now.
 if(next||invalidated||hadScope)entries=entries.filter(e=>e.scope===next&&photos.some(p=>target(p)===e.target));
 for(const release of pins.values())release();pins.clear();
 for(const entry of entries)if(entry.scope===scope&&cachedRoomPhotoUri(entry.photo))pins.set(entry.target,retainRoomPhoto(entry.photo));
 if(entries.length!==before)save();emit();
}
export function roomPhotoDisplayKey(photo?:DisplayPhoto){
 if(!scope||!photo||!target(photo)||!photos.some(p=>target(p)===target(photo)))return '';
 return `${scope}:${target(photo)}`;
}
export function displayedRoomPhoto(photo?:DisplayPhoto){
 if(!roomPhotoDisplayKey(photo))return null;
 const entry=entries.find(e=>e.scope===scope&&e.target===target(photo!));
 const uri=entry&&cachedRoomPhotoUri(entry.photo);return entry&&uri?{photo:entry.photo,uri}:null;
}
export function markRoomPhotoDisplayed(photo:DisplayPhoto,uri:string){
 if(!roomPhotoDisplayKey(photo)||cachedRoomPhotoUri(photo)!==uri)return;
 const current=photo.kind==='frame'?currentFramePhotoFor(photos,photo.ownerId!):photos.find(p=>target(p)===target(photo));
 if(!current||roomPhotoVersionKey(current)!==roomPhotoVersionKey(photo))return;
 const same=entries.find(e=>e.scope===scope&&e.target===target(photo));
 if(same&&roomPhotoVersionKey(same.photo)===roomPhotoVersionKey(photo))return;
 const key=target(photo),release=retainRoomPhoto(photo);
 pins.get(key)?.();pins.set(key,release);
 entries=[...entries.filter(e=>e.scope!==scope||e.target!==key),{scope,target:key,photo:current}].slice(-40);
 for(const [oldTarget,unpin]of pins)if(!entries.some(e=>e.scope===scope&&e.target===oldTarget)){unpin();pins.delete(oldTarget);}
 save();emit();
}
export function forgetDisplayedRoomPhoto(photo:DisplayPhoto,uri?:string){
 const entry=entries.find(e=>e.scope===scope&&e.target===target(photo));
 if(!entry||roomPhotoVersionKey(entry.photo)!==roomPhotoVersionKey(photo)||uri&&cachedRoomPhotoUri(entry.photo)!==uri)return;
 pins.get(entry.target)?.();pins.delete(entry.target);entries=entries.filter(e=>e!==entry);save();emit();
}
export function reconcileRoomPhotoFailure(error:unknown){
 const e=error as {body?:{error?:string};message?:string};
 const code=e?.body?.error??e?.message??'';
 if(!['photo_conflict','not_found','not_paired','forbidden'].includes(code))return;
 const hadScope=!!scope;
 if(code==='not_paired'||code==='forbidden')configureRoomPhotoDisplay(null,true);
 if(hadScope&&(!lastRefresh||Date.now()-lastRefresh>10_000)){lastRefresh=Date.now();refresh();}
}
subscribeSessionIdentity(()=>{
 scope='';photos=[];previousPhotos=null;entries=[];loaded=false;lastRefresh=0;
 for(const release of pins.values())release();pins.clear();emit();
});
