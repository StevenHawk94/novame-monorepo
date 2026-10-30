import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { getNotificationPreferences } from './notification-preferences';
type Invitation = { owner: string; epoch: number; partner: string };
let invitation: Invitation | null = null;
const listeners = new Set<() => void>();
export const getNotificationInvitation = () => invitation;
export const subscribeNotificationInvitation = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = () => listeners.forEach(fn => fn());
/** An actual success-page dismissal, never a restored pair or cold launch. */
export function inviteNotificationsAfterPairing(owner: string | null | undefined, partner: string | undefined) {
  if (!owner || !partner || owner !== sessionUserId() || getNotificationPreferences()?.promptSeen || invitation) return;
  invitation = { owner, epoch: sessionEpoch(), partner }; emit();
}
export function closeNotificationInvitation() { invitation = null; emit(); }
subscribeSessionIdentity(closeNotificationInvitation);
