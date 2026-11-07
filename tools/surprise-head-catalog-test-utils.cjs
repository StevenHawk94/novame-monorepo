// Historical version tests retain the approved pre-replacement snapshot. This
// helper also proves the current exception changes only Surprise, never prices
// or capabilities of any other product or a previously published client.
const fs=require('fs'),assert=require('node:assert/strict'),crypto=require('crypto');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
module.exports=function(){
 const approval=require('../catalog/approvals/surprise-head-2026-11-06.json'),prior=require('../catalog/approvals/app131-version-capability-2026-11-04.json');
 const bytes=fs.readFileSync('tools/fixtures/surprise-head-before-catalog.json'),manifest=JSON.parse(bytes),products=require('./fixtures/surprise-head-before-index.json');
 const current=require('../catalog/burrow-shop-products.json'),release=require('../packages/domain/src/generated/shop-catalog-release.json');
 assert.equal(sha(bytes),prior.manifestSha256);assert.equal(sha(JSON.stringify(products)),prior.productIndexSha256);
 assert.equal(sha(fs.readFileSync('catalog/burrow-shop-products.json')),approval.manifestSha256);assert.equal(sha(JSON.stringify(release.products)),approval.productIndexSha256);
 assert.deepEqual(current.products.filter(p=>p.type!=='surprise'),manifest.products.filter(p=>p.type!=='surprise'));
 const non=p=>Object.fromEntries(Object.entries(p).filter(([_,v])=>v.type!=='surprise'));assert.deepEqual(non(release.products),non(products));
 const clients={...release.clients};delete clients[approval.release];assert.equal(Object.keys(clients).length,prior.clientVersions);assert.equal(release.release,approval.release);
 const expected=[...clients[prior.release].filter(id=>!id.startsWith('surprise:')),...approval.newIds].sort();assert.deepEqual([...release.clients[approval.release]].sort(),expected);
 const rows=current.products.filter(p=>p.type==='surprise'&&p.status==='active');assert.equal(rows.length,22);assert.deepEqual(rows.map(p=>p.id).sort(),approval.newIds);assert.ok(rows.every(p=>p.seed.price===200&&!p.seed.plusOnly&&!p.seed.tradable));
 for(const id of approval.retiredIds){const row=current.products.find(p=>p.id===id);assert.equal(row.status,'retired');assert.equal(row.art,null);assert.equal(row.asset?.file,undefined);}
 return{manifestBytes:bytes,manifest,release:{...release,release:prior.release,products,clients},approval};
};
