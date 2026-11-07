const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const current=require('../catalog/approvals/app127-version-capability-2026-10-31.json'),prior=require('../catalog/approvals/app126-version-capability-2026-10-30.json');
const release=require('./surprise-head-catalog-test-utils.cjs')().release,sha=x=>crypto.createHash('sha256').update(x).digest('hex');
test('App 1.0.27 appends only the identical approved support set; product data, prior versions and native modules remain intact',()=>{
 const previousLatest=require('../catalog/approvals/app128-version-capability-2026-11-01.json'),previousFinal=require('../catalog/approvals/app129-version-capability-2026-11-02.json');
 const latest=require('../catalog/approvals/app130-version-capability-2026-11-03.json');const build=require('../catalog/approvals/app131-version-capability-2026-11-04.json');assert.equal(build.previousRelease,latest.release);assert.equal(latest.previousRelease,previousFinal.release);
 assert.equal(require('../apps/mobile/app.json').expo.version,build.version);assert.equal(release.release,build.release);assert.equal(previousFinal.previousRelease,previousLatest.release);assert.equal(previousLatest.previousRelease,current.release);assert.equal(current.previousRelease,prior.release);
 assert.equal(sha(require('./surprise-head-catalog-test-utils.cjs')().manifestBytes),current.manifestSha256);assert.equal(current.manifestSha256,prior.manifestSha256);
 assert.equal(sha(JSON.stringify(release.products)),current.productIndexSha256);assert.equal(current.productIndexSha256,prior.productIndexSha256);
 assert.equal(Object.keys(release.clients).length,current.clientVersions+4);assert.equal(release.clients[current.release].length,current.supportedItems);
 assert.deepEqual(release.clients[current.release],release.clients[current.previousRelease]);assert.equal(sha(JSON.stringify([...release.clients[current.release]].sort())),current.supportedSetSha256);
 const sql=fs.readFileSync('supabase/migrations/20261031000297_app127_shop_capability.sql','utf8');
 assert.doesNotMatch(sql,/publish_burrow_shop_catalog_v1|update\s+|delete\s+from|insert\s+into\s+(?!public\.burrow_shop_release_support)/i);
 assert.match(sql,/db51870b8dc3abdad5f51f41b9f368a4/);assert.match(sql,/pg_advisory_xact_lock/);
 for(const module of ['coin-haptics','monster-audio']){
  const config=require('../apps/mobile/modules/'+module+'/expo-module.config.json');assert.ok(config.apple.modules.length);assert.ok(config.android.modules.length);
 }
 const eas=require('../apps/mobile/eas.json');assert.equal(eas.cli.appVersionSource,'remote');assert.equal(eas.build.production.autoIncrement,true);assert.equal(eas.build.production.android.buildType,'app-bundle');
});
