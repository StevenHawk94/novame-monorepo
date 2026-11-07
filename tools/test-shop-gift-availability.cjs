const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const api=load('apps/mobile/src/lib/shop-gift-availability.ts');
test('gift display separates owned, submitted and available without granting inventory',()=>{
 const data={partner:{id:'B'},inventory:[{owner_id:'A',item_id:'mine'},{owner_id:'B',item_id:'owned'}],partnerGiftItemIds:['remote'],pendingGiftItemIds:['local']};
 for(const [id,status] of [['mine','available'],['owned','owned'],['remote','pending'],['local','pending']])assert.equal(api.shopGiftAvailability(data,id),status);
 assert.equal(api.shopGiftButtonLabel('owned'),'Gift My Partner (Already Owned)');
 assert.equal(api.shopGiftButtonLabel('pending'),'Gift My Partner (Already Sent)');
 assert.equal(api.shopGiftAvailability({...data,partner:null},'remote'),'available');
 assert.equal(data.inventory.length,2);
});
test('API pending gift lookup is frozen to sender, current partner, pair version and pending status',async()=>{
 const {readPartnerShopGiftItems}=await import('../apps/api/src/lib/burrow-shop-gifts.mjs');
 const calls=[],q={select(x){calls.push(['select',x]);return this;},eq(...x){calls.push(x);return this;},limit(x){calls.push(['limit',x]);return this;},abortSignal(){return this;},then(resolve){return Promise.resolve({data:[{item_id:'lamp'},{item_id:'lamp'}]}).then(resolve);}};
 const db={from:t=>{calls.push(['table',t]);return q;}};
 assert.deepEqual(await readPartnerShopGiftItems(db,{partner:{id:'B'},pairVersion:'v2'},'A'),['lamp']);
 for(const pair of [['sender_id','A'],['recipient_id','B'],['pair_version','v2'],['status','pending']])assert.ok(calls.some(row=>JSON.stringify(row)===JSON.stringify(pair)));
 calls.length=0;assert.deepEqual(await readPartnerShopGiftItems(db,{partner:null},'A'),[]);assert.equal(calls.length,0);
 q.then=resolve=>Promise.resolve({error:Error('offline')}).then(resolve);
 await assert.rejects(readPartnerShopGiftItems(db,{partner:{id:'B'},pairVersion:'v2'},'A'),/offline/);
});
