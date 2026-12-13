const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {geometry}=require('./refresh-shop-art.cjs'),approval=require('../catalog/approvals/shop-art-refresh-2026-10-30.json'),manifest=require('./plushie-refresh-catalog-test-utils.cjs')().manifest,release=require('./surprise-head-catalog-test-utils.cjs')().release,admin=require('../apps/admin/src/generated/shop-art.json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
test('each updated authoring file has one current permanent identity and approved defaults/prices; new ordinals never reuse old identities',()=>{
 for(const[c,folder,n]of [['cabinets','cabinets',59],['light_strings','light string',25]]){
  const rows=manifest.products.filter(p=>p.category===c&&p.status==='active');assert.equal(rows.length,n);
  const files=fs.readdirSync('apps/mobile/assets/burrow-webp/room decoration/'+folder).filter(f=>f.endsWith('.webp')).sort();
  if(c==='light_strings')files.push('Christmas_Bauble.webp','Gingerbread_Man.webp');
  assert.deepEqual(rows.map(p=>path.basename(p.art.file)).sort(),files.sort());assert.equal(new Set(rows.map(p=>p.art.file)).size,n);
  for(const p of rows){assert.equal(p.seed.price,p.metadata.starter?0:200);assert.equal(p.seed.plusOnly,false);}
  assert.equal(rows.filter(p=>p.metadata.starter).length,1);
 }
 assert.equal(approval.newIds.length,75);assert.equal(approval.retiredIds.length,29);for(const id of approval.newIds)assert.ok(!approval.baselineProducts.some(p=>p.id===id));
});
test('all new/current Cabinets and Light String WebPs decode with exact measured alpha geometry and shared canvas proportions',async()=>{
 for(const p of manifest.products.filter(p=>p.status==='active'&&['cabinets','light_strings'].includes(p.category))){
  const current=require('../catalog/burrow-shop-products.json').products.find(row=>row.id===p.id);
  if(!current.art){assert.equal(require('../catalog/approvals/retired-art-2026-12-02.json')[p.id],release.products[p.id].artHash);continue;}
  const actual=await geometry('apps/mobile/assets/'+current.art.file);assert.deepEqual(actual,{width:p.art.width,height:p.art.height,bounds:p.art.bounds},p.id);
  assert.deepEqual([actual.width,actual.height],p.category==='cabinets'?[500,330]:[625,187]);
 }
});
test('Plushie rename is path-only, retained historical art keeps exact fingerprints and Admin/mobile preview bytes agree',()=>{
 for(const p of manifest.products.filter(p=>p.category==='couple_dolls'&&p.art)){
  assert.match(p.art.file,/\/plushie\//);assert.equal(release.products[p.id].artHash,JSON.parse(fs.readFileSync('tools/fixtures/shop293-before-catalog.json')).find(r=>r.id===p.id).row.asset.bundledArtHash);
 }
 for(const id of approval.retiredIds){const p=manifest.products.find(p=>p.id===id);assert.equal(p.status,'retired');assert.ok(p.art);assert.equal(admin.products[id].preview,null);}
 for(const p of approval.products){const preview=admin.products[p.id].preview;if(require('../catalog/approvals/retired-art-2026-12-02.json')[p.id]){assert.equal(preview,null);continue;}assert.ok(preview);const bytes=fs.readFileSync('apps/admin/public'+preview.url);const current=require('../catalog/burrow-shop-products.json').products.find(row=>row.id===p.id);assert.equal(sha(bytes),sha(fs.readFileSync('apps/mobile/assets/'+current.art.file)));}
 const versionOnly=require('../catalog/approvals/app126-version-capability-2026-10-30.json');
 const previous=require('../catalog/approvals/app127-version-capability-2026-10-31.json'),previousLatest=require('../catalog/approvals/app128-version-capability-2026-11-01.json'),previousFinal=require('../catalog/approvals/app129-version-capability-2026-11-02.json');
 const latest=require('../catalog/approvals/app130-version-capability-2026-11-03.json');const build=require('../catalog/approvals/app131-version-capability-2026-11-04.json');assert.equal(build.previousRelease,latest.release);assert.equal(latest.previousRelease,previousFinal.release);
 assert.equal(previousFinal.previousRelease,previousLatest.release);assert.equal(previousLatest.previousRelease,previous.release);assert.equal(previous.previousRelease,versionOnly.release);assert.equal(versionOnly.previousRelease,approval.release);
 const publication=require('../catalog/generated/shop-catalog-release.json');
 const api=require('../packages/domain/src/generated/shop-catalog-release.json');
 const adminIds=Object.entries(admin.products).filter(([,product])=>product.status==='active').map(([id])=>id).sort();
 const snapshotIds=publication.products.filter(product=>product.status==='active').map(product=>product.id).sort();
 assert.deepEqual(adminIds,snapshotIds);
 assert.deepEqual([...api.clients[admin.catalogRelease]].sort(),[...publication.clients[publication.release]].sort());
 require('./plushie-refresh-catalog-test-utils.cjs')();assert.equal(release.release,build.release);assert.deepEqual(release.clients[previousFinal.release],release.clients[versionOnly.release]);
 assert.equal(sha(JSON.stringify(release.products)),versionOnly.productIndexSha256);assert.deepEqual(release.clients[versionOnly.release],release.clients[approval.release]);
 for(const[k,ids]of Object.entries(approval.oldClients))assert.deepEqual(release.clients[k],ids);
});
test('limited migration never invokes broad publication or rerolls reservations and keeps compare-and-swap plus protected transaction guards',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261030000293_shop_art_refresh.sql','utf8');assert.doesNotMatch(sql,/publish_burrow_shop_catalog_v1\(|update adventure_encounter_plans/i);
 assert.match(sql,/Concurrent target catalog change/);assert.match(sql,/shop_price_version/);assert.match(sql,/New permanent ID collision/);
});
