const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const approval=require('../catalog/approvals/app126-version-capability-2026-10-30.json'),old=require('../catalog/approvals/shop-art-refresh-2026-10-30.json');
const release=require('./surprise-head-catalog-test-utils.cjs')().release,sha=b=>crypto.createHash('sha256').update(b).digest('hex');
test('App 1.0.26 changes only approved capability identity, preserves all products/art and appends the exact supported set',()=>{
 const previous=require('../catalog/approvals/app127-version-capability-2026-10-31.json'),previousLatest=require('../catalog/approvals/app128-version-capability-2026-11-01.json'),previousFinal=require('../catalog/approvals/app129-version-capability-2026-11-02.json');
 const latest=require('../catalog/approvals/app130-version-capability-2026-11-03.json');const build=require('../catalog/approvals/app131-version-capability-2026-11-04.json');assert.equal(build.previousRelease,latest.release);assert.equal(latest.previousRelease,previousFinal.release);
 assert.equal(require('../apps/mobile/app.json').expo.version,build.version);assert.equal(release.release,build.release);assert.equal(previousFinal.previousRelease,previousLatest.release);assert.equal(previousLatest.previousRelease,previous.release);assert.equal(previous.previousRelease,approval.release);assert.equal(approval.previousRelease,old.release);
 assert.equal(sha(require('./surprise-head-catalog-test-utils.cjs')().manifestBytes),approval.manifestSha256);assert.equal(sha(JSON.stringify(release.products)),approval.productIndexSha256);
 assert.deepEqual(Object.keys(release.clients).sort(),[...Object.keys(old.oldClients),old.release,approval.release,previous.release,previousLatest.release,previousFinal.release,latest.release,build.release].sort());assert.equal(Object.keys(release.clients).length,approval.clientVersions+5);
 assert.equal(release.clients[approval.release].length,571);assert.deepEqual(release.clients[approval.release],release.clients[old.release]);
 assert.equal(sha(JSON.stringify([...release.clients[approval.release]].sort())),approval.supportedSetSha256);
 for(const[v,ids]of Object.entries(old.oldClients))assert.deepEqual(release.clients[v],ids);
 const sql=fs.readFileSync('supabase/migrations/20261030000296_app126_shop_capability.sql','utf8');
 assert.doesNotMatch(sql,/publish_burrow_shop_catalog_v1|update\s+|delete\s+from|insert\s+into\s+(?!public\.burrow_shop_release_support)/i);
 assert.match(sql,/db51870b8dc3abdad5f51f41b9f368a4/);assert.match(sql,/pg_advisory_xact_lock/);
});
