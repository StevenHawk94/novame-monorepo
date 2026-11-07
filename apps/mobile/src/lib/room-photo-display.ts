import {storage} from './storage';
import {kBurrowRoomPhotoDisplay} from '../shared/storage/keys';
import {sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {cachedRoomPhotoUri,retainRoomPhoto,roomPhotoVersionKey,type RoomPhotoVersion} from './burrow-room-photo-cache';
import {currentFramePhotoFor} from './current-room-photo';
import {canPresentCachedPartnerRoom} from './room-photo-presentation';

export type DisplayPhoto=RoomPhotoVersion&{ownerId?:string;kind?:'frame'|'doll';toyId?:string};
type RoomPhoto=DisplayPhoto&{ownerId:string;kind:'frame'|'doll'};
type Access={profile:{id:string};partner?:{id:string}|null;pairVersion?:string|null;pairAccessVerified?:boolean;roomPhotoCacheScope?:string;roomPhotos:RoomPhoto[]};
type Entry={scope:string;target:string;photo:RoomPhoto};
let scope='',photos:readonly RoomPhoto[]=[],previousPhotos:readonly RoomPhoto[]|null=null,loaded=false,entries:Entry[]=[];
const pins=new Map<string,()=>void>(),listeners=new Set<()=>void>();
let refresh:()=>void=()=>{},lastRefresh=0;
const target=(p:DisplayPhoto)=>p.ownerId&&p.kind?`${p.ownerId}:${p.kind}:${p.toyId??''}`:'';
let owner='';
const photoScope=(p:DisplayPhoto)=>p.ownerId===owner?`self:${owner}`:scope;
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
export function configureRoomPhotoDisplay(data:Access|null,invalidated=false,onConflict?:()=>void,restoring=false){
 if(onConflict)refresh=onConflict;
 // A read barrier revokes business access, not the last-known appearance.
 // Explicit unpair/account changes still take the destructive path below.
 if(!data&&restoring)return;
 // Relationship invalidation may publish a retained solo DTO rather than null.
 // In both cases the owner's appearance survives; partner access does not.
 const personal=invalidated&&!restoring&&owner===sessionUserId()
  ?(data?.profile.id===owner?data.roomPhotos:photos).filter(p=>p.ownerId===owner):[];
 const next=data&&data.profile.id===sessionUserId()&&(!invalidated||restoring)
  ?`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`:personal.length?`${owner}::`:'';
 if(next===scope&&data?.roomPhotos===previousPhotos)return;
 const hadScope=!!scope;scope=next;owner=data?.profile.id??(personal.length?owner:'');previousPhotos=data?.roomPhotos??null;
 photos=data&&next&&(!invalidated||restoring)?data.roomPhotos.filter(p=>p.ownerId===owner
  ||(data.pairAccessVerified===true||canPresentCachedPartnerRoom(data))&&p.ownerId===data.partner?.id):personal;
 read();
 const before=entries.length;let migrated=false;
 // Preserve an unopened persisted index only during initial cold bootstrap.
 // Real invalidation, deletion and scope replacement revoke pointers now.
 if(next||invalidated&&!restoring||hadScope){
  // Migrate old own-photo pointers from the relationship scope without
  // borrowing another account's or another plushie's picture.
  entries=entries.map(e=>{
   if(e.photo.ownerId===owner&&e.scope.startsWith(`${owner}:`)){migrated=true;return{...e,scope:`self:${owner}`};}
   return e;
  })
   .filter(e=>photos.some(p=>target(p)===e.target)&&e.scope===photoScope(e.photo));
 }
 for(const release of pins.values())release();pins.clear();
 for(const entry of entries)if(entry.scope===photoScope(entry.photo)&&cachedRoomPhotoUri(entry.photo))pins.set(entry.target,retainRoomPhoto(entry.photo));
 if(entries.length!==before||migrated)save();emit();
}
export function roomPhotoDisplayKey(photo?:DisplayPhoto){
 if(!scope||!photo||!target(photo)||!photos.some(p=>target(p)===target(photo)))return '';
 return `${photoScope(photo)}:${target(photo)}`;
}
export function displayedRoomPhoto(photo?:DisplayPhoto){
 if(!roomPhotoDisplayKey(photo))return null;
 const entry=entries.find(e=>e.scope===photoScope(photo!)&&e.target===target(photo!));
 const uri=entry&&cachedRoomPhotoUri(entry.photo);return entry&&uri?{photo:entry.photo,uri}:null;
}
export function markRoomPhotoDisplayed(photo:DisplayPhoto,uri:string){
 if(!roomPhotoDisplayKey(photo)||cachedRoomPhotoUri(photo)!==uri)return;
 const current=photo.kind==='frame'?currentFramePhotoFor(photos,photo.ownerId!):photos.find(p=>target(p)===target(photo));
 if(!current||roomPhotoVersionKey(current)!==roomPhotoVersionKey(photo))return;
 const same=entries.find(e=>e.scope===photoScope(photo)&&e.target===target(photo));
 if(same&&roomPhotoVersionKey(same.photo)===roomPhotoVersionKey(photo))return;
 const key=target(photo),release=retainRoomPhoto(photo);
 pins.get(key)?.();pins.set(key,release);
 entries=[...entries.filter(e=>e.scope!==photoScope(photo)||e.target!==key),{scope:photoScope(photo),target:key,photo:current}].slice(-40);
 for(const [oldTarget,unpin]of pins)if(!entries.some(e=>e.scope===photoScope(e.photo)&&e.target===oldTarget)){unpin();pins.delete(oldTarget);}
 save();emit();
}
export function forgetDisplayedRoomPhoto(photo:DisplayPhoto,uri?:string){
 const entry=entries.find(e=>e.scope===photoScope(photo)&&e.target===target(photo));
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
 scope='';owner='';photos=[];previousPhotos=null;entries=[];loaded=false;lastRefresh=0;
 for(const release of pins.values())release();pins.clear();emit();
});
