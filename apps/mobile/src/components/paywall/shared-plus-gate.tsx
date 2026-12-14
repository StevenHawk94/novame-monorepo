import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {AppState} from 'react-native';
import type {MajorUpdateBootstrap} from '@/lib/app-major-update-api';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';
import {getBurrowSnapshot} from '@/lib/burrow-store';
import {fetchDuoStatus} from '@/lib/duo-api';
import {fetchSubscriptionTier} from '@/lib/subscription';
import {storage} from '@/lib/storage';
import {kSharedPlusWelcome} from '@/shared/storage/keys';
import {plusHandoff,subscribePlusHandoff} from '@/lib/plus-welcome-flow';
import {requestModalSlot,releaseModalSlot,ownsModalSlot,useActiveModalSlot} from '@/lib/modal-coordinator';
import {registerOverlay} from '@/lib/overlay-presence';
import {AppModal} from '../layout/app-modal';
import {PlusWelcome} from './plus-welcome';
import {promptPlusAccountSafety} from './plus-account-safety';

type BonusContent = (onSettled?:()=>void)=>ReactNode;

// Only the authority-confirmed room can enable features. The seat lookup
// identifies the source for the celebration and never grants a subscription.
export function SharedPlusGate({data,enabled,children}:{data:MajorUpdateBootstrap;enabled:boolean;children:BonusContent}){
  const buyer=useSyncExternalStore(subscribePlusHandoff,plusHandoff,plusHandoff);
  const owner=data.profile.id,partner=data.partner?.id,pair=data.pairVersion;
  const scope=owner+':'+partner+':'+pair;
  const eligible=!!partner&&!!pair&&data.pairAccessVerified===true;
  if(!eligible||buyer)return <>{children()}</>;
  return <CheckSeat key={scope+':'+data.hasPlus} scope={scope} plus={data.hasPlus} enabled={enabled}>{children}</CheckSeat>;
}

function CheckSeat({scope,plus,enabled,children}:{scope:string;plus:boolean;enabled:boolean;children:BonusContent}){
  const key=kSharedPlusWelcome.keyFor(scope);
  const [phase,setPhase]=useState<'check'|'show'|'done'|'deferred'>(()=>plus&&storage.getString(key)!=='seen'?'check':'done');
  const [active,setActive]=useState(AppState.currentState==='active');
  const overlay=useRef({}).current;
  const seatCheck=useRef<(()=>boolean)|null>(null);
  const [afterBonus,setAfterBonus]=useState<(()=>void)|undefined>(undefined);
  const homeReady=useRef(false);
  useLayoutEffect(()=>{
    homeReady.current=active&&enabled;
    return ()=>{homeReady.current=false;};
  },[active,enabled]);
  const slot='shared-plus:'+scope;
  useActiveModalSlot();
  useEffect(()=>{
    const listener=AppState.addEventListener('change',s=>setActive(s==='active'));
    return ()=>listener.remove();
  },[]);
  useEffect(()=>{
    if(!plus){if(storage.getString(key)==='seen')storage.set(key,'free');return;}
    // A failed check must not become a permanent opt-out on a retained Home tab.
    if(!active||!enabled){
      if(phase==='deferred')setPhase('check');
      return;
    }
    if(phase!=='check')return;
    const epoch=sessionEpoch(),owner=sessionUserId();
    if(!owner)return;
    let live=true;
    const current=()=>{
      const {data,pairInvalidated}=getBurrowSnapshot();
      return owner===sessionUserId()&&epoch===sessionEpoch()&&!pairInvalidated&&data?.profile.id===owner&&data.hasPlus&&data.pairAccessVerified===true
        &&scope===owner+':'+data.partner?.id+':'+data.pairVersion;
    };
    const valid=()=>live&&current();
    const timeout=setTimeout(()=>{if(valid()){live=false;setPhase('deferred');}},12000);
    void fetchDuoStatus({strict:true}).then(async seat=>{
      if(!valid())return;
      if(!seat.asMember||seat.asOwner){setPhase('done');return;}
      const confirmed=await fetchSubscriptionTier(owner,{force:true});
      if(!valid())return;
      if(confirmed.tier!=='plus'){setPhase('deferred');return;}
      void import('@/lib/touch-notes').then(m=>{if(current())return m.syncNotes();}).catch(()=>{});
      void import('@/lib/press-pass').then(m=>{if(current())m.notifyPressChanged(owner);}).catch(()=>{});
      seatCheck.current=current;
      setPhase('show');
    }).catch(()=>{if(valid())setPhase('deferred');});
    return ()=>{live=false;clearTimeout(timeout);};
  },[active,enabled,scope,plus,key,phase]);
  const requested=enabled&&active&&phase==='show';
  useEffect(()=>{
    if(!requested)return;
    requestModalSlot('claim',slot);
    return ()=>releaseModalSlot('claim',slot);
  },[requested,slot]);
  const visible=requested&&ownsModalSlot(slot);
  useLayoutEffect(()=>visible?registerOverlay(overlay):undefined,[visible,overlay]);
  if(phase==='done'||phase==='deferred')return children(afterBonus);
  if(!visible)return null;
  const done=()=>{
    const current=seatCheck.current,owner=sessionUserId();
    if(!current)return;
    seatCheck.current=null;
    if(!owner||!current()){setPhase('deferred');return;}
    const eligible=()=>homeReady.current&&current();
    let handled=false;
    const onSettled=()=>{
      if(handled||!eligible())return;
      handled=true;
      promptPlusAccountSafety(owner,eligible);
    };
    setAfterBonus(()=>onSettled);
    try{storage.set(key,'seen');}catch{console.warn('[plus] shared welcome deferred');}
    setPhase('done');
  };
  return <AppModal visible onRequestClose={done}>
    <PlusWelcome sharedBy={getBurrowSnapshot().data?.partner?.display_name?.trim()||'your partner'} onDone={done}/>
  </AppModal>;
}
