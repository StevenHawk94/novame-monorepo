const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {load,clock,deferred}=require('./lifecycle-test-utils.cjs');
const KEY='burrow_coin_store_prices_v1';
const PRODUCTS=['burrow.coin.200','burrow.coin.400','burrow.coin.1000'];
function harness(seed,shared=new Map(),platform='ios') {
  if(seed!==undefined)shared.set(KEY,JSON.stringify(seed));
  const time=clock(),gate=deferred();let country='USA',queries=0;
  const scope=load('apps/mobile/src/lib/storefront-state.ts',{'expo-iap':{getStorefront:async()=>country},'./async-lifecycle':{withDeadline:p=>p}},time.globals);
  const storeFront=scope.storeFront;
  const m=load('apps/mobile/src/lib/coin-store-prices.ts',{
    'react-native':{Platform:{OS:platform}},
    'expo-iap':{getStorefront:async()=>country,fetchProducts:async()=>{queries++;return gate.promise;}},
    './storage':{storage:{getString:k=>shared.get(k),set:(k,v)=>shared.set(k,v),remove:k=>shared.delete(k)}},
    '../shared/storage/keys':{kCoinStorePrices:{name:KEY}},
    './storefront-state':{storeFront},'./store-pricing-state':load('apps/mobile/src/lib/store-pricing-state.ts',{},time.globals),
  },time.globals);
  return {m,time,gate,shared,storeFront,queries:()=>queries,setCountry:c=>{country=c;},
    resolve:(price='$2.99')=>gate.resolve(PRODUCTS.map(id=>({id,displayPrice:price})))};
}
test('startup and shop deduplicate a native product query, before auth and without backend dependency',async()=>{
  const h=harness();h.m.prewarmCoinPrices();const first=h.m.loadCoinPrices(),second=h.m.loadCoinPrices(true);
  assert.equal(first,second);h.resolve();await first;assert.equal(h.queries(),1);
  assert.equal(h.m.cachedCoinPrices()[PRODUCTS[0]],'$2.99');
  assert.match(fs.readFileSync('apps/mobile/src/lib/iap.ts','utf8'),/initialized = true;[\s\S]*prewarmCoinPrices\(\)/);
});
test('iOS and Android display only official native localized strings after storefront confirmation',async()=>{
 for(const platform of ['ios','android']){
  const h=harness(undefined,new Map(),platform);h.setCountry('JPN');
  assert.deepEqual({...h.m.cachedCoinPrices()},{});h.resolve('￥480');await h.m.loadCoinPrices();
  assert.equal(h.m.cachedCoinPrices()[PRODUCTS[0]],'￥480');
  const disk=JSON.parse(h.shared.get(KEY));assert.equal(disk.platform,platform);assert.equal(disk.storefront,'JPN');
 }
});
test('official localized disk prices survive restart but only paint after current storefront confirmation',async()=>{
  const h=harness();h.resolve('€2,99');await h.m.loadCoinPrices();
  const restarted=harness(undefined,h.shared);
  assert.equal(restarted.m.cachedCoinPrices()[PRODUCTS[0]],undefined,'disk is not proof of the current storefront');
  await restarted.m.loadCoinPrices();assert.equal(restarted.queries(),0);
  assert.equal(restarted.m.cachedCoinPrices()[PRODUCTS[0]],'€2,99');
});
test('unverified or expired price cache never paints a currency during region checks or a failed product query',async()=>{
  const h=harness({platform:'ios',storefront:'USA',savedAt:1,prices:{[PRODUCTS[0]]:'$2.99'}});
  h.time.advance(6*60_000);const pending=h.m.loadCoinPrices();assert.equal(h.m.cachedCoinPrices()[PRODUCTS[0]],undefined);
  h.gate.reject(Error('offline'));await assert.rejects(pending);assert.equal(h.m.cachedCoinPrices()[PRODUCTS[0]],undefined);
});
test('country switch invalidates cached currency; corrupt, expired, or other-platform cache never becomes price',async()=>{
  const h=harness({platform:'ios',storefront:'GBR',savedAt:1,prices:{[PRODUCTS[0]]:'£2.99'}});
  const pending=h.m.loadCoinPrices();h.resolve();await pending;
  assert.equal(h.queries(),1);assert.equal(h.m.cachedCoinPrices()[PRODUCTS[0]],'$2.99');
  for(const seed of [{platform:'android',storefront:'USA',savedAt:1,prices:{[PRODUCTS[0]]:'$99'}},
    {platform:'ios',storefront:'USA',savedAt:1,prices:{[PRODUCTS[0]]:99}}])assert.deepEqual({...harness(seed).m.cachedCoinPrices()},{});
  h.time.advance(8*24*60*60_000);assert.deepEqual({...h.m.cachedCoinPrices()},{});
});
