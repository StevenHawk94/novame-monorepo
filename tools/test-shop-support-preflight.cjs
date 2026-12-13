const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {shopCapability}=require('./shop-capability.cjs');
const {load}=require('./lifecycle-test-utils.cjs');
const {verifyShopCapability}=require('../apps/mobile/scripts/verify-shop-capability.cjs');
const release=require('../packages/domain/src/generated/shop-catalog-release.json');
const mobile=require('../apps/mobile/src/lib/generated/shop-catalog-capability.json');
const vaseIds=Object.entries(release.products).filter(([,p])=>p.category==='flower_vases').map(([id])=>id);
const windowIds=Object.entries(release.products).filter(([,p])=>p.category==='windows'&&p.status==='active').map(([id])=>id).filter(id=>id!=='window_frame_cross_dark_wood');
const rows=Object.entries(release.clients).flatMap(([version,ids])=>ids.map(product_id=>({release:version,product_id})));
test('production preflight accepts every exact registered capability',async()=>{
 const {verifyShopClientSupport}=await import('./check-shop-client-support.mjs');
 assert.equal(verifyShopClientSupport(release,rows).currentProducts,529);
});
test('the missing current registration reproduces the release blocker',async()=>{
 const {verifyShopClientSupport}=await import('./check-shop-client-support.mjs');
 assert.throws(()=>verifyShopClientSupport(release,rows.filter(r=>r.release!==release.release)),/capability missing/);
});
test('partial, broadened and altered historical capabilities block deployment',async()=>{
 const {verifyShopClientSupport}=await import('./check-shop-client-support.mjs');
 assert.throws(()=>verifyShopClientSupport(release,rows.slice(1)),/capability mismatch/);
 assert.throws(()=>verifyShopClientSupport(release,[...rows,{release:release.release,product_id:'not-reviewed'}]),/capability mismatch/);
});
test('production snapshot preparation requires the read-only database check before copying sources',()=>{
 const script=fs.readFileSync('tools/prepare-api-production-release.mjs','utf8');
 assert.ok(script.indexOf('readProductionShopSupport());')<script.indexOf('fs.mkdtempSync('));
 assert.match(script,/verifyShopClientSupport/);
});
test('Shop capability only changes with supported IDs and reuses all published aliases',()=>{
 const known={'old-fingerprint':['z','a'],'newer-alias':['a','z']};
 const original=shopCapability(['z','a'],known);
 assert.equal(original.release,'old-fingerprint');
 assert.deepEqual(shopCapability(['a','z'],known),original);
 assert.notEqual(shopCapability(['a','z','new'],known).release,original.release);
 assert.notEqual(shopCapability(['a'],known).release,original.release);
 assert.equal(shopCapability(release.clients[release.release],release.clients).digest,mobile.digest);
 assert.deepEqual(Object.keys(known),['old-fingerprint','newer-alias']);
});
test('Metro uses a registered production set by default and release builds advertise exact candidate',()=>{
 const file='apps/mobile/src/lib/generated/shop-catalog-version.ts';
 const runtime=(dev,override)=>load(file,{}, {__DEV__:dev,process:{env:{EXPO_PUBLIC_BURROW_SHOP_USE_CANDIDATE:override}}});
 const installedKey='37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622';
 const previousMetroKey='9dd1e529c91b7dfab2c15436c47e4f81a0a6b669accd31a422cd28a851deca7b';
 const installed=release.clients[installedKey];
 assert.equal(installed.length,580);
 assert.equal(release.clients[previousMetroKey].length,601);
 assert.ok(release.clients[mobile.metroRelease]?.length);
 assert.equal(runtime(true).SHOP_REQUEST_RELEASE,mobile.metroRelease);
 assert.equal(runtime(true,'1').SHOP_REQUEST_RELEASE,mobile.release);
 assert.equal(runtime(false).SHOP_REQUEST_RELEASE,mobile.release);
 const approved=require('../catalog/approvals/retired-art-2026-12-02.json');
 assert.deepEqual(installed.filter(id=>!release.clients[mobile.release].includes(id)),installed.filter(id=>id in approved));
 const api=load('apps/api/src/lib/shop-catalog-release.mjs',{'../../../../packages/domain/src/generated/shop-catalog-release.json':release});
 const rows=Object.entries(release.products).filter(([,row])=>row.status==='active').map(([stable_id,row])=>({stable_id,category:row.category}));
 const project=key=>api.shopCatalogForClient(rows,new Request('https://example.test',{headers:{'X-Burrow-Catalog':key}}));
 const previous=project(installedKey),previousMetro=project(previousMetroKey);
 const expanded=project(mobile.release),metro=project(mobile.metroRelease);
 assert.equal(previousMetro.filter(row=>row.category==='surprises').length,0);
 assert.equal(expanded.filter(row=>row.category==='surprises').length,0);
 const beforeWindows=project('aae1f07fed6add8e412959958fb37fef6ebfe57e07754a2a503a6c25338628ec');
 assert.equal(beforeWindows.length-previousMetro.length,0);
 assert.equal(beforeWindows.filter(row=>row.category==='windows').length,1);
 assert.equal(metro.filter(row=>row.category==='windows').length,37);
 assert.equal(vaseIds.length,15);
 assert.deepEqual(Array.from(expanded.filter(row=>!beforeWindows.some(old=>old.stable_id===row.stable_id)),r=>r.stable_id).sort(),[...vaseIds,...windowIds].sort());
 assert.equal(expanded.length-beforeWindows.length,51);
 assert.deepEqual(metro,expanded);
 assert.deepEqual(Array.from(previousMetro,r=>r.stable_id),rows.filter(r=>release.clients[previousMetroKey].includes(r.stable_id)).map(r=>r.stable_id));
 assert.deepEqual(Array.from(metro,r=>r.stable_id),rows.filter(r=>release.clients[mobile.metroRelease].includes(r.stable_id)).map(r=>r.stable_id));
 assert.deepEqual(Array.from(previous,row=>row.stable_id),rows.filter(row=>installed.includes(row.stable_id)).map(row=>row.stable_id));
 assert.equal(beforeWindows.length-previous.length,0);
 assert.ok(previous.length>project('a'.repeat(64)).length);
});
test('deployed capability fails closed on missing, partial or different same-size database support',async()=>{
 const expected=release.clients[mobile.release];
 let records=expected,error;
 const query={select:()=>query,eq:(name,key)=>{assert.equal(name,'release');assert.equal(key,mobile.release);return query;},order:()=>query,range:async (start,end)=>({data:records.slice(start,end+1).map(product_id=>({product_id})),error})};
 const route=load('apps/api/src/app/api/vnext/shop-capability/route.js',{
  'node:crypto':require('node:crypto'),
  'next/server':{NextResponse:{json:(body,options)=>({body,...options})}},
  '@/lib/app-major-update':{appMajorUpdateServiceClient:()=>({from:()=>query})},
  '../../../../../../../packages/domain/src/generated/shop-catalog-release.json':release,
 });
 const check=key=>route.GET({nextUrl:new URL('https://example.test?release='+key)});
 assert.equal((await check('a'.repeat(64))).status,404);
 assert.equal((await check('bad')).status,400);
 assert.deepEqual({...((await check(mobile.release)).body)},{release:mobile.release,digest:mobile.digest,products:529});
 for (const ids of [[],expected.slice(1),[...expected.slice(1),'wrong'],[...expected,'extra']]){
  records=ids;assert.equal((await check(mobile.release)).status,409);
 }
 error=new Error('timeout');assert.equal((await check(mobile.release)).status,503);
});
test('local and cloud build gates require exact production capability',async()=>{
 const {metroRelease:_,...expected}=mobile;
 const origin='https://example.test';
 assert.equal(await verifyShopCapability(expected,origin,async url=>{
  assert.equal(url.pathname,'/api/vnext/shop-capability');assert.equal(url.searchParams.get('release'),expected.release);
  return new Response(JSON.stringify(expected));
 }),529);
 await assert.rejects(verifyShopCapability(expected,origin,async()=>new Response('',{status:404})),/not ready/);
 await assert.rejects(verifyShopCapability(expected,origin,async()=>new Response(JSON.stringify({...expected,digest:'wrong'}))),/differs/);
 const {scripts}=require('../apps/mobile/package.json');
 for(const platform of ['ios','android'])assert.match(scripts[`eas:build:${platform}`],/--check && node scripts\/verify-shop-capability.cjs && .* eas build/);
 assert.equal(scripts['eas-build-pre-install'],'node scripts/verify-shop-capability.cjs --eas-hook');
});
