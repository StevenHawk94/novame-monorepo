// Approved 2026-11-08: transparent 2:3 canvas; preserve the cabinet's centre seat.
// Offline deterministic authoring only. Original pixel art is never redrawn. Run catalog:sync and generate-plushie-face-masks, then --finalize.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
const {analyze}=require('./refresh-plushie-art.cjs');
const WIDTH=512,HEIGHT=768,SEAT=672;
const enlarged=new Set(['Bunny Babe','Chaos Chef','Snow Day','Royal Prince','Purple Witch']);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function portrait(bytes,scale=1){
 const meta=await sharp(bytes).metadata();assert.equal(meta.width,512);assert.equal(meta.height,512);
 // Extend upward by 256. Scaling uses the centre seat (256,416), not the feet.
 // The unscaled 40 costumes keep their original visible artwork and world position.
 const w=Math.round(512*scale),h=w,left=Math.round(256-w/2),top=Math.round(SEAT-416*scale);
 let piece=scale===1?bytes:await sharp(bytes).resize(w,h,{kernel:'lanczos3'}).png().toBuffer();
 const crop={left:Math.max(0,-left),top:Math.max(0,-top),width:Math.min(w,WIDTH-left)-Math.max(0,-left),height:Math.min(h,HEIGHT-top)-Math.max(0,-top)};
 piece=await sharp(piece).extract(crop).png().toBuffer();
 const buffer=await sharp({create:{width:WIDTH,height:HEIGHT,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
  .composite([{input:piece,left:Math.max(0,left),top:Math.max(0,top)}]).webp({lossless:true,effort:6}).toBuffer();
 const data=await sharp(buffer).ensureAlpha().raw().toBuffer(),geometry=analyze(data,WIDTH,HEIGHT);
 let l=WIDTH,t=HEIGHT,r=0,b=0;for(let p=0;p<WIDTH*HEIGHT;p++)if(data[p*4+3]>=12){const x=p%WIDTH,y=Math.floor(p/WIDTH);l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x+1);b=Math.max(b,y+1);}
 assert.ok(l>0&&r<WIDTH&&t>0&&b<HEIGHT,'Visible artwork clipped');assert.ok(Math.abs(geometry.seat-SEAT)<=4,'Centre seat drift');
 return {buffer,art:{width:WIDTH,height:HEIGHT,bounds:[l,t,r,b],photoBounds:geometry.hole.bounds,surfaceAnchor:[256,SEAT]}};
}
async function run(){
 const manifestFile='catalog/burrow-shop-products.json',dir='outputs/plushie-portrait-2026-11-08',approval='catalog/approvals/plushie-portrait-2026-11-08.json';
 fs.mkdirSync(dir+'/before',{recursive:true});
 const current=JSON.parse(fs.readFileSync(manifestFile));
 const baseline=dir+'/before/products.json';if(!fs.existsSync(baseline)){
  const active=current.products.filter(p=>p.category==='couple_dolls'&&p.status==='active');assert.equal(active.length,45);
  assert.ok(active.every(p=>p.art.width===512&&p.art.height===512),'Restore baseline before starting this authoring pass');
  fs.writeFileSync(baseline,JSON.stringify(current,null,2)+'\n');
  for(const p of active)fs.copyFileSync('apps/mobile/assets/'+p.art.file,dir+'/before/'+path.basename(p.art.file));
 }
 const before=JSON.parse(fs.readFileSync(baseline)),next=structuredClone(current),rows=[];
 for(const p of before.products.filter(p=>p.category==='couple_dolls'&&p.status==='active')){
  const source=fs.readFileSync(dir+'/before/'+path.basename(p.art.file)),scale=enlarged.has(p.title)?1.075:1;
  const result=await portrait(source,scale),target=next.products.find(n=>n.id===p.id);assert.ok(target);
  const {art:oldArt,...old}=p,{art:newArt,...now}=target;assert.deepEqual(now,old,'Unrelated product fields changed');
  target.art={...oldArt,...result.art};fs.writeFileSync('apps/mobile/assets/'+p.art.file,result.buffer);
  rows.push({id:p.id,title:p.title,file:p.art.file,scale,beforeArt:p.art,afterArt:target.art,beforeSha256:hash(source),...visibleDigests(await sharp(source).ensureAlpha().raw().toBuffer()),sha256:hash(result.buffer)});
 }
 fs.writeFileSync(manifestFile,JSON.stringify(next,null,2)+'\n');
 fs.writeFileSync(approval,JSON.stringify({date:'2026-11-08',confirmation:'User approved 2:3 canvas, unchanged cabinet centre-seat placement, top headroom and 5–10% enlargement of the five explicitly named styles. No price, Plus, product identity or business changes.',canvas:[WIDTH,HEIGHT],surfaceAnchor:[256,SEAT],enlarged:[...enlarged],rows},null,2)+'\n');
 console.log(JSON.stringify({count:rows.length,enlarged:[...enlarged],canvas:[WIDTH,HEIGHT]}));
}
function visibleDigests(data){
 const opaque=[];const alpha=Buffer.alloc(data.length/4);for(let i=0;i<data.length;i+=4){alpha[i/4]=data[i+3];if(data[i+3]===255)opaque.push(data[i],data[i+1],data[i+2]);}
 return {beforeAlphaSha256:hash(alpha),beforeOpaqueSha256:hash(Buffer.from(opaque))};
}
function finalize(){
 const file='catalog/approvals/plushie-portrait-2026-11-08.json',a=JSON.parse(fs.readFileSync(file)),index=JSON.parse(fs.readFileSync('packages/domain/src/generated/shop-catalog-release.json'));
 a.manifestSha256=hash(fs.readFileSync('catalog/burrow-shop-products.json'));a.productIndexSha256=hash(JSON.stringify(index.products));a.release=index.release;
 fs.writeFileSync(file,JSON.stringify(a,null,2)+'\n');
}
module.exports={portrait};if(require.main===module){if(process.argv.includes('--finalize'))finalize();else run().catch(e=>{console.error(e);process.exitCode=1});}
