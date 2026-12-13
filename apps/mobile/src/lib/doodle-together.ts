import { useCallback, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { applyDoodleFrame, DOODLE_BACKGROUND, DOODLE_MAX_POINTS, DOODLE_MAX_STROKES, isDoodleV3,
  makeDoodleDrawingV3, type DoodleFrame, type DoodleDelta, type DoodleStream, type DoodleStroke } from '@novame/domain';
import {registerDoodleReturn,type DoodleInvitation} from '@/lib/doodle-invite-signal';
import { apiClient } from './api';
import { withDeadline } from './async-lifecycle';
import { createDoodleLiveBatcher } from './doodle-live-batch';
import type { DoodleLiveInk } from './doodle-live';
import { doodleError, type DoodleScope } from './doodle-room';
import { sessionEpoch, sessionUserId } from './session-lifecycle';
import { supabase } from './supabase';

type Session = {
  id: string; phase: 'waiting'|'drawing'|'finishing'|'finished'; peerPresent: boolean;
  peerSeq?:number; peerExited?:boolean; restored?:{author:string;strokes:DoodleStroke[]};
  ready: boolean; selfReady: boolean; charged: boolean; expiresAt: string; metered?: boolean; recovery?: {setup:Setup|null; frames:BudgetFrame[]}; peerFinal?: DoodleStroke[]|null;
};
type BudgetFrame = DoodleFrame & {setup?: Setup};
type Action = 'join'|'enter'|'ping'|'ready'|'leave'|'first'|'ack'|'finish'|'wake'|'batch'|'recover';
type Setup = {revision:number; clock:boolean; strokes:DoodleStroke[]};
type Link = {
  session: Session|null;
  seat: string;
  attempt: string;
  invitedId?:string;
  epoch: number;
  scope: DoodleScope;
  requests: Set<AbortController>;
  refresh: Promise<void>|null;
  refreshNow: ()=>void;
  touch: (localInk?:boolean)=>void;
  sendFrame: (frame:BudgetFrame)=>void;
  accepted: DoodleStream;
  queue: BudgetFrame[];
  exhausted: boolean;
  checkingInk: boolean;
  stagedSeed: number|null;
  lastInkCheck: number;
  ink: RealtimeChannel|null;
  alerts: RealtimeChannel|null;
  local: DoodleStream;
  peer: DoodleStream;
  initial: DoodleStroke[];
  editor: DoodleStroke[];
  partial: DoodleDelta[];
  localBase: DoodleStroke[];
  peerBase: DoodleStroke[];
  setupPrefix: number;
  parked: boolean;
  resuming: boolean;
  openingFrozen: boolean;
  pendingOpening: DoodleDelta[];
  setup: Setup;
  peerSetup: Setup|null;
  didStart: boolean;
  batcher: ReturnType<typeof createDoodleLiveBatcher>;
  finishing?: Promise<DoodleStroke[]|null>;
  final: DoodleStroke[]|null;
};
const endingBoards=new Map<string,Promise<DoodleStroke[]|null>>();
const empty = ():DoodleStream=>({seq:0,strokes:[]});
const noInk: DoodleLiveInk={strokes:[],snapshot:null};
const emptySetup = ():Setup=>({revision:1,clock:false,strokes:[]});
function fitsBoard(base:DoodleStroke[],ink:DoodleStroke[]){
  return base.length+ink.length<=DOODLE_MAX_STROKES
    &&[...base,...ink].reduce((total,stroke)=>total+stroke.points.length,0)<=DOODLE_MAX_POINTS;
}
// Returning authors may have brought the same opening draft back with them.
function missingBase(base:DoodleStroke[],strokes:DoodleStroke[]){
  const seeds=new Set(strokes.map(stroke=>stroke.seed));
  return base.filter(stroke=>!seeds.has(stroke.seed));
}
function ownLayer(link:Link,strokes:DoodleStroke[]){
  return [...missingBase(link.localBase,link.setup.strokes),...link.setup.strokes,...strokes];
}
function appendInk(link:Link,delta:DoodleDelta){
  const frame={kind:'delta' as const,seq:link.local.seq+1,
    delta:{...delta,index:delta.index-link.setup.strokes.length+link.setupPrefix}};
  const next=applyDoodleFrame(link.local,frame);
  if(!next||!fitsBoard(ownLayer(link,[]),next.strokes))return;
  link.local=next;
  if(link.session?.metered)link.touch(true);
  if(link.session?.metered||link.ink?.state==='joined')link.batcher.append(frame);
}
function validSetup(value:unknown):value is Setup {
  if(!value||typeof value!=='object')return false;
  const {revision,clock,strokes}=value as Partial<Setup>;
  return Number.isSafeInteger(revision)&&revision!>0&&revision!<=10_000&&typeof clock==='boolean'
    &&Array.isArray(strokes)&&(!strokes.length||isDoodleV3({
      version:3,mode:'drawing',aspect:1000,background:DOODLE_BACKGROUND,strokes,
    }));
}
const text:Record<string,string>={
  doodle_together_unavailable:'Real Time is unavailable. Try again later.',
  invalid_request:'Real Time is unavailable. Refresh Doodle Room and try again.',
  feature_disabled:'Real Time is unavailable right now.',
  doodle_limit_reached:'Your Live Message or Real Time allowance has been used today.',
  plus_required:'Real Time requires Plus.',
  doodle_live_busy:'Real Time is open on another device.',
  doodle_live_ended:'Real Time has ended.',
  pair_changed:'Your partner connection changed.',
};

async function command(link:Link,action:Action,params:object={}){
  const controller=new AbortController();
  link.requests.add(controller);
  try {
    return await withDeadline(apiClient.post<Session>('/api/vnext/doodle',{
      protocol:3,action:`together_${action}`,pair:link.scope.pair,seat:link.seat,
      id:link.session?.id??link.invitedId??link.attempt,...params,
    },{signal:controller.signal}),5_000);
  } finally {
    controller.abort();
    link.requests.delete(controller);
  }
}

function transmit(link:Link,event:string,payload:object) {
  if(!link.session?.metered&&link.ink?.state==='joined')void link.ink.send({type:'broadcast',event,payload}).catch(()=>{});
}
function snapshot(link:Link){
  if(link.session?.metered)return;
  if(link.session?.phase==='drawing'&&link.session.ready&&(link.setup.strokes.length||link.setup.clock||link.setup.revision>1))
    transmit(link,'setup',link.setup);
  const local=link.local;
  if(local.seq)transmit(link,'ink',{kind:'checkpoint',...local});
}

export function useDoodleTogether(scope:DoodleScope|null,enabled:boolean,budget=false){
  const [attempt,setAttempt]=useState<string|null>(null);
  const [session,setSession]=useState<Session|null>(null);
  const [peerInk,setPeerInk]=useState(noInk);
  const [peerSetup,setPeerSetup]=useState<Setup|null>(null);
  const [connected,setConnected]=useState(false);
  const [parked,setParked]=useState(false);
  const [localBase,setLocalBase]=useState<DoodleStroke[]>([]);
  const [peerBase,setPeerBase]=useState<DoodleStroke[]>([]);
  const [problem,setProblem]=useState('');
  const [exhausted,setExhausted]=useState(false);
  const budgetRef=useRef(budget);budgetRef.current=budget;
  const current=useRef<Link|null>(null);
  const retained=useRef<Link|null>(null);
  const startSetup=useRef(emptySetup());
  const owner=scope?.owner,partner=scope?.partner,pair=scope?.pair;

  const syncFirst=useCallback(async(link:Link)=>{
    if(link.session?.metered||link.checkingInk||link.session?.phase!=='drawing'||link.session.charged||!link.session.ready)return;
    const local=link.local.strokes.find(stroke=>!stroke.erase);
    const peer=link.peer.strokes.find(stroke=>!stroke.erase);
    if(((!local||link.stagedSeed===local.seed)&&!peer)||Date.now()-link.lastInkCheck<1_000)return;
    link.checkingInk=true;
    link.lastInkCheck=Date.now();
    try{
      if(local&&link.stagedSeed!==local.seed){
        await command(link,'first',{stroke:{...local,points:[local.points[0]]}});
        link.stagedSeed=local.seed;
      }
      if(peer){
        const next=await command(link,'ack',{seed:peer.seed});
        if(current.current===link&&next.charged&&link.session?.phase==='drawing'){
          link.session={...link.session,charged:true};setSession(link.session);
        }
      }
    }catch{ /* The next heartbeat retries proof using the same session and seed. */ }
    finally{link.checkingInk=false;}
  },[]);

  const invite=useRef<string|undefined>(undefined);
  const enter=useCallback((strokes:DoodleStroke[]=[],clock=false,invitedId?:string)=>{
    invite.current=invitedId;
    retained.current=null;setExhausted(false);setParked(false);setLocalBase([]);setPeerBase([]);
    startSetup.current={revision:1,clock,strokes};
    setPeerSetup(null);
    setSession(null);setConnected(false);setPeerInk(noInk);setProblem('');
    setAttempt(randomUUID());
  },[]);
  const exit=useCallback(()=>{
    retained.current=null;setExhausted(false);setParked(false);setLocalBase([]);setPeerBase([]);
    startSetup.current=emptySetup();
    setPeerSetup(null);
    setAttempt(null);setSession(null);setConnected(false);setPeerInk(noInk);setProblem('');
  },[]);

  useEffect(()=>{
    if(!enabled||!attempt||!owner||!partner||!pair)return;
    const previous=retained.current;
    const same=previous?.attempt===attempt&&previous.scope.pair===pair&&previous.epoch===sessionEpoch()?previous:null;
    const link:Link={
      scope:{owner,partner,pair},invitedId:invite.current,attempt,seat:attempt,epoch:sessionEpoch(),requests:new Set(),
      session:same?.session??null,refresh:null,refreshNow:refresh,checkingInk:false,ink:null,alerts:null,
      local:same?.local??empty(),peer:same?.peer??empty(),stagedSeed:same?.stagedSeed??null,lastInkCheck:0,
      initial:same?.initial??startSetup.current.strokes,setup:same?.setup??startSetup.current,peerSetup:same?.peerSetup??null,
      editor:same?.editor??startSetup.current.strokes,partial:same?.partial??[],parked:same?.parked??false,resuming:same?.resuming??false,
      localBase:same?.localBase??[],peerBase:same?.peerBase??[],setupPrefix:same?.setupPrefix??0,
      openingFrozen:same?.openingFrozen??false,pendingOpening:same?.pendingOpening??[],
      didStart:same?.didStart??false,batcher:createDoodleLiveBatcher(sendFrame),final:same?.final??null,
      touch,sendFrame,accepted:same?.accepted??empty(),queue:same?.queue??[],exhausted:same?.exhausted??false,
    };
    retained.current=link;
    current.current=link;
    setConnected(false);
    const valid=()=>current.current===link&&sessionEpoch()===link.epoch&&sessionUserId()===owner;
    let idleTimer:ReturnType<typeof setTimeout>|undefined;
    let sleeping=false;
    let writing=false;
    let wakePending=false;
    let timer:ReturnType<typeof setInterval>|undefined;
    let budgetChannel=false;
    let recovering=false;
    function heartbeat(){
      timer??=setInterval(refresh,2_500);
    }
    let lastLocalInk:number|undefined;
    function touch(localInk=false){
      if(!valid()||!link.session?.metered||link.session.phase!=='drawing')return;
      clearTimeout(idleTimer);
      const now=Date.now();
      const firstAfterPause=localInk&&(lastLocalInk===undefined||now-lastLocalInk>=15000);
      if(localInk)lastLocalInk=now;
      if(sleeping||firstAfterPause){
        // The receiver may have gone idle first. Wake once per burst, including its first stroke.
        sleeping=false;wakePending=true;heartbeat();refresh();
      }
      idleTimer=setTimeout(()=>{
        if(!valid()||link.final||link.session?.phase!=='drawing')return;
        if(link.queue.length){
          // A stalled HTTP publish must finish or be rejected before the ink connection sleeps.
          wakePending=true;refresh();void drain();touch();return;
        }
        if((link.session.peerSeq??0)>link.peer.seq)requestRecovery();
        clearInterval(timer);timer=undefined;
        sleeping=true;
        if(link.ink){const topic=link.ink;link.ink=null;void supabase.removeChannel(topic);}
        setConnected(false);
      },15_000);
    }
    function sendFrame(frame:BudgetFrame){
      if(!link.session?.metered){transmit(link,'ink',frame);return;}
      if(link.exhausted||link.parked)return;
      link.queue.push(frame);touch();void drain();
    }
    async function drain(){
      if(link.parked||link.finishing||writing||!valid()||!link.queue.length||!link.session?.ready||link.ink?.state!=='joined')return;
      writing=true;
      try{
        while(!link.parked&&!link.finishing&&valid()&&link.queue.length){
          const frame=link.queue[0];
          const receipt=await command(link,'batch',{frame}) as unknown as {seq:number;canContinue?:boolean};
          if(!valid()||link.parked||frame!==link.queue[0]||receipt.seq!==frame.seq)return;
          link.accepted=applyDoodleFrame(link.accepted,frame)??link.accepted;
          link.queue.shift();
          if(receipt.canContinue===false){stopWriting();break;}
        }
      }catch(error){
        if(valid()&&doodleError(error)==='doodle_limit_reached')stopWriting();
        else if(valid()&&doodleError(error)==='doodle_live_ended')refresh();
        else if(valid()&&doodleError(error)==='doodle_partner_inactive')wakePending=true;
      }finally{writing=false;if(link.final&&!link.queue.length)refresh();}
    }
    function stopWriting(){
      link.exhausted=true;link.queue.length=0;link.batcher.clear();
      setExhausted(true);setProblem("You've reached today's limit. Come back tomorrow.");
    }
    let authReady=false;
    let refreshAgain=false;
    let stopped=false;
    let needReady=false;

    function recover(state:Session['recovery']){
      if(!state||!valid()||link.session?.phase==='finished')return;
      if(state.setup&&validSetup(state.setup)&&state.setup.revision>(link.peerSetup?.revision??0)){
        link.peerSetup=state.setup;setPeerSetup(state.setup);
      }
      let ink=link.peer;
      for(const frame of state.frames)ink=applyDoodleFrame(ink,frame)??ink;
      if(ink!==link.peer){link.peer=ink;setPeerInk({strokes:ink.strokes,snapshot:ink});}
    }
    function requestRecovery(){
      if(recovering||link.parked)return;
      recovering=true;
      const id=link.session?.id;
      void command(link,'recover').then(next=>{
        if(valid()&&!link.parked&&next.id===id&&link.session?.id===id){restoreBase(next);recover(next.recovery);}
      }).catch(()=>{}).finally(()=>{recovering=false;});
    }
    function freezeOpening(){
      if(link.openingFrozen)return;
      link.openingFrozen=true;
      // A stroke still under the finger crosses the handshake as ordinary ink.
      // Its first delta must travel with every continuation, even across a retry.
      for(const delta of link.pendingOpening)appendInk(link,delta);
      link.pendingOpening=[];
    }
    function restoreBase(next:Session){
      const base=next.restored;
      if(!base)return;
      if(base.author===owner){
        link.localBase=missingBase(base.strokes,link.editor);setLocalBase(link.localBase);
      }else if(base.author===partner){
        link.peerBase=base.strokes;setPeerBase(base.strokes);
      }
    }
    let checkingReturn=false,checkAgain=false;
    let pendingInvite:DoodleInvitation|null=null;
    let rejectedInvite='';
    let retryReturn:ReturnType<typeof setTimeout>|undefined;
    async function checkReturn(){
      if(!valid()||!link.parked)return;
      if(checkingReturn){checkAgain=true;return;}
      checkingReturn=true;
      try{
        if(!pendingInvite||Date.parse(pendingInvite.expiresAt)<=Date.now()){
          const response=await apiClient.get<{invite:typeof pendingInvite}>(
            '/api/vnext/doodle?v=3&invite=1&pair='+encodeURIComponent(link.scope.pair));
          pendingInvite=response.invite;
        }
        const invitation=pendingInvite;
        if(!valid()||!link.parked||!invitation||invitation.pair!==pair||invitation.partner!==partner||invitation.id===link.session?.id||invitation.id===rejectedInvite)return;
        // Reusing this open editor's seat lets the server restore the returning author's final layer.
        const next=await command(link,'join',{id:invitation.id});
        if(!valid()||!link.parked||next.id!==invitation.id||!['waiting','drawing'].includes(next.phase))return;
        pendingInvite=null;clearTimeout(retryReturn);
        link.parked=false;link.resuming=true;link.session=null;link.didStart=false;link.openingFrozen=false;
        link.initial=link.editor;link.setupPrefix=link.localBase.length;
        link.setup={revision:1,clock:link.setup.clock,strokes:makeDoodleDrawingV3('drawing',1000,
          DOODLE_BACKGROUND,[...link.localBase,...link.editor]).strokes};
        link.pendingOpening=[...link.partial];
        link.local=empty();link.accepted=empty();link.peer=empty();link.peerSetup=null;
        link.queue=[];link.exhausted=false;setExhausted(false);
        setPeerSetup(null);setPeerInk(noInk);
        sleeping=false;lastLocalInk=undefined;wakePending=false;needReady=true;stopped=false;
        apply(next);heartbeat();
      }catch(error){
        const code=doodleError(error);
        if(code in text){
          rejectedInvite=pendingInvite?.id??'';pendingInvite=null;return;
        }
        clearTimeout(retryReturn);
        if(valid()&&link.parked)retryReturn=setTimeout(()=>void checkReturn(),3000);
      }
      finally{checkingReturn=false;if(checkAgain){checkAgain=false;void checkReturn();}}
    }
    function park(next:Session){
      link.parked=true;link.session=next;link.queue=[];link.batcher.clear();
      clearInterval(timer);timer=undefined;clearTimeout(idleTimer);idleTimer=undefined;
      if(link.ink){const channel=link.ink;link.ink=null;void supabase.removeChannel(channel);}
      const peerLayer=next.peerFinal??[...missingBase(link.peerBase,link.peerSetup?.strokes??[]),...(link.peerSetup?.strokes??[]),...link.peer.strokes];
      link.peerBase=peerLayer;link.peer=empty();link.peerSetup=null;
      setPeerBase(peerLayer);setPeerSetup(null);setPeerInk(noInk);
      setConnected(false);setProblem('');setParked(true);setSession(next);
      // Only previously accepted ink belongs in the old peer's saved copy.
      if(next.phase==='finishing'){
        const strokes=makeDoodleDrawingV3('drawing',1000,DOODLE_BACKGROUND,ownLayer(link,link.accepted.strokes)).strokes;
        void command(link,'finish',{strokes}).catch(()=>{});
      }
      void checkReturn();
    }
    function apply(next:Session){
      if(!valid())return;
      // Control requests may overlap the heartbeat. Avoid an older reply
      // taking the user back to practice or reviving a finished session.
      const phases=['waiting','drawing','finishing','finished'];
      if(link.session&&(next.id!==link.session.id||phases.indexOf(next.phase)<phases.indexOf(link.session.phase)))return;
      if(next.metered&&next.peerExited&&!link.final&&!link.finishing){
        if(!link.parked)park(next);
        return;
      }
      if(link.resuming&&next.phase!=='drawing'&&(next.peerPresent===false||next.phase==='finished')){
        park(next);return;
      }
      restoreBase(next);
      const wasReady=link.session?.phase==='drawing'&&link.session.ready;
      if(link.ink&&budgetChannel!==!!next.metered){
        const old=link.ink;link.ink=null;void supabase.removeChannel(old);
      }
      const {recovery,...state}=next;
      recover(recovery);
      link.session=state;
      setSession(link.final&&next.phase==='drawing'?{...state,phase:'finishing'}:state);
      if(!link.exhausted)setProblem('');
      if(next.metered&&next.phase==='drawing'&&!sleeping&&idleTimer===undefined)touch();
      if(next.phase==='drawing'){
        setParked(false);link.resuming=false;link.didStart=true;
        freezeOpening();
        if(next.metered&&((next.peerSeq??0)>link.peer.seq||next.ready&&(!wasReady||!link.peerSetup)))requestRecovery();
        else if(next.ready&&!wasReady&&!next.metered){snapshot(link);transmit(link,'resync',{});}
      }
      if(next.phase==='finished'){
        link.queue.length=0;link.batcher.clear();
      }
      if(next.phase==='finished'&&next.peerFinal){
        link.peerBase=[];setPeerBase([]);
        if(link.peerSetup){
          link.peerSetup={...link.peerSetup,strokes:[]};
          setPeerSetup(link.peerSetup);
        }
        link.peer={seq:link.peer.seq+1,strokes:next.peerFinal};
        setPeerInk({strokes:link.peer.strokes,snapshot:link.peer});
      }
      connect();void drain();
    }

    function connect(){
      if(!valid()||sleeping||!authReady||!link.session||link.ink||!['waiting','drawing'].includes(link.session.phase))return;
      budgetChannel=!!link.session.metered;
      const name=budgetChannel?'doodle-ink':'doodle-together';
      const topic=supabase.channel(`${name}:${link.session.id}`,{config:{private:true,broadcast:{self:false,ack:false}}});
      link.ink=topic;
      topic.on('broadcast',{event:'doodle-budget-ink'},({payload})=>{
        if(!valid()||!budgetChannel||link.ink!==topic||payload?.author===owner||payload?.id!==link.session?.id)return;
        if(payload?.author!==partner)return;
        if(payload.frame.setup)recover({setup:payload.frame.setup,frames:[]});
        touch();receiveInk(payload.frame);
      }).on('broadcast',{event:'setup'},({payload})=>{
        if(!valid()||stopped||link.ink!==topic||!['waiting','drawing'].includes(link.session?.phase??'')
          ||!validSetup(payload)||payload.revision<=(link.peerSetup?.revision??0)
          ||!fitsBoard(payload.strokes,link.peer.strokes))return;
        link.peerSetup=payload;
        setPeerSetup(payload);
      }).on('broadcast',{event:'ink'},({payload})=>{
        if(!valid()||stopped||link.ink!==topic||link.session?.phase!=='drawing')return;
        if(link.session.metered)return;
        receiveInk(payload);
      }).on('broadcast',{event:'resync'},()=>{
        if(valid()&&!stopped&&link.ink===topic)snapshot(link);
      }).subscribe(status=>{
        if(!valid()||link.ink!==topic)return;
        const joined=status==='SUBSCRIBED';
        setConnected(joined);
        if(joined){needReady=true;snapshot(link);transmit(link,'resync',{});refresh();}
        else if(!link.session?.metered)link.batcher.clear();
      });
    }
    function receiveInk(payload:DoodleFrame){
        const next=applyDoodleFrame(link.peer,payload);
        if(!next){if(link.session?.metered)requestRecovery();else transmit(link,'resync',{});return;}
        if(next===link.peer)return;
        if(link.peerSetup&&!fitsBoard(link.peerSetup.strokes,next.strokes)){
          // A newer ink checkpoint can overtake a shrinking setup snapshot.
          transmit(link,'resync',{});
          return;
        }
        link.peer=next;
        setPeerInk(previous=>({strokes:next.strokes,snapshot:payload.kind==='checkpoint'?next:previous.snapshot}));
        void syncFirst(link);
    }

    function refresh(){
      if(link.parked||link.finishing||!valid()||stopped||(sleeping&&!link.final)||link.session?.phase==='finished')return;
      if(link.refresh){refreshAgain=true;return;}
      const ready=link.ink?.state==='joined'&&(needReady||!link.session?.selfReady);
      const action=link.session?(wakePending?'wake':ready?'ready':'ping'):link.invitedId?'join':'enter';
      if(action==='ready'&&budgetChannel)freezeOpening();
      const params=action==='enter'?{budget:budgetRef.current}:
        action==='ready'&&budgetChannel?{setup:link.setup}:{};
      const task=command(link,action,params).then(next=>{
        if(!valid())return;
        if(action==='wake')wakePending=false;
        if(action==='ready')needReady=false;
        apply(next);
        void syncFirst(link);
      },error=>{
        if(!valid())return;
        const code=doodleError(error);
        if(action==='enter'&&code==='doodle_live_busy'&&endingBoards.has(owner+':'+pair))return;
        if(link.resuming&&link.session&&(code==='doodle_live_ended'||code==='doodle_together_unavailable')){park(link.session);return;}
        if(code in text){
          setProblem(text[code]);stopped=true;
          if(link.ink){void supabase.removeChannel(link.ink);link.ink=null;}
          setConnected(false);
          if(link.didStart&&link.session){
            link.session={...link.session,phase:'finished'};
            setSession(link.session);
          }
        }
        else{setProblem('Reconnecting…');}
      });
      link.refresh=task;
      void task.finally(()=>{
        link.refresh=null;
        if(refreshAgain){refreshAgain=false;refresh();}
      });
    }

    const unregister=registerDoodleReturn((account,invitation)=>{
      if(!valid()||account!==owner||invitation.pair!==pair||invitation.partner!==partner)return false;
      if(!link.parked)return link.session?.id===invitation.id;
      pendingInvite=invitation;void checkReturn();return true;
    });
    if(!link.parked){refresh();heartbeat();}
    void supabase.auth.getSession().then(async result=>{
      if(!valid()||result.data.session?.user.id!==owner)return;
      await supabase.realtime.setAuth(result.data.session.access_token);
      if(!valid())return;
      authReady=true;
      link.alerts=supabase.channel(`doodle-invite:${owner}`,{config:{private:true}})
        .on('broadcast',{event:'doodle-live'},()=>{
          if(link.parked){void checkReturn();return;}
          if(sleeping){sleeping=false;heartbeat();}
          touch();refresh();
        }).subscribe(status=>{if(status==='SUBSCRIBED'&&link.parked)void checkReturn();});
      connect();
    }).catch(()=>{if(valid())setProblem('Reconnecting…');});
    return()=>{
      if(current.current===link)current.current=null;
      unregister();clearTimeout(retryReturn);
      clearInterval(timer);clearTimeout(idleTimer);
      if(link.session?.metered)link.batcher.flush();else link.batcher.clear();
      if(!link.finishing)for(const controller of link.requests)controller.abort();
      if(link.alerts)void supabase.removeChannel(link.alerts);
      if(link.ink)void supabase.removeChannel(link.ink);
      if(!link.parked&&!link.finishing&&link.session&&sessionEpoch()===link.epoch&&sessionUserId()===owner)void command(link,'leave').catch(()=>{});
    };
  },[attempt,enabled,owner,pair,partner,syncFirst]);

  const publish=useCallback((delta:DoodleDelta)=>{
    const link=current.current;
    if(!link||link.final||(!link.parked&&link.exhausted))return;
    link.partial.push(delta);
    if(link.parked)return;
    if(!link.openingFrozen){link.pendingOpening.push(delta);return;}
    appendInk(link,delta);
    void syncFirst(link);
  },[syncFirst]);

  const completeOpening=useCallback((stroke:DoodleStroke)=>{
    const link=current.current;
    if(!link)return;
    link.editor=[...link.editor,stroke];link.partial=[];
    if(link.parked||link.openingFrozen)return;
    link.pendingOpening=[];
    link.initial=[...link.initial,stroke];
    link.setup={...link.setup,revision:link.setup.revision+1,
      strokes:makeDoodleDrawingV3('drawing',1000,DOODLE_BACKGROUND,[...link.localBase.slice(0,link.setupPrefix),...link.initial]).strokes};
  },[]);

  const replace=useCallback((strokes:DoodleStroke[])=>{
    const link=current.current;
    if(!link||link.final||link.exhausted)return;
    link.editor=strokes;link.partial=[];
    if(link.parked)return;
    if(!link.openingFrozen){
      link.pendingOpening=[];link.initial=strokes;
      link.setup={...link.setup,revision:link.setup.revision+1,
        strokes:makeDoodleDrawingV3('drawing',1000,DOODLE_BACKGROUND,strokes).strokes};
      return;
    }
    link.batcher.flush();
    const firstNew=strokes.findIndex((stroke,i)=>stroke!==link.initial[i]);
    const baseLength=firstNew===-1?strokes.length:firstNew;
    if(baseLength+link.setupPrefix!==link.setup.strokes.length){
      link.setup={...link.setup,revision:link.setup.revision+1,strokes:makeDoodleDrawingV3('drawing',1000,DOODLE_BACKGROUND,[...link.localBase.slice(0,link.setupPrefix),...strokes.slice(0,baseLength)]).strokes};
    }
    link.local={seq:link.local.seq+1,strokes:strokes.slice(baseLength)};
    if(link.session?.metered)link.sendFrame({kind:'checkpoint',...link.local,setup:link.setup});
    else snapshot(link);
  },[]);

  const finish=useCallback(()=>{
    const link=current.current;
    if(!link)return Promise.resolve(null);
    if(link.finishing)return link.finishing;
    if(link.session?.phase==='finished')return Promise.resolve(link.session.peerFinal??null);
    if(!link.didStart)return Promise.resolve(null);
    link.touch();link.batcher.flush();
    const local=makeDoodleDrawingV3('drawing',1000,DOODLE_BACKGROUND,ownLayer(link,link.local.strokes)).strokes;
    link.final=local;
    setSession(previous=>previous&&{...previous,phase:'finishing'});
    // Finish owns its bounded network work after either user closes the sheet.
    // Replaying an in-flight batch uses its original sequence and receipt.
    const frames=link.queue.slice();
    const sameAccount=()=>sessionEpoch()===link.epoch&&sessionUserId()===link.scope.owner;
    const run=async()=>{
      let accepted=link.accepted;
      let finalSubmitted=false;
      const until=Date.now()+15_000;
      while(sameAccount()&&Date.now()<until){
        try{
          while(frames.length&&sameAccount()){
            const frame=frames[0];
            const receipt=await command(link,'batch',{frame}) as unknown as {seq:number;canContinue:boolean};
            if(receipt.seq!==frame.seq)throw Error('unexpected_sequence');
            accepted=applyDoodleFrame(accepted,frame)??accepted;
            frames.shift();
            if(receipt.canContinue===false){frames.length=0;break;}
          }
          if(!sameAccount())break;
          const strokes=link.session?.metered
            ?makeDoodleDrawingV3('drawing',1000,DOODLE_BACKGROUND,ownLayer(link,accepted.strokes)).strokes:local;
          const final=finalSubmitted?await command(link,'ping'):await command(link,'finish',{strokes});
          finalSubmitted=true;
          if(!sameAccount())break;
          if(final.phase==='finished'){
            link.session=final;
            if(current.current===link){
              if(final.peerFinal){
                link.peerBase=[];setPeerBase([]);
                link.peerSetup=link.peerSetup?{...link.peerSetup,strokes:[]}:null;
                setPeerSetup(link.peerSetup);
                link.peer={seq:link.peer.seq+1,strokes:final.peerFinal};
                setPeerInk({strokes:link.peer.strokes,snapshot:link.peer});
              }
              setSession(final);
            }
            return final.peerFinal??null;
          }
        }catch(error){
          const code=doodleError(error);
          if(['doodle_live_ended','doodle_limit_reached','doodle_partner_inactive'].includes(code)&&frames.length)frames.length=0;
          else if(code==='pair_changed')break;
        }
        await new Promise(resolve=>setTimeout(resolve,750));
      }
      return null;
    };
    const key=link.scope.owner+':'+link.scope.pair;
    const task=run().finally(()=>{if(endingBoards.get(key)===task)endingBoards.delete(key);});
    endingBoards.set(key,task);link.finishing=task;
    return task;
  },[]);

  const captureStrokes=useCallback(()=>{
    const link=retained.current;
    return link?(link.parked?[...link.localBase,...link.editor]:ownLayer(link,link.local.strokes)):[];
  },[]);
  const finalStrokes=useCallback(()=>{
    const link=retained.current;
    if(!link)return [];
    if(link.session?.metered)return ownLayer(link,link.accepted.strokes);
    return link.final??[...link.setup.strokes,...link.local.strokes];
  },[]);
  return {selected:!!attempt,session,connected,parked,localBase,peerBase,exhausted,peerInk,peerSetup,problem,enter,exit,publish,completeOpening,replace,finish,captureStrokes,finalStrokes};
}
