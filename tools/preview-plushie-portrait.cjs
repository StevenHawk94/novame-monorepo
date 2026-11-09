// Offline review of the actual manifest, face mask and cabinet-anchor geometry.
const fs=require('fs'),path=require('path'),{sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
const manifest=require('../catalog/burrow-shop-products.json'),masks=require('../apps/mobile/src/lib/generated/plushie-face-masks.json');
const out=process.argv[2]||'outputs/plushie-portrait-2026-11-08';fs.mkdirSync(out,{recursive:true});
(async()=>{
 const rows=manifest.products.filter(p=>p.category==='couple_dolls'&&p.status==='active');
 const face='apps/mobile/assets/burrow-webp/surprise-room/default-face.webp';
 for(let page=0;page<3;page++){
  const layers=[];
  for(let i=0;i<15;i++){
   const p=rows[page*15+i],a=p.art,m=masks[p.title],[l,t]=m.paintBounds??m.bounds,x=i%5*200,y=Math.floor(i/5)*280;
   const photo=await sharp(face).flatten({background:'#dfb895'}).resize(m.width,m.height,{fit:'cover'}).png().toBuffer();
   const mask=Buffer.from(`<svg width="${m.width}" height="${m.height}"><path d="${m.path}" fill="white"/></svg>`);
   const cut=await sharp(photo).composite([{input:await sharp(mask).png().toBuffer(),blend:'dest-in'}]).png().toBuffer();
   const full=await sharp({create:{width:512,height:768,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
    .composite([{input:cut,left:l,top:t},{input:fs.readFileSync('apps/mobile/assets/'+a.file),left:0,top:0}]).png().toBuffer();
   // Same source-width scale and source seat as Home's homeAnchoredBox.
   const ratio=.42,w=Math.round(512*ratio),h=Math.round(768*ratio),left=Math.round(100-256*ratio),top=Math.round(222-672*ratio);
   const resized=await sharp(full).resize(w,h,{fit:'fill'}).png().toBuffer();
   const clipped=await sharp(resized).extract({left:Math.max(0,-left),top:Math.max(0,-top),width:Math.min(w,200-left)-Math.max(0,-left),height:Math.min(h,260-top)-Math.max(0,-top)}).png().toBuffer();
   layers.push({input:clipped,left:x+Math.max(0,left),top:y+Math.max(0,top)});
   layers.push({input:Buffer.from(`<svg width="200" height="280"><path d="M0 222H200" stroke="#91462c" stroke-width="2"/><text x="100" y="275" text-anchor="middle" fill="#442719" font-size="13">${p.title}</text></svg>`),left:x,top:y});
  }
  await sharp({create:{width:1000,height:840,channels:4,background:'#dfd6c5'}}).composite(layers).png().toFile(path.join(out,`seating-${page+1}.png`));
 }
 console.log('45 portraits with face overlays and cabinet seat reference rendered');
})().catch(e=>{console.error(e);process.exitCode=1});
