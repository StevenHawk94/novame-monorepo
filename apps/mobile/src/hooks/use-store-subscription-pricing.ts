import {useEffect,useSyncExternalStore} from 'react';
import {storeSubscriptionPricing} from '@/lib/store-subscription-pricing';

export function useStoreSubscriptionPricing(enabled=true){
  const snapshot=useSyncExternalStore(storeSubscriptionPricing.subscribe,storeSubscriptionPricing.read,storeSubscriptionPricing.read);
  useEffect(()=>{if(enabled)void storeSubscriptionPricing.load();},[enabled]);
  useEffect(()=>{if(enabled&&snapshot.status==='idle')void storeSubscriptionPricing.load();},[enabled,snapshot.status]);
  return {...snapshot,load:storeSubscriptionPricing.load,retry:()=>storeSubscriptionPricing.load(true),
    isCurrent:()=>!!snapshot.pricing&&storeSubscriptionPricing.read().pricing===snapshot.pricing};
}
