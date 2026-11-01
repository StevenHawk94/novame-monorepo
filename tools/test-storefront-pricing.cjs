const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,deferred,clock}=require('./lifecycle-test-utils.cjs');
function harness(){
 const time=clock();let country='USA',calls=0;
 const {createStorefrontState}=load('apps/mobile/src/lib/storefront-state.ts',{'expo-iap':{},'./async-lifecycle':{}},time.globals);
 const scope=createStorefrontState(async()=>{calls++;return country;});
 const {createStorePricingState}=load('apps/mobile/src/lib/store-pricing-state.ts',{},time.globals);
 return{scope,time,createStorePricingState,country:c=>{country=c;},calls:()=>calls};
}
test('coins and subscription share one verified storefront; mounted observers invalidate together without changing entitlements',async()=>{
 const h=harness();let queries=0,observed=0;
 const make=()=>h.createStorePricingState(async s=>{queries++;return s.id==='USA'?'$2.99':'€2,99';},Date.now,300000,h.scope);
 const coins=make(),plans=make();coins.subscribe(()=>observed++);plans.subscribe(()=>observed++);
 await Promise.all([coins.load(),plans.load()]);assert.equal(h.calls(),1);assert.equal(queries,2);
 assert.equal(coins.read().pricing,'$2.99');assert.equal(plans.read().pricing,'$2.99');
 h.country('DEU');h.scope.reset();assert.equal(coins.read().pricing,null);assert.equal(plans.read().pricing,null);
 assert.equal(coins.read(),coins.read(),'external-store snapshot identity is stable');
 await Promise.all([coins.load(),plans.load()]);assert.equal(h.calls(),2);assert.equal(queries,4);
 assert.equal(coins.read().pricing,'€2,99');assert.equal(plans.read().pricing,'€2,99');assert.ok(observed>=8);
});
test('late old-region product response cannot replace a newer verified quote',async()=>{
 const h=harness(),old=deferred();let n=0;
 const state=h.createStorePricingState(async s=>++n===1?old.promise:s.id,Date.now,300000,h.scope);
 const first=state.load();for(let i=0;i<10;i++)await Promise.resolve();
 h.scope.reset();h.country('GBR');const second=state.load();assert.equal(await second,'GBR');
 old.resolve('$99');assert.equal(await first,null);assert.equal(state.read().pricing,'GBR');
});
test('unknown storefront never publishes a price; retry reuses the same consumer and no fallback currency',async()=>{
 const h=harness();h.country('');let products=0;
 const state=h.createStorePricingState(async()=>{products++;return '$99';},Date.now,300000,h.scope);
 assert.equal(await state.load(),null);assert.equal(products,0);assert.equal(state.read().status,'error');
 h.country('USA');assert.equal(await state.load(true),'$99');assert.equal(products,1);
});
test('superseded storefront query cannot restore a previous region after reset',async()=>{
 const h=harness(),old=deferred();let n=0;
 const {createStorefrontState}=load('apps/mobile/src/lib/storefront-state.ts',{'expo-iap':{},'./async-lifecycle':{}});
 const scope=createStorefrontState(()=>++n===1?old.promise:Promise.resolve('JPN'));
 const pending=scope.load();await Promise.resolve();scope.reset();const current=await scope.load();
 old.resolve('USA');await assert.rejects(pending);assert.equal(scope.read(),current);assert.equal(current.id,'JPN');
});
test('foreground refresh resets both pricing lanes and keeps existing identity/purchase callbacks',async()=>{
 const h=harness();let init=0,coinReset=0,prewarm=0,identity,purchase,query=0;
 const m=load('apps/mobile/src/lib/store-subscription-pricing.ts',{
  './iap':{initIAP:async()=>{init++;},fetchStoreSubscriptionPricing:async()=>{query++;return h.scope.read().id;},onPurchaseComplete:fn=>{purchase=fn;}},
  './session-lifecycle':{subscribeSessionIdentity:fn=>{identity=fn;}},'./store-pricing-state':{createStorePricingState:h.createStorePricingState},
  './storefront-state':{storeFront:h.scope},'./coin-store-prices':{coinStorePrices:{reset:()=>coinReset++},prewarmCoinPrices:()=>prewarm++},
 });
 await m.prepareStoreSubscriptionPricing();assert.equal(query,1);await m.prepareStoreSubscriptionPricing();assert.equal(query,1);
 h.country('GBR');await m.refreshStoreSubscriptionPricing();assert.equal(m.storeSubscriptionPricing.read().pricing,'GBR');
 assert.equal(coinReset,1);assert.equal(prewarm,1);assert.ok(init>=2);assert.equal(typeof identity,'function');assert.equal(typeof purchase,'function');
});
