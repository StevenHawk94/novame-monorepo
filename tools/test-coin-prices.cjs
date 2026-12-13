const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {load,clock,deferred}=require('./lifecycle-test-utils.cjs');
const KEY='burrow_coin_store_prices_v1';
const PRODUCTS=['burrow.coin.200','burrow.coin.400','burrow.coin.1000'];
function harness(seed,shared=new Map(),platform='ios',nativeStore=null) {
  if(seed!==undefined)shared.set(KEY,JSON.stringify(seed));
  const time=clock(),gate=deferred(),replies=[],requests=[];let country='USA',queries=0;
  const scope=load('apps/mobile/src/lib/storefront-state.ts',{'expo-iap':{getStorefront:async()=>country},'./async-lifecycle':{withDeadline:p=>p}},time.globals);
  const storeFront=scope.storeFront;
  const m=load('apps/mobile/src/lib/coin-store-prices.ts',{
    './coin-storekit':{iosCoinStore:nativeStore},
    'react-native':{Platform:{OS:platform}},
    'expo-iap':{getStorefront:async()=>country,fetchProducts:async request=>{
      queries++;requests.push(request);
      if(replies.length){const value=replies.shift();if(value instanceof Error)throw value;return value;}
      return gate.promise;
    }},
    './storage':{storage:{getString:k=>shared.get(k),set:(k,v)=>shared.set(k,v),remove:k=>shared.delete(k)}},
    '../shared/storage/keys':{kCoinStorePrices:{name:KEY}},
    './storefront-state':{storeFront},'./store-pricing-state':load('apps/mobile/src/lib/store-pricing-state.ts',{},time.globals),
  },time.globals);
  return {m,time,gate,shared,storeFront,requests,reply:(...values)=>replies.push(...values),queries:()=>queries,setCountry:c=>{country=c;},
    resolve:(price='$2.99')=>gate.resolve(PRODUCTS.map(id=>({id,displayPrice:price})))};
}
test('startup and shop deduplicate a native product query, before auth and without backend dependency',async()=>{
  const h=harness();h.m.prewarmCoinPrices();const first=h.m.loadCoinPrices(),second=h.m.loadCoinPrices(true);
  assert.equal(first,second);h.resolve();await first;assert.equal(h.queries(),1);
  assert.equal(h.m.cachedCoinPrices()[PRODUCTS[0]],'$2.99');
  assert.match(fs.readFileSync('apps/mobile/src/lib/iap.ts','utf8'),/initialized = true;[\s\S]*prewarmCoinPrices\(\)/);
});
test('partial native coin lookup retries only missing products once in the shared flight, then caches the complete official quote',async()=>{
 for(const platform of ['ios','android']){
  const h=harness(undefined,new Map(),platform);
  h.reply([{id:PRODUCTS[0],displayPrice:'$2.99'},{id:PRODUCTS[1],displayPrice:'$4.99'}],[{id:PRODUCTS[2],displayPrice:'$9.99'}]);
  const pending=h.m.loadCoinPrices(),other=h.m.loadCoinPrices(true);assert.equal(pending,other);
  const prices=await pending;assert.equal(prices[PRODUCTS[2]],'$9.99');assert.equal(h.queries(),2);
  assert.deepEqual([...h.requests[0].skus],PRODUCTS);assert.deepEqual([...h.requests[1].skus],[PRODUCTS[2]]);
  assert.equal(Object.keys(JSON.parse(h.shared.get(KEY)).prices).length,3);
  await h.m.loadCoinPrices();assert.equal(h.queries(),2,'a complete quote retains the normal cache budget');
 }
});
test('persistent missing pack stays disabled, is not persisted or reused as a five-minute complete quote, and recovers on reopen',async()=>{
 const h=harness(undefined,new Map(),'android'),two=[{id:PRODUCTS[0],displayPrice:'$2.99'},{id:PRODUCTS[1],displayPrice:'$4.99'}];
 h.reply(two,Error('store unavailable'));
 const first=await h.m.loadCoinPrices();assert.equal(first[PRODUCTS[2]],undefined);
 assert.equal(first[PRODUCTS[0]],'$2.99');assert.equal(h.queries(),2);assert.equal(h.shared.has(KEY),false);
 const next=h.m.loadCoinPrices();assert.equal(h.m.coinStorePrices.read().pricing[PRODUCTS[0]],'$2.99','verified available packs remain visible during the next read');
 h.resolve('$9.99');await next;assert.equal(h.queries(),3);
 assert.equal(h.m.cachedCoinPrices()[PRODUCTS[2]],'$9.99');
});
test('old incomplete disk cache and blank native price cannot pin a pack unavailable or manufacture a price',async()=>{
 const h=harness({platform:'android',storefront:'USA',savedAt:0,prices:{[PRODUCTS[0]]:'$2.99',[PRODUCTS[1]]:'$4.99'}},new Map(),'android');
 h.reply([{id:PRODUCTS[0],displayPrice:'$2.99'},{id:PRODUCTS[1],displayPrice:'$4.99'},{id:PRODUCTS[2],displayPrice:' '}],[]);
 const prices=await h.m.loadCoinPrices();assert.equal(h.queries(),2);assert.equal(prices[PRODUCTS[2]],undefined);
 assert.equal(h.shared.has(KEY),false);assert.equal(h.m.coinStorePrices.read().status,'ready');
});
test('storefront change during missing-pack recovery cannot expose or persist the old-region prices',async()=>{
 const h=harness(undefined,new Map(),'android');h.reply([{id:PRODUCTS[0],displayPrice:'$2.99'}]);
 const pending=h.m.loadCoinPrices();
 for(let i=0;i<30&&h.queries()<2;i++)await Promise.resolve();assert.equal(h.queries(),2);
 h.storeFront.reset();h.setCountry('JPN');h.resolve('￥1,500');await assert.rejects(pending);
 assert.deepEqual({...h.m.cachedCoinPrices()},{});assert.equal(h.shared.has(KEY),false);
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

test('a cached iOS quote paints immediately and still warms native StoreKit products',async()=>{
 const prices=Object.fromEntries(PRODUCTS.map(id=>[id,'$2.99']));
 const warm=deferred(),calls=[];
 const h=harness({platform:'ios',storefront:'USA',savedAt:0,prices},new Map(),'ios',{
  prepare:region=>{calls.push(region);return warm.promise;},
 });
 assert.deepEqual({...await h.m.loadCoinPrices()},prices);
 assert.deepEqual(calls,['USA']);assert.equal(h.queries(),0);
 warm.resolve(prices);
});
