import {useBurrowSelector} from '@/lib/burrow-store';
import {notifyPressChanged} from '@/lib/press-pass';
import {sessionUserId} from '@/lib/session-lifecycle';
import {useEffect,useRef} from 'react';
import {AppState} from 'react-native';
import {usePressPair,usePressState,refreshPress,drainPress,pausePress} from '@/lib/press-pass';
import {preparePressFont} from '@/lib/press-pass-font';
import {afterUiSettles} from '@/lib/ui-idle';
/** One app-level owner; no room polling and no extra Realtime channel. */
export function PressPassGate(){
 const pair=usePressPair(),state=usePressState();
 const plus=useBurrowSelector(s=>s.data?.hasPlus),previous=useRef(plus);
 useEffect(()=>{
  const before=previous.current;previous.current=plus;
  const owner=sessionUserId();
  if(owner&&pair&&before!==undefined&&plus!==undefined&&before!==plus)notifyPressChanged(owner);
 },[pair,plus]);
 useEffect(()=>{
  if(!pair)return;const run=()=>{void preparePressFont().catch(()=>{});void drainPress();void refreshPress();};
  const cancel=afterUiSettles(run,{delayMs:1400});
  const sub=AppState.addEventListener('change',s=>{if(s==='active')run();else pausePress();});
  return()=>{cancel();sub.remove();pausePress();};
 },[pair]);
 useEffect(()=>{
  if(!pair||!state?.plan)return;const delay=Date.parse(state.plan.resetAt)-Date.now()-state.offset;
  if(delay<=0)return;const timer=setTimeout(()=>void refreshPress(),Math.min(delay+30,2147483000));return()=>clearTimeout(timer);
 },[pair,state?.plan?.resetAt,state?.offset]);
 return null;
}
