import {useEffect} from 'react';
import {getBurrowSnapshot,subscribeBurrowSnapshot,burrowClock} from '@/lib/burrow-store';
import {notificationReadiness} from '@/lib/notification-readiness';
import {notificationContentReady,pendingNotificationDestinations} from '@/lib/burrow-attention';
import {notificationScope} from '@/lib/notification-content-version';
import {plushieTouchLaunchReady,subscribeTouch} from '@/lib/plushie-touch-store';
import {useHomeEntry} from '@/lib/use-home-entry';
import {markHomeEntryAsset,revokeHomeEntryNotifications} from '@/lib/home-entry-readiness';
import {sessionUserId} from '@/lib/session-lifecycle';
/** Observe existing controllers; no duplicate reads, screen mounts, polling or
 * second timeout. The parent HomeEntryGate owns the same five-second budget. */
export function BurrowNotificationLaunchGate(){
 const {pending,attempt,target}=useHomeEntry();
 useEffect(()=>{
  if(!pending||target==='current')return;
  const check=()=>{
   const snap=getBurrowSnapshot(),d=snap.data;
   const wait=()=>revokeHomeEntryNotifications(attempt);
   if(!d||d.profile.id!==sessionUserId()||d.pairAccessVerified!==true){wait();return;}
   const now=Date.parse(d.serverNow)+Math.max(0,burrowClock()-snap.receivedAt);
   if(pendingNotificationDestinations(d,now).some(kind=>!notificationContentReady(d,kind))
      ||d.unread.affection>0&&!d.affectionInbox.length||d.partner&&!plushieTouchLaunchReady(notificationScope(d))){wait();return;}
   markHomeEntryAsset('burrow-notifications',attempt);
  };
  const releases=[subscribeBurrowSnapshot(check),notificationReadiness.subscribe(check),subscribeTouch(check)];
  check();return()=>releases.forEach(fn=>fn());
 },[pending,attempt,target]);return null;
}
