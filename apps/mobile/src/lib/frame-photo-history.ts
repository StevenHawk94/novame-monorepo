import {apiClient} from './api';
import {withDeadline} from './async-lifecycle';
import {getBurrowSnapshot,canPresentRestoredRoomAppearance} from './burrow-store';
import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {storage} from './storage';
import {kBurrowFrameHistory} from '../shared/storage/keys';
import {canPresentCachedPartnerRoom} from './room-photo-presentation';

export type FrameHistoryPhoto={id:string;createdAt:string;updatedAt:string;url?:string;expiresAt?:number};
export type FrameHistoryCursor={createdAt:string;id:string};
export type FrameHistoryPage={items:FrameHistoryPhoto[];hasPlus:boolean;nextCursor:FrameHistoryCursor|null};
type Record={scope:string;page:FrameHistoryPage;checkedAt:number;revision:string};
let cached:Record|null=null;
const flights=new Map<string,Promise<FrameHistoryPage>>();
const heads=new Map<string,number>();
subscribeSessionIdentity(()=>{cached=null;flights.clear();heads.clear();});
export function frameHistoryScope(){
 const {data,pairInvalidated}=getBurrowSnapshot();
 // A cold relationship check is not a revocation. Only the already-known
 // account/relationship index may paint offline; this grants no new reads.
 return data&&(!pairInvalidated||canPresentRestoredRoomAppearance())&&data.profile.id===sessionUserId()
  &&(!data.partner||data.pairAccessVerified===true||canPresentCachedPartnerRoom(data))
  ?`${data.profile.id}:${data.partner?.id??''}:${data.pairVersion??''}`:'';
}
export const frameHistoryCacheCurrent=(scope:string)=>!!scope&&scope===frameHistoryScope();
export function frameHistoryCurrent(scope:string){
 const data=getBurrowSnapshot().data;
 return !getBurrowSnapshot().pairInvalidated&&frameHistoryCacheCurrent(scope)&&!!data&&(!data.partner||data.pairAccessVerified===true);
}
export function visibleFrameHistory(items:FrameHistoryPhoto[],paid:boolean,now=Date.now()){
 return items.filter(item=>paid||Date.parse(item.createdAt)>=now-7*86400000);
}
function record(scope:string):Record|null{
 if(!frameHistoryCacheCurrent(scope))return null;
 if(cached?.scope===scope)return cached;
 try{
  const saved=JSON.parse(storage.getString(kBurrowFrameHistory.name)||'null');
  if(saved?.scope===scope&&Array.isArray(saved.page?.items)&&saved.page.items.every((p:FrameHistoryPhoto)=>
   typeof p.id==='string'&&Number.isFinite(Date.parse(p.createdAt))&&Number.isFinite(Date.parse(p.updatedAt))))cached=saved;
 }catch{/* Corrupt metadata cannot block an otherwise usable room. */}
 return cached?.scope===scope?cached:null;
}
export const cachedFrameHistory=(scope:string)=>record(scope)?.page??null;
function save(value:Record){
 if(!frameHistoryCurrent(value.scope))return;
 cached=value;
 // No signed links, Storage paths or private bytes in a second cache.
 const items=value.page.items.slice(0,60).map(({id,createdAt,updatedAt})=>({id,createdAt,updatedAt}));
 const tail=items.at(-1);
 const page={...value.page,items,nextCursor:value.page.items.length>items.length&&tail
  ?{createdAt:tail.createdAt,id:tail.id}:value.page.nextCursor};
 try{storage.set(kBurrowFrameHistory.name,JSON.stringify({...value,page}));}catch{/* Memory cache stays available; this is not an upload receipt. */}
}
export function readFrameHistory(scope:string,{more=false,force=false,revision=''}:{more?:boolean;force?:boolean;revision?:string}={}):Promise<FrameHistoryPage>{
 if(!frameHistoryCurrent(scope))return Promise.reject(Error('session_changed'));
 const previous=record(scope),cursor=more?previous?.page.nextCursor:null;
 if(more&&!cursor)return Promise.resolve(previous?.page??{items:[],hasPlus:false,nextCursor:null});
 if(!force&&!more&&previous&&previous.revision===revision&&Date.now()-previous.checkedAt<60_000)return Promise.resolve(previous.page);
 const epoch=sessionEpoch(),key=JSON.stringify([epoch,scope,cursor,revision]);
 const active=flights.get(key);if(active)return active;
 const sequence=more?0:(heads.get(scope)??0)+1;if(!more)heads.set(scope,sequence);
 const query=cursor?`&before=${encodeURIComponent(cursor.createdAt)}&beforeId=${cursor.id}`:'';
 const request=withDeadline(apiClient.get<FrameHistoryPage>('/api/vnext/room-photo?mode=history'+query)).then(result=>{
  if(epoch!==sessionEpoch()||!frameHistoryCurrent(scope))throw Error('session_changed');
  if(!more&&heads.get(scope)!==sequence)return record(scope)?.page??result;
  const latest=record(scope),items=result.items.map(p=>({...p,updatedAt:p.updatedAt??p.createdAt}));
  const old=latest?.page.items??[],ids=new Set(items.map(p=>p.id));
  const oldest=items.at(-1)?.createdAt;
  // A head refresh removes absent/newly retired head entries without dropping
  // earlier pagination. More pages merge into the most recent accepted head.
  const retained=more?old:oldest?old.filter(p=>Date.parse(p.createdAt)<Date.parse(oldest)):[];
  const merged=more?[...old,...items.filter(p=>!old.some(o=>o.id===p.id))]:[...items,...retained.filter(p=>!ids.has(p.id))];
  const page={...result,items:visibleFrameHistory(merged,result.hasPlus),nextCursor:!more&&retained.length?latest!.page.nextCursor:result.nextCursor};
  save({scope,page,checkedAt:Date.now(),revision});return page;
 }).finally(()=>{if(flights.get(key)===request)flights.delete(key);});
 flights.set(key,request);return request;
}
/** Refresh only a missing/expired signed URL on a private FILE-cache miss.
 * Cached photos never depend on the URL expiry or a network round trip. */
export async function frameHistoryPhotoUrl(scope:string,photo:FrameHistoryPhoto){
 if(!frameHistoryCurrent(scope))throw Error('session_changed');
 const found=record(scope)?.page.items.find(p=>p.id===photo.id&&p.updatedAt===photo.updatedAt);
 if(found?.url&&(found.expiresAt??0)>Date.now()+30_000)return found.url;
 const epoch=sessionEpoch(),before=new Date(Date.parse(photo.createdAt)+1).toISOString();
 const key=JSON.stringify([epoch,scope,'url',photo.id]);
 let request=flights.get(key);
 if(!request){
  request=withDeadline(apiClient.get<FrameHistoryPage>(`/api/vnext/room-photo?mode=history&before=${encodeURIComponent(before)}&beforeId=ffffffff-ffff-4fff-8fff-ffffffffffff`));
  flights.set(key,request);void request.finally(()=>{if(flights.get(key)===request)flights.delete(key);}).catch(()=>{});
 }
 const page=await request;
 if(epoch!==sessionEpoch()||!frameHistoryCurrent(scope))throw Error('session_changed');
 const item=page.items.find(p=>p.id===photo.id&&(p.updatedAt??p.createdAt)===photo.updatedAt);
 if(!item?.url)throw Error('photo_unavailable');
 const previous=record(scope);
 if(previous)save({...previous,page:{...previous.page,items:previous.page.items.map(p=>p.id===item.id?{...item,updatedAt:photo.updatedAt}:p)}});
 return item.url;
}
