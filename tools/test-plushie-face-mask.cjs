const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{createRequire}=require('node:module');
const {load}=require('./lifecycle-test-utils.cjs'),{faceMask,generate}=require('./generate-plushie-face-masks.cjs');
const masks=require('../apps/mobile/src/lib/generated/plushie-face-masks.json');
const lib=load('apps/mobile/src/lib/plushie-face-mask.ts',{'./generated/plushie-face-masks.json':masks});
const file='apps/mobile/src/lib/burrow-art-assets.ts',imports=Object.fromEntries([...fs.readFileSync(file,'utf8').matchAll(/require\((['"])(.*?)\1\)/g)].map(m=>[m[2],path.resolve(path.dirname(file),m[2])]));
const art=load(file,imports);
const toys=art.BURROW_ART.couple_dolls;
test('an empty plushie slot stays empty while legacy portraits retain their first art ordinal',()=>{
 assert.equal(art.burrowArtForItem(undefined,'couple_dolls'),null);
 assert.equal(art.burrowArtFor('couple_dolls',1).name,'Pink Bunny');
});
const {plushieFacePaintBounds}=load('apps/mobile/src/lib/plushie-face-paint-bounds.ts',{'./generated/plushie-face-masks.json':require('../apps/mobile/src/lib/generated/plushie-face-masks.json')});
const sharp=createRequire(createRequire(path.resolve('apps/api/package.json')).resolve('next/package.json'))('sharp');
test('all 45 alpha-derived masks cover every existing face pixel and zero exterior transparent pixels',async()=>{
 assert.equal(Object.keys(masks).length,45);let leaky=0;
 for(const toy of toys){
  const bytes=fs.readFileSync(toy.source),mask=lib.plushieFaceMask(toy);assert.ok(mask,toy.name);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),mask.sourceSha256,'bundled image bytes remain unchanged');
  const paintBounds=plushieFacePaintBounds(toy);
  const {data,info}=await sharp(bytes).ensureAlpha().raw().toBuffer({resolveWithObject:true}),shape=faceMask(data,info.width,info.height,paintBounds);
  const svg=Buffer.from(`<svg width="${mask.width}" height="${mask.height}"><path d="${mask.path}" fill="white"/></svg>`);
  const raster=await sharp(svg).ensureAlpha().raw().toBuffer();const [l,t,r,b]=paintBounds;let oldLeaks=0;
  for(let y=t;y<b;y++)for(let x=l;x<r;x++){
   const p=y*info.width+x,a=raster[((y-t)*mask.width+x-l)*4+3];
   if(shape.face[p])assert.equal(a,255,`${toy.name} face was cut at ${x},${y}`);
   if(!shape.face[p]&&data[p*4+3]<16){oldLeaks++;assert.equal(a,0,`${toy.name} exposed background at ${x},${y}`);}
  }
  if(oldLeaks)leaky++;
 }
 assert.ok(leaky>0,'exercise costumes with exterior gaps; none may show photo pixels');
 assert.equal(await generate(),fs.readFileSync('apps/mobile/src/lib/generated/plushie-face-masks.json','utf8'));
});
test('geometry is only applied to the matching costume canvas and photo bounds',()=>{
 const toy=toys.find(t=>t.name==='Super Hero');assert.ok(lib.plushieFaceMask(toy));
 assert.equal(lib.plushieFaceMask({...toy,width:600}),null);
 assert.equal(lib.plushieFaceMask({...toy,photoBounds:[0,0,100,100]}),null);
 assert.equal(lib.plushieFaceMask({...toy,name:'Unknown'}),null);
});
test('white seam overlay touches only near-white pixels connected to the face; all other costume bytes/contours remain original',async()=>{
 let pixels=0;
 for(const toy of toys){
  const {data,info}=await sharp(toy.source).ensureAlpha().raw().toBuffer({resolveWithObject:true}),shape=faceMask(data,info.width,info.height,plushieFacePaintBounds(toy));
  assert.equal(masks[toy.name].edgePath,shape.edgePath);
  for(let p=0;p<shape.fringe.length;p++)if(shape.fringe[p]){
   const rgb=[data[p*4],data[p*4+1],data[p*4+2]];assert.ok(Math.min(...rgb)>=235);assert.ok(Math.max(...rgb)-Math.min(...rgb)<=20);
   assert.ok(data[p*4+3]>0);pixels++;
  }
 }
 // A cleaned source may have zero fringe; the synthetic test below guarantees
 // the seam generator still covers real white edges and excludes exterior whites.
});
test('all costumes cover their complete enclosed transition pixels without changing source identity',async()=>{
 const toy=toys.find(t=>t.name==='Pink Bunny');
 assert.ok(lib.plushieFaceMask(toy));
 const {data,info}=await sharp(toy.source).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const shape=faceMask(data,info.width,info.height,plushieFacePaintBounds(toy));
 const [l,t,r,b]=toy.photoBounds,[pl,pt,pr,pb]=plushieFacePaintBounds(toy);let covered=0;
 for(let p=0;p<shape.mask.length;p++)if(shape.mask[p]){
  const x=p%info.width,y=Math.floor(p/info.width);
  assert.ok(x>=pl&&x<pr&&y>=pt&&y<pb,'no transition mask is truncated by its photo view');
  if(x<l||x>=r||y<t||y>=b){assert.ok(data[p*4+3]>=16);covered++;}
 }
 assert.ok(covered>0);
 for(const other of toys.filter(a=>a!==toy)){
  const {data,info}=await sharp(other.source).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const bounds=plushieFacePaintBounds(other),shape=faceMask(data,info.width,info.height,bounds),[l,t,r,b]=bounds;
  for(let p=0;p<shape.mask.length;p++)if(shape.mask[p]||shape.fringe[p]){
   const x=p%info.width,y=Math.floor(p/info.width);assert.ok(x>=l&&x<r&&y>=t&&y<b,`${other.name} transition cropped`);
  }
  assert.ok(bounds[0]>=other.photoBounds[0]-3&&bounds[1]>=other.photoBounds[1]-3);
  assert.ok(bounds[2]<=other.photoBounds[2]+3&&bounds[3]<=other.photoBounds[3]+3);
 }
 assert.equal(plushieFacePaintBounds({...toy,width:600}),toy.photoBounds,'different artwork cannot inherit this inset');
 assert.equal(plushieFacePaintBounds({...toy,photoBounds:[0,0,100,100]})[0],0);
 const geometry=load('apps/mobile/src/lib/burrow-doll-face.ts',{'./burrow-art-assets':{BURROW_ART:{couple_dolls:toys}},'./room-photo-crop':{FRAME_PHOTO_BOUNDS:[]},'./plushie-face-paint-bounds':{plushieFacePaintBounds}});
 assert.deepEqual(Array.from(geometry.dollFaceBounds(toy)),Array.from(plushieFacePaintBounds(toy)));
 const localized=fs.readFileSync('apps/mobile/src/components/burrow/localized-toy.tsx','utf8');
 assert.match(localized,/\$\{faceBounds\.join\(','\)\}/,'a cached old geometry cannot hide the fixed composite');
});
test('native mask clips only SVG primitives, keeps shared photo resolver and fingertip-free camera placeholder',()=>{
 let seq=0;const jsx=(type,props)=>({type,props});const {PlushieFaceMask}=load('apps/mobile/src/components/burrow/plushie-face-mask.tsx',{
  react:{useId:()=>':id'+(++seq)+':'},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View'},
  'react-native-svg':{__esModule:true,default:'Svg',ClipPath:'ClipPath',Defs:'Defs',G:'G',Rect:'Rect',SvgXml:'SvgXml',Image:'SvgImage',Path:'Path'},
  '@/lib/plushie-face-mask':lib,
  '@/lib/use-room-photo-uri':{useRoomPhotoResource:photo=>({uri:photo?'file:///private-face.jpg':null})},
  '@/lib/room-photo-placeholder-art':{roomPhotoPlaceholderSvg:()=>'<svg/>'},
 });
 const asset=toys.find(t=>t.name==='Super Hero');
 const a=PlushieFaceMask({asset,photo:{id:'photo',updatedAt:'version'},width:80,height:70}),b=PlushieFaceMask({asset,placeholder:true});
 const [defs,group]=a.props.children,id=defs.props.children.props.id;
 assert.equal(group.type,'G');assert.equal(group.props.clipPath,`url(#${id})`);
 const face=group.props.children.find(x=>x?.type==='SvgImage');assert.equal(face.props.href.uri,'file:///private-face.jpg');
 assert.equal(face.props.width,80);assert.equal(face.props.height,70);
 assert.ok(b.props.children[1].props.children.some(x=>x?.type==='SvgXml'));
 const crop=PlushieFaceMask({asset,sourceUri:'draft',imageRect:{x:-5,y:2,width:120,height:140}}).props.children[1].props.children.find(x=>x?.type==='SvgImage');
 assert.equal(crop.props.x,-5);assert.equal(crop.props.height,140);assert.equal(crop.props.href.uri,'draft');
 assert.notEqual(id,b.props.children[0].props.children.props.id);
 assert.equal(lib.plushieFaceMask(asset).edgePath,'','the HD opening does not need a white seam overlay');
 const styled=PlushieFaceMask({asset:{...asset,softFaceEdge:true},sourceUri:'draft',edgeOnly:true});
 const feather=styled.props.children[3].props.children;
 const contour=lib.plushieFaceMask(asset).featherPath;
 assert.match(contour,/^M[^M]+z$/,'one exterior contour, not the rows used to fill the portrait');
 assert.ok(feather.every(item=>item.props.d===contour&&item.props.fill==='none'));
});
test('Skia restores the original face clip before costume, then covers a white seam when present',async()=>{
 const ts=require('typescript'),vm=require('node:vm'),source=fs.readFileSync('apps/mobile/src/components/burrow/localized-toy.tsx','utf8');
 const ast=ts.createSourceFile('toy.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const fn=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='composeTexture').getText(ast),calls=[];
 const canvas={clear(){},scale(){},save:()=>calls.push('save'),restore:()=>calls.push('restore'),clipPath:(_p,op)=>calls.push(['clip',op]),drawImageRect:()=>calls.push('face'),drawImage:()=>calls.push('costume')};
 const previous=require('../catalog/approvals/plushie-portrait-2026-11-08.json').rows.find(row=>row.title==='Super Hero');
 const {data,info}=await sharp(`apps/admin/public/shop-art/${previous.sha256.slice(0,24)}.webp`).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const legacyMask=faceMask(data,info.width,info.height,previous.afterArt.photoBounds);
 assert.ok(legacyMask.edgePath,'exercise the original nonempty white seam');
 const image={makeNonTextureImage(){return this;}},context={exports:{},plushieFaceMask:asset=>asset.legacy?legacyMask:lib.plushieFaceMask(asset),dollFaceBounds:a=>a.photoBounds,ClipOp:{Intersect:1},
  Skia:{Color:x=>x,Paint:()=>({}),Path:{MakeFromSVGString:d=>({offset:(x,y)=>calls.push(['offset',x,y])})},Surface:{Make:()=>({getCanvas:()=>canvas,flush(){},makeImageSnapshot:()=>image})}}};
 vm.runInNewContext(ts.transpileModule(fn+';exports.compose=composeTexture;',{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
 const asset=toys.find(t=>t.name==='Super Hero');assert.equal(context.exports.compose({}, {width:()=>512,height:()=>512},asset,100),image);
 const offset=['offset',asset.photoBounds[0]+100,asset.photoBounds[1]+100];
 assert.deepEqual(calls,['save',offset,['clip',1],'face','restore','costume']);
 calls.length=0;
 const old={...previous.afterArt,legacy:true};
 assert.equal(context.exports.compose({}, {width:()=>512,height:()=>512},old,100),image);
 const legacyOffset=['offset',old.photoBounds[0]+100,old.photoBounds[1]+100];
 assert.deepEqual(calls,['save',legacyOffset,['clip',1],'face','restore','costume',
  'save',legacyOffset,['clip',1],'face','restore']);
});

test('synthetic white fringe remains covered without touching an exterior white accent',()=>{
 const w=64,h=64,data=Buffer.alloc(w*h*4);
 for(let y=4;y<60;y++)for(let x=4;x<60;x++){const p=(y*w+x)*4;data[p]=data[p+1]=data[p+2]=80;data[p+3]=255;}
 for(let y=12;y<44;y++)for(let x=16;x<48;x++)data[(y*w+x)*4+3]=0;
 for(const [x,y]of [[48,24],[49,24],[50,24],[4,24]]){const p=(y*w+x)*4;data[p]=data[p+1]=data[p+2]=255;}
 const s=faceMask(data,w,h,[14,10,52,46]);
 for(const x of [48,49,50])assert.equal(s.fringe[24*w+x],1);
 assert.equal(s.fringe[24*w+4],0);assert.equal(s.fringe[24*w+51],0);
});
