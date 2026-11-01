import type {ComponentProps} from 'react';
import {PairingConnectedPage} from './partner-pairing-ui';
import {usePairingNotificationCompletion} from '@/components/notifications/use-pairing-notification-completion';
import type {PairingPresentationScope} from '@/lib/pairing-presentation-scope';

export function PairingCompletionPage({enabled=true,pairVersion,confirmedPresentation,origin='main',onInvalidated,openPreferences,...props}:Omit<ComponentProps<typeof PairingConnectedPage>,'onContinue'>&{onContinue:()=>boolean|void|Promise<boolean|void>;onInvalidated?:()=>void;origin?:'onboarding'|'main';enabled?:boolean;pairVersion?:string;confirmedPresentation?:PairingPresentationScope|null;openPreferences?:(returnId:string)=>void}){
  const flow=usePairingNotificationCompletion({owner:confirmedPresentation?.owner??props.self?.userId,partner:props.partner.userId,pairVersion,confirmedPresentation,enabled,origin,onInvalidated,openPreferences,onComplete:props.onContinue});
  return <><PairingConnectedPage {...props} error={props.error||flow.error} busy={props.busy||flow.checking} onContinue={()=>void flow.requestClose()}/>{flow.invitation}</>;
}
