import {type ForceUpdateResult} from './force-update';
import {prepareAnnouncementImage,flushAnnouncementReads,type Announcement} from './announcements-api';
import {fetchLaunchSignal} from './launch-signal-client';
import {getCurrentSession} from './auth';
import {hasSeenIntro} from './onboarding';
import {clearOnboardingAnnouncementPending} from './onboarding-announcement-entry';
import {createLaunchVisualBudget,launchBudgetRemainingMs,extendLaunchBudgetForAnnouncement,type LaunchVisualBudget} from './home-entry-readiness';
import {sessionUserId,sessionEpoch} from './session-lifecycle';

export type LaunchNotices={update:ForceUpdateResult;announcement:Announcement|null;userId:string|null};
/** Deadlines bound the whole operation, including adapters which ignore AbortSignal.
 * Late work may populate caches, but can never inject a popup into an active app. */
export async function launchDeadline<T>(work:Promise<T>,ms:number,fallback:T):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([work.catch(()=>fallback),new Promise<T>(resolve=>{timer=setTimeout(()=>resolve(fallback),ms);})]);}
 finally{if(timer!==undefined)clearTimeout(timer);}
}
const inFlight=new WeakMap<LaunchVisualBudget,Promise<LaunchNotices>>();
export function prepareLaunchNotices(budget:LaunchVisualBudget=createLaunchVisualBudget(),forUser?:string):Promise<LaunchNotices>{
 const existing=inFlight.get(budget);
 if(existing)return existing.then(value=>forUser&&value.userId!==forUser&&!value.update.required?{update:value.update,announcement:null,userId:null}:value);
 const request=prepare(budget,forUser);inFlight.set(budget,request);return request;
}
async function prepare(budget:LaunchVisualBudget,forUser?:string):Promise<LaunchNotices>{
 const empty:LaunchNotices={update:{required:false,message:null},announcement:null,userId:null};
 const controller=new AbortController();
 let eligible=false,required=false,current=()=>false;
 try{
  // Local session restoration is shared with Home; never spend a new budget
  // waiting for an expired token. Version-only checks still work without it.
  const session=await launchDeadline(getCurrentSession(),Math.min(1200,launchBudgetRemainingMs(budget)),null);
  const userId=session?.user?.id??null,epoch=sessionEpoch();
  current=()=>epoch===sessionEpoch()&&(!userId||sessionUserId()===userId)&&(!forUser||forUser===userId);
  eligible=!!userId&&(!forUser||forUser===userId)&&(!(session?.user as {is_anonymous?:boolean})?.is_anonymous||hasSeenIntro());
  if(!current()||launchBudgetRemainingMs(budget)<=0)return empty;
  const signal=await launchDeadline(fetchLaunchSignal({userId,token:session?.access_token??null,announcements:eligible,signal:controller.signal}),launchBudgetRemainingMs(budget),null);
  if(!signal||!current())return empty;
  required=signal.update.required;
  if(required)return {update:signal.update,announcement:null,userId:null};
  if(eligible)void flushAnnouncementReads(userId!).catch(()=>{});
  if(!signal.announcement||!eligible)return {...empty,userId};
  if(!extendLaunchBudgetForAnnouncement(budget))return {...empty,userId};
  const announcement=await launchDeadline(prepareAnnouncementImage(userId!,signal.announcement,launchBudgetRemainingMs(budget)),launchBudgetRemainingMs(budget),null);
  return current()?{update:signal.update,announcement,userId}:empty;
 }catch{return empty;}
 finally{
  // The cold launch owns the restored first-Home handoff even on fail-open;
  // otherwise a later normal Home return could inject the timed-out notice.
  try{if(eligible&&!required&&current())clearOnboardingAnnouncementPending();}catch{/* Read-only launch cleanup cannot reject a completed preparation. */}
  budget.settled=true;controller.abort();
 }
}
