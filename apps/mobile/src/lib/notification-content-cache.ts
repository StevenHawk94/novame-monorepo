import {storage} from './storage';
import {kNotificationContent} from '../shared/storage/keys';
import {sessionUserId} from './session-lifecycle';

export type NotificationCacheKind='letters'|'games'|'journal'|'journal-display'|'moments'|'touch'|'touch-live';
// One installation/account/current pair only. Each bounded slot is
// at most 128K UTF-16 units (<=384KiB UTF-8); no signed URLs/media bytes.
const LIMIT=128*1024,TTL=7*86400_000;
const key=(kind:NotificationCacheKind)=>kNotificationContent.keyFor(kind);
const owns=(scope:string)=>!!sessionUserId()&&scope.split(':')[0]===sessionUserId();
export function readNotificationContent<T>(scope:string,kind:NotificationCacheKind,version:string,authorized:boolean):T|null{
 return readCachedContent<T>(scope,kind,version,authorized);
}
/** Same owner/pair/TTL/budget as ready content. A display cache hit is NOT a
 * notification readiness acknowledgement and must still refresh silently. */
export function readHistoryDisplayContent<T>(scope:string,kind:'letters'|'moments'|'journal-display'|'touch-live',authorized:boolean):T|null{
 return readCachedContent<T>(scope,kind,null,authorized);
}
function readCachedContent<T>(scope:string,kind:NotificationCacheKind,version:string|null,authorized:boolean):T|null{
 if(!authorized||!owns(scope))return null;
 try{
  const raw=storage.getString(key(kind));if(!raw||raw.length>LIMIT)return null;
  const record=JSON.parse(raw),age=Date.now()-record.savedAt;
  return record.schema===1&&record.scope===scope&&(version===null||record.version===version)&&Number.isFinite(age)&&age>=-60_000&&age<TTL
   ?record.value as T:null;
 }catch{return null;}
}
export function saveNotificationContent(scope:string,kind:NotificationCacheKind,version:string,value:unknown){
 if(!owns(scope))return;
 try{
  const raw=JSON.stringify({schema:1,scope,version,savedAt:Date.now(),value});
  if(raw.length<=LIMIT)storage.set(key(kind),raw);
  else storage.remove(key(kind)); // never leave a previous version as a hit
 }catch{/* Optional cache failure cannot reverse an accepted operation. */}
}
export function clearNotificationContent(){for(const kind of ['letters','games','journal','journal-display','moments','touch','touch-live'] as const)try{storage.remove(key(kind));}catch{}}
