const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {load}=require('./lifecycle-test-utils.cjs'),{sharp}=require('../apps/mobile/plugins/branding-assets.cjs'),{analyze,cleanFace}=require('./refresh-plushie-art.cjs');
const m=require('../catalog/burrow-shop-products.json'),a=require('../catalog/approvals/plushie-art-refresh-2026-11-07.json'),old=require('./fixtures/plushie-refresh-before-manifest.json'),admin=require('../apps/admin/src/generated/shop-art.json'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
test('approved delta affects only Plushies; all historical capabilities and permanent identities stay intact',()=>{
 const h=require('./plushie-refresh-catalog-test-utils.cjs')();assert.equal(h.release.release,a.baselineRelease);
 for(const p of old.products){const next=m.products.find(n=>n.id===p.id);assert.ok(next);assert.equal(next.category,p.category);assert.equal(next.type,p.type);assert.equal(next.metadata.slot,p.metadata.slot);if(p.category==='couple_dolls')assert.equal(next.seed.plusOnly,p.seed.plusOnly);}
 for(const id of a.newIds){const p=m.products.find(p=>p.id===id);assert.equal(p.seed.plusOnly,false);assert.equal(p.seed.price,200);assert.ok(!old.products.some(p=>p.id===id));}
});
test('all 45 normalized canvases share the top line and mid-leg cabinet anchor, without clipping feet or exposing the face background',async()=>{
 const layout=load('apps/mobile/src/lib/burrow-home-layout.ts');
 for(const p of m.products.filter(p=>p.category==='couple_dolls'&&p.status==='active')){const b=fs.readFileSync('apps/mobile/assets/'+p.art.file),{data,info}=await sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true}),g=analyze(data,info.width,info.height);
  assert.deepEqual([info.width,info.height],[512,512]);assert.ok(Math.abs(g.top-16)<=1,p.title);assert.ok(Math.abs(g.seat-416)<=4,p.title);assert.ok(p.art.bounds[3]<512);assert.deepEqual(p.art.surfaceAnchor,[256,416]);
  for(const scale of [.35,.5,1]){const box=layout.homeAnchoredBox(p.art,layout.HOME_DOLL_PLACEMENT,scale),ratio=box.width/512;assert.ok(Math.abs(box.top+416*ratio-1039*scale)<1e-8);assert.ok(Math.abs(box.left+256*ratio-385*scale)<1e-8);}
  assert.equal(sha(fs.readFileSync('apps/admin/public'+admin.products[p.id].preview.url)),sha(b));assert.equal(admin.products[p.id].preview.name,p.title);
 }
});
test('face cleanup removes internal white specks/connected white fringe while preserving deliberate costume whites and dark edges',()=>{
 const w=64,h=64,b=Buffer.alloc(w*h*4);for(let p=0;p<w*h;p++){b[p*4]=b[p*4+1]=b[p*4+2]=80;b[p*4+3]=255;}
 for(let y=8;y<48;y++)for(let x=12;x<52;x++)b.fill(0,(y*w+x)*4,(y*w+x)*4+4);
 const white=(x,y)=>{const p=(y*w+x)*4;b[p]=b[p+1]=b[p+2]=b[p+3]=255;};white(30,30);white(52,20);white(4,20);white(32,55);
 const out=cleanFace(b,w,h);assert.equal(out.data[(30*w+30)*4+3],0);assert.equal(out.data[(20*w+52)*4+3],0);for(const [x,y]of [[4,20],[32,55]])assert.deepEqual(out.data.subarray((y*w+x)*4,(y*w+x)*4+4),b.subarray((y*w+x)*4,(y*w+x)*4+4));assert.equal(out.data[(20*w+55)*4+3],255);
});
test('missing originals retain exact verified bytes in the archive and keep Admin history previews',()=>{
 const prior=require('./fixtures/plushie-refresh-before-index.json');for(const id of a.retiredIds){const p=m.products.find(p=>p.id===id);assert.equal(p.status,'retired');assert.equal(sha(fs.readFileSync('apps/mobile/assets/'+p.art.file)),prior.products[id].artHash);assert.equal(admin.products[id].status,'retired');assert.ok(admin.products[id].preview.url);}
});
