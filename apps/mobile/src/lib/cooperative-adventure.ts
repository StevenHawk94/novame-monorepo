import type {BunnyVariant} from './bunny-identity-model';
export type AdventureTeam={id:string;version:number;ruleVersion:5;leaderId:string;followerId:string|null;
 partnerId:string|null;pairVersion:string|null;plus:boolean;startedAt:string;progressAt:string;progressFraction:number;
 endsAt:string;nudged:boolean;leaderVariant:BunnyVariant;followerVariant:BunnyVariant};
type AdventureNudgeStatus={reason:'unpaired'|'relationship_unavailable'|'economy_restricted'|'couple'|'own_finishing'|'partner_finishing'|'partner_adventuring'|'partner_finished'|'available';
 partnerEndsAt?:string;partnerUsedToday?:boolean};
export type AdventureTeamState={userId:string;partnerId:string|null;pairVersion:string|null;adventureId:string|null;
 team:AdventureTeam|null;joinable:AdventureTeam|null;nudgeAvailable:boolean;coordinationPending?:boolean;
 nudgeStatus?:AdventureNudgeStatus};
export const ADVENTURE_PLANNED_JOIN_MIN_MS = 20 * 60_000;
export function teamProgress(team:AdventureTeam,now:number){
 const from=Date.parse(team.progressAt),end=Date.parse(team.endsAt);
 if(!Number.isFinite(from)||!Number.isFinite(end)||end<=from)return 0;
 return Math.min(1,Math.max(0,team.progressFraction+(1-team.progressFraction)*Math.max(0,now-from)/(end-from)));
}
export function teamStateFor(data:{profile:{id:string};partner:{id:string}|null;pairVersion?:string;activeAdventure:{id:string}|null;adventureTeam?:AdventureTeamState}){
 const value=data.adventureTeam;
 return value?.userId===data.profile.id&&(value.partnerId??null)===(data.partner?.id??null)
  &&(value.pairVersion??null)===(data.pairVersion??null)&&value.adventureId===data.activeAdventure?.id?value:null;
}
/** An omitted optional read is not a solo/revocation receipt. Never carry a
 * team across an identity, relationship or journey, or resurrect explicit null. */
export function mergeAdventureTeam<T extends Parameters<typeof teamStateFor>[0]>(previous:T|null,next:T):T{
 const prior=previous&&teamStateFor(previous);
 if(!prior||!next.activeAdventure||previous!.profile.id!==next.profile.id
  ||previous!.partner?.id!==next.partner?.id||previous!.pairVersion!==next.pairVersion
  ||previous!.activeAdventure?.id!==next.activeAdventure.id)return next;
 const incoming=teamStateFor(next);
 if(next.adventureTeam===undefined)return {...next,adventureTeam:prior};
 if(incoming?.team&&prior.team?.id===incoming.team.id&&incoming.team.version<prior.team.version)
  return {...next,adventureTeam:{...incoming,team:prior.team}};
 return next;
}
/** Display prediction only. Start v5 still rechecks eligibility under locks.
 * Never reuse the leader's personal Adventure/result ID for this user's trip. */
export function previewAdventureJoin(state:AdventureTeamState|undefined|null,scope:{userId:string;partnerId:string|null;pairVersion:string|null},now:number,minimumRemaining=600000){
 const candidate=state?.joinable;
 if(!state||state.userId!==scope.userId||state.partnerId!==scope.partnerId||state.pairVersion!==scope.pairVersion
  ||state.adventureId||!scope.partnerId||!scope.pairVersion||!candidate||candidate.ruleVersion!==5
  ||candidate.leaderId!==scope.partnerId||candidate.partnerId!==scope.userId||candidate.pairVersion!==scope.pairVersion
  ||candidate.followerId||!Number.isFinite(now)||!Number.isFinite(Date.parse(candidate.progressAt))
  ||!Number.isFinite(candidate.progressFraction)||candidate.progressFraction<0||candidate.progressFraction>=1
  ||Date.parse(candidate.progressAt)>now||!(Date.parse(candidate.endsAt)-now>minimumRemaining))return undefined;
 return {...candidate,followerId:scope.userId,progressAt:new Date(now).toISOString(),progressFraction:teamProgress(candidate,now),
  endsAt:new Date(now+(Date.parse(candidate.endsAt)-now)/1.5).toISOString()};
}
/** The badge describes the running trip. Invitation eligibility belongs to delivery. */
export function adventureOngoingPresentation(team: AdventureTeam | null | undefined, hasPlus: boolean) {
 const couple = !!team?.followerId, plus = team?.plus ?? hasPlus;
 const label = couple ? (plus ? 'You’re in Plus+Couple Mode' : 'You’re in Couple Mode') : 'Solo Adventure';
 const speed = plus ? `You’re enjoying ${couple ? '3' : '2'}x adventure speed.`
  : `${couple ? 'You’re enjoying 1.5x adventure speed.\n' : ''}${hasPlus ? 'Your Plus speed boost is syncing.' : `Join Plus to finish ${couple ? 'an extra ' : ''}2x faster.`}`;
 const copy = couple ? speed : `Team up with your partner to dig 1.5x faster.\n${speed}`;
 return { label, copy };
}
