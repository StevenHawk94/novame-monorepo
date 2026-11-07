const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const {load}=require('./lifecycle-test-utils.cjs'),{sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
const file='apps/mobile/src/lib/burrow-art-assets.ts',imports=Object.fromEntries([...fs.readFileSync(file,'utf8').matchAll(/require\((['"])(.*?)\1\)/g)].map(m=>[m[2],path.resolve(path.dirname(file),m[2])]));
const art=load(file,imports),toys=art.BURROW_ART.couple_dolls,manifest=require('../catalog/burrow-shop-products.json'),approval=require('../catalog/approvals/plushie-art-refresh-2026-11-07.json');
test('45 supplied Plushies are bundled exactly once, keeping same-style IDs and never reusing missing identities',()=>{
 const folder='apps/mobile/assets/burrow-webp/room decoration/plushie';assert.equal(toys.length,45);assert.equal(new Set(toys.map(t=>t.source)).size,45);
 assert.deepEqual(Array.from(toys,t=>path.basename(t.source)).sort(),fs.readdirSync(folder).filter(n=>n.endsWith('.webp')).sort());
 for(const p of manifest.products.filter(p=>p.category==='couple_dolls')){const actual=art.burrowArtForItem({stable_id:p.id,category:p.category,metadata:{...p.metadata,catalogManaged:true}});if(p.status==='active'){assert.equal(actual.name,p.title);assert.equal(actual.source,path.resolve('apps/mobile/assets',p.art.file));}else {assert.equal(actual.name,p.title);assert.ok(actual.source.includes('/retired-shop/'));}}
 assert.equal(approval.kept.length,22);assert.equal(approval.newIds.length,23);assert.equal(approval.retiredIds.length,11);
});
test('all decoded images match current alpha bounds, square canvas and enclosed transparent face geometry',async()=>{
 for(const a of toys){const {data,info}=await sharp(a.source).ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(info.width,512);assert.equal(info.height,512);let l=512,t=512,r=0,b=0;
 for(let y=0;y<512;y++)for(let x=0;x<512;x++)if(data[(y*512+x)*4+3]>=12){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x+1);b=Math.max(b,y+1);}assert.deepEqual([l,t,r,b],Array.from(a.bounds),a.name);
 const [fl,ft,fr,fb]=a.photoBounds;assert.ok(fr-fl>100&&fb-ft>100);assert.ok(data[(Math.floor((ft+fb)/2)*512+Math.floor((fl+fr)/2))*4+3]<16,a.name);
 }
});
test('all nonstarter Plushies are 200; purchased permanent IDs equip only the owner and preserve other room slots',()=>{
 const model=load('apps/mobile/src/lib/toy-collection.ts',{'./burrow-art-assets':art,'./burrow-presentation':{roomSlots:()=>({lamp:{item_type:'decor',metadata:{slot:'lamp'},stable_id:'lamp'}})}});
 const catalog=manifest.products.filter(p=>p.category==='couple_dolls'&&p.status==='active').map(p=>({stable_id:p.id,item_type:p.type,category:p.category,title:p.title,status:p.status,price:p.seed.price,plus_only:p.seed.plusOnly,metadata:{...p.metadata,catalogManaged:true}}));
 for(const p of catalog)assert.equal(p.price,p.metadata.starter?0:200);const data={profile:{id:'A'},catalog,inventory:[]},item=catalog.find(p=>p.stable_id===approval.newIds[0]);
 assert.throws(()=>model.toyRoomLoadout(data,item.stable_id),/item_not_owned/);data.inventory.push({owner_id:'B',item_id:item.stable_id});assert.throws(()=>model.toyRoomLoadout(data,item.stable_id),/item_not_owned/);
 data.inventory.push({owner_id:'A',item_id:item.stable_id});assert.equal(model.toyShopItems(data).some(p=>p.stable_id===item.stable_id),false);assert.deepEqual(JSON.parse(JSON.stringify(model.toyRoomLoadout(data,item.stable_id))),{lamp:'lamp',couple_doll:item.stable_id});
});
