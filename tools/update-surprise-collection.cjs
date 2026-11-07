// Approved Surprise-only catalog transition. Never publishes the generated SQL.
const fs=require('node:fs'),path=require('node:path');
const names=['Bedazzled','Holo Crush','Disco Bae','Charm Drop','Starfall','Gem Reveal','Gloss Pass','POV: You Miss Me','Reaction Stack','Cuteness Overload','Side Quest','Photo Booth Fail','Heart Catch','Pillow Peek','Peace Offering','Good Morning','Santa Side Quest','Tree Topper','Sleigh Mode','Roll Model','Gratitude Receipt','Cake Jump Scare'];
const files=fs.readdirSync('apps/mobile/assets/burrow-webp/surprise-room/animation-images').sort();
if(files.length!==22)throw Error('Expected exactly 22 supplied thumbnails');
const manifest=JSON.parse(fs.readFileSync('catalog/burrow-shop-products.json'));
const ledger=JSON.parse(fs.readFileSync('catalog/burrow-shop-identities.json'));
for(const p of manifest.products.filter(p=>p.type==='surprise'&&!p.metadata?.headCutout)){
 p.status='retired';p.art=null;delete p.asset.file;
 ledger.identities[p.id]={...ledger.identities[p.id],retiredArtRemoved:true,retiredArtRemovalApproval:'2026-11-05: user permits removal of all legacy Surprise frames and history; financial receipts retained'};
}
const definitions=names.map((name,i)=>{const slug=files[i].replace(/^\d+-|\.webp$/g,'');return{id:i+10,key:slug.replace(/-([a-z])/g,(_,s)=>s.toUpperCase()),frame:'head_'+slug.replaceAll('-','_'),name,file:files[i]};});
for(const [i,a] of definitions.entries()){
 const id='surprise:'+a.frame,file='burrow-webp/surprise-room/animation-images/'+a.file;
 const p={id,type:'surprise',category:'surprises',title:a.name,description:'Send your head cutout and voice with '+a.name+'.',status:'active',seed:{price:200,plusOnly:false,tradable:false},tags:['burrow','surprise'],asset:{renderer:'bundled',artCategory:'surprises',file,ordinal:i+1},metadata:{artOrdinal:i+1,frameId:a.frame,animationId:a.id,headCutout:true,mediaVersion:2},art:{file,width:256,height:256,bounds:[0,0,256,256]}};
 const at=manifest.products.findIndex(p=>p.id===id);if(at>=0)manifest.products[at]=p;else manifest.products.push(p);
}
fs.writeFileSync('catalog/burrow-shop-products.json',JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync('catalog/burrow-shop-identities.json',JSON.stringify(ledger,null,2)+'\n');
fs.writeFileSync('packages/domain/src/surprise-collection.ts','// Fixed permanent IDs; supplied HTML order. Never reuse legacy 0–9.\nexport const SURPRISE_COLLECTION = '+JSON.stringify(definitions,null,2)+' as const;\n');
console.log('Prepared 22 new 200-coin, non-Plus products; retired legacy identities without deleting financial receipts.');
