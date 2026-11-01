import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';

// A single, transient child-route continuation. Never persisted or replayed on
// cold launch; account changes and the source host's unmount revoke it.
let next=0;
let pending:{id:string;owner:string;epoch:number;complete:()=>void}|null=null;
let returnPromotion:{route:string;owner:string;epoch:number;awaitReturn:boolean}|null=null;
/** A pairing return is not a promotional checkpoint. Offers remain queued
 * until the user leaves this exact source. This never captures touches. */
export function deferPairingReturnPromotion(route:string){
  const owner=sessionUserId();if(owner&&route)returnPromotion={route,owner,epoch:sessionEpoch(),awaitReturn:/\/(pair-partner|partner-connected)$/.test(route)};
}
export function pairingReturnPromotionBlocked(route:string){
  return !!returnPromotion&&returnPromotion.owner===sessionUserId()&&returnPromotion.epoch===sessionEpoch()&&(returnPromotion.awaitReturn||returnPromotion.route===route);
}
export function releasePairingReturnPromotion(route:string){
  if(!returnPromotion||returnPromotion.route===route)return;
  if(returnPromotion.awaitReturn){returnPromotion.route=route;returnPromotion.awaitReturn=false;}
  else returnPromotion=null;
}
export function registerPairingNotificationReturn(owner:string,complete:()=>void){
  const id=String(++next);pending={id,owner,epoch:sessionEpoch(),complete};return id;
}
export function pairingNotificationReturnValid(id:string){return pending?.id===id&&pending.owner===sessionUserId()&&pending.epoch===sessionEpoch();}
export function cancelPairingNotificationReturn(id:string){if(pending?.id===id)pending=null;}
export function completePairingNotificationReturn(id:string){
  const value=pending;if(!value||!pairingNotificationReturnValid(id))return;
  pending=null;value.complete();
}
subscribeSessionIdentity(()=>{pending=null;returnPromotion=null;});
