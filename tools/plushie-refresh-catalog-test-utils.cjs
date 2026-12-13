// Freeze prior publication contracts while independently asserting the approved Plushie-only delta.
const fs=require('fs'),assert=require('node:assert/strict'),crypto=require('crypto'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
module.exports=function(){
 const approval=require('../catalog/approvals/plushie-art-refresh-2026-11-07.json'),bytes=fs.readFileSync('tools/fixtures/plushie-refresh-before-manifest.json'),manifest=JSON.parse(bytes),release=require('./fixtures/plushie-refresh-before-index.json');
 const live=require('../catalog/burrow-shop-products.json'),liveIndex=require('../packages/domain/src/generated/shop-catalog-release.json');
 const square=require('./fixtures/plushie-square-manifest.json'),squareIndex=require('./fixtures/plushie-square-index.json'),portrait=require('../catalog/approvals/plushie-portrait-2026-11-08.json');
 const removed=require('../catalog/approvals/retired-art-2026-12-02.json');
 const historical=new Map(square.products.map(p=>[p.id,p]));
 const additions=new Set(live.products.filter(p=>p.type==='surprise'&&p.metadata.animationId>=32).map(p=>p.id));
 // The later approved flower split changed only artwork for existing flowers
 // and added a separate vase category. Restore the exact pre-split inputs
 // when reconstructing the immutable historical portrait checkpoint.
 const flowers=new Map(square.products.filter(p=>p.category==='vases').map(p=>[p.id,p]));
 const formerLights=new Map(square.products.filter(p=>p.category==='light_strings'&&['Christmas Bauble','Gingerbread Man'].includes(p.title)).map(p=>[p.id,p]));
 assert.equal(formerLights.size,2);
 for(const id of formerLights.keys()){
  const archived=live.products.find(p=>p.id===id);
  assert.equal(archived.status,'retired');
  assert.equal(removed[id],squareIndex.products[id].artHash);
 }
 const previousWindows=new Map(square.products.filter(p=>p.category==='windows').map(p=>[p.id,p]));
 for(const p of live.products)if(p.category==='windows'&&!previousWindows.has(p.id))additions.add(p.id);
 const previousRadios=new Map(square.products.filter(p=>p.category==='music_players').map(p=>[p.id,p]));
 const priorPortraits=new Map(portrait.rows.map(row=>[row.id,row]));
 const current={...live,categories:live.categories.filter(c=>c!=='flower_vases'),
  products:live.products.filter(p=>p.category!=='flower_vases'&&!additions.has(p.id)).map(p=>{
   if(removed[p.id] && historical.has(p.id))return historical.get(p.id);
   if(p.id.startsWith('burrow_kettle_')){assert.equal(p.status,'retired');return {...p,status:'active'};}
   if(p.id==='placeholder_couple_dolls_01'){
    assert.equal(p.status,'retired');assert.equal(p.metadata.starter,false);
    p={...p,status:'active',metadata:{...p.metadata,starter:true}};
   }
   const legacy=priorPortraits.get(p.id);
   if(!legacy)return previousRadios.get(p.id)??formerLights.get(p.id)??previousWindows.get(p.id)??flowers.get(p.id)??p;
   assert.equal(sha(fs.readFileSync(`apps/admin/public/shop-art/${legacy.sha256.slice(0,24)}.webp`)),legacy.sha256);
   return {...p,art:legacy.afterArt};
  })};
 const portraitRelease=require('../catalog/approvals/plushie-portrait-2026-11-08.json').release;
 // Reconstruct the immutable portrait checkpoint independently of later app-version registrations.
 const next={...liveIndex,release:portraitRelease,products:Object.fromEntries(Object.entries(liveIndex.products)
   .filter(([id,p])=>p.category!=='flower_vases'&&!additions.has(id)).map(([id,p])=>{
    if(removed[id]&&squareIndex.products[id])return [id,squareIndex.products[id]];
    if(id.startsWith('burrow_kettle_')){assert.equal(p.status,'retired');return [id,{...p,status:'active'}];}
    if(id==='placeholder_couple_dolls_01'){assert.equal(p.status,'retired');p={...p,status:'active'};}
    const legacy=priorPortraits.get(id);
    if(legacy)return [id,{...p,artHash:legacy.sha256}];
    if(formerLights.has(id)||previousWindows.has(id)||flowers.has(id))return [id,squareIndex.products[id]];
    // Radio source images can be replaced in the working art folder. Use
    // their archived fingerprint only for this historical portrait check.
    if(p.category==='music_players'){
     const row=live.products.find(product=>product.id===id);
     assert.equal(p.artHash,sha(fs.readFileSync('apps/mobile/assets/'+row.art.file)));
     return [id,squareIndex.products[id]];
    }
    return [id,p];
   })),
  clients:Object.fromEntries(Object.entries(liveIndex.clients).slice(0,Object.keys(release.clients).length+2))};
 assert.equal(sha(bytes),approval.baselineManifestSha256);assert.equal(sha(fs.readFileSync('tools/fixtures/plushie-refresh-before-index.json')),approval.baselineIndexSha256);
 assert.equal(sha(fs.readFileSync('tools/fixtures/plushie-square-manifest.json')),approval.manifestSha256);assert.equal(sha(JSON.stringify(squareIndex.products)),approval.productIndexSha256);assert.equal(squareIndex.release,approval.release);
 assert.equal(sha(JSON.stringify(current,null,2)+'\n'),portrait.manifestSha256);assert.equal(sha(JSON.stringify(next.products)),portrait.productIndexSha256);assert.equal(next.release,portrait.release);
 assert.equal(current.products.length,square.products.length);
 for(const prior of square.products){const p=current.products.find(p=>p.id===prior.id);assert.ok(p);const strip=p=>{const q=structuredClone(p);if(q.category==='couple_dolls'&&q.status==='active')delete q.art;return q;};assert.deepEqual(strip(p),strip(prior),'Portrait authoring cannot change non-art contracts');}
 for(const [version,ids]of Object.entries(squareIndex.clients))assert.deepEqual(next.clients[version],ids);
 assert.deepEqual(current.products.filter(p=>p.category!=='couple_dolls'),manifest.products.filter(p=>p.category!=='couple_dolls'));
 const other=o=>Object.fromEntries(Object.entries(o).filter(([_,p])=>p.category!=='couple_dolls'));assert.deepEqual(other(next.products),other(release.products));
 for(const [version,ids]of Object.entries(release.clients))assert.deepEqual(next.clients[version],ids);
 assert.equal(Object.keys(next.clients).length,Object.keys(release.clients).length+2);
 assert.deepEqual([...next.clients[next.release]].sort(),[...release.clients[release.release],...approval.newIds].sort());
 assert.equal(current.products.filter(p=>p.category==='couple_dolls'&&p.status==='active').length,45);
 return{manifestBytes:bytes,manifest,release,approval};
};
