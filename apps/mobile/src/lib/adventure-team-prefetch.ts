import {apiClient} from './api';
import {withDeadline} from './async-lifecycle';
import {burrowClock,getBurrowSnapshot} from './burrow-store';
import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {ADVENTURE_PLANNED_JOIN_MIN_MS,previewAdventureJoin,type AdventureTeam,type AdventureTeamState} from './cooperative-adventure';
import {adventureEntryState} from './adventure-entry-state';

type Read={state:AdventureTeamState;serverNow:number;receivedAt:number;epoch:number;scope:string};
let prepared:Read|undefined;
let flight:{scope:string;epoch:number;promise:Promise<void>}|undefined;
let lastRead:{scope:string;epoch:number;at:number}|undefined;
export const ADVENTURE_PREFETCH_INTERVAL_MS = 60_000;
export const ADVENTURE_START_LOOKUP_MS = 5_000;
export type AdventureStartDecision = { joinTarget: string | null; team?: AdventureTeam };
const readCoordination = () => withDeadline(apiClient.get<{success:boolean;serverNow:string;adventureTeam:AdventureTeamState}>(
 '/api/vnext/adventure?coordination=1'),12_000);
function context(){
 const data=getBurrowSnapshot().data,owner=sessionUserId();
 return data&&owner===data.profile.id?{data,epoch:sessionEpoch(),scope:`${owner}:${data.partner?.id??'solo'}:${data.pairVersion??''}`}:null;
}
function matches(state:AdventureTeamState,data:NonNullable<ReturnType<typeof context>>['data']){
 return state?.userId===data.profile.id&&(state.partnerId??null)===(data.partner?.id??null)
  &&(state.pairVersion??null)===(data.pairVersion??null);
}
function refreshDelay(ctx:NonNullable<ReturnType<typeof context>>){
 return lastRead?.scope===ctx.scope&&lastRead.epoch===ctx.epoch
  ? Math.max(0,ADVENTURE_PREFETCH_INTERVAL_MS-(burrowClock()-lastRead.at)):0;
}
export function nextAdventureTeamRefreshDelay(){
 const ctx=context();
 return ctx ? refreshDelay(ctx)||ADVENTURE_PREFETCH_INTERVAL_MS : ADVENTURE_PREFETCH_INTERVAL_MS;
}
/** Bounded, single-flight narrow read. It never blocks navigation, publishes a
 * Home snapshot, marks unread, or changes an already accepted Start intent. */
export function prefetchAdventureTeam(force = false, missingCapability = false):Promise<void>{
 const ctx=context();if(!ctx)return Promise.resolve();
 if(!missingCapability){
   if(!ctx.data.partner)return Promise.resolve();
   const snap=getBurrowSnapshot();
   const now=Date.parse(ctx.data.serverNow)+Math.max(0,burrowClock()-snap.receivedAt);
   const entry=adventureEntryState(ctx.data,now);
   if(entry.kind!=='log'&&entry.kind!=='ready')return Promise.resolve();
 }
 if(flight?.scope===ctx.scope&&flight.epoch===ctx.epoch)return flight.promise;
 if(!force&&refreshDelay(ctx)>0)return Promise.resolve();
 lastRead={scope:ctx.scope,epoch:ctx.epoch,at:burrowClock()};
 const request={scope:ctx.scope,epoch:ctx.epoch,promise:Promise.resolve()};
 request.promise=readCoordination().then(value=>{
   const latest=context();
   if(!latest||latest.scope!==ctx.scope||latest.epoch!==ctx.epoch||!value.success
    ||!Number.isFinite(Date.parse(value.serverNow))||!matches(value.adventureTeam,latest.data)
    ||value.adventureTeam.joinable===undefined)return;
   prepared={state:value.adventureTeam,serverNow:Date.parse(value.serverNow),receivedAt:burrowClock(),epoch:ctx.epoch,scope:ctx.scope};
  }).catch(()=>{/* Optional hint: offline/old API cannot reject a local Start. */}).finally(()=>{if(flight===request)flight=undefined;});
 flight=request;return request.promise;
}

export function preparedAdventureTeam(){
 const ctx=context(),snap=getBurrowSnapshot(),now=burrowClock();if(!ctx)return undefined;
 // A fresher Bootstrap/signal wins over the entry read, including a negative
 // eligibility result. Never resurrect a stale positive from another scope.
 const cached=prepared?.scope===ctx.scope&&prepared.epoch===ctx.epoch?prepared:undefined;
 const bootstrapTime=Date.parse(ctx.data.serverNow);
 if(ctx.data.adventureTeam&&matches(ctx.data.adventureTeam,ctx.data)&&Number.isFinite(bootstrapTime)
  &&ctx.data.adventureTeam.joinable!==undefined&&(!cached||bootstrapTime>cached.serverNow)
  &&now-snap.receivedAt<=ADVENTURE_PREFETCH_INTERVAL_MS)
  return {state:ctx.data.adventureTeam,now:bootstrapTime+Math.max(0,now-snap.receivedAt)};
 return cached?{state:cached.state,now:cached.serverNow+Math.max(0,now-cached.receivedAt)}:undefined;
}

export function readAdventureStartDecision(): AdventureStartDecision | undefined {
 const ctx=context();if(!ctx)return undefined;
 if(!ctx.data.partner)return {joinTarget:null};
 const hint=prepared;
 if(!hint||hint.scope!==ctx.scope||hint.epoch!==ctx.epoch)return undefined;
 const now=hint.serverNow+Math.max(0,burrowClock()-hint.receivedAt);
 const team=previewAdventureJoin(hint.state,{userId:ctx.data.profile.id,partnerId:ctx.data.partner.id,
   pairVersion:ctx.data.pairVersion??null},now,ADVENTURE_PLANNED_JOIN_MIN_MS);
 return {joinTarget:team?.id??null,team};
}

/** Called only on a cache miss. Never apply a result past this click's budget. */
export async function waitForAdventureStartDecision(): Promise<AdventureStartDecision> {
 try { await withDeadline(prefetchAdventureTeam(true),ADVENTURE_START_LOOKUP_MS); }
 catch { return {joinTarget:null}; }
 return readAdventureStartDecision()??{joinTarget:null};
}
subscribeSessionIdentity(()=>{prepared=undefined;flight=undefined;lastRead=undefined;});
