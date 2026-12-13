const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const{load,deferred,flush}=require('./lifecycle-test-utils.cjs');
const{SURPRISE_COLLECTION}=load('packages/domain/src/surprise-collection.ts');
test('22 fixed scenes produce finite, repeatable drawing commands with balanced save/restore at all timeline boundaries',()=>{
 const{drawSurpriseCollection}=load('apps/mobile/src/lib/surprise-collection-draw.ts');
 const draw=(mode,time)=>{let depth=0;const commands=[];const target={save(){depth++;commands.push(['save']);},restore(){assert.ok(depth>0);depth--;commands.push(['restore']);},label(...a){commands.push(['label',...a]);}};
 const ctx=new Proxy(target,{get(t,key){if(key in t)return t[key];return(...args)=>{for(const a of args)if(typeof a==='number')assert.ok(Number.isFinite(a),`${mode} ${time} ${String(key)}`);commands.push([key,...args]);};},set(t,key,value){if(typeof value==='number')assert.ok(Number.isFinite(value));commands.push([key,value]);t[key]=value;return true;}});
 drawSurpriseCollection(ctx,{width:()=>400,height:()=>512},time,mode);assert.equal(depth,0);assert.ok(commands.length>1);return JSON.stringify(commands);};
 for(let mode=0;mode<22;mode++)for(const t of[0,.01,.5,1,2,3,4,5,6,10,60,600])assert.equal(draw(mode,t),draw(mode,t));
});
test('Side Quest counts each heart at the peak without skipping the descent', () => {
 const {drawSurpriseCollection} = load('apps/mobile/src/lib/surprise-collection-draw.ts');
 const sample = (time) => {
  let lastY, avatarY, hearts;
  const ctx = new Proxy({
   translate(_x, y) { lastY = y; },
   drawImage() { avatarY = lastY; },
   label(value) { if (value.startsWith('HEARTS')) hearts = value; },
  }, {get(target, key) { return target[key] ?? (() => {}); }});
  drawSurpriseCollection(ctx, {width: () => 400, height: () => 512}, time, 10);
  return {avatarY, hearts};
 };
 for (const [index, caughtAt] of [2.1, 3.34, 4.58].entries()) {
  const before = sample(caughtAt - 1 / 60);
  const peak = sample(caughtAt);
  const after = sample(caughtAt + 1 / 60);
  const midDescent = sample(caughtAt + 0.15);
  const landed = sample(caughtAt + 0.29);
  assert.equal(before.hearts, `HEARTS  ${index} / 3`);
  assert.equal(peak.hearts, `HEARTS  ${index + 1} / 3`);
  assert.ok(Math.abs(peak.avatarY - before.avatarY) < 1, `jump ${index + 1} jumps at the catch`);
  assert.ok(after.avatarY < midDescent.avatarY && midDescent.avatarY < landed.avatarY);
  assert.ok(Math.abs(after.avatarY - before.avatarY) < 0.01);
  assert.equal(landed.avatarY, 434);
 }
});
test('current collection IDs, frames and supplied icons have exact one-to-one identity',()=>{
 assert.equal(SURPRISE_COLLECTION.length,53);assert.deepEqual(Array.from(SURPRISE_COLLECTION,x=>x.id),Array.from({length:53},(_,i)=>i+10));assert.equal(new Set(SURPRISE_COLLECTION.map(x=>x.frame)).size,53);
 const manifest=require('../catalog/burrow-shop-products.json');for(const a of SURPRISE_COLLECTION){const p=manifest.products.find(p=>p.id==='surprise:'+a.frame);assert.equal(p.title,a.name);assert.equal(p.metadata.animationId,a.id);assert.equal(p.seed.price,a.id>=32?100:200);assert.equal(p.seed.plusOnly,false);assert.equal(p.status,'retired');assert.equal(p.art,null);assert.equal(p.asset.file,undefined);}
 require('./surprise-head-catalog-test-utils.cjs')();
});
test('the removed segmentation module and its models are excluded from native builds',()=>{
 assert.equal(fs.existsSync('apps/mobile/modules/surprise-head'),false);
 assert.doesNotMatch(fs.readFileSync('apps/mobile/ios/Podfile.lock','utf8'),/SurpriseHead|MediaPipeTasksVision/);
 const frame=fs.readFileSync('apps/mobile/src/lib/surprise-studio-frame.ts','utf8');
 const art=require('../apps/mobile/src/lib/studio-frame-art.json');
 const sources=fs.readFileSync('apps/mobile/src/lib/surprise-frame-sources.ts','utf8');
 for(const [,id,file] of sources.matchAll(/'([^']+)':require\('([^']+)'\)/g))
   assert.equal(art[id],fs.readFileSync(require('node:path').resolve('apps/mobile/src/lib',file),'utf8'),id);
 assert.match(frame,/clipPath\(path/);assert.match(frame,/Skia\.SVG\.MakeFromString\(frameArt\[frame\.id\]\)/);assert.match(frame,/canvas\.drawSvg\(art,/);
 const camera=fs.readFileSync('apps/mobile/src/components/burrow/surprise-camera.tsx','utf8');
 assert.match(camera,/studioFrameArt\(frame\)/);
 assert.equal(fs.existsSync('apps/mobile/assets/surprise-studio/frames/native'),false);
 assert.deepEqual(fs.readdirSync('apps/mobile/assets/surprise-studio').filter(name=>/^face.*\.svg$/.test(name)),[]);
});
test('draft sandbox relocation changes only generated file addresses, never immutable intent or arbitrary paths',()=>{
 const map=new Map(),api=load('apps/mobile/src/lib/surprise-api.ts',{'expo-file-system/legacy':{},'expo-crypto':{},'./api':{},'./async-lifecycle':{},'./storage':{storage:{getString:k=>map.get(k)}},'@/shared/storage/keys':{kSurpriseDraft:{name:'draft'}},'@/shared/storage/artifacts':{SURPRISE_DRAFT_DIRECTORY:'file:///new/Documents/burrow-surprise-drafts/'},'./session-lifecycle':{},'./coin-reward-store':{},'./surprise-history-cache':{},'./surprise-media-cache':{}});
 const name='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp',draft={userId:'A',partnerId:'B',pairVersion:'v',key:'immutable-key',frame:'head_bedazzled',animationId:10,expectedPrice:200,locked:true,photoUri:'file:///old/Documents/burrow-surprise-drafts/'+name,audioUri:'https://unrelated/audio'};
 const next=api.normalizeSurpriseDraftFiles(draft);assert.equal(next.photoUri,'file:///new/Documents/burrow-surprise-drafts/'+name);assert.deepEqual({...next,photoUri:draft.photoUri},draft);
 for(const uri of['file:///other/private-photo.webp','file:///old/burrow-surprise-drafts/../secret','https://example/burrow-surprise-drafts/'+name])assert.equal(api.normalizeSurpriseDraftFiles({...draft,photoUri:uri}).photoUri,uri);
 map.set('draft',JSON.stringify(draft));assert.equal(api.readSurpriseDraft('A','B','v').photoUri,next.photoUri);assert.equal(api.readSurpriseDraft('C','B','v'),null);
});
test('generated catalog publication is embedded in the one atomic Surprise migration, with no broad publisher',()=>{
 const pub=fs.readFileSync('catalog/generated/surprise-head-publication.sql','utf8'),migration=fs.readFileSync('supabase/migrations/20261105000311_surprise_head_collection.sql','utf8');const body=pub.slice(pub.indexOf('do $surprise_catalog$'),pub.lastIndexOf('commit;'));assert.ok(migration.includes(body));assert.doesNotMatch(body,/publish_burrow_shop_catalog_v1|adventure_reward|wallet|subscriptions|delete from/);assert.match(migration,/retire_legacy_surprise_history_v2/);
});

test('the 21 added scenes draw deterministically and all static paths are prepared for the active scene',()=>{
 const {drawSurpriseLoveCollection}=load('apps/mobile/src/lib/surprise-love-collection-draw.ts');
 const {prepareSurpriseLovePaths}=load('apps/mobile/src/lib/surprise-love-paths.ts',{
  '@shopify/react-native-skia':{Skia:{Path:{MakeFromSVGString:source=>source}}},
 });
 const durations=[7,7,10.5,7,6.72,8.38,4,9.8,3.3,10.55,6.4,8.3,4.8,4.5,5,7.6,6,4.5,8.8,7.28,.3];
 const loops=new Set([4,5,6,7,8,10,18,19,20]);
 const portrait={width:()=>400,height:()=>512};
 for(const [mode,duration] of durations.entries()){
  const paths=prepareSurpriseLovePaths(mode);
  const run=(time,still=false)=>{
   let depth=0;
   const commands=[];
   const path=(id)=>{
    if(typeof id==='number')assert.ok(paths[id],`Missing prepared path ${id} for scene ${mode}`);
    return id;
   };
   const target={
    save(){depth++;commands.push(['save']);},
    restore(){assert.ok(depth>0);depth--;commands.push(['restore']);},
    svgPath:path,
    fill(id){path(id);commands.push(['fill',id]);},
    stroke(id){path(id);commands.push(['stroke',id]);},
    createRadialGradient(){return {addColorStop(){}};},
   };
   const ctx=new Proxy(target,{
    get(t,key){return t[key]??((...args)=>{
     for(const a of args)if(typeof a==='number')assert.ok(Number.isFinite(a),`Scene ${mode}, ${time}, ${String(key)}`);
     commands.push([key,...args]);
    });},
    set(t,key,value){commands.push([key,value]);return true;},
   });
   drawSurpriseLoveCollection(ctx,portrait,time,mode,still);
   assert.equal(depth,0);
   assert.ok(commands.length>1);
   return JSON.stringify(commands);
  };
  for(const t of [0,.01,duration*.25,duration*.5,duration*.75,duration-.01,duration,duration+.11,duration+1.21,60])
   assert.equal(run(t),run(t));
  assert.equal(run(0,true),run(60,true));
  if(mode===4){
   const commands=JSON.parse(run(0));
   const caption=commands.findIndex(([op,text])=>op==='fillText'&&text==='omw to annoy you');
   assert.ok(caption>=0);
   assert.deepEqual(commands[caption+2],['moveTo',179,57]);
   assert.equal(commands[caption+8][0],'fill');
  }
  assert.notEqual(run(0),run(duration*.65));
  if(loops.has(mode)&&mode!==5)assert.equal(run(0),run(duration));
  if(!loops.has(mode))assert.notEqual(run(0),run(duration+1.21));
 }
});

test('the expanded capability is exactly the previous 580 products plus the 21 new Surprise IDs',()=>{
 const release=require('../packages/domain/src/generated/shop-catalog-release.json');
 const previous='37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622';
 const existing=release.clients[previous];
 assert.equal(existing.length,580);
 const added=SURPRISE_COLLECTION.filter(row=>row.id>=32&&row.id<53).map(row=>'surprise:'+row.frame);
 const expanded=release.clients['9dd1e529c91b7dfab2c15436c47e4f81a0a6b669accd31a422cd28a851deca7b'];
 assert.deepEqual([...expanded].sort(),[...existing,...added].sort());
 const seasonal=SURPRISE_COLLECTION.filter(row=>row.id>=53).map(row=>'surprise:'+row.frame);
 assert.equal(seasonal.length,10);
 const seasonalRelease='aae1f07fed6add8e412959958fb37fef6ebfe57e07754a2a503a6c25338628ec';
 assert.deepEqual([...release.clients[seasonalRelease]].sort(),[...expanded,...seasonal].sort());
 assert.ok(added.every(id=>!existing.includes(id)));
 const admin=require('../apps/admin/src/generated/shop-art.json');
 for(const id of [...added,...seasonal])assert.equal(admin.products[id].preview,null);
});

test('new Surprise scenes cover tall and short viewports without scaling their foreground independently',()=>{
 const {fitSurpriseLoveScene,drawSurpriseLoveCollection}=load('apps/mobile/src/lib/surprise-love-collection-draw.ts');
 const portrait={width:()=>400,height:()=>512};
 function sample(mode,time,width,height){
  const viewport=fitSurpriseLoveScene(width,height,mode),clips=[],fills=[],flameBases=[];
  let top=0, heightScale=1;
  const ctx=new Proxy({fillRect(...rect){fills.push({color:this.fillStyle,rect});},rect(...rect){clips.push(rect);},translate(_x,y){top=y;},scale(_x,y){heightScale=y;},svgPath(path){if(typeof path==='string'&&path.startsWith('M4 100'))flameBases.push(Math.round(top+100*heightScale));return path;},createRadialGradient(){return {addColorStop(){}};}},{get(t,key){return t[key]??(()=>{});}});
  drawSurpriseLoveCollection(ctx,portrait,time,mode,false,viewport);
  return {viewport,clips,fills,flameBases};
 }
 for(const [width,height] of [[360,800],[384,576]])for(let mode=0;mode<21;mode++){
  const {viewport:v,clips,fills}=sample(mode,1,width,height);
  const [left,top,w,h]=fills[0].rect;
  assert.equal(left,-v.insetX);assert.equal(top,-v.insetY);
  assert.ok(Math.abs(w*v.scale-width)<1e-8&&Math.abs(h*v.scale-height)<1e-8);
  const bleed=mode===5||mode===6||mode===8?v.insetY:0;
  assert.equal(clips[0][1],-bleed);
  assert.equal(clips[0][3],v.sceneHeight+2*bleed);
 }
 const arrest=sample(9,3,360,800);
 assert.deepEqual(arrest.fills.slice(0,2).map(fill=>fill.color),['#233f40','#456b63']);
 assert.deepEqual([1,4,7].map(t=>sample(7,t,360,800).fills[0].color),['#f5c394','#c1dbca','#aaa5d4']);
 assert.deepEqual([1,4,7].map(t=>sample(7,t,360,800).fills[1].color),['#b57b7b','#849b8c','#e2a28e']);
 assert.equal(sample(15,3,360,800).fills[1].color,'#cdb8dd');
 assert.deepEqual(sample(16,3,360,800).fills.slice(0,2).map(fill=>fill.color),['#8fcbe8','#b9927f']);
 const flameBases=[229,229,229,229,276,276,276,374,374,374,374];
 for(const height of [640,800])assert.deepEqual(sample(6,2,360,height).flameBases,flameBases);
});

test('Little Love Delivery anchors the bottom of wide and tall portraits to the cart lip',()=>{
 const {drawSurpriseLoveCollection}=load('apps/mobile/src/lib/surprise-love-collection-draw.ts');
 for(const height of [180,400,512,1000])for(const t of [1.3,3,8]){
  const positions=[];
  const ctx=new Proxy({translate(x,y){positions.push([x,y]);},drawImage(_img,_x,y,_w,h){
   const [,center]=positions.at(-1);
   assert.ok(center+y+h>=405&&center+y+h<=413);
   assert.ok(h<=150+1e-8);
  }},{get(target,key){return target[key]??(()=>{});}});
  let drawn=0;
  const drawImage=ctx.drawImage;
  ctx.drawImage=(...args)=>{drawn++;drawImage(...args);};
  drawSurpriseLoveCollection(ctx,{width:()=>400,height:()=>height},t,18,false);
  assert.equal(drawn,1);
  assert.equal(positions.at(-1)[0],positions.at(-2)[0]);
  assert.equal(positions.at(-1)[1],402);
 }
});

test('ten seasonal scenes use the supplied portrait and render deterministic bounded timelines',()=>{
 const data=load('apps/mobile/src/lib/surprise-seasonal-data.ts');
 const vectors=load('apps/mobile/src/lib/surprise-seasonal-vectors.ts');
 const {drawSurpriseSeasonalScene}=load('apps/mobile/src/lib/surprise-seasonal-draw.ts',{
  './surprise-seasonal-data':data, './surprise-seasonal-vectors':vectors,
 });
 const portrait={width:()=>400,height:()=>512,id:'portrait'};
 const art=Array.from({length:3},(_,i)=>({width:()=>1024,height:()=>2048,id:i}));
 const vectorScenes=new Set([0,8,9]);
 const durations=[5.4,2.08,2.08,2.08,2.08,2.9,7.74,2.65,3.65,2.4];
 function draw(scene,time,still=false,insetY=83,head=portrait){
  const commands=[];
  let depth=0;
  const context=new Proxy({
   save(){depth++;commands.push(['save']);},
   restore(){assert.ok(depth>0);depth--;commands.push(['restore']);},
   createRadialGradient(){return {addColorStop(){}};},
   svgPath(value){return value;},
  },{
   get(target,key){return target[key]??((...args)=>{
    for(const arg of args)if(typeof arg==='number')assert.ok(Number.isFinite(arg),`${scene} ${time} ${String(key)}`);
    commands.push([key,...args.map(arg=>arg?.id??arg)]);
   });},
   set(target,key,value){target[key]=value;commands.push([key,value]);return true;},
  });
  drawSurpriseSeasonalScene(context,head,vectorScenes.has(scene)?[]:art,scene,time,still,{insetX:0,insetY});
  assert.equal(depth,0);
  assert.ok(commands.some(([key,,y,,h])=>key==='fillRect'&&y===-insetY&&h>=400*16/9+2*insetY));
  if(vectorScenes.has(scene)){
   assert.ok(commands.every(([op,id])=>(op!=='drawImage'&&op!=='drawImageRegion')||id==='portrait'));
  }
  return JSON.stringify(commands);
 }
 const directArt=fs.readFileSync('apps/mobile/src/lib/surprise-seasonal-assets.ts','utf8');
 for(const deleted of ['autumn-lettering','universe-sky','universe-sprites','sorry-room','sorry-lettering']){
  assert.ok(!directArt.includes(`/${deleted}.webp`));
  assert.ok(!fs.existsSync(`apps/mobile/assets/burrow-webp/surprise-room/seasonal-scenes/${deleted}.webp`));
 }
 const universe=JSON.parse(draw(8,4));
 const universeFills=universe.filter(([op])=>op==='fill').map(([,id])=>id);
 for(const [id] of vectors.seasonArtworkPaths[8])assert.ok(universeFills.includes(id));
 assert.ok(JSON.parse(draw(0,4)).some(([op,id])=>op==='fill'&&id===vectors.FALLING_LETTERING));
 assert.ok(JSON.parse(draw(9,1)).some(([op,id])=>op==='fill'&&id===vectors.SORRY_LETTERING));
 for(const [scene,duration] of durations.entries()){
  for(const time of [0,.01,.3,1,duration*.62,duration,duration+1.1,60,600])assert.equal(draw(scene,time),draw(scene,time));
  assert.match(draw(scene,duration,true),/portrait/);
  assert.notEqual(draw(scene,0),draw(scene,duration*.62));
  if([1,2,3,4,9].includes(scene))assert.equal(draw(scene,0),draw(scene,duration));
  else assert.notEqual(draw(scene,duration+.31),draw(scene,duration+1.1));
 }
 for(const insetY of [0,83,170]){
  const christmas=JSON.parse(draw(3,0,false,insetY));
  assert.deepEqual(christmas.find(([op,x])=>op==='translate'&&x>0),['translate',941/2,1672/2+228/2]);
  for(const [time,arms] of [[0,25],[1,24]]){
   const sorry=JSON.parse(draw(9,time,false,insetY));
   assert.ok(sorry.some(([op,x,y])=>op==='moveTo'&&x===277&&y<=-insetY*941/400));
   const head=sorry.findIndex(([op,id])=>op==='drawImage'&&id==='portrait');
   assert.deepEqual(sorry[head].slice(2),[-122,-156.16,244,312.32]);
   const pivot=sorry.findIndex(([op,x])=>op==='translate'&&x===276);
   for(const limb of [23,arms]){
    const stroke=sorry.findIndex(([op,path])=>op==='stroke'&&path===limb);
    assert.ok(pivot<stroke&&stroke<head);
   }
  }
 }
 const square=JSON.parse(draw(9,1,false,83,{...portrait,height:()=>400}));
 assert.deepEqual(square.find(([op,id])=>op==='drawImage'&&id==='portrait').slice(2),[-122,-122,244,244]);
 function sorryPose(time,head){
  const commands=JSON.parse(draw(9,time,false,83,head));
  const start=commands.findIndex(([op,x])=>op==='translate'&&x===276);
  const transforms=commands.slice(start,start+5);
  const toScene=point=>transforms.reduceRight(([x,y],[op,a,b])=>op==='translate'
   ?[x+a,y+b]:[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)],point);
  const [_,footX,footY]=transforms[2];
  return {foot:toScene([footX,footY]),head:toScene([0,0]),lean:transforms[3][1]};
 }
 for(const aspect of [.5,.8,1,1.3]){
  const head={...portrait,width:()=>400*aspect,height:()=>400};
  const rest=sorryPose(0,head);
  for(const time of [.4,.62,.84,1.1,1.6,2.1,2.2,2.4]){
   const pose=sorryPose(time,head);
   assert.deepEqual(pose.foot,rest.foot);
   if(time>.4&&time<2.2){
    assert.ok(pose.head[0]>rest.head[0]&&pose.head[1]>rest.head[1]);
    assert.ok(pose.lean>0&&pose.lean<=.08);
   }else assert.deepEqual(pose,rest);
  }
 }
});
