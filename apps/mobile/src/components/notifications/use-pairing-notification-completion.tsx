import {useEffect,useRef,useState} from 'react';
import {AppState,BackHandler} from 'react-native';
import {router,useSegments} from 'expo-router';
import {useIsFocused} from '@react-navigation/native';
import {ScreenOverlay} from '@/components/ui/screen-overlay';
import {NotificationSetup} from './notification-preferences-screen';
import {checkNotificationPermission} from '@/lib/notification-settings';
import {getNotificationPreferences,markNotificationPromptSeen,syncNotificationPreferences} from '@/lib/notification-preferences';
import {sessionEpoch,sessionUserId} from '@/lib/session-lifecycle';
import {burrowPairGeneration,getBurrowSnapshot,subscribeBurrowSnapshot} from '@/lib/burrow-store';
import type {PairingPresentationScope} from '@/lib/pairing-presentation-scope';
import {subscribePairingStatus} from '@/lib/friends-api';
import {withDeadline} from '@/lib/async-lifecycle';
import {registerPairingNotificationReturn,cancelPairingNotificationReturn,deferPairingReturnPromotion} from '@/lib/pairing-notification-return';

import {preparePairingBunnyHandoff} from '@/lib/pairing-bunny-handoff';

/** User-driven subflow owned by the still-visible success page, not a delayed
 * global guide. Only its source may continue, exactly once, after preferences. */
export function usePairingNotificationCompletion({owner,partner,pairVersion,onComplete,onInvalidated,openPreferences,origin='main',enabled=true,confirmedPresentation}:{
  owner?:string|null;partner?:string;pairVersion?:string;onComplete:()=>boolean|void|Promise<boolean|void>;onInvalidated?:()=>void;
  origin?:'onboarding'|'main';enabled?:boolean;confirmedPresentation?:PairingPresentationScope|null;openPreferences?:(returnId:string)=>void;
}){
  type Phase='idle'|'checking'|'ask'|'opening'|'preferences'|'returning';
  const [phase,setPhaseValue]=useState<Phase>('idle'),[error,setError]=useState('');
  const phaseRef=useRef<Phase>('idle');
  function setPhase(next:Phase){phaseRef.current=next;setPhaseValue(next);}
  const [active,setActive]=useState(AppState.currentState==='active');
  const focused=useIsFocused(),segments=useSegments?.()??[];
  const view=useRef({focused,enabled,active});view.current={focused,enabled,active};
  const live=useRef(false),locked=useRef(false),done=useRef(false),ticket=useRef('');
  const revoked=useRef(false);
  const callback=useRef(onComplete);callback.current=onComplete;
  const invalidated=useRef(onInvalidated);invalidated.current=onInvalidated;
  const sourceRoute=useRef(''),operation=useRef(0);
  const context=useRef({owner,partner,pairVersion,epoch:sessionEpoch()});
  const probe=useRef<Promise<'ask'|'skip'>|null>(null);
  const alive=()=>live.current&&enabled&&view.current.enabled&&context.current.owner===owner&&context.current.partner===partner
    &&context.current.pairVersion===pairVersion&&context.current.owner===sessionUserId()&&context.current.epoch===sessionEpoch();
  const valid=()=>alive()&&!revoked.current
    &&(()=>{
      const proof=confirmedPresentation;
      const confirmed=!!proof&&proof.owner===owner&&proof.partner===partner&&proof.pairVersion===pairVersion
        &&proof.epoch===sessionEpoch()&&proof.pairGeneration===burrowPairGeneration();
      if(proof&&!confirmed)return false;
      const s=getBurrowSnapshot();
      if(s.data&&(s.data.profile.id!==owner||s.data.partner&&s.data.partner.id!==partner
        ||s.data.partner&&pairVersion&&s.data.pairVersion&&s.data.pairVersion!==pairVersion))return false;
      // An OLDER Solo DTO is harmless; a NEW authenticated bootstrap saying
      // unpaired is real revocation even after a broadcast cleared all data.
      if(proof&&!s.pairInvalidated&&s.data?.pairAccessVerified===true&&!s.data.partner
        &&s.receivedAt>proof.roomReceivedAt)return false;
      // Fresh onboarding has no Home DTO and its initial privacy barrier is
      // still raised. Only this just-confirmed presentation scope may proceed;
      // a later unpair/session revocation invalidates its generation.
      if(confirmed&&(s.pairInvalidated||!s.data||s.data.profile.id===owner&&!s.data.partner))return true;
      return !s.pairInvalidated&&(!s.data||s.data.profile.id===owner
      &&(!s.data.partner?!s.data.pairAccessVerified:s.data.partner.id===partner)
      &&(!pairVersion||!s.data.pairVersion||s.data.pairVersion===pairVersion));})();
  function revoke(){
    if(revoked.current)return;
    revoked.current=true;operation.current++;locked.current=false;setPhase('idle');
    cancelPairingNotificationReturn(ticket.current);
    // Cancellation must NEVER invoke onboarding's normal Paywall continuation.
    if(alive())invalidated.current?.();
  }
  useEffect(()=>{
    live.current=true;locked.current=false;done.current=false;revoked.current=false;probe.current=null;
    context.current={owner,partner,pairVersion,epoch:sessionEpoch()};setPhase('idle');setError('');
    return()=>{live.current=false;operation.current++;cancelPairingNotificationReturn(ticket.current);};
  },[owner,partner,pairVersion,enabled,confirmedPresentation]);
  useEffect(()=>{
    if(!enabled)return;
    setActive(AppState.currentState==='active');
    const sub=AppState.addEventListener('change',value=>{setActive(value==='active');if(value==='active')probe.current=null;});
    return()=>sub.remove();
  },[enabled]);
  useEffect(()=>{
    if(!enabled)return;
    const offStatus=confirmedPresentation?subscribePairingStatus(status=>{
      if(!alive()||!status?.fetchedAt)return; // fetchedAt:0 is unknown, NOT unpaired.
      if(status&&(!status.paired||!!partner&&status.partner?.userId!==partner)){
        revoke();
      }
    }):undefined;
    const offStore=subscribeBurrowSnapshot?.(()=>{if(alive()&&!valid())revoke();});
    return()=>{offStatus?.();offStore?.();};
  },[enabled,owner,partner,pairVersion,confirmedPresentation]);
  function check(){
    if(!partner||getNotificationPreferences()?.promptSeen)return Promise.resolve('skip' as const);
    if(probe.current)return probe.current;
    // Prompt-seen is a durable local fact. Account reconciliation may improve
    // it in parallel, but a slow/offline read must not consume the only invite.
    void syncNotificationPreferences().catch(()=>{});
    probe.current=withDeadline(checkNotificationPermission(),2500).then(permission=>{
      if(!valid()||getNotificationPreferences()?.promptSeen)return 'skip' as const;
      if(permission==='granted'){try{markNotificationPromptSeen();}catch{}return 'skip' as const;}
      return 'ask' as const;
    }).catch(()=>{probe.current=null;return 'skip' as const;});
    return probe.current;
  }
  // Prepare while the user reads success, never wait behind Home/Paywall.
  useEffect(()=>{if(enabled&&owner&&partner)void check();},[enabled,owner,partner,pairVersion]);
  const commitBunny=useRef<()=>void>(()=>{});
  useEffect(()=>{
    if(!enabled||!owner||!partner)return;
    let current=true,requested=false;
    const handoff=preparePairingBunnyHandoff(owner,partner,pairVersion,()=>current&&!revoked.current);
    commitBunny.current=()=>{requested=true;handoff.commit();};
    return()=>{if(!requested){current=false;handoff.cancel();}commitBunny.current=()=>{};};
  },[enabled,owner,partner,pairVersion]);
  function finish(){
    if(!['ask','checking','returning'].includes(phaseRef.current))return;
    if(!alive())return;
    if(!valid()){revoke();return;}
    if(done.current)return;
    if(!view.current.focused||!view.current.active){setPhase('returning');return;}
    commitBunny.current();
    done.current=true;locked.current=false;setPhase('idle');
    if(origin==='main')deferPairingReturnPromotion(sourceRoute.current);
    // A source navigation failure remains retryable, never a permanent lock.
    try{
      const result=callback.current();
      void Promise.resolve(result).then(value=>{if(value===false&&alive())done.current=false;}).catch(()=>{if(alive()){done.current=false;setError('Couldn’t continue. Please try again.');}});
    }catch{if(alive()){done.current=false;setError('Couldn’t continue. Please try again.');}}
  }
  useEffect(()=>{if(phase==='returning'&&focused&&active)finish();},[phase,focused,active]);
  useEffect(()=>{
    // An unrelated root route may cover a retained success page. Its invitation
    // must not become a FullWindowOverlay over that new route. The actual
    // preferences child owns 'opening/preferences/returning' and is exempt.
    if(!focused&&(phase==='ask'||phase==='checking')){
      operation.current++;locked.current=false;setPhase('idle');
    }
  },[focused,phase]);
  useEffect(()=>{
    if(phase!=='opening'||!focused||!active)return;
    if(!valid()){revoke();return;}
    // Commit removal of the native invitation overlay BEFORE pushing a card.
    // Modal sources inject their own child card stack; ordinary passive/Main
    // sources and onboarding use their respective native stack routes.
    const id=registerPairingNotificationReturn(owner!,()=>{
      if(!alive())return;
      if(!valid()){revoke();return;}
      setPhase('returning');
    });
    ticket.current=id;
    try{
      if(openPreferences)openPreferences(id);
      else router.push({pathname:origin==='onboarding'?'/pairing-notification-settings':'/(main)/pairing-notification-settings',params:{returnId:id}});
      setPhase('preferences');
    }catch{
      cancelPairingNotificationReturn(id);setError('Couldn’t open notification preferences. Please try again.');setPhase('ask');
    }
  },[phase,focused,active]);
  async function requestClose(){
    if(locked.current||done.current||!view.current.focused||!view.current.active||!alive())return;
    if(!valid()){revoke();return;}
    sourceRoute.current=segments.join('/');
    const current=++operation.current;locked.current=true;setPhase('checking');
    const result=await check();
    if(!alive()||current!==operation.current)return;
    if(!valid()){revoke();return;}
    if(result==='ask'&&!getNotificationPreferences()?.promptSeen)setPhase('ask');else finish();
  }
  useEffect(()=>{
    if(!enabled||!focused||phase==='preferences'||phase==='opening')return;
    const sub=BackHandler.addEventListener('hardwareBackPress',()=>{void requestClose();return true;});
    return()=>sub.remove();
  },[enabled,focused,phase,owner,partner,pairVersion,active]);
  const invitation=<ScreenOverlay visible={phase==='ask'&&focused&&valid()} onRequestClose={finish} onShow={()=>{
    if(!valid())return;try{markNotificationPromptSeen();}catch{finish();}
  }}><NotificationSetup invitation initialError={error} onClose={finish} onPreferences={()=>{
    if(!valid()||!owner||!view.current.focused||phaseRef.current!=='ask')return false;
    setError('');setPhase('opening');return true;
  }}/></ScreenOverlay>;
  return {requestClose,invitation,error,preferences:phase==='opening'||phase==='preferences'||phase==='returning',checking:phase==='checking'};
}
