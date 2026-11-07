// Explicit authoring update: permanent IDs survive matching styles; no positional replacements.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict'),{execFileSync}=require('child_process');
const dir='outputs/plushie-refresh-2026-11-07',folder='burrow-webp/room decoration/plushie';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),normal=x=>x.toLowerCase().replace(/[^a-z0-9]/g,''),title=x=>x.replace(/\.webp$/,'').replace(/^\d+[. _-]*/,'').replace(/^Default[ _-]*/i,'').replace(/[_-]/g,' ').replace(/\b[a-z]/g,x=>x.toUpperCase());
function prepare(){
 const before=JSON.parse(fs.readFileSync(dir+'/burrow-shop-products.json')),prior=JSON.parse(fs.readFileSync(dir+'/shop-catalog-release.json')),next=structuredClone(before);
 const rows=JSON.parse(fs.readFileSync(dir+'/normalized/normalization.json')).rows;assert.equal(rows.length,45);
 const existing=next.products.filter(p=>p.category==='couple_dolls'&&p.status==='active'),seen=new Set(),kept=[],added=[],retired=[];let ordinal=Math.max(...existing.map(p=>p.metadata.artOrdinal));
 const oldLedger=JSON.parse(fs.readFileSync(dir+'/burrow-shop-identities.json'));
 const approvalPath='catalog/approvals/plushie-art-refresh-2026-11-07.json',previous=fs.existsSync(approvalPath)?JSON.parse(fs.readFileSync(approvalPath)):null;
 for(const row of rows){const name=title(row.file),starter=/^Default[ _-]/i.test(row.file);let p=starter?existing.find(p=>p.metadata.starter):existing.find(p=>normal(p.title)===normal(name));
  if(!p){const template=existing.find(p=>!p.metadata.starter);p={...structuredClone(template),id:previous?.products?.find(p=>p.file===folder+'/'+row.file)?.id??'shop:couple_dolls:'+crypto.randomUUID(),title:name,seed:{price:200,plusOnly:false,tradable:true},metadata:{...template.metadata,starter:false,artOrdinal:++ordinal,artName:name}};next.products.push(p);added.push(p.id);}
  else kept.push({id:p.id,previousTitle:p.title,title:name});
  assert.ok(!seen.has(p.id));seen.add(p.id);p.title=name;p.seed={...p.seed,price:starter?0:200};p.metadata={...p.metadata,artName:name};
  p.asset={...p.asset,file:folder+'/'+row.file,ordinal:p.metadata.artOrdinal};p.art={file:folder+'/'+row.file,width:row.width,height:row.height,bounds:row.bounds,photoBounds:row.photoBounds,surfaceAnchor:row.surfaceAnchor};
 }
 for(const p of existing.filter(p=>!seen.has(p.id))){const original=p.art.file,archived='burrow-webp/retired-shop/'+p.id+'/original.webp';const bytes=execFileSync('git',['show','HEAD:apps/mobile/assets/'+original],{maxBuffer:10000000,stdio:['ignore','pipe','pipe']});assert.equal(hash(bytes),prior.products[p.id].artHash,'Historical original mismatch '+p.id);fs.mkdirSync(path.dirname('apps/mobile/assets/'+archived),{recursive:true});fs.writeFileSync('apps/mobile/assets/'+archived,bytes);p.status='retired';p.art.file=archived;p.asset.file=archived;retired.push(p.id);}
 for(const row of rows){const bytes=fs.readFileSync(dir+'/normalized/'+row.file);assert.equal(hash(bytes),row.sha256);fs.writeFileSync('apps/mobile/assets/'+folder+'/'+row.file,bytes);}
 fs.writeFileSync('catalog/burrow-shop-products.json',JSON.stringify(next,null,2)+'\n');
 const approval={...previous,date:'2026-11-07',confirmation:'User approved all 45 styles; filenames define names, missing styles retire with archived verified originals; initial Pink Bunny remains free, all other active Plushies 200; existing Plus retained, new styles non-Plus; deterministic Sharp normalization and enclosed face cleanup explicitly approved.',baselineRelease:prior.release,baselineManifestSha256:hash(fs.readFileSync(dir+'/burrow-shop-products.json')),baselineIndexSha256:hash(fs.readFileSync(dir+'/shop-catalog-release.json')),oldClients:prior.clients,kept,newIds:added,retiredIds:retired,normalization:{canvas:512,top:16,surfaceAnchor:[256,416],source:rows},products:next.products.filter(p=>p.category==='couple_dolls').map(p=>({id:p.id,title:p.title,status:p.status,price:p.seed.price,plusOnly:p.seed.plusOnly,ordinal:p.metadata.artOrdinal,file:p.art.file,sourceHash:hash(fs.readFileSync('apps/mobile/assets/'+p.art.file))}))};
 fs.writeFileSync(approvalPath,JSON.stringify(approval,null,2)+'\n');console.log(JSON.stringify({active:45,kept:kept.length,new:added.length,retired:retired.length}));return approval;
}
if(require.main===module)prepare();module.exports={prepare,title};
