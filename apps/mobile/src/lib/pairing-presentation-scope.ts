import {burrowPairGeneration,getBurrowSnapshot} from './burrow-store';
import {sessionEpoch,sessionUserId} from './session-lifecycle';

/** Transient proof for a confirmed pairing success screen, not room access,
 * notification consent or membership. Never restored from disk/code lookup. */
export type PairingPresentationScope=Readonly<{owner:string;partner?:string;pairVersion?:string;epoch:number;pairGeneration:number;roomReceivedAt:number}>;
export function capturePairingPresentationScope(owner:string,partner?:string,pairVersion?:string):PairingPresentationScope|null{
  if(owner!==sessionUserId())return null;
  return Object.freeze({owner,partner,pairVersion,epoch:sessionEpoch(),pairGeneration:burrowPairGeneration(),roomReceivedAt:getBurrowSnapshot().receivedAt??0});
}
