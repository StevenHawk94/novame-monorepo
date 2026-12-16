import { AppState } from 'react-native';
import { getBurrowSnapshot } from './burrow-store';
import { sessionEpoch } from './session-lifecycle';
import { stageSpeculativeJobs } from './speculative-preload';
import { warmBurrowGameOverview } from './burrow-page-entry';
import { releaseRoomScope } from './release-room-api';
import { warmBurrowPageArt, type PreparedPage } from './burrow-page-art';
import { burrowRouteModuleJobs } from './burrow-route-modules';
import { momentsCache } from './moments-cache';

/** Timeline content is not an unread notification: own/seen journals need the
 * same authorized first page. Idle I/O is separate from Splash prerequisites,
 * catalogue warming and focus; the existing cache owns dedupe and privacy. */
export function prewarmBurrowMoments() {
  const initial=getBurrowSnapshot().data;if(!initial||initial.partner&&!initial.pairAccessVerified)return()=>{};
  const epoch=sessionEpoch(),scope=releaseRoomScope(initial);
  let cancel=()=>{};
  const activate=(state:string)=>{
    cancel();
    if(state!=='active')return;
    cancel=stageSpeculativeJobs([{delayMs:200,run:()=>{
      const data=getBurrowSnapshot().data;
      if(AppState.currentState!=='active'||epoch!==sessionEpoch()||!data||releaseRoomScope(data)!==scope
        ||data.partner&&!data.pairAccessVerified)return;
      return momentsCache.prepare(data);
    }}]);
  };
  activate(AppState.currentState);
  const app=AppState.addEventListener('change',activate);
  return()=>{cancel();app.remove();};
}

/** Start in separate idle slices; hidden apps never begin the remaining jobs. */
export function prewarmBurrowPages() {
  const initial=getBurrowSnapshot().data;if(!initial?.catalogComplete)return()=>{};
  const epoch=sessionEpoch(),scope=releaseRoomScope(initial);
  const jobs:PreparedPage[]=['affection','adventure','shop','game','surprise','together'];
  const current=()=>{const data=getBurrowSnapshot().data;return AppState.currentState==='active'&&epoch===sessionEpoch()&&!!data&&releaseRoomScope(data)===scope;};
  const modules=stageSpeculativeJobs(burrowRouteModuleJobs(current));
  const artwork=stageSpeculativeJobs(jobs.map((kind,index)=>({delayMs:1200+index*500,run:()=>{
    const data=getBurrowSnapshot().data;
    if(AppState.currentState!=='active'||epoch!==sessionEpoch()||!data||releaseRoomScope(data)!==scope)return;
    // Notification preparation/realtime invalidation own freshness. Optional
    // catalogue warming must not force another read of an already-ready lobby.
    if(kind==='game')void warmBurrowGameOverview().catch(()=>{});
    if(kind==='together')void import('./press-pass-font').then(m=>m.preparePressFont()).catch(()=>{});
    return warmBurrowPageArt(kind,data,{retain:false});
  }})));
  return()=>{modules();artwork();};
}
