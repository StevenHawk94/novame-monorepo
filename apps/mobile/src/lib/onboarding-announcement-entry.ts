import {useSyncExternalStore} from 'react';
import {storage} from './storage';
import {kOnboardingAnnouncementPending} from '../shared/storage/keys';
import {type Announcement} from './announcements-api';
import {prepareLaunchNotices} from './launch-notices';
import {type ForceUpdateResult} from './force-update';
import {sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {registerOverlay} from './overlay-presence';
import {currentHomeVisualBudget} from './home-entry-readiness';

type Entry={phase:'idle'|'checking'|'ready';userId:string|null;announcement:Announcement|null;update?:ForceUpdateResult};
const idle:Entry={phase:'idle',userId:null,announcement:null};
let state=idle,generation=0,release:(()=>void)|undefined;
const listeners=new Set<()=>void>();
function publish(next:Entry){state=next;listeners.forEach(fn=>fn());}
export function clearOnboardingAnnouncementPending(){storage.remove(kOnboardingAnnouncementPending.name);}
export function closeOnboardingAnnouncement(){
 generation++;const old=release;release=undefined;publish(idle);
 // Cover disappears before another automatic popup can acquire presentation.
 requestAnimationFrame(()=>old?.());
}
subscribeSessionIdentity(()=>{if(state.userId&&state.userId!==sessionUserId())closeOnboardingAnnouncement();});
/** Called only when the first Home is mounted, after purchased-account linking
 * and onboarding auth handoffs. Never cover the camera/paywall/connect steps. */
export function beginOnboardingAnnouncement(){
 const userId=sessionUserId();
 if(!userId||state.phase!=='idle'||storage.getString(kOnboardingAnnouncementPending.name)!=='true')return;
 // Returning first-Home can mount BEFORE the root's lightweight check has
 // finished. The cold root already owns that check/presentation; do not race
 // it with a second request/card or consume a blocked install's handoff flag.
 const budget=currentHomeVisualBudget();
 if(budget.cold)return;
 const epoch=++generation;
 release=registerOverlay({});publish({phase:'checking',userId,announcement:null});
 void (async()=>{
  let announcement:Announcement|null=null,update:ForceUpdateResult={required:false,message:null};
  try{
   clearOnboardingAnnouncementPending();
   const result=await prepareLaunchNotices(budget,userId);
   announcement=result.announcement;update=result.update;
  }catch{/* Remote/local failure cannot trap first Home or expose a late popup. */}
  if(epoch!==generation||sessionUserId()!==userId)return;
  if(announcement||update.required)publish({phase:'ready',userId,announcement,update});else closeOnboardingAnnouncement();
 })();
}
export function useOnboardingAnnouncementEntry(){
 return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn);};},()=>state,()=>idle);
}
