import {apiClient} from './api';
import {withDeadline} from './async-lifecycle';
import {sessionUserId,sessionEpoch} from './session-lifecycle';
import {storage} from './storage';
import {kRelationshipAnniversary} from '../shared/storage/keys';
import {fetchPairing} from './friends-api';

interface Anniversary {partnerId:string;pairVersion:string;date:string}
const running=new Map<string,Promise<void>>();
export function pendingAnniversary(owner:string):Anniversary|null {
  try{return JSON.parse(storage.getString(kRelationshipAnniversary.keyFor(owner))??'null');}catch{return null;}
}
export function saveAnniversary(owner:string,intent:Anniversary){
  if(sessionUserId()!==owner)throw Error('session_changed');
  storage.set(kRelationshipAnniversary.keyFor(owner),JSON.stringify(intent));
  void syncAnniversary(owner).catch(()=>{});
}
export function syncAnniversary(owner:string){
  if(running.has(owner))return running.get(owner)!;
  const epoch=sessionEpoch();
  const work=(async()=>{
    while(owner===sessionUserId()&&epoch===sessionEpoch()){
      const intent=pendingAnniversary(owner);
      if(!intent)return;
      try{
        const result=await withDeadline(apiClient.post<{relationshipSince:string}>('/api/vnext/onboarding',{action:'anniversary',...intent}));
        if(result.relationshipSince!==intent.date)throw Error('anniversary_receipt_missing');
      }catch(error){
        if((error as {body?:{error:string}}).body?.error!=='pair_changed')throw error;
      }
      if(epoch!==sessionEpoch())return;
      if(JSON.stringify(pendingAnniversary(owner))===JSON.stringify(intent))storage.remove(kRelationshipAnniversary.keyFor(owner));
      void fetchPairing({force:true}).catch(()=>{});
    }
  })().finally(()=>running.delete(owner));
  running.set(owner,work);return work;
}
