// Offline visual review only; the application uses its existing shared native renderer.
const fs=require('fs'),{sharp}=require('../apps/mobile/plugins/branding-assets.cjs'),m=require('../catalog/burrow-shop-products.json'),masks=require('../apps/mobile/src/lib/generated/plushie-face-masks.json');
const rows=m.products.filter(p=>p.category==='couple_dolls'&&p.status==='active'),out='outputs/plushie-refresh-2026-11-07';
(async()=>{for(let k=0;k<3;k++){const pieces=[];for(let i=0;i<15;i++){const p=rows[k*15+i],x=i%5*180,y=Math.floor(i/5)*220,s=masks[p.title],[l,t]=s.paintBounds??s.bounds;
 const mask=d=>sharp(Buffer.from(`<svg width="${s.width}" height="${s.height}"><path d="${d}" fill="white"/></svg>`)).png().toBuffer();
 const photo=await sharp('apps/mobile/assets/burrow-webp/surprise-room/default-face.webp').flatten({background:'#dfb895'}).resize(s.width,s.height,{fit:'cover'}).png().toBuffer();
 const cut=await sharp(photo).composite([{input:await mask(s.path),blend:'dest-in'}]).png().toBuffer();const layers=[{input:cut,left:l,top:t},{input:fs.readFileSync('apps/mobile/assets/'+p.art.file),left:0,top:0}];
 if(s.edgePath)layers.push({input:await sharp(photo).composite([{input:await mask(s.edgePath),blend:'dest-in'}]).png().toBuffer(),left:l,top:t});
 const portrait=await sharp({create:{width:512,height:512,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite(layers).png().toBuffer();pieces.push({input:await sharp(portrait).resize(180,180).png().toBuffer(),left:x,top:y});
 pieces.push({input:Buffer.from(`<svg width="180" height="35"><text x="6" y="17" font-size="12" fill="#241b16">${p.title}</text><text x="6" y="32" font-size="11" fill="#633">${p.seed.price} coins${p.seed.plusOnly?' · PLUS':''}</text></svg>`),left:x,top:y+180});
 }await sharp({create:{width:900,height:660,channels:4,background:'#91a4a7'}}).composite(pieces).png().toFile(out+`/photo-check-${k+1}.png`);}console.log('45 photo/edge composites rendered');})().catch(e=>{console.error(e);process.exitCode=1;});
