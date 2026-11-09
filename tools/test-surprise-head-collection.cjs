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
 assert.equal(SURPRISE_COLLECTION.length,22);assert.deepEqual(Array.from(SURPRISE_COLLECTION,x=>x.id),Array.from({length:22},(_,i)=>i+10));assert.equal(new Set(SURPRISE_COLLECTION.map(x=>x.frame)).size,22);
 const manifest=require('../catalog/burrow-shop-products.json');for(const a of SURPRISE_COLLECTION){const p=manifest.products.find(p=>p.id==='surprise:'+a.frame);assert.equal(p.title,a.name);assert.equal(p.metadata.animationId,a.id);assert.equal(p.seed.price,200);assert.equal(p.seed.plusOnly,false);assert.ok(fs.existsSync('apps/mobile/assets/'+p.asset.file));}
 require('./surprise-head-catalog-test-utils.cjs')();
});
test('native module packages pinned local models on both platforms and excludes build-time annotation processors only',()=>{
 const base='apps/mobile/modules/surprise-head/';const sources=require('../'+base+'model-sources.json');
 const expected={'face_landmarker.task':'64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff','selfie_multiclass.tflite':'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0'};
 for(const[name,hash]of Object.entries(expected))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(base+'ios/Models/'+name)).digest('hex'),hash);
 const gradle=fs.readFileSync(base+'android/build.gradle','utf8'),pod=fs.readFileSync(base+'ios/SurpriseHead.podspec','utf8');assert.match(gradle,/tasks-vision:0\.10\.29/);assert.match(gradle,/auto-value/);assert.match(gradle,/ios\/Models/);assert.match(pod,/Models\//);assert.ok(sources);
 assert.match(gradle, /consumerProguardFiles 'consumer-rules\.pro'/);
 const consumerRules = fs.readFileSync(base + 'android/consumer-rules.pro', 'utf8');
 assert.match(consumerRules, /-keepclassmembers class com\.google\.mediapipe\.\*\* extends com\.google\.protobuf\.GeneratedMessageLite\s*\{\s*<fields>;/);
 assert.match(consumerRules, /-keepclassmembers class com\.google\.protobuf\.Any\s*\{\s*<fields>;/);
 assert.match(consumerRules, /-keep class com\.google\.mediapipe\.framework\.MediaPipeException\s*\{\s*<init>\(int, java\.lang\.String\);\s*<init>\(int, byte\[\]\);/);
 assert.match(consumerRules, /-keep class com\.google\.mediapipe\.framework\.ProtoUtil\$SerializedMessage\s*\{\s*java\.lang\.String typeName;\s*byte\[\] value;/);
 assert.doesNotMatch(consumerRules, /-dont(?:shrink|obfuscate|optimize)/);
 for(const file of[base+'ios/SurpriseHeadModule.swift',base+'android/src/main/java/com/burrow/surprisehead/SurpriseHeadModule.kt']){const s=fs.readFileSync(file,'utf8');assert.match(s,/multiple_faces/);assert.match(s,/no_face/);assert.match(s,/cancelled/);assert.doesNotMatch(s,/https?:\/\//);}
});
function cutoutHarness(pending){let epoch=1,identity,cancelled=0;const deleted=[],encodes=[];let available=true;
 const api=load('apps/mobile/src/lib/surprise-head-cutout.ts',{'expo':{requireOptionalNativeModule:()=>available?{cutout:()=>pending?.promise??Promise.resolve({uri:'head.png',width:300,height:600}),cancel:()=>cancelled++}:null},'expo-file-system/legacy':{makeDirectoryAsync:async()=>{},deleteAsync:async u=>deleted.push(u)},'expo-image-manipulator':{SaveFormat:{WEBP:'webp'},manipulateAsync:async(...a)=>{encodes.push(a);return{uri:'final.webp',width:256,height:512};}},'expo-crypto':{randomUUID:()=> 'uuid'},'./session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>identity=fn},'@/shared/storage/artifacts':{SURPRISE_DRAFT_DIRECTORY:'file:///draft/',waitForSurpriseCleanup:async()=>{}},'./async-lifecycle':{withDeadline:p=>p}});
 return{...api,deleted,encodes,cancels:()=>cancelled,unavailable(){available=false;},change(){epoch++;identity();}};
}
test('head preview returns native PNG without blocking on WebP conversion and keeps caller ownership',async()=>{const h=cutoutHarness();const result=await h.cutoutSurpriseHead('source.jpg');assert.equal(result.uri,'head.png');assert.equal(h.encodes.length,0);assert.deepEqual(h.deleted,[]);});
test('a retired account cannot encode/publish late head output and missing native build is actionable',async()=>{const pending=deferred(),h=cutoutHarness(pending),work=h.cutoutSurpriseHead('source.jpg');await flush();h.change();pending.resolve({uri:'head.png',width:512,height:512});await assert.rejects(work,/cancelled/);assert.equal(h.encodes.length,0);const old=cutoutHarness();old.unavailable();await assert.rejects(old.cutoutSurpriseHead('photo'),/head_native_rebuild_required/);assert.match(old.surpriseHeadError(Error('head_native_rebuild_required')),/latest app build/);});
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
