import {useEffect} from 'react';
import {getBurrowSnapshot,subscribeBurrowSnapshot,burrowClock} from '@/lib/burrow-store';
import {notificationReadiness} from '@/lib/notification-readiness';
import {notificationContentReady,pendingNotificationDestinations} from '@/lib/burrow-attention';
import {notificationScope} from '@/lib/notification-content-version';
import {plushieTouchLaunchReady,subscribeTouch} from '@/lib/plushie-touch-store';
import {useHomeEntry} from '@/lib/use-home-entry';
import {markHomeEntryAsset,revokeHomeEntryNotifications,setPersonalHomeReady} from '@/lib/home-entry-readiness';
import {sessionUserId} from '@/lib/session-lifecycle';
/** Observe existing controllers; no duplicate reads, screen mounts, polling or
 * second timeout. The parent HomeEntryGate owns the same five-second budget. */
export function BurrowNotificationLaunchGate(){
 const {pending,attempt,target}=useHomeEntry();
 useEffect(()=>{
  if(!pending||target==='current')return;
  const check=()=>{
   const snap=getBurrowSnapshot(),d=snap.data;
   // A restored owner snapshot never authorizes a partner read. Preserve
   // priority for known pending work, even before private data is available.
   const now=d?Date.parse(d.serverNow)+Math.max(0,burrowClock()-snap.receivedAt):0;
   if(!d||d.profile.id!==sessionUserId()){
     setPersonalHomeReady(false,attempt);revokeHomeEntryNotifications(attempt);return;
   }
   const destinations=pendingNotificationDestinations(d,now);
   const personal=d.catalogComplete===true
     && d.catalog.length>0 && !d.unread.affection && !d.unread.gifts && !destinations.length
     && !d.attention?.letters.length && !d.attention?.games.length
     && !d.attention?.journal.length && !d.attention?.moments.length;
   setPersonalHomeReady(personal,attempt);
   const wait=()=>revokeHomeEntryNotifications(attempt);
   if(d.pairAccessVerified!==true){wait();return;}
   if(destinations.some(kind=>!notificationContentReady(d,kind))
      ||d.unread.affection>0&&!d.affectionInbox.length||d.partner&&!plushieTouchLaunchReady(notificationScope(d))){wait();return;}
   markHomeEntryAsset('burrow-notifications',attempt);
  };
  const releases=[subscribeBurrowSnapshot(check),notificationReadiness.subscribe(check),subscribeTouch(check)];
  check();return()=>releases.forEach(fn=>fn());
 },[pending,attempt,target]);return null;
}
