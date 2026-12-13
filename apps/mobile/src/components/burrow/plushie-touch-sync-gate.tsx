import {useLayoutEffect,useEffect} from 'react';
import {setLiveTouchSenderScope,flushLiveTouchSender} from '@/lib/live-touch-note-sender';
import {noteSnapshot,noteScope,subscribeNotes,syncNotes} from '@/lib/touch-notes';
import {setNoteBadge} from '@/lib/plushie-touch-store';
import {TouchNoteBanner} from './touch-note-banner';
import {AppState} from 'react-native';
import {useBurrowSelector} from '@/lib/burrow-store';
import {subscribePlushieTouchSignal} from '@/lib/plushie-touch-signals';
import {refreshPlushieTouch,resumePlushieTouch,pausePlushieTouch,setPlushieTouchScope} from '@/lib/plushie-touch-store';
/** Own event subscription, not a second owner of the SDK's shared channel. */
export function PlushieTouchSyncGate(){
 const scope=useBurrowSelector(s=>!s.pairInvalidated&&s.data?.pairAccessVerified&&s.data.partner&&s.data.pairVersion?`${s.data.profile.id}:${s.data.partner.id}:${s.data.pairVersion}`:'');
 const calendarKey=useBurrowSelector(s=>[s.data?.localDate,s.data?.economicTimezone,s.data?.economicCalendar?.holdUntil,s.data?.hasPlus].join('|'));
 const [user,partner,pair]=scope.split(':');
 useLayoutEffect(()=>{setPlushieTouchScope(user&&partner&&pair?{user,partner,pair}:null);setLiveTouchSenderScope(scope);},[user,partner,pair,scope]);
 useLayoutEffect(()=>{
  const change=()=>{const n=noteSnapshot();setNoteBadge(scope,n.scope===scope&&scope===noteScope()?n.rows.filter(r=>!r.seen).length:0);};
  change();return subscribeNotes(change);
 },[scope]);
 useEffect(()=>{
  if(!user||!partner||!pair)return;
  let live=true,timer:ReturnType<typeof setTimeout>|undefined;
  const refresh=()=>{if(live&&AppState.currentState==='active'){void syncNotes();flushLiveTouchSender();void resumePlushieTouch();void refreshPlushieTouch();}};
  const queue=()=>{if(timer)clearTimeout(timer);timer=setTimeout(refresh,120);};
  const unsubscribe=subscribePlushieTouchSignal(user,queue);
  refresh();const app=AppState.addEventListener('change',s=>{if(s==='active')refresh();else pausePlushieTouch();});
  return()=>{live=false;if(timer)clearTimeout(timer);app.remove();pausePlushieTouch();unsubscribe();};
 },[user,partner,pair,calendarKey]);
 return scope?<TouchNoteBanner key={scope} scope={scope}/>:null;
}
