import {fetchStoreSubscriptionPricing,onPurchaseComplete,initIAP} from './iap';
import {subscribeSessionIdentity} from './session-lifecycle';
import {createStorePricingState} from './store-pricing-state';
import {storeFront} from './storefront-state';
import {coinStorePrices,prewarmCoinPrices} from './coin-store-prices';

// Shared display data only; no persisted store eligibility or entitlement.
export const storeSubscriptionPricing=createStorePricingState(fetchStoreSubscriptionPricing,Date.now,5*60_000,
 {...storeFront,load:async(force=false)=>{await initIAP();return storeFront.load(force);}});
export const prepareStoreSubscriptionPricing=()=>storeSubscriptionPricing.load();
export function refreshStoreSubscriptionPricing(){
 storeFront.reset();coinStorePrices.reset();storeSubscriptionPricing.reset();
 void initIAP().then(()=>prewarmCoinPrices()).catch(()=>{});
 return storeSubscriptionPricing.load();
}
subscribeSessionIdentity(()=>{void refreshStoreSubscriptionPricing();});
onPurchaseComplete(()=>{void refreshStoreSubscriptionPricing();});
