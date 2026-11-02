import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { useSegments } from 'expo-router';
import {useIsFocused} from '@react-navigation/native';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
import { PairingConnectedPage, type PairingPerson } from '@/components/onboarding/partner-pairing-ui';
import { getBurrowSnapshot, useBurrowSnapshot } from '@/lib/burrow-store';
import { sessionEpoch, sessionUserId } from '@/lib/session-lifecycle';
import {useOverlayPresent} from '@/lib/overlay-presence';
import {usePairingNotificationCompletion} from '@/components/notifications/use-pairing-notification-completion';
import {partnerConnectionPresented} from '@/lib/partner-connection-presented';
import {capturePairingPresentationScope,type PairingPresentationScope} from '@/lib/pairing-presentation-scope';

type Connection = { owner: string; epoch: number; scope: string; pairVersion:string; presentation:PairingPresentationScope|null; self: PairingPerson; partner: PairingPerson };
/** Presentation only: never navigate, replace a route, or discard its inputs. */
export function PartnerConnectionGate() {
  const { data, pairInvalidated } = useBurrowSnapshot(), segments = useSegments();
  const focused=useIsFocused();
  const overlay=useOverlayPresent();
  const [prompt, setPrompt] = useState<Connection | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const previous = useRef<{ owner: string; epoch: number; scope: string } | null>(null);
  const preparing = useRef('');
  const owner = sessionUserId(), epoch = sessionEpoch();
  const scope = data?.partner && data.pairVersion ? `${data.partner.id}:${data.pairVersion}` : '';
  const inline = segments.some(segment => segment === 'pair-partner' || segment === 'partner-connected');
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    let live = true;
    if (!owner || (previous.current && (previous.current.owner !== owner || previous.current.epoch !== epoch))) {
      previous.current = null; preparing.current = ''; setPrompt(null);
    }
    // The explicit route can already present the authenticated minimal pairing
    // receipt before full bootstrap verifies shared access. Remember that scope
    // now: verification arriving after Continue on Home is not a second event.
    // This suppresses presentation only; it never grants shared-room access.
    if (owner && data?.profile.id === owner && !pairInvalidated && scope && inline) {
      previous.current = { owner, epoch, scope }; preparing.current = ''; setPrompt(null); return;
    }
    // Ignore invalidation gaps. Only authenticated, complete bootstrap data
    // can announce a connection (a broadcast payload is never authorization).
    if (!data || data.profile.id !== owner || pairInvalidated || !data.pairAccessVerified) return;
    const last = previous.current;
    previous.current = { owner, epoch, scope };
    if (!scope) { preparing.current = ''; setPrompt(null); return; }
    // Cold restoration is not a new pairing. The explicit invite route owns
    // its own identical success page, so it must not also get a global prompt.
    if (!last || inline) { partnerConnectionPresented.mark(owner,data.partner!.id,data.pairVersion);preparing.current = ''; return; }
    if(partnerConnectionPresented.has(owner,data.partner!.id,data.pairVersion!)){preparing.current='';return;}
    if (last.scope !== scope) preparing.current = scope;
    if (preparing.current !== scope) return;
    // Preserve the pending connection while the launch announcement/another
    // surface owns presentation. Once prepared, its own overlay may stay open.
    if(overlay||!focused)return;
    const partner = data.partner!;
    const connection: Connection = { owner, epoch, scope,pairVersion:data.pairVersion!,presentation:capturePairingPresentationScope(owner,partner.id,data.pairVersion),
      self: { userId: owner, name: data.profile.display_name || 'You', avatarUrl: data.profile.avatar_url || undefined, isDefaultAvatar: data.profile.is_default_avatar === true },
      partner: { userId: partner.id, name: partner.display_name || 'Partner', avatarUrl: partner.avatar_url || undefined, isDefaultAvatar: partner.is_default_avatar === true },
    };
    const prepare = () => {
      const current = getBurrowSnapshot();
      if (!live || epoch !== sessionEpoch() || owner !== sessionUserId() || current.pairInvalidated
        || !current.data?.pairAccessVerified || `${current.data.partner?.id}:${current.data.pairVersion}` !== scope) return;
      preparing.current = '';
      if(!partnerConnectionPresented.claim(owner,partner.id,data.pairVersion!))return;
      Keyboard.dismiss(); setPrompt(connection);
    };
    void prepare();
    return () => { live = false; };
  }, [owner, epoch, scope, pairInvalidated, data?.pairAccessVerified, inline, overlay,focused]);
  // Keep only this already-confirmed static success page during revalidation.
  // Private room data stays cleared; authenticated unpair revokes via the flow.
  const visible = !!prompt && active && focused && prompt.owner === owner && prompt.epoch === epoch;
  // Presentation can adopt late photos without claiming another connection or
  // re-running notification/navigation. UserAvatar owns local/cache fallback.
  const currentPeople=prompt&&data?.profile.id===prompt.owner&&!pairInvalidated&&data.pairAccessVerified
    &&`${data.partner?.id}:${data.pairVersion}`===prompt.scope?{
      self:{userId:prompt.owner,name:data.profile.display_name||'You',avatarUrl:data.profile.avatar_url||undefined,isDefaultAvatar:data.profile.is_default_avatar??undefined},
      partner:{userId:data.partner!.id,name:data.partner!.display_name||'Partner',avatarUrl:data.partner!.avatar_url||undefined,isDefaultAvatar:data.partner!.is_default_avatar??undefined},
    }:prompt;
  const flow=usePairingNotificationCompletion({owner:prompt?.owner,partner:prompt?.partner.userId,pairVersion:prompt?.pairVersion,
    confirmedPresentation:prompt?.presentation,origin:'main',enabled:!!prompt,onInvalidated:()=>setPrompt(null),onComplete:()=>setPrompt(null)});
  return <><ScreenOverlay visible={visible&&!flow.preferences} onRequestClose={()=>void flow.requestClose()}>
    {prompt && currentPeople && <PairingConnectedPage self={currentPeople.self} partner={currentPeople.partner} onContinue={()=>void flow.requestClose()} busy={flow.checking}/>}
  </ScreenOverlay>{flow.invitation}</>;
}
