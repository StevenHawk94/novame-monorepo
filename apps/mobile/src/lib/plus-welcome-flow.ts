import {sessionEpoch,sessionUserId,subscribeSessionIdentity} from './session-lifecycle';
import {applyVerifiedPlus} from './burrow-store';

type Welcome={owner:string;epoch:number};
type Handoff=Welcome & {afterBonus:()=>void};
let current:Handoff|null=null;
const listeners=new Set<()=>void>();
export const subscribePlusHandoff=(listener:()=>void)=>{
  listeners.add(listener);
  return ()=>{listeners.delete(listener);};
};
export const plusHandoff=()=>current;
function publish(next:Handoff|null){
  current=next;
  for(const listener of listeners)listener();
}
subscribeSessionIdentity(()=>{if(current)publish(null);});
export function verifiedWelcome(){
  const owner=sessionUserId(),epoch=sessionEpoch();
  if(!owner)return null;
  // A local rendering/cache failure cannot undo a completed store purchase.
  try{applyVerifiedPlus(owner,epoch);}catch{console.warn('[plus] room refresh deferred');}
  return {owner,epoch};
}
export function welcomeCurrent(w:Welcome){
  return w.owner===sessionUserId()&&w.epoch===sessionEpoch();
}
export function handoffPlusBonus(w:Welcome,afterBonus:()=>void){
  if(welcomeCurrent(w))publish({...w,afterBonus});
}
export function finishPlusHandoff(h:Handoff){
  if(h!==current)return;
  publish(null);
  if(welcomeCurrent(h))h.afterBonus();
}
