export type PressQuestion = {id:string;category:number;title:string;benefit:string;cost:string;press:string;pass:string;bothPress:string;bothPass:string;split:string};
export type PressRound = {id:string;seq:number;questionId:string;question:PressQuestion;day:string|null;started:boolean;mine:boolean|null;partner:boolean|null;complete:boolean;seen:boolean;completedAt:string|null;pairVersion?:string;partnerName?:string;ownName?:string;votes:{press:number;pass:number;simulated:true}|null};
export type PressHistorySummary = {minePress:number;minePass:number;partnerPress:number;partnerPass:number;total:number;ownName:string;partnerName:string};
export type PressPlan = {round:PressRound|null;unread:PressRound[];ticket:string|null;day:string;resetAt:string;serverNow:string;limit:number;used:number;currentCounted?:boolean;entrySeen:boolean};
export type PressJob = {action:'start'|'vote'|'entry'|'seen'|'nudge';key:string;id?:string;ticket?:string;day?:string;vote?:boolean};
export type PressState = {scope:string;plan:PressPlan|null;rounds:Record<string,PressRound>;jobs:PressJob[];selected:string|null;entered:string[];viewed:string[];tickets:Record<string,string>;rejected:Record<string,string>;rejectedJobs?:PressJob[];rejectedVotes?:Record<string,boolean>;offset:number;history:PressRound[];historyBefore?:string|null;historySummary?:PressHistorySummary|null};
export function pressReaction(category:number,a:boolean,b:boolean):'positive'|'negative'|'confused'{
 if(a!==b)return 'confused';
 return category===1?(a?'negative':'positive'):category===2?(a?'positive':'negative'):'positive';
}
export function pressHours(resetAt:string,now:number){return `${Math.max(0,Math.ceil((Date.parse(resetAt)-now)/3600000))}h`;}
export function pressRemaining(deadline:number,now:number){return Math.max(0,Math.min(10,Math.ceil((deadline-now)/1000)));}
export function pressChoice(requested:boolean,deadline:number,now:number){return requested&&now<deadline;}
export function pressQuotaRemaining(plan:PressPlan|null,round:PressRound|null){
 if(!plan)return false;
 const counted=plan.currentCounted??(plan.round?.mine!=null||plan.round?.partner!=null);
 const newlyCounted=round?.complete&&round.day===plan.day&&plan.round?.id===round.id&&!counted;
 return plan.used+(newlyCounted?1:0)<plan.limit;
}
export function mergePressRound(old:PressRound|undefined,next:PressRound):PressRound{
 return {...next,mine:next.mine??old?.mine??null,partner:next.partner??old?.partner??null,
 complete:next.complete||old?.complete===true,seen:next.seen||old?.seen===true,
 completedAt:next.completedAt??old?.completedAt??null,day:next.day??old?.day??null,started:next.started||old?.started===true,
 votes:next.votes??old?.votes??null};
}
export function pendingPressVote(state:PressState,id:string){return state.jobs.find(j=>j.action==='vote'&&j.id===id)?.vote??state.rejectedVotes?.[id];}
export type PressPhase = 'start'|'playing'|'personal'|'status'|'history';
// Idle presentation belongs to the current round, never to the previous screen.
export function pressScreenPhase(requested:PressPhase,vote:boolean|null|undefined):PressPhase{
 return requested==='start'||requested==='status'?(vote==null?'start':'status'):requested;
}
export function pressUnread(state:PressState|null){return Object.values(state?.rounds??{}).filter(r=>r.complete&&!r.seen&&!state?.viewed.includes(r.id)).sort((a,b)=>a.seq-b.seq);}
export function pressAttention(state:PressState|null){
 if(!state?.plan)return false;
 if(pressUnread(state).length)return true;
 const p=state.plan,r=p.round&&state.rounds[p.round.id];
 return !!r&&!p.entrySeen&&!state.entered.includes(p.day)&&!r.complete&&r.mine===null&&pendingPressVote(state,r.id)===undefined;
}
export function visiblePressRound(state:PressState|null){
 if(!state)return null;
 const id=state.selected??pressUnread(state)[0]?.id??state.plan?.round?.id;
 return id?state.rounds[id]??null:null;
}
export function pressResultCopy(r:PressRound){return r.mine===r.partner?(r.mine?r.question.bothPress:r.question.bothPass):r.question.split;}
