const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const crypto=require('node:crypto');
const {compareShopOffers}=load('apps/mobile/src/lib/shop-offer-order.ts');
test('Free precedes Plus regardless of membership; prices ascend within each group and equal prices are stable',()=>{
 const rows=Object.freeze([{id:'p50',price:50,plus_only:true},{id:'f500',price:500,plus_only:false},
  {id:'f0',price:0,plus_only:false},{id:'f80a',price:80},{id:'p30',price:30,plus_only:true},
  {id:'f80b',price:80},{id:'unknown',price:null}].map(Object.freeze));
 assert.deepEqual(Array.from([...rows].sort(compareShopOffers),r=>r.id),['f0','f80a','f80b','f500','unknown','p30','p50']);
 assert.equal(rows[0].id,'p50');
});
test('all approved room categories and Game/Surprise offers obey the same ordering',()=>{
 const catalog=require('../catalog/burrow-shop-products.json');
 for(const category of catalog.categories){
  const rows=catalog.products.filter(p=>p.category===category&&p.status==='active')
   .map(p=>({id:p.id,price:p.seed.price,plus_only:p.seed.plusOnly}));
  const ordered=rows.slice().reverse().sort(compareShopOffers);
  for(let i=1;i<ordered.length;i++){
   const a=ordered[i-1],b=ordered[i];
   assert.ok(!a.plus_only||b.plus_only,category+' Free before Plus');
   if(a.plus_only===b.plus_only)assert.ok(a.price<=b.price,category+' ascending prices');
  }
 }
});
test('original workbook values stay exact and only Default Vase is included and the other 14 vase offers cost 100 coins without Plus',()=>{
 const approved=require('../catalog/approvals/pricing-2026-10-28.json');
 const manifest=require('../catalog/burrow-shop-products.json');
 const generated=require('../catalog/generated/shop-catalog-release.json');
 assert.equal(approved.records.length,496);assert.equal(new Set(approved.records.map(p=>p.id)).size,496);
 assert.equal(approved.records.filter(p=>p.plusOnly).length,153);
 const refresh=require('../catalog/approvals/shop-art-refresh-2026-10-30.json');const head=require('./surprise-head-catalog-test-utils.cjs')().approval;const plushie=require('../catalog/approvals/plushie-art-refresh-2026-11-07.json');
 const surprise=generated.products.filter(p=>p.type==='surprise'&&p.status==='retired'&&p.metadata.animationId>=32);
 const love=surprise.filter(p=>p.metadata.animationId<53);
 const seasonal=surprise.filter(p=>p.metadata.animationId>=53);
 assert.equal(love.length,21);
 assert.deepEqual(seasonal.map(p=>p.metadata.animationId).sort((a,b)=>a-b),[53,54,55,56,57,58,59,60,61,62]);
 for(const p of seasonal){
  const authored=manifest.products.find(row=>row.id===p.id);
  assert.equal(authored?.status,'retired',p.id);
  assert.equal(authored?.metadata.animationId,p.metadata.animationId,p.id);
  assert.equal(authored?.seed.price,100,p.id);
  assert.equal(authored?.seed.plusOnly,false,p.id);
 }
 const stagedVases=[...require('node:fs').readFileSync('supabase/migrations/20261123000346_flower_vase_shop_catalog.sql','utf8')
  .matchAll(/\$vase\$(\{[^\n]+\})\$vase\$/g)].map(match=>JSON.parse(match[1]));
 assert.equal(stagedVases.length,15);
 for(const catalog of [manifest,generated]){
  const offers=catalog.products.filter(p=>p.category==='flower_vases');
  assert.deepEqual(offers.map(p=>p.id).sort(),stagedVases.map(p=>p.id).sort());
  for(const p of offers){
   assert.equal(p.status,'active');
   const included=p.id==='shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb';
   assert.equal(p.seed.price,included?0:100);
   assert.equal(p.seed.plusOnly,false);
   assert.equal(p.seed.tradable,!included);
   assert.equal(p.metadata.starter,included);
   assert.equal(p.metadata.slot,'flower_vase');
  }
 }
 const windows=generated.products.filter(p=>p.category==='windows'&&p.status==='active');
 const archived=new Set(generated.products.filter(p=>p.category==='windows'&&p.status==='retired').map(p=>p.id));
 assert.equal(archived.size,38);assert.equal(windows.length,37);
 for(const p of windows){assert.equal(p.seed.price,p.metadata.starter?0:100);assert.equal(p.seed.plusOnly,false);}
 assert.deepEqual(manifest.products.filter(p=>p.status==='active').map(p=>p.id).sort(),[...approved.records.map(p=>p.id).filter(id=>id!=='placeholder_couple_dolls_01'&&!archived.has(id)&&!id.startsWith('burrow_kettle_')&&!refresh.retiredIds.includes(id)&&!head.retiredIds.includes(id)&&!plushie.retiredIds.includes(id)),...refresh.newIds.filter(id=>!['shop:light_strings:0cff1a91-f39d-48bc-a957-79024f98b81f','shop:light_strings:680b459f-0135-4fdc-adfc-4623ec3af952'].includes(id)),...plushie.newIds,...stagedVases.map(p=>p.id),...windows.filter(p=>!p.metadata.starter).map(p=>p.id)].sort());
 for(const p of surprise){assert.equal(p.seed.price,100);assert.equal(p.seed.plusOnly,false);}
 for(const p of approved.records)for(const catalog of [manifest,generated]){
  const row=catalog.products.find(r=>r.id===p.id);
  const radioOffers={burrow_art_music_players_03:{price:0,plusOnly:false},placeholder_music_players_01:{price:120,plusOnly:true}};
  const override=radioOffers[p.id]??plushie.products.find(r=>r.id===p.id)??refresh.products.find(r=>r.id===p.id);
  assert.equal(row.seed.price,override?.price??p.price,p.id);assert.equal(row.seed.plusOnly,override?.plusOnly??p.plusOnly,p.id);
 }
 for(const p of manifest.products.filter(p=>refresh.newIds.includes(p.id))){assert.equal(p.seed.price,200);assert.equal(p.seed.plusOnly,false);}
 const values=approved.records.map(({id,price,plusOnly})=>({id,price,plusOnly})).sort((a,b)=>a.id.localeCompare(b.id));
 assert.equal(crypto.createHash('sha256').update(JSON.stringify(values)).digest('hex'),approved.release.approvedValuesSha256);
});
