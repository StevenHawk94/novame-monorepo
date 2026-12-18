const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
class ApiError extends Error{constructor(body){super('HTTP 409');this.status=409;this.body=body;}}
const subscription={id:'sub-1',productId:'novame.plus.yearly',purchaseToken:'header.subscription.signature',purchaseState:'purchased',appAccountToken:'user-a'};
const coin={id:'coin-1',productId:'burrow.coin.200',purchaseToken:'coin',purchaseState:'purchased'};
function harness({recoveryStatus,conflict=false,slow=false,coinsBusy=false,coinsBusyAfterSession=false,storeOffline=false,emptyPurchases=false,platform='ios',coinOnlyInLedger=false,storeReadFails=false,coinReceipt=coin,verifyCoin=true, nativeRequest}={}){
 const time=clock(),gate=deferred(),calls=[],errors=[],complete=[];let update,error,epoch=1,coinBusy=coinsBusy;
 const api=load('apps/mobile/src/lib/iap.ts',{
  'react-native':{Platform:{OS:platform}},'./paywall-presentation':{},
  './carrot-iap':{isCarrotProduct:id=>id?.startsWith('burrow.coin.'),handleCarrotPurchase:async p=>{calls.push('coin:'+p.id);return verifyCoin;},handleCarrotError:()=>false,coinPurchaseBusy:()=>coinBusy,setSubscriptionPurchaseGuard(){}},
  './coin-store-prices':{prewarmCoinPrices:()=>calls.push('prices')},'expo-crypto':{CryptoDigestAlgorithm:{SHA256:'sha256'},CryptoEncoding:{HEX:'hex'},digestStringAsync:async()=> 'account-hash'},
  './session-lifecycle':{sessionEpoch:()=>epoch,sessionUserId:()=>coinsBusyAfterSession?null:'user-a'},
  './async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},time.globals),
  'expo-iap':{initConnection:async()=>{calls.push('connect');if(storeOffline)throw Error('store offline');},purchaseUpdatedListener:fn=>{update=fn;return{remove(){}};},purchaseErrorListener:fn=>{error=fn;return{remove(){}};},
   restorePurchases:async()=>calls.push('restore'),getPendingTransactionsIOS:async()=>[],getAvailablePurchases:async options=>{
    if(options?.onlyIncludeActiveItemsIOS===false)calls.push('coin-ledger');
    if(storeReadFails)throw Error('store read failed');
    return emptyPurchases?[]:[subscription,...(!coinOnlyInLedger||options?.onlyIncludeActiveItemsIOS===false?[coinReceipt]:[])];
   },finishTransaction:async()=>calls.push('finish'),createPurchaseError:x=>x,ErrorCode:{UserCancelled:'cancelled',PurchaseVerificationFailed:'verify',Pending:'pending',DeferredPayment:'deferred',AlreadyOwned:'already-owned'},endConnection:async()=>{},
   isEligibleForIntroOfferIOS:async()=>false,fetchProducts:async()=>[],requestPurchase:async()=>{calls.push('request-subscription');return nativeRequest?nativeRequest():{...subscription,id:'new-active'};}},
  './api':{apiClient:{post:async(path,body)=>{
    if(path==='/api/subscriptions/recovery'&&recoveryStatus){calls.push('recovery:'+body.action);return recoveryStatus(body);}
    calls.push('verify');if(slow)return gate.promise;if(conflict)throw new ApiError({code:'PURCHASE_ACCOUNT_CONFLICT',storeEnvironment:'sandbox'});return{success:true,tier:'plus'};}}},
  '@novame/api-client':{ApiError},'./quota-flag':{clearQuotaExhausted(){}},'./me-stats':{refreshMeStats:async()=>{}},'./auth':{ensureSession:async()=>{if(coinsBusyAfterSession)coinBusy=true;return true;}},
  './supabase':{supabase:{auth:{getSession:async()=>({data:{session:{user:{id:'user-a'}}}})}}},
  './subscription':{clearCachedSubscription(){},fetchSubscriptionTier:async()=>calls.push('tier-refresh'),setCachedSubscription:()=>calls.push('tier-confirmed')},
  './ad-measurement':{logStartTrial(){},logSubscribe(){}},
 },time.globals);
 api.onPurchaseError(e=>errors.push(e));api.onPurchaseComplete(e=>complete.push(e));
 return{api,calls,errors,complete,gate,switchAccount:()=>epoch++,update:p=>update(p),error:e=>error(e)};
}
for(const platform of ['ios','android'])test(`${platform} restore distinguishes unavailable store from an authoritative empty purchase list`,async()=>{
 const offline=harness({storeOffline:true,platform});const result=await offline.api.restoreSubscriptions();
 assert.equal(result.restored,false);assert.match(result.error,/store is temporarily unavailable/);
 assert.equal(offline.calls.includes('restore'),false);assert.equal(offline.calls.includes('verify'),false);
 assert.equal(offline.calls.includes('tier-confirmed'),false);
 const empty=harness({emptyPurchases:true,platform});const verified=await empty.api.restoreSubscriptions();
 assert.equal(verified.restored,false);assert.equal(verified.error,undefined);assert.ok(empty.calls.includes('restore'));
});
test('store readiness resolves before stalled subscription recovery; coin lane proceeds independently',async()=>{
 const h=harness({slow:true});await h.api.initIAP();await flush();
 assert.ok(h.calls.includes('verify'));assert.ok(h.calls.includes('coin:coin-1'));
 assert.equal(h.calls.includes('tier-confirmed'),false);
 assert.equal(await h.api.checkPendingCoinPurchases(),'recovered','coin recovery does not await the subscription verification gate');
 await h.api.initIAP();assert.equal(h.calls.filter(x=>x==='connect').length,1);
 h.gate.resolve({success:true,tier:'plus'});await flush();
 assert.ok(h.calls.includes('tier-confirmed'));assert.equal(h.errors.length,0);assert.equal(h.complete.length,0);
});
test('late subscription verification from the previous identity cannot publish Plus to the next account',async()=>{
 const h=harness({slow:true});await h.api.initIAP();await flush();h.switchAccount();
 h.gate.resolve({success:true,tier:'plus'});await flush();
 assert.equal(h.calls.includes('tier-confirmed'),false);assert.equal(h.calls.includes('tier-refresh'),false);
 assert.equal(h.errors.length,0);assert.equal(h.complete.length,0);
});
test('silent subscription ownership conflict neither interrupts a purchase surface nor counts as restored',async()=>{
 const h=harness({conflict:true});await h.api.initIAP();await flush();
 assert.ok(h.calls.includes('finish'));assert.ok(h.calls.includes('coin:coin-1'));
 assert.equal(h.calls.includes('tier-refresh'),false);assert.equal(h.calls.includes('tier-confirmed'),false);
 assert.equal(h.errors.length,0);assert.equal(h.complete.length,0);
 let late=0;h.api.onPurchaseError(()=>late++);assert.equal(late,0);
 assert.equal(await h.api.reconcileAvailablePurchases(),false);
});
test('an active subscription conflict reports once, releases its lock, and leaves coin recovery available',async()=>{
 const h=harness({conflict:true});await h.api.initIAP();await flush();
 await h.api.purchaseSubscription('novame.plus.yearly');await flush();
 assert.equal(h.api.isSubscriptionPurchaseBusy(),false);assert.equal(h.errors.length,1);
 assert.match(h.errors[0].message,/Sandbox purchase is linked to another/);
 assert.equal(h.complete.length,0);assert.equal(await h.api.checkPendingCoinPurchases(),'recovered');
});
test('iOS Monthly/Yearly old callbacks and same-SKU replays cannot settle a new checkout',async()=>{
 for(const cycle of ['monthly','yearly']){
  const productId='novame.plus.'+cycle;
  const native=deferred(),h=harness({emptyPurchases:true,nativeRequest:()=>native.promise});
  await h.api.initIAP();await flush();
  const buy=h.api.purchaseSubscription(productId);await flush();
  h.update({...subscription,id:'other-sku',productId:cycle==='monthly'?'novame.plus.yearly':'novame.plus.monthly'});
  h.update({...subscription,id:'other-account',productId,appAccountToken:'user-b'});
  h.update({...subscription,id:'old-same-account',productId});
  h.error({code:'verify',productId});
  await flush();
  assert.equal(h.api.isSubscriptionPurchaseBusy(),true);
  assert.equal(h.errors.length,0);assert.equal(h.complete.length,0);
  const paid={...subscription,id:'new-'+cycle,productId};
  h.update(paid);native.resolve(paid);
  assert.equal((await buy).kind,'completed');await flush();
  assert.equal(h.api.isSubscriptionPurchaseBusy(),false);
  assert.equal(h.errors.length,0);assert.equal(h.complete.length,1);
  assert.equal(h.complete[0].cycle,cycle);
  assert.equal(h.calls.filter(x=>x==='verify').length,4,'the direct receipt and listener share one verification');
 }
});
test('iOS cancellation is quiet and the same plan can be bought on the next tap',async()=>{
 let requests=0;
 const h=harness({emptyPurchases:true,nativeRequest:async()=>{
  if(++requests===1)throw Object.assign(Error('cancelled'),{code:'cancelled'});
  return {...subscription,id:'paid-after-cancel'};
 }});
 await h.api.initIAP();
 assert.equal((await h.api.purchaseSubscription(subscription.productId)).kind,'cancelled');
 assert.equal(h.api.isSubscriptionPurchaseBusy(),false);
 assert.equal(h.errors.length,0);
 await h.api.purchaseSubscription(subscription.productId);await flush();
 assert.equal(h.complete.length,1);assert.equal(requests,2);
});
test('iOS native result from another account releases checkout without granting Plus',async()=>{
 const h=harness({emptyPurchases:true,nativeRequest:async()=>({...subscription,appAccountToken:'user-b'})});
 await h.api.initIAP();
 await assert.rejects(h.api.purchaseSubscription(subscription.productId),/could not be matched/);
 assert.equal(h.api.isSubscriptionPurchaseBusy(),false);
 assert.equal(h.complete.length,0);
 assert.equal(h.calls.includes('verify'),false);
});
test('both subscription checkout guards retain mutual exclusion with coin-purchase wording',async()=>{
 for(const options of [{coinsBusy:true},{coinsBusyAfterSession:true}]){
  const h=harness(options);
  await assert.rejects(h.api.purchaseSubscription('novame.plus.yearly'),{message:'Please finish your coin purchase first.'});
  assert.equal(h.calls.includes('request-subscription'),false);assert.equal(h.api.isSubscriptionPurchaseBusy(),false);
 }
});

test('manual iOS recovery reads the ledger for consumables while leaving subscription reconciliation separate', async () => {
 const h=harness({coinOnlyInLedger:true});
 await h.api.initIAP();await flush();
 assert.equal(h.calls.includes('coin:coin-1'),false);
 assert.equal(await h.api.checkPendingCoinPurchases(),'recovered');
 assert.equal(h.calls.filter(x=>x==='coin:coin-1').length,1);
 assert.equal(h.calls.filter(x=>x==='verify').length,1);
});
test('coin recovery distinguishes empty, unresolved and unavailable, and skips another iOS account', async () => {
 for (const [options,result] of [
  [{emptyPurchases:true},'empty'],
  [{storeReadFails:true},'unavailable'],
  [{storeOffline:true},'unavailable'],
  [{verifyCoin:false},'unresolved'],
  [{coinReceipt:{...coin,platform:'ios',appAccountToken:'user-b'}},'empty'],
 ]) {
  const h=harness({...options,coinOnlyInLedger:true});
  assert.equal(await h.api.checkPendingCoinPurchases(),result);
  if(result==='empty')assert.equal(h.calls.includes('coin:coin-1'),false);
 }
 const android=harness({platform:'android'});
 assert.equal(await android.api.checkPendingCoinPurchases(),'recovered');
 assert.equal(android.calls.includes('coin-ledger'),false);
});

const statusFree={own:false,plus:false,domainConflict:false};
for(const platform of ['ios','android']){
 test(platform+': a verified current purchase is restored before checkout without a new payment or celebration',async()=>{
  const h=harness({platform,recoveryStatus:()=>statusFree});
  const result=await h.api.checkoutSubscription(subscription.productId,()=>true);
  assert.equal(result.kind,'recovery');assert.equal(result.result.restored,true);
  assert.equal(h.complete.length,0);
  assert.equal(h.calls.includes('request-subscription'),false);
  assert.equal(h.calls.includes('restore'),false);
 });
 test(platform+': shared, cross-domain, unresolved and unavailable checks never open billing',async()=>{
  for(const patch of [{plus:true},{domainConflict:true},{review:{id:'case',state:'review'}},null]){
   const h=harness({platform,emptyPurchases:true,recoveryStatus:()=>patch?{...statusFree,...patch}:null});
   const result=await h.api.checkoutSubscription(subscription.productId,()=>true);
   assert.equal(result.kind,'recovery');assert.equal(result.result.restored,false);
   assert.equal(h.calls.includes('request-subscription'),false);
  }
 });
 test(platform+': manual restore and preflight share one operation, ownership evidence stays scoped',async()=>{
  const h=harness({platform,conflict:true,recoveryStatus:()=>statusFree});
  const one=h.api.recoverSubscription(),two=h.api.recoverSubscription(false);
  assert.equal(one,two);
  const result=await one;
  assert.equal(h.calls.filter(x=>x==='restore').length,1);
  assert.ok(result.ownershipConflict.requestReview);
  assert.equal(h.calls.includes('recovery:review'),false);
  if(platform==='android')assert.equal(h.calls.includes('finish'),false);
  h.switchAccount();
  await assert.rejects(result.ownershipConflict.requestReview(),/Session changed/);
  assert.equal(h.calls.includes('recovery:review'),false);
 });
}
test('preflight cancelled by departure or account change never calls StoreKit',async()=>{
 for(const leave of [true,false]){
  const gate=deferred(),h=harness({emptyPurchases:true,recoveryStatus:()=>gate.promise});
  const task=h.api.checkoutSubscription(subscription.productId,()=>!leave);
  await flush();if(!leave)h.switchAccount();gate.resolve(statusFree);
  assert.equal((await task).kind,'cancelled');assert.ok(!h.calls.includes('request-subscription'));
 }
});
test('StoreKit already-owned after an empty preflight is pending, never a new purchase',async()=>{
 const h=harness({emptyPurchases:true,recoveryStatus:()=>statusFree,nativeRequest:async()=>{throw {code:'already-owned'};}});
 await h.api.checkoutSubscription(subscription.productId,()=>true);
 assert.equal(h.calls.filter(x=>x==='request-subscription').length,1);
 assert.equal(h.errors[0].recovery.pending,true);assert.equal(h.complete.length,0);
 assert.equal(h.api.isSubscriptionPurchaseBusy(),false);
});
