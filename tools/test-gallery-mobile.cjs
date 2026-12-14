const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs/promises');
const {randomUUID,createHash}=require('node:crypto');
const {load}=require('./lifecycle-test-utils.cjs');
const sharp=require(require.resolve('sharp',{paths:['./apps/api']}));
const model=load('apps/mobile/src/lib/gallery-model.ts');
test('center crop, special date recurrence, leap year validation, capture date fallback and visitor content',()=>{
 assert.equal(model.photoDay({DateTimeOriginal:'2019:02:23 01:02:03'}),'2019-02-23');
 assert.equal(model.photoDay({DateTimeOriginal:'2022:02:29'},new Date(2026,11,7)),'2026-12-07');
 assert.equal(model.validDay('2024-02-29'),true);
 assert.equal(model.occasion('2019-12-07',{anniversary:'2016-12-07',birthdayLow:'1992-12-07',birthdayHigh:'1993-12-07'}),'Anniversary · Birthday');
 assert.equal(model.validLabel('🌷'.repeat(15)),true);
 assert.equal(model.validLabel('🌷'.repeat(16)),false);
 for(const [w,h] of [[13000,1],[1,13000],[300,300]]){
  const size=model.galleryRows([{width:w,height:h,special:true}],370,572,1,2,1).cards[0];
  assert.ok(size.width+24<=179.001 && size.height<=310 && size.width/size.height<=2.01 && size.width/size.height>=.49);
 }
 assert.equal(model.compliments.length,40);
 assert.equal(new Set(model.compliments).size,40);
 assert.ok(model.compliments.some(c=>c.includes('💗')));
 assert.ok(model.compliments.every(c=>c.split(' ').length<=2));
});
test('Continuous rows preserve chronology, plaque clearance, gap, aspect and stable neighbors',()=>{
 const photo=(r,i,special=false)=>({width:r,height:1,key:String(i),special});
 const ratios=[.2,9/16,.75,.8,1,4/3,16/9,3];
 const fixtures=[...ratios.map(r=>Array(24).fill(r)),ratios,Array.from({length:100},(_,i)=>ratios[i%8])];
 for(const series of fixtures)for(const mode of ['plain','special','mixed']){
  const photos=series.map((r,i)=>photo(r,i,mode==='special'||mode==='mixed'&&i%3===0));
  for(const [w,h] of [[320,468],[375,590],[390,740],[430,810],[390,900],[512,660]]){
   const {scale:s,wallHeight,lamps}=model.galleryScene(w,h);
   assert.deepEqual([...lamps],[w*.25,w*.75]);
   for(const font of [1,1.3]){
    const edge=Math.round(s*6)/3;
    const arrange=(input,prev)=>model.galleryRows(input,w,wallHeight,s,edge,font,prev);
    const {cards,pages,length,layout}=arrange(photos);
    assert.deepEqual([...cards].map(p=>p.i),photos.map((_,i)=>i));
    assert.equal(new Set(pages.flat().map(p=>p.i)).size,photos.length);
    assert.deepEqual(arrange(photos,layout).cards,cards);
    for(const row of [0,1]){
     const line=cards.filter(p=>p.row===row);
     assert.ok(line.length);
     line.forEach((p,i)=>{
      assert.ok(p.height>0&&Math.abs(p.width/p.height-model.galleryAspect(photos[p.i]))<1e-6);
      assert.ok(p.top>=94*s-1e-6&&p.top+p.fullHeight<=wallHeight-78*s+1e-6);
      assert.ok(p.footprint>=p.width+12*edge&&p.left+p.footprint<=length);
      assert.equal(p.top,line[0].top);
      if(i)assert.ok(Math.abs(p.left-line[i-1].left-line[i-1].footprint-22*s)<1e-6);
      for(let k=Math.floor(p.left/w);k*w<p.left+p.footprint;k++)assert.ok(pages[k].includes(p));
     });
    }
    const bottom=Math.max(...cards.filter(p=>!p.row).map(p=>p.top+p.fullHeight));
    assert.ok(cards.find(p=>p.row).top-bottom>=24*s-1e-6);
   }
  }
 }
 const feature=model.galleryRows([photo(1,1,true),photo(1.5,2),photo(1,3)].map(p=>({...p,caption:'Birthday'})),370,572,1,2,1).cards;
 assert.ok(feature[0].width>feature[2].width*1.15);
 const photos=Array.from({length:20},(_,i)=>photo([2,.6,1.2,.8][i%4],i));
 const arrange=(input,prev)=>model.galleryRows(input,370,572,1,2,1,prev);
 const {cards,layout}=arrange(photos);
 for(const input of [[photo(.6,'new'),...photos],photos.filter((_,i)=>i!==10),photos.map((p,i)=>i===10?photo(.6,'new-ratio'):p)]){
  const result=arrange(input,layout);
  const unchanged=result.cards.filter(c=>cards[+input[c.i].key]?.row===c.row);
  assert.ok(unchanged.length>=14,unchanged.length);
 }
 assert.equal(model.galleryAspect({width:9,height:21}),9/16);
 assert.equal(model.galleryAspect({width:21,height:9}),16/9);
 assert.equal(model.galleryAspect({width:21,height:9,ratio:.75}),.75);
 assert.equal(model.photoDay({DateTimeOriginal:'0000:00:00',DateTimeDigitized:'2019:12:31 23:59:00'}),'2019-12-31');
 assert.equal(model.photoDay({DateTimeOriginal:'2000-01-01T00:02:01+12:00'}),'2000-01-01');
 const timeline=[{taken:'2010-01-01',published:'2026-01-01'},{taken:'2021-01-01',published:'2021-01-01'}];
 assert.equal(timeline.sort(model.compareExhibits)[0].taken,'2021-01-01');
 for(const aspect of [.2,.6,1,1.5,3])for(const zoom of [.3,1,3,6])for(const x of [-2,0,3]){
  const rect=model.galleryCrop(120,200,aspect,{zoom,x,y:-x});
  assert.ok(rect.left<=0&&rect.top<=0&&rect.width+rect.left>=119.999&&rect.height+rect.top>=199.999);
  assert.ok(Math.abs(rect.width/rect.height-aspect)<.00001);
  const half=model.galleryCrop(60,100,aspect,rect.crop);
  assert.ok(Math.abs(half.left*2-rect.left)<.00001&&Math.abs(half.top*2-rect.top)<.00001);
 }
});
test('real compressed images, interrupted upload, idempotent retry, two account caches, private archive and clean-device recovery',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'gallery-clients-'));
 const a=randomUUID(),b=randomUUID(),c=randomUUID(),objects=new Map(),published=new Map(),reserved=new Map(),dead=new Set();
 const cachedFrameId=randomUUID();
 const exif={DateTimeOriginal:'1999:08:19 07:34:00'};
 const src=path.join(root,'source.jpg');
 await sharp({create:{width:2800,height:1900,channels:3,background:'#315a83'}}).jpeg().toFile(src);
 let chosen=[{uri:src,width:2800,height:1900,exif},{uri:src,width:2800,height:1900,exif}];
 let firstPair=false;
 let loseResponse=true,uploads=0,offline=false,serverDates={anniversary:'2009-08-19'};
 function phone(owner,device){
  const storage=new Map();let gen='ab',epoch=2;
  const localRoot=path.join(root,device)+'/';
  const base={
   EncodingType:{Base64:'base64'},getInfoAsync:async file=>fs.stat(file).then(x=>({exists:true,size:x.size}),()=>({exists:false})),
   makeDirectoryAsync:p=>fs.mkdir(p,{recursive:true}),deleteAsync:p=>fs.rm(p,{force:true}),copyAsync:({from,to})=>fs.copyFile(from,to),
   moveAsync:({from,to})=>fs.rename(from,to),readAsStringAsync:f=>fs.readFile(f,'base64'),
   downloadAsync:async(id,p)=>{await fs.writeFile(p,objects.get(id));return {status:200};}
  };
  const imports={
   'expo-file-system/legacy':base,'react-native':{Image:{getSize:async p=>{const {width,height}=await sharp(p).metadata();return {width,height};}}},
   'expo-image-picker':{launchImageLibraryAsync:async()=>({canceled:false,assets:chosen})},
   'expo-image-manipulator':{SaveFormat:{JPEG:'jpg'},manipulateAsync:async(f,[action],options)=>{
     const uri=path.join(root,randomUUID()+'.jpg');const {width,height}=await sharp(f).resize(action.resize).jpeg({quality:Math.round(options.compress*100)}).toFile(uri);
     return {uri,width,height};
   }},
   'expo-crypto':{randomUUID,CryptoDigestAlgorithm:{SHA256:'sha256'},digestStringAsync:async(_,s)=>createHash('sha256').update(s).digest('hex')},
   'base64-arraybuffer':{decode:s=>Buffer.from(s,'base64')},'@/shared/storage/artifacts':{BURROW_ROOM_PHOTO_DIRECTORY:localRoot,waitForRoomPhotoCleanup:async()=>{}},
   '@/shared/storage/keys':{kGallery:{keyFor:s=>s}},'./gallery-scope':{galleryScope:()=>gen,galleryDisplayScope:()=>gen,cachedGalleryFrameVersion:()=>undefined},'./gallery-model':model,
   './session-lifecycle':{sessionEpoch:()=>epoch,sessionUserId:()=>owner},'./journal-photos':{readJournalPhoto:async()=>null},
   './burrow-room-photo-cache':{cachedRoomPhotoUri:p=>p?.id===cachedFrameId?src:null,verifyPhotoFile:async p=>{await sharp(p).stats();}},
   './storage':{storage:{getString:s=>storage.get(s),set:(k,v)=>storage.set(k,v)}},
   './supabase':{supabase:{storage:{from:()=>({uploadToSignedUrl:async(id,_,bytes)=>{
    if(objects.has(id))return {error:{message:'already exists'}};
    uploads++;objects.set(id,bytes);return {};
   }})}}},
   './api':{apiClient:{post:async(_,msg)=>{
    assert.equal(msg.owner,owner);assert.equal(msg.generation,gen);
    if(offline)throw Error('offline');
    if(msg.action==='setup')return {dates:serverDates=msg.dates};
    if(msg.action==='date')return {dates:serverDates={...serverDates,[msg.key]:msg.date}};
    if(msg.action==='photoDate'){
     const item=published.get(msg.id);assert.ok(item);item.taken=msg.taken;return {taken:msg.taken};
    }
    if(msg.action==='removed')return {ids:msg.ids.filter(id=>dead.has(id)),
      datesById:Object.fromEntries(msg.ids.filter(id=>published.has(id)).map(id=>[id,published.get(id).taken]))};
    if(msg.action==='list')return {firstPair,items:[...published.values()].filter(p=>p.generation===gen&&!dead.has(p.id)),remaining:49,dates:serverDates};
    if(msg.action==='handoff'){
     if(published.has(msg.id))return {done:true,id:msg.id};
     reserved.set(msg.id,msg);return {id:msg.id,path:msg.id,token:'fixture'};
    }
    if(msg.action==='reserve'){
     const existing=[...published.values()].find(p=>p.fingerprint===msg.fingerprint&&p.generation===gen);
     if(existing)return {done:true,id:existing.id};
     reserved.set(msg.id,msg);return {id:msg.id,path:msg.id,token:'fixture'};
    }
    if(msg.action==='commit'){
     if(loseResponse){loseResponse=false;throw Error('timeout');}
     published.set(msg.id,{...reserved.get(msg.id),published:'2026-12-07T01:00:00Z',source:reserved.get(msg.id).action==='handoff'?'handoff':'import'});return {done:true};
    }
    if(msg.action==='read')return {url:msg.id};
    throw Error(msg.action);
   }}}
  };
  return {open:()=>load('apps/mobile/src/lib/gallery.ts',imports),scope:()=>({generation:gen,epoch,owner}),change:g=>{gen=g;epoch++;}};
 }
 try{
  const A=phone(a,'a'),B=phone(b,'b'),C=phone(c,'c');let client=A.open();
  client.setGalleryTheme(A.scope(),'forest');
  assert.equal(A.open().readArchive(a).theme,'forest');
  assert.equal(B.open().readArchive(b).theme,undefined);
  const roster=client.galleryVisitorSeed(a,new Date(2026,11,31,1));
  assert.equal(roster.until,new Date(2027,0,1).getTime());
  assert.equal(A.open().galleryVisitorSeed(a,new Date(2026,11,31,23,59)).seed,roster.seed);
  const tomorrow=client.galleryVisitorSeed(a,new Date(roster.until));
  assert.notEqual(tomorrow.seed%15,roster.seed%15);
  offline=true;
  const dates={anniversary:'2010-01-01',birthdayLow:'1990-02-01',birthdayHigh:'1991-03-01'};
  client.setDates(A.scope(),'setup',{dates});
  const key=randomUUID(),date={day:'2012-01-15',label:'First trip'};
  client.setDates(A.scope(),'date',{key,date});
  await assert.rejects(client.syncGallery(A.scope()),/offline/);
  client=A.open();
  assert.deepEqual(JSON.parse(JSON.stringify(client.readArchive(a).dates.ab)),{...dates,[key]:date});
  offline=false;await Promise.all([client.syncGallery(A.scope()),client.deliverBatch(A.scope())]);
  assert.deepEqual(JSON.parse(JSON.stringify(serverDates)),{...dates,[key]:date});
  assert.equal(client.readArchive(a).intent.ab,undefined);
  const stamp='2026-12-07T12:00:00Z',day='2026-12-07',recapId=randomUUID();
  published.set(cachedFrameId,{id:cachedFrameId,generation:'ab',source:'frame',published:stamp,taken:day,width:0,height:0});
  const recapFile=client.localPhoto(a,{id:recapId,source:'recap'});
  await fs.mkdir(path.dirname(recapFile),{recursive:true});await fs.copyFile(src,recapFile);
  const privateId=randomUUID(),privateFile=client.localPhoto(a,{id:privateId,source:'recap'});
  await fs.copyFile(recapFile,privateFile);
  await client.rememberSoloGalleryRecap(A.scope(),privateId,stamp,day);
  assert.equal(A.open().readArchive(a).personalRecaps[privateId].local,true);
  const personal=client.readArchive(a).personalRecaps[privateId];
  client.editGalleryPhoto(A.scope(),personal,{day:'2000-01-01'});
  assert.equal(client.galleryPresentation(A.open().readArchive(a),personal).taken,'2000-01-01');
  assert.equal(client.readArchive(a).edits[privateId].pending,undefined);
  assert.equal(client.readArchive(a).items[privateId],undefined);
  assert.equal(B.open().readArchive(b).personalRecaps,undefined);
  await client.rememberGalleryRecap(a,'ab',recapId,stamp,day);
  assert.equal(client.readArchive(a).items[recapId].local,true);
  published.set(recapId,client.readArchive(a).items[recapId]);
  await client.syncGallery(A.scope());
  const localFrame=client.readArchive(a).items[cachedFrameId];
  assert.equal(localFrame.local,true);assert.equal(localFrame.width,2800);
  assert.deepEqual(await fs.readFile(client.localPhoto(a,localFrame)),await fs.readFile(src));
  dead.add(recapId);await client.syncGallery(A.scope());
  await client.rememberGalleryRecap(a,'ab',recapId,stamp,day);
  assert.equal(client.readArchive(a).items[recapId],undefined);
  published.delete(cachedFrameId);published.delete(recapId);
  await client.pickGalleryBatch(A.scope(),50);
  assert.equal(client.readArchive(a).jobs.length,1);
  const job=client.readArchive(a).jobs[0];
  assert.equal(job.taken,'1999-08-19');
  assert.equal(job.width,1600);
  assert.equal(client.readArchive(a).items[job.id].local,true);
  await client.syncGallery(A.scope());
  assert.equal(client.readArchive(a).items[job.id].local,true);
  client.setDates(A.scope(),'date',{key:'anniversary',date:{day:'2015-01-15',label:'Our day'}});
  await Promise.all([client.syncGallery(A.scope()),client.syncGallery(A.scope())]);
  assert.equal(serverDates.anniversary.label,'Our day');
  await assert.rejects(client.deliverBatch(A.scope()),/timeout/);
  client=A.open();await client.deliverBatch(A.scope());assert.equal(uploads,1);assert.equal(client.readArchive(a).jobs.length,0);
  await client.syncGallery(A.scope());
  await client.pickGalleryBatch(A.scope(),50);
  const duplicate=client.readArchive(a).jobs[0];
  assert.notEqual(duplicate.id,job.id);
  await client.deliverBatch(A.scope());
  assert.equal(client.readArchive(a).items[duplicate.id],undefined);
  assert.equal(client.readArchive(a).items[job.id].local,true);
  assert.equal(uploads,1);
  const receiver=B.open();await receiver.syncGallery(B.scope());
  assert.deepEqual(structuredClone(receiver.readArchive(b).dates['ab']),structuredClone(serverDates),'the second member inherits the saved dates');
  const item=receiver.readArchive(b).items[job.id];
  assert.equal(item.local,true);assert.notEqual(receiver.localPhoto(b,item),client.localPhoto(a,item));
  await fs.unlink(receiver.localPhoto(b,item));await B.open().syncGallery(B.scope());
  assert.deepEqual(await fs.readFile(receiver.localPhoto(b,item)),objects.get(job.id));
  const newPhone=phone(b,'new-b').open();await newPhone.syncGallery(B.scope());assert.equal(newPhone.readArchive(b).items[job.id].local,true);
  const before=B.scope();B.change('');await receiver.syncGallery(B.scope());assert.equal(receiver.readArchive(b).items[job.id].local,true);
  await assert.rejects(receiver.syncGallery(before),/pair_changed/);
  C.change('bc');await C.open().syncGallery(C.scope());assert.equal(Object.keys(C.open().readArchive(c).items).length,0);
  offline=true;
  const current=client.readArchive(a).items[job.id];
  client.editGalleryPhoto(A.scope(),current,{day:'2019-03-10',ratio:.75,crop:{x:0,y:.1,zoom:2}});
  await assert.rejects(client.syncGallery(A.scope()),/offline/);
  client=A.open();
  assert.equal(client.galleryPresentation(client.readArchive(a),current).taken,'2019-03-10');
  offline=false;await client.syncGallery(A.scope());
  assert.equal(published.get(job.id).taken,'2019-03-10');
  assert.equal(client.readArchive(a).edits[job.id].pending,undefined);
  await newPhone.syncGallery({owner:b,generation:'ab',epoch:2});
  assert.equal(newPhone.readArchive(b).items[job.id].taken,'2019-03-10');
  assert.equal(client.galleryPresentation(client.readArchive(a),current).crop.zoom,2);
  assert.equal(receiver.galleryPresentation(receiver.readArchive(b),item).crop,undefined);
  client.editGalleryPhoto(A.scope(),current,{hidden:true});
  await client.syncGallery(A.scope());
  assert.ok(client.galleryPresentation(client.readArchive(a),current).hidden);
  assert.ok(!receiver.galleryPresentation(receiver.readArchive(b),item).hidden);
  assert.ok(objects.has(job.id));
  receiver.hideExhibit(B.scope(),job.id);assert.equal(receiver.readArchive(b).items[job.id].hidden,true);
  assert.equal(client.readArchive(a).items[job.id].hidden,undefined);
  dead.add(job.id);await receiver.syncGallery(B.scope());assert.equal(receiver.readArchive(b).items[job.id],undefined);
  A.change('full-batch');B.change('full-batch');chosen=[];
  for(let i=0;i<51;i++){
   const uri=path.join(root,'batch-'+i+'.jpg');
   await sharp({create:{width:180,height:120,channels:3,background:{r:4*i,g:255-4*i,b:5*i}}}).jpeg().toFile(uri);
   chosen.push({uri,width:180,height:120,exif});
  }
  await client.pickGalleryBatch(A.scope(),50);
  assert.equal(client.readArchive(a).jobs.length,50);
  await client.deliverBatch(A.scope());
  assert.equal(client.readArchive(a).jobs.length,0);assert.equal(uploads,51);
  await receiver.syncGallery(B.scope());
  assert.equal(Object.values(receiver.readArchive(b).items).filter(p=>p.generation==='full-batch'&&p.local).length,50);
  A.change('ab');B.change('ab');
  const hiddenId=randomUUID(),hiddenFile=client.localPhoto(a,{id:hiddenId,source:'recap'});
  await fs.copyFile(privateFile,hiddenFile);
  await client.rememberSoloGalleryRecap(A.scope(),hiddenId,stamp,day);
  client.editGalleryPhoto(A.scope(),client.readArchive(a).personalRecaps[hiddenId],{hidden:true});
  firstPair=true;loseResponse=true;
  await client.syncGallery(A.scope());
  assert.ok(objects.has(privateId)&&!objects.has(hiddenId));
  assert.ok(!published.has(privateId));
  await client.syncGallery(A.scope());
  assert.equal(published.get(privateId).taken,'2000-01-01');
  assert.equal(published.get(privateId).source,'handoff');
  assert.equal(client.readArchive(a).personalRecaps[privateId],undefined);
  await receiver.syncGallery(B.scope());
  assert.equal(receiver.readArchive(b).items[privateId].local,true);
  assert.ok(!receiver.readArchive(b).items[hiddenId]);
  assert.equal(uploads,52);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('Gallery keeps shared Recap photos visible across confirmation and restores the missing exhibit for this relationship',async()=>{
 const owner=randomUUID(),peer=randomUUID(),scope={owner,generation:'pair',epoch:1};
 const frame={id:randomUUID(),ownerId:owner,kind:'frame',updatedAt:'2026-12-08T12:00:00Z'};
 const confirmedPhoto=randomUUID(),photoId=randomUUID(),job={owner,scope:owner+':'+peer+':pair',localDate:'2026-12-08',input:{shareToPartner:true,journalPhotoId:photoId}};
 const partnerFrame={...frame,id:randomUUID(),ownerId:peer,updatedAt:'2026-12-08T12:05:00Z'};
 const state={data:{partner:{id:peer},pairVersion:'pair',roomPhotos:[frame,{...frame,id:randomUUID(),kind:'doll'},partnerFrame]}};
 const soloRecovered=[],soloPhoto=randomUUID();
 const restored=[];
 const {useGallerySourcePhotos}=load('apps/mobile/src/lib/gallery-source-photos.ts',{
  './moments-archive':{archivedMoments:scope=>scope===owner+':solo:'?{rows:[{event_type:'adventure_record_saved',actor_id:owner,record:{shared:false,photoId:soloPhoto},created_at:job.localDate,localDate:job.localDate}],hasMore:false}:null},
  react:{useEffect:fn=>fn()},'./gallery-scope':{useGalleryScope:()=>'pair'},
  './burrow-store':{useBurrowSelector:fn=>fn(state)},
  './current-room-photo':load('apps/mobile/src/lib/current-room-photo.ts'),
  './burrow-room-photo-cache':{cachedRoomPhotoUri:p=>p===frame?'file:///home-cache.jpg':p===partnerFrame?'file:///peer-cache.jpg':null},
  './adventure-journal-jobs':{useAdventureJournalJobs:()=>[job,{...job,snapshot:{},input:{...job.input,journalPhotoId:confirmedPhoto}},{...job,owner:peer},{...job,scope:owner+':'+peer+':old'},{...job,blocked:true},{...job,input:{...job.input,shareToPartner:false}}]},
  './gallery':{readArchive:()=>({items:{}}),rememberSoloGalleryRecap:async(s,id)=>{soloRecovered.push([s.owner,id]);},rememberGalleryRecap:async(owner,generation,id)=>{restored.push([owner,generation,id]);},localPhoto:(_,item)=>'file:///journal/'+item.id+'.jpg'}
 });
 const wall=useGallerySourcePhotos(scope,peer);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(soloRecovered,[[owner,soloPhoto]]);
 assert.deepEqual(restored,[[owner,'pair',confirmedPhoto]]);
 assert.equal(wall.length,4);assert.equal(wall[3].id,confirmedPhoto);
 assert.equal(wall[0].uri,'file:///home-cache.jpg');assert.equal(wall[2].id,photoId);
 assert.equal(wall[1].uri,'file:///peer-cache.jpg');
 assert.ok(!useGallerySourcePhotos({...scope,generation:'old'},peer).some(p=>p.uri==='file:///peer-cache.jpg'));
 assert.ok(!useGallerySourcePhotos(scope,randomUUID()).some(p=>p.uri==='file:///peer-cache.jpg'));
 assert.equal(useGallerySourcePhotos({...scope,generation:'solo:'+owner},null,'2026-12-09').length,0);
 assert.equal(useGallerySourcePhotos({...scope,generation:''},peer).length,0);
});

test('warmup prepares only the first visible local columns and stops at a session change',async()=>{
 const owner=randomUUID(),calls=[];
 let epoch=2;
 const items=Object.fromEntries(Array.from({length:12},(_,i)=>[String(i),{
  id:String(i),generation:'ab',local:i!==11,hidden:i===10,taken:'2026-01-'+String(i+1).padStart(2,'0'),
  published:'2026-01-01T00:00:00Z'
 }]));
 const {warmGallery}=load('apps/mobile/src/lib/gallery-warm.ts',{
  './gallery-art':{},'./gallery-model':model,
  '@/lib/session-lifecycle':{sessionUserId:()=>owner,sessionEpoch:()=>epoch},
  '@/lib/gallery':{readArchive:()=>({items,dates:{}}),localPhoto:(id,p)=>id+'/'+p.id,
   galleryPresentation:(_,p)=>p.id==='0'?{...p,taken:'2026-05-01'}:p},
  './prepared-burrow-images':{prepareBurrowImage:async(source,size,thumbnail)=>{
    if(!source)return;
    assert.equal(size,768);assert.equal(thumbnail,true);calls.push(source.uri);
    if(calls.length===5)epoch++;
  }}
 });
 await warmGallery(owner,2);
 assert.deepEqual(calls,['0','9','8','7'].map(id=>owner+'/'+id));
 await warmGallery(owner,2);
 assert.equal(calls.length,5);
 await warmGallery(randomUUID(),3);
 assert.equal(calls.length,5);
});

test('Gallery keeps the same photo geometry across the flexible floor range',()=>{
 const pair=[{width:1,height:1},{width:4,height:3}];
 for(const w of [320,370,390,430]){
  const s=w/370;
  for(const group of [pair,[{width:9,height:16,special:true}]]){
   const frames=h=>{
    const scene=model.galleryScene(w,h);
    assert.equal(scene.lamps.length,2);
    assert.ok(Math.abs(scene.wallHeight-572*s)<1e-6);
    assert.ok(Math.abs(scene.floorHeight-(h-572*s))<1e-6);
    return model.galleryRows(group,w,scene.wallHeight,scene.scale,2*s,1.3).cards;
   };
   assert.deepEqual(frames(690*s),frames(780*s));
  }
 }
});
test('short and extra-tall gallery scenes keep captions above the rail and props on the floor',()=>{
 for(const [w,h] of [[320,468],[375,590],[390,740],[430,810],[390,900],[512,660]]){
  const {scale:s,wallHeight,floorHeight,columns}=model.galleryScene(w,h);
  assert.ok(Math.abs(wallHeight+floorHeight-h)<1e-6);
  assert.ok(floorHeight>=96*s-1e-6&&floorHeight<=220*s+1e-6);
  assert.ok(.76*floorHeight>54*s&&.8*floorHeight>53*s);
  const edge=Math.round(s*6)/3;
  for(const group of [[{width:9,height:16,special:true}],[{width:1,height:1},{width:1,height:1}]]){
   model.galleryRows(group,w,wallHeight,s,edge,1.3).cards.forEach(frame=>{
    assert.ok(frame.top>=94*s);
    assert.ok(frame.top+frame.fullHeight<=wallHeight-78*s+1e-6);
   });
  }
 }
});

test('Gallery benches start at page two, visitors repeat every 11 pages and the entrance walks every ten seconds',()=>{
 for(const photos of [0,1,2,3,4,100]){
  const first=model.galleryAudience(0,photos,0);
  assert.equal(first.bench,false);
  assert.equal(first.walkEvery,10000);
  assert.equal(first.cast.length,!photos?0:photos<=3?1:2);
 }
 for(let seed=0;seed<120;seed++){
  const pages=Array.from({length:11},(_,i)=>model.galleryAudience(i,100,seed));
  assert.deepEqual(pages.map(p=>p.cast.length),[2,1,1,2,1,1,2,1,1,2,1]);
  assert.equal(new Set(pages.flatMap(p=>p.cast)).size,15);
  for(let i=1;i<34;i++){
   const page=model.galleryAudience(i,100,seed);
   assert.ok(page.bench);assert.equal(page.walkEvery,10000);
   assert.deepEqual(page.cast,pages[i%11].cast);
  }
 }
});

test('visitor phrases shuffle all 40 lines and avoid a repeat across refills',()=>{
 const next=model.createVisitorPhrases(()=>0.5);
 const round=()=>Array.from({length:40},()=>next());
 const first=round(),second=round();
 for(const lines of [first,second])assert.deepEqual(new Set(lines),new Set(model.compliments));
 assert.notEqual(first[0],model.compliments[0]);
 assert.notEqual(first.at(-1),second[0]);
 let draws=0;
 const forced=model.createVisitorPhrases(()=>draws++ < 39 ? 0.9999 : 0);
 const lines=Array.from({length:41},()=>forced());
 assert.notEqual(lines[39],lines[40]);
});

test('entrance walks at 2s then every ten seconds with a one-second speech gap, pauses with reduced motion, cleans up on blur',async()=>{
 let now=0,reduce,hook=0,appState,running=0;
 const phrases=[],steps=[],speakers=[],visible=[],layoutUpdates=[],timers=new Set(),cleanup=[];
 const jsx=(type,props)=>({type,props});
 const {GalleryVisitors,visitorViewport}=load('apps/mobile/src/components/burrow/gallery-scenery.tsx',{
  'react/jsx-runtime':{jsx,jsxs:jsx},
  react:{useContext:()=>({}),useMemo:f=>f(),useCallback:f=>f,useState:value=>{
   const index=hook++;
   return [typeof value==="function"?value():value,x=>{if(index===3)phrases.push(x);if(index>4)layoutUpdates.push(x);if(index===4)visible.push(x);if(index===2)speakers.push([now,x]);if(!index&&x.some(Boolean))steps.push([now,x.findIndex(Boolean)]);}];
  }},
  'expo-router':{useFocusEffect:f=>cleanup.push(f())},
  'react-native':{AppState:{currentState:'active',addEventListener:(_,fn)=>{appState=fn;return {remove(){}};}},
   Easing:{linear:x=>x},Animated:{View:'AnimatedView',
    Value:class{interpolate(config){return config;}setValue(v){assert.equal(v,0);}},
    timing:(_,config)=>config,loop:config=>{
     assert.equal(config.duration,533);assert.equal(config.useNativeDriver,true);assert.equal(config.isInteraction,false);
     return {start(){running++;},stop(){running--;}};
    }},
   AccessibilityInfo:{isReduceMotionEnabled:async()=>false,addEventListener:(_,fn)=>{reduce=fn;return {remove(){}};}}},
  'react-native-svg':{},'@/lib/gallery-floor':{},'@/lib/gallery-wall':{},'@/lib/gallery-theme':{},'./burrow-image':{},
  './gallery-visitor-sprite':{GalleryVisitorSprite:'Sprite'},'@/lib/gallery-model':model
 },{setTimeout:(fn,delay)=>{const t={fn,at:now+delay};timers.add(t);return t;},clearTimeout:t=>timers.delete(t)});
 const advance=end=>{
  while(timers.size){
   const t=[...timers].sort((a,b)=>a.at-b.at)[0];
   if(t.at>end)break;
   now=t.at;timers.delete(t);t.fn();
  }
  now=end;
 };
 const viewport=visitorViewport();
 const enter=()=>GalleryVisitors({viewport,page:0,screenWidth:370,cast:[0,1],walkEvery:10000,left:0,width:370,scale:1,floorHeight:100});
 const tree=enter();
 const actor=tree.props.children[0],bubble=actor.props.children[0];
 await Promise.resolve();
 const [label,arrow]=bubble.props.children;
 const sprite=actor.props.children[1];
 assert.equal(actor.props.style.transform,undefined);
 assert.equal(sprite.type,'AnimatedView');assert.equal(sprite.props.children.type,'Sprite');
 assert.equal(sprite.props.style.transformOrigin,'center bottom');
 const pulse=sprite.props.style.transform[1].scaleY;
 assert.deepEqual([...pulse.outputRange],[1,1,.94,.94,1]);
 assert.equal(running,1);
 appState('background');assert.equal(running,0);appState('active');assert.equal(running,1);
 assert.equal(actor.props.style.alignItems,'center');
 assert.equal(bubble.props.style.alignItems,'center');
 assert.equal(bubble.props.style.width,90);
 assert.equal(bubble.props.style.transform,undefined);
 assert.equal(label.props.style.minWidth,undefined);
 assert.equal(arrow.props.style.transform,undefined);
 // Drag through both edges and reverse. No layout or speaker update while
 // the bubble can still be on screen, even during a walking stride.
 for(const x of [0,50,92.5,100,140,149,90,0,-50,-149,0])viewport.scroll(x);
 assert.deepEqual(layoutUpdates,[]);assert.deepEqual(visible,[null]);
 viewport.scroll(150);viewport.scroll(151);viewport.scroll(0);
 viewport.scroll(-150);viewport.scroll(0);
 assert.deepEqual(visible,[null,1,null,0,null]);
 advance(1999);assert.equal(steps.length,0);
 advance(2000);assert.deepEqual(steps,[[2000,1]]);
 viewport.scroll(150);
 advance(2999);assert.equal(phrases.length,0);assert.equal(speakers.at(-1)[1],-1);
 viewport.scroll(0);
 advance(3000);assert.equal(phrases.length,1);assert.equal(speakers.at(-1)[1],1);
 advance(13000);assert.deepEqual(steps.filter(([ms])=>ms%10000===2000),[[2000,1],[12000,0]]);
 viewport.scroll(370);assert.equal(running,0);viewport.scroll(0);assert.equal(running,1);
 const before=steps.length;reduce(true);assert.equal(running,0);advance(23000);assert.equal(steps.length,before);
 assert.equal(phrases.length,3);
 assert.equal(new Set([label.props.children,...phrases]).size,4);
 assert.deepEqual(speakers,[[0,0],[2000,-1],[3000,1],[12000,-1],[13000,0],[22000,-1],[23000,1]]);
 viewport.scroll(370);advance(33000);assert.equal(phrases.length,3);viewport.scroll(0);
 reduce(false);assert.equal(running,1);cleanup.splice(0).forEach(f=>f());assert.equal(timers.size,0);assert.equal(running,0);
 const seen=new Set([label.props.children,...phrases]);
 for(let i=0;i<36;i++){
  hook=0;
  const first=enter().props.children[0].props.children[0].props.children[0].props.children;
  assert.ok(model.compliments.includes(first));assert.ok(!seen.has(first));seen.add(first);
  advance(now+2000); // Blur during the gap must cancel the pending phrase.
  cleanup.splice(0).forEach(f=>f());
 }
 assert.equal(seen.size,40);assert.equal(timers.size,0);
});

test('every theme gives special plaques a darker, readable face independent of the date',()=>{
 const {galleryThemes}=load('apps/mobile/src/lib/gallery-theme.ts',{react:{createContext:x=>x}});
 function light(hex){
  const rgb=hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255)
   .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
 }
 for(const theme of Object.values(galleryThemes)){
  assert.ok(light(theme.plaque)-light(theme.occasionPlaque)>.1,theme.name);
  assert.ok((light(theme.occasionPlaque)+.05)/(light(theme.ink)+.05)>=4.5,theme.name);
 }
});
