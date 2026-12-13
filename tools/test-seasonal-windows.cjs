const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const {load}=require('./lifecycle-test-utils.cjs');
const file='apps/mobile/src/lib/burrow-art-assets.ts',source=fs.readFileSync(file,'utf8');
const art=load(file,Object.fromEntries([...source.matchAll(/require\((['"])(.*?)\1\)/g)].map(m=>[m[2],path.resolve(path.dirname(file),m[2])])));
const layout=load('apps/mobile/src/lib/burrow-home-layout.ts'),model=load('apps/mobile/src/lib/burrow-map-model.ts');
const jsx=(type,props,key)=>({type,props,key});
const catalog=require('../catalog/burrow-shop-products.json').products;
const historical=catalog.filter(p=>p.category==='windows'&&p.status==='retired'&&p.art)
 .map(p=>({...p.art,name:p.title,source:path.resolve('apps/mobile/assets',p.art.file)}));
const limited=require('../catalog/holiday-limited-2026-red-gold-gingerbread.json').filter(p=>p.category==='windows')
 .map(p=>({...p,name:p.title,source:path.resolve('apps/mobile/assets/burrow-webp/holiday-limited-shop',p.file)}));
const allFrames=[...art.BURROW_ART.windows,...limited,...historical];
const artworkSource=fs.readFileSync('apps/mobile/src/components/burrow/window-artwork.tsx','utf8');
test('37 named frame products exclude all eight landscape assets and resolve by stable frame identity',()=>{
 assert.equal(art.BURROW_ART.windows.length,37);assert.equal(art.BURROW_ART.windows[0].windowFrameKey,'Classic_Walnut');
 const folder='apps/mobile/assets/burrow-webp/room decoration/windows',files=fs.readdirSync(folder).filter(f=>f.endsWith('.webp'));
 const frames=art.BURROW_ART.windows;
 assert.equal(historical.length,0);assert.equal(limited.length,2);
 assert.equal(new Set(frames.map(a=>a.windowFrameKey)).size,37);
 assert.deepEqual(Array.from(frames,a=>path.basename(a.source)).sort(),files.filter(f=>!/^(Spring|Summer|Autumn|Winter)_(Day|Night)\.webp$/.test(f)).sort());
 for(const frame of frames){
  assert.equal(frame.name,frame.windowFrameKey.replaceAll('_',' '));assert.equal(frame.width,512);assert.equal(frame.height,512);
  assert.equal(art.burrowArtForItem({category:'windows',metadata:{windowFrameKey:frame.windowFrameKey,artOrdinal:999}}),frame);
 }
 assert.equal(new Set(Object.values(art.HOME_WINDOW_LANDSCAPES).flatMap(Object.values)).size,8);
});
test('both 512-square layers share one unchanged window anchor on short, ordinary and wide phone screens',()=>{
 const components=load('apps/mobile/src/components/burrow/window-artwork.tsx',{
  react:{memo:x=>x},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{absoluteFillObject:{position:'absolute',left:0,top:0,right:0,bottom:0}}},
  './burrow-image':{Image:'Image'},'react-native-svg':{default:'Svg',Path:'Path',ClipPath:'ClipPath',Defs:'Defs',G:'G'},'@/lib/burrow-art-assets':art,'@/lib/burrow-home-layout':layout,'@/lib/use-burrow-environment':{useBurrowEnvironment:()=>({season:'autumn',period:'day'})},
 });
 const placement=layout.HOME_ART_PLACEMENTS.find(p=>p.slot==='window');
 assert.equal(placement.x,121);assert.equal(placement.anchorY,836);assert.equal(placement.visibleWidth,252);assert.equal(placement.anchor,'bottom');
 for(const scale of [320/900,390/900,430/900])for(const frame of allFrames){
  const style=layout.homeAnchoredBox(frame,placement,scale),ratio=style.width/frame.width;
  assert.ok(Math.abs(style.top+frame.bounds[3]*ratio-836*scale)<1e-9);
  assert.ok(Math.abs(style.left+35*ratio-121*scale)<1e-9,'same source-canvas left anchor for every frame');
  const tree=components.WindowArtwork({asset:frame,landscape:art.HOME_WINDOW_LANDSCAPES.autumn.day,style});
  assert.equal(tree.props.style,style);assert.equal(style.width,style.height);
  const [back,pane,front,legacy]=tree.props.children;
  assert.equal(pane.props.mode,'room');assert.equal(back.props.source,art.HOME_WINDOW_LANDSCAPES.autumn.day);assert.equal(front.props.source,frame.source);
  assert.equal(Boolean(legacy),frame.windowFrameKey.startsWith('Cross_'));
  if(legacy){
   const [panes,jambs]=legacy.props.children;
   assert.equal(panes.length,2);assert.equal(jambs.length,2);
   assert.ok(panes.every(slice=>slice.props.source===back.props.source&&slice.props.mode==='room'));
   assert.ok(jambs.every(slice=>slice.props.source===frame.source&&slice.props.sampleTop>314));
  }
  if(frame.windowFrameKey==='Treehouse_Walnut')assert.equal(back.props.style.left,(2/5.12)+'%');
  else assert.equal(back.props.style,front.props.style);
  if(!historical.includes(frame)){
   assert.ok(artworkSource.includes(frame.windowFrameKey+":'"+pane.props.color+"'"),frame.name+' explicit finish');
  }
  assert.equal(back.props.contentFit,'fill');assert.equal(front.props.contentFit,'fill');
  const message=components.WindowArtwork({asset:frame,landscape:back.props.source,style,mode:'message'}).props.children[1];
  assert.equal(message.type(message.props).props.children.props.children.props.opacity,.6);
 }
});
test('all current, limited and archived pixel combinations and message shading cover each opening without external spill',async()=>{
 const sharp=createRequire(require.resolve('next/package.json',{paths:[path.resolve('apps/api')]}))('sharp');
 async function alpha(file){const {data,info}=await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(info.width,512);assert.equal(info.height,512);return Uint8Array.from({length:512*512},(_,i)=>data[i*4+3]);}
 const scenes=await Promise.all(Object.values(art.HOME_WINDOW_LANDSCAPES).flatMap(Object.values).map(alpha));
 const shadePath=artworkSource.match(/const shadeOpening='([^']+)'/)[1];
 const shade=await alpha(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><path d="${shadePath}"/></svg>`));
 for(const a of scenes)assert.deepEqual(a,scenes[0],'all eight scenes must have identical transparent geometry');
 for(const frame of allFrames){const a=await alpha(frame.source),outside=new Uint8Array(a.length),queue=[];
  const add=i=>{if(!outside[i]&&a[i]<10){outside[i]=1;queue.push(i);}};
  for(let x=0;x<512;x++){add(x);add(511*512+x);}for(let y=0;y<512;y++){add(y*512);add(y*512+511);}
  for(let k=0;k<queue.length;k++){const i=queue[k],x=i%512,y=Math.floor(i/512);if(x)add(i-1);if(x<511)add(i+1);if(y)add(i-512);if(y<511)add(i+512);}
  // The open spaces between the decorative leaves show the wall. Flood just the
  // connected pane here so enclosed leaf cutouts retain exterior treatment.
  if(['Treehouse_Birch','Treehouse_Oak'].includes(frame.windowFrameKey)){
   const pane=new Uint8Array(a.length),work=[292*512+256];pane[work[0]]=1;
   for(let k=0;k<work.length;k++)for(const next of [work[k]-1,work[k]+1,work[k]-512,work[k]+512]){
    if(a[next]<10&&!pane[next]){pane[next]=1;work.push(next);}
   }
   for(let i=0;i<a.length;i++)if(a[i]<10&&!pane[i])outside[i]=1;
  }
  let shadeGaps=0,shadeLeaks=0;
  for(let i=0;i<a.length;i++){
   if(outside[i]&&shade[i]>=128)shadeLeaks++;
   if(!outside[i]&&a[i]<10&&shade[i]<128)shadeGaps++;
  }
  assert.equal(shadeGaps,0,frame.name+' shade gaps');assert.equal(shadeLeaks,0,frame.name+' shade spill');
  for(const scene of scenes){let holes=0,leaks=0,gaps=0;for(let i=0;i<a.length;i++){
   const sceneIndex=frame.windowFrameKey==='Treehouse_Walnut'?i-2:i;
   if(outside[i]&&scene[sceneIndex]>=128)leaks++;
   if(!outside[i]&&a[i]<10){holes++;if(scene[sceneIndex]<128)gaps++;}
  }assert.ok(holes>50000,frame.name);assert.equal(leaks,0,frame.name+' outside leak');assert.equal(gaps,0,frame.name+' unfilled hole');}
 }
});
test('window period and season follow the same profile timezone/month/hemisphere rules as Home',()=>{
 const components=load('apps/mobile/src/components/burrow/window-artwork.tsx',{
  react:{memo:x=>x},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{}},'./burrow-image':{Image:'Image'},
  'react-native-svg':{default:'Svg',Path:'Path',ClipPath:'ClipPath',Defs:'Defs',G:'G'},
  '@/lib/burrow-art-assets':art,'@/lib/burrow-home-layout':layout,'@/lib/use-burrow-environment':{useBurrowEnvironment:()=>environment},
 });let environment;
 for(const country of ['US','AU'])for(let month=0;month<12;month++)for(const hour of [5,6,17,18]){
  environment=model.burrowMapEnvironment(Date.UTC(2026,month,15,hour),'UTC',country);
  const tree=components.SeasonalWindowArtwork({asset:art.BURROW_ART.windows[0],style:{width:100,height:100}});
  assert.equal(tree.props.landscape,art.HOME_WINDOW_LANDSCAPES[environment.season][environment.period]);
 }
 const src=fs.readFileSync('apps/mobile/src/components/burrow/home-art-scene.tsx','utf8');
 assert.match(src,/landscape=\{HOME_WINDOW_LANDSCAPES\[environment.season\]\[environment.period\]\}/);
});
test('Admin shows every frame at its matching identity with the shared landscape, never a blank cutout or scene product',()=>{
 const registry=require('../apps/admin/src/generated/shop-art.json');
 const pricing=load('apps/admin/src/lib/burrow-shop-pricing.js',{'../generated/shop-art.json':registry});
 assert.equal(registry.categories.windows.filter(Boolean).length,37);
 for(const frame of art.BURROW_ART.windows){
  const preview=pricing.shopPreview({category:'windows',metadata:{windowFrameKey:frame.windowFrameKey,artOrdinal:999}});
  assert.equal(preview.name,frame.name);assert.ok(preview.landscapeUrl);assert.ok(fs.existsSync('apps/admin/public'+preview.landscapeUrl));
 }
 assert.equal(pricing.shopPreview({category:'windows',metadata:{artOrdinal:1}}),null,'deleted ordinal-only rows cannot masquerade as a new frame');
});
