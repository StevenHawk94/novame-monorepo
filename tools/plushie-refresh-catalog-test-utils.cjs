// Freeze prior publication contracts while independently asserting the approved Plushie-only delta.
const fs=require('fs'),assert=require('node:assert/strict'),crypto=require('crypto'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
module.exports=function(){
 const approval=require('../catalog/approvals/plushie-art-refresh-2026-11-07.json'),bytes=fs.readFileSync('tools/fixtures/plushie-refresh-before-manifest.json'),manifest=JSON.parse(bytes),release=require('./fixtures/plushie-refresh-before-index.json');
 const current=require('../catalog/burrow-shop-products.json'),next=require('../packages/domain/src/generated/shop-catalog-release.json');
 assert.equal(sha(bytes),approval.baselineManifestSha256);assert.equal(sha(fs.readFileSync('tools/fixtures/plushie-refresh-before-index.json')),approval.baselineIndexSha256);
 assert.equal(sha(fs.readFileSync('catalog/burrow-shop-products.json')),approval.manifestSha256);assert.equal(sha(JSON.stringify(next.products)),approval.productIndexSha256);assert.equal(next.release,approval.release);
 assert.deepEqual(current.products.filter(p=>p.category!=='couple_dolls'),manifest.products.filter(p=>p.category!=='couple_dolls'));
 const other=o=>Object.fromEntries(Object.entries(o).filter(([_,p])=>p.category!=='couple_dolls'));assert.deepEqual(other(next.products),other(release.products));
 for(const [version,ids]of Object.entries(release.clients))assert.deepEqual(next.clients[version],ids);
 assert.equal(Object.keys(next.clients).length,Object.keys(release.clients).length+1);
 assert.deepEqual([...next.clients[next.release]].sort(),[...release.clients[release.release],...approval.newIds].sort());
 assert.equal(current.products.filter(p=>p.category==='couple_dolls'&&p.status==='active').length,45);
 return{manifestBytes:bytes,manifest,release,approval};
};
