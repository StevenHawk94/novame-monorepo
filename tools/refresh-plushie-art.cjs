// User-approved 2026-11-07 offline normalization. No generative redraw or runtime image processing.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {sharp}=require('../apps/mobile/plugins/branding-assets.cjs');
const SIZE=512,TOP=16,SEAT=416,ALPHA=16;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const adjacent=(p,w,h)=>{const x=p%w,y=Math.floor(p/w);return[x?p-1:-1,x<w-1?p+1:-1,y?p-w:-1,y<h-1?p+w:-1];};
function components(data,w,h,transparent){const visited=new Uint8Array(w*h),out=[];
 for(let p=0;p<w*h;p++){if(visited[p]||(data[p*4+3]<ALPHA)!==transparent)continue;const pixels=[p];visited[p]=1;let l=w,t=h,r=0,b=0,border=false;
  for(let i=0;i<pixels.length;i++){const n=pixels[i],x=n%w,y=Math.floor(n/w);l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x+1);b=Math.max(b,y+1);border||=x===0||y===0||x===w-1||y===h-1;
   for(const k of adjacent(n,w,h))if(k>=0&&!visited[k]&&(data[k*4+3]<ALPHA)===transparent){visited[k]=1;pixels.push(k);}}
  out.push({pixels,bounds:[l,t,r,b],border});
 }return out.sort((a,b)=>b.pixels.length-a.pixels.length);
}
function analyze(data,w,h){
 const fg=components(data,w,h,false)[0];assert.ok(fg?.pixels.length>1000,'Missing costume');
 const hole=components(data,w,h,true).find(c=>!c.border&&c.pixels.length>1000&&c.bounds[1]<h*.65);assert.ok(hole,'Missing enclosed face');
 let top=h,seat=0;for(const p of fg.pixels){const x=p%w,y=Math.floor(p/w);if(data[p*4+3]<128)continue;top=Math.min(top,y);if(x>=w*.49&&x<w*.51)seat=Math.max(seat,y+1);}
 assert.ok(seat-top>h*.5,'Invalid mid-leg surface anchor');return{fg,hole,top,seat};
}
function cleanFace(input,w,h){const data=Buffer.from(input),a=analyze(data,w,h),main=new Uint8Array(w*h),inside=new Uint8Array(w*h);for(const p of a.fg.pixels)main[p]=1;for(const p of a.hole.pixels)inside[p]=1;
 const [l,t,r,b]=a.hole.bounds;let removed=0;const clear=p=>{if(data[p*4+3])removed++;data.fill(0,p*4,p*4+4);};
 // Erase only the enclosed empty window and detached specks entirely inside it.
 // Main connected costume (including cream/white collars, hair and ears) is preserved.
 for(let y=t;y<b;y++)for(let x=l;x<r;x++){const p=y*w+x;if(inside[p])clear(p);}
 for(const c of components(data,w,h,false))if(c!==a.fg&&c.pixels.every(p=>!main[p]&&p%w>=l&&p%w<r&&Math.floor(p/w)>=t&&Math.floor(p/w)<b))for(const p of c.pixels)clear(p);
 let frontier=a.hole.pixels,seen=inside.slice();
 for(let step=0;step<3;step++){const next=[];for(const p of frontier)for(const k of adjacent(p,w,h))if(k>=0&&!seen[k]){
   const off=k*4,lo=Math.min(data[off],data[off+1],data[off+2]),hi=Math.max(data[off],data[off+1],data[off+2]);
   if(data[off+3]>0&&lo>=235&&hi-lo<=20){seen[k]=1;clear(k);next.push(k);}
  }frontier=next;}
 return{data,removed,sourceTop:a.top,sourceSeat:a.seat,sourceFace:a.hole.bounds};
}
async function normalize(bytes){const {data,info}=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true}),w=info.width,h=info.height,clean=cleanFace(data,w,h);
 const ratio=(SEAT-TOP)/(clean.sourceSeat-clean.sourceTop),nw=Math.round(w*ratio),nh=Math.round(h*ratio),left=Math.round(SIZE/2-nw/2),top=Math.round(TOP-clean.sourceTop*ratio);
 const resized=await sharp(clean.data,{raw:{width:w,height:h,channels:4}}).resize(nw,nh,{kernel:'lanczos3'}).png().toBuffer();
 const cut={left:Math.max(0,-left),top:Math.max(0,-top),width:Math.min(nw,SIZE-left)-Math.max(0,-left),height:Math.min(nh,SIZE-top)-Math.max(0,-top)};
 assert.ok(cut.width>0&&cut.height>0);const piece=await sharp(resized).extract(cut).png().toBuffer();
 const buffer=await sharp({create:{width:SIZE,height:SIZE,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite([{input:piece,left:Math.max(0,left),top:Math.max(0,top)}]).webp({lossless:true,effort:6}).toBuffer();
 const decoded=await sharp(buffer).ensureAlpha().raw().toBuffer(),a=analyze(decoded,SIZE,SIZE);let l=SIZE,t=SIZE,r=0,b=0;
 for(let p=0;p<SIZE*SIZE;p++)if(decoded[p*4+3]>=12){const x=p%SIZE,y=Math.floor(p/SIZE);l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x+1);b=Math.max(b,y+1);}
 assert.ok(Math.abs(a.top-TOP)<=1&&Math.abs(a.seat-SEAT)<=4,'Normalized reference drift '+JSON.stringify({top:a.top,seat:a.seat,sourceTop:clean.sourceTop,sourceSeat:clean.sourceSeat,nw,nh,left,topOffset:top}));assert.ok(b<SIZE,'Feet cropped by canvas');
 return{buffer,art:{width:SIZE,height:SIZE,bounds:[l,t,r,b],photoBounds:a.hole.bounds,surfaceAnchor:[SIZE/2,SEAT]},audit:{sourceCanvas:[w,h],sourceTop:clean.sourceTop,sourceSeat:clean.sourceSeat,sourceFace:clean.sourceFace,scale:ratio,removedFacePixels:clean.removed,top:a.top,seat:a.seat,feet:b,sourceSha256:hash(bytes),sha256:hash(buffer)}};
}
async function run({sourceDir,outputDir}){assert.ok(sourceDir&&outputDir&&path.resolve(sourceDir)!==path.resolve(outputDir),'Keep original sources separate');fs.mkdirSync(outputDir,{recursive:true});const rows=[];
 for(const file of fs.readdirSync(sourceDir).filter(f=>f.endsWith('.webp')).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))){const n=await normalize(fs.readFileSync(path.join(sourceDir,file)));fs.writeFileSync(path.join(outputDir,file),n.buffer);rows.push({file,...n.art,...n.audit});}
 fs.writeFileSync(path.join(outputDir,'normalization.json'),JSON.stringify({canvas:SIZE,top:TOP,seat:SEAT,rows},null,2)+'\n');return rows;
}
module.exports={components,analyze,cleanFace,normalize,run,SIZE,TOP,SEAT};
if(require.main===module)run({sourceDir:process.argv[2],outputDir:process.argv[3]}).then(rows=>console.log(JSON.stringify({normalized:rows.length,removedFacePixels:rows.reduce((n,r)=>n+r.removedFacePixels,0),canvas:SIZE,top:TOP,surfaceY:SEAT}))).catch(e=>{console.error(e);process.exitCode=1;});
