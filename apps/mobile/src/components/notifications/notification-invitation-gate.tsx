import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
import { NotificationSetup } from './notification-preferences-screen';
import { closeNotificationInvitation, getNotificationInvitation, subscribeNotificationInvitation } from '@/lib/notification-invitation';
import { getNotificationPreferences, markNotificationPromptSeen, syncNotificationPreferences } from '@/lib/notification-preferences';
import { ownsModalSlot, releaseModalSlot, requestModalSlot, useActiveModalSlot } from '@/lib/modal-coordinator';
import { getBurrowSnapshot,subscribeBurrowSnapshot } from '@/lib/burrow-store';
import { sessionEpoch, sessionUserId } from '@/lib/session-lifecycle';
import {checkNotificationPermission} from '@/lib/notification-settings';
export function NotificationInvitationGate() {
  const invitation = useSyncExternalStore(subscribeNotificationInvitation, getNotificationInvitation, getNotificationInvitation);
  const slot = useActiveModalSlot(), owner = 'notification-pairing-invitation';
  const partner=useSyncExternalStore(subscribeBurrowSnapshot,()=>{
    const snapshot=getBurrowSnapshot();
    if(!snapshot.data||!sessionUserId()||snapshot.data.profile.id!==sessionUserId())return undefined;
    return snapshot.pairInvalidated?'invalidated':snapshot.data.partner?.id??'';
  });
  useEffect(()=>{if(invitation&&partner!==undefined&&partner!==invitation.partner)closeNotificationInvitation();},[invitation,partner]);
  const [ready, setReady] = useState(false), [active, setActive] = useState(AppState.currentState === 'active'), shown = useRef(false);
  useEffect(() => { const sub = AppState.addEventListener('change', value => setActive(value === 'active')); return () => sub.remove(); }, []);
  useEffect(() => {
    let live = true;
    if(!invitation){shown.current=false;setReady(false);return;}
    if(shown.current)return;
    setReady(false);
    void Promise.all([syncNotificationPreferences(),checkNotificationPermission()]).then(([ok,permission]) => {
      if (!live || getNotificationInvitation()!==invitation || invitation.owner !== sessionUserId() || invitation.epoch !== sessionEpoch()) return;
      if (getNotificationPreferences()?.promptSeen) closeNotificationInvitation();
      else if(permission==='granted') {
        // OS permission is device-specific. Never ask again or navigate to
        // preferences merely because the pairing-success page was closed.
        try{markNotificationPromptSeen();}catch{/* No permission prompt on a disk failure. */}
        closeNotificationInvitation();
      }else if(ok)setReady(true);
    }).catch(()=>{/* An unknown permission is not permission to display an invitation. */});
    return () => { live = false; };
  }, [invitation, active]);
  // Keep the setup mounted while visiting OS Settings. Hiding/unmounting on
  // background would lose its return-to-preferences continuation.
  const wantsSlot=!!invitation&&ready&&(active||shown.current);
  useEffect(() => {
    if (!wantsSlot) return;
    requestModalSlot('guide', owner); return () => releaseModalSlot('guide', owner);
  }, [wantsSlot]);
  const valid = invitation?.owner === sessionUserId() && invitation?.epoch === sessionEpoch();
  const visible = !!invitation && valid && wantsSlot && slot === 'guide' && ownsModalSlot(owner)
    && (partner===undefined || partner === invitation.partner);
  return <ScreenOverlay visible={visible} onRequestClose={closeNotificationInvitation} onShow={() => {
    if (shown.current) return;
    try { markNotificationPromptSeen(); shown.current = true; } catch { closeNotificationInvitation(); }
  }}><NotificationSetup invitation onClose={closeNotificationInvitation} onPreferences={() => {
    closeNotificationInvitation();
    router.push('/(main)/(modals)/notification-settings');
  }}/></ScreenOverlay>;
}
