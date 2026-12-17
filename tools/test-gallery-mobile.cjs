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
 let firstPair=false,loseEdit=false;
 const styleKeys=[];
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
    if(msg.action==='photoStyle'){
     const item=published.get(msg.id);assert.equal(item.generation,gen);
     styleKeys.push(msg.key);
     item.presentation={...item.presentation,...msg.patch};
     if(msg.patch.hidden)dead.add(msg.id);
     if(loseEdit){loseEdit=false;throw Error('timeout');}
     return {presentation:item.presentation};
    }
    if(msg.action==='removed')return {ids:msg.ids.filter(id=>dead.has(id)),
      stylesById:Object.fromEntries(msg.ids.filter(id=>published.get(id)?.presentation).map(id=>[id,published.get(id).presentation])),
      datesById:Object.fromEntries(msg.ids.filter(id=>published.has(id)).map(id=>[id,published.get(id).taken]))};
    if(msg.action==='list')return {firstPair,items:[...published.values()].filter(p=>p.generation===gen&&
     (!dead.has(p.id)||msg.includeWithdrawn&&p.presentation?.hidden)&&!msg.after),remaining:49,dates:serverDates};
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
  assert.deepEqual(await fs.readFile(recapFile),await fs.readFile(src),'journal original retained');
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
  assert.equal(client.galleryPresentation(client.readArchive(a),current).crop.zoom,2);
  offline=false;loseEdit=true;await client.syncGallery(A.scope());
  client=A.open();await client.syncGallery(A.scope());
  assert.equal(styleKeys.length,2);assert.equal(styleKeys[0],styleKeys[1]);
  assert.equal(published.get(job.id).taken,'2019-03-10');
  assert.equal(client.readArchive(a).edits[job.id].pending,undefined);
  await newPhone.syncGallery({owner:b,generation:'ab',epoch:2});
  assert.equal(newPhone.readArchive(b).items[job.id].taken,'2019-03-10');
  const view=(app,owner)=>{const data=app.readArchive(owner);return app.galleryPresentation(data,data.items[job.id]);};
  assert.equal(view(client,a).crop.zoom,2);
  assert.equal(view(newPhone,b).crop.zoom,2);
  assert.equal(view(newPhone,b).ratio,.75);
  assert.equal(receiver.galleryPresentation(receiver.readArchive(b),item).crop,undefined);
  // A retained wall gets a local overlay even if the last shared copy was framed.
  const saved=phone(b,'retained');
  const retained=saved.open();
  await retained.syncGallery(saved.scope());
  saved.change('bc');
  retained.editGalleryPhoto(saved.scope(),view(retained,b),{ratio:undefined,crop:{x:0,y:0,zoom:3}});
  await retained.syncGallery(saved.scope());
  assert.equal(view(retained,b).ratio,undefined);
  assert.equal(view(retained,b).crop.zoom,3);
  assert.equal(published.get(job.id).presentation.ratio,.75);
  assert.equal(styleKeys.length,2);
  const otherScope={owner:b,generation:'ab',epoch:2};
  newPhone.editGalleryPhoto(otherScope,view(newPhone,b),{ratio:undefined});
  await newPhone.syncGallery(otherScope);await client.syncGallery(A.scope());
  assert.equal(view(client,a).ratio,undefined);assert.equal(view(client,a).crop.zoom,2);
  receiver.hideExhibit(B.scope(),job.id);assert.equal(receiver.readArchive(b).items[job.id].hidden,true);
  assert.equal(client.readArchive(a).items[job.id].hidden,undefined);
  offline=true;
  client.editGalleryPhoto(A.scope(),current,{hidden:true});
  assert.ok(view(A.open(),a).hidden);assert.ok(!view(newPhone,b).hidden);
  offline=false;await client.syncGallery(A.scope());await newPhone.syncGallery(otherScope);
  assert.equal(client.readArchive(a).items[job.id],undefined);
  assert.equal(newPhone.readArchive(b).items[job.id],undefined);
  assert.ok(newPhone.readArchive(b).hiddenSources['ab:'+job.id]);
  assert.ok(objects.has(job.id));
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
  receiver.editGalleryPhoto(B.scope(),receiver.readArchive(b).items[privateId],{hidden:true});
  await receiver.syncGallery(B.scope());await client.syncGallery(A.scope());
  await client.rememberSoloGalleryRecap(A.scope(),privateId,stamp,day);
  assert.equal(client.readArchive(a).personalRecaps[privateId],undefined);
  assert.equal(client.readArchive(a).items[privateId],undefined);
  assert.deepEqual(await fs.readFile(privateFile),await fs.readFile(src));
  published.set(cachedFrameId,{id:cachedFrameId,generation:'ab',source:'frame',published:stamp,taken:day,presentation:{hidden:true}});
  dead.add(cachedFrameId);
  const replacement=phone(b,'new-device'),fresh=replacement.open();
  await fresh.syncGallery(replacement.scope());
  const restored=fresh.readArchive(b);
  assert.equal(restored.items[cachedFrameId],undefined);
  assert.ok(restored.hiddenSources['ab:frame-time:'+Date.parse(stamp)],'Home preview stays withdrawn after reinstall');
  assert.ok(restored.hiddenSources['ab:'+privateId]);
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

test('Gallery benches start at page two, visitors repeat every 11 pages and keep their daily order',()=>{
 for(const photos of [0,1,2,3,4,100]){
  const first=model.galleryAudience(0,photos,0);
  assert.equal(first.bench,false);
  assert.equal(first.cast.length,!photos?0:photos<=3?1:2);
 }
 for(let seed=0;seed<120;seed++){
  const pages=Array.from({length:11},(_,i)=>model.galleryAudience(i,100,seed));
  assert.deepEqual(pages.map(p=>p.cast.length),[2,1,1,2,1,1,2,1,1,2,1]);
  assert.equal(new Set(pages.flatMap(p=>p.cast)).size,15);
  for(let i=1;i<34;i++){
   const page=model.galleryAudience(i,100,seed);
   assert.ok(page.bench);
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

test('Museum uses the supplied title and all 15 single-frame visitors',async()=>{
 const dir='apps/mobile/assets/gallery/';
 const names=(await fs.readdir(dir+'Characters')).filter(n=>n.endsWith('-Back.png'));
 assert.equal(names.length,15);
 const art=await fs.readFile('apps/mobile/src/lib/gallery-art.ts','utf8');
 for(const file of ['Museum-Title.png',...names.map(n=>'Characters/'+n)]){
  assert.ok(art.includes('gallery/'+file+"'"));
  const {width,height}=await sharp(dir+file).metadata();
  assert.deepEqual([width,height],file.startsWith('Museum')?[144,36]:[192,160]);
 }
 assert.doesNotMatch(art,/-idle|-step-|gallery-title/);
});

test('Museum draws distinct left and right pixel shoes for every visitor without flipping the back',async()=>{
 const jsx=(type,props)=>({type,props});
 const visitors=Array.from({length:15},(_,i)=>i);
 const {GalleryVisitorSprite}=load('apps/mobile/src/components/burrow/gallery-visitor-sprite.tsx',{
  react:{},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View'},
  'react-native-svg':{Path:'Path'},'@/lib/gallery-art':{visitors},'./burrow-image':{Image:'Image'},
 });
 for(const index of visitors){
  const frame=pose=>GalleryVisitorSprite({index,pose,scale:1}).props.children;
  assert.ok(!frame(0)[1]);
  for(const pose of [1,2]){
   const [back,shoes]=frame(pose);
   assert.equal(back.props.source,index);
   const paths=shoes.props.children.map(({props})=>`<path d="${props.d}" fill="${props.fill}"/>`).join('');
   const pixels=await sharp(Buffer.from(`<svg width="48" height="40" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`)).ensureAlpha().raw().toBuffer();
   const alpha=(x,y)=>pixels[(48*y+x)*4+3];
   const raised=pose===1?14:32,planted=pose===1?32:14;
   assert.deepEqual([alpha(raised,33),alpha(raised,38)],[255,0]);
   assert.deepEqual([alpha(planted,33),alpha(planted,38)],[0,255]);
  }
 }
});

function audience(){
 let now=100,timer;
 const visitors=load('apps/mobile/src/lib/gallery-visitors.ts',{'./gallery-model':model},{
  Date:{now:()=>now},setTimeout:(fn,delay)=>{assert.ok(!timer);return timer={fn,at:now+delay};},
  clearTimeout:t=>{if(t===timer)timer=undefined;}
 });
 const advance=ms=>{
  const end=now+ms;
  while(timer&&timer.at<=end){
   now=timer.at;const {fn}=timer;timer=undefined;fn();
  }
  now=end;
 };
 return {...visitors,advance,pending:()=>!!timer};
}

test('2–4 steps in either direction stay within 14 design pixels and speech never repeats',()=>{
 const {visitorWalk,visitorSpeech}=audience();
 let seed=735;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const say=visitorSpeech(random);
 let last='',eligible=0,hearts=0,offset=0;
 const counts=new Set(),phrases=new Set();
 for(let i=0;i<30000;i++){
  const w=visitorWalk(offset,random);
  assert.ok(Math.abs(w.to)<=14&&w.to!==offset);
  assert.equal(Math.abs(w.to-offset),5*w.steps);
  assert.ok(w.stepMs>=155&&w.stepMs<=210);
  counts.add(w.steps);offset=w.to;
  const line=say();
  assert.notEqual(last,line);
  if(last!=='♥')eligible++;
  if(line==='♥')hearts++;
  else{
   assert.ok(model.compliments.includes(line)&&!phrases.has(line));
   phrases.add(line);if(phrases.size===40)phrases.clear();
  }
  last=line;
 }
 assert.deepEqual(counts,new Set([2,3,4]));
 assert.ok(Math.abs(hearts/eligible-.15)<.01);
});

test('one clock pauses strides during drag, selects one centered speaker across pages, releases after speech and stops on blur',()=>{
 const {visitorViewport,advance,pending}=audience();
 const viewport=visitorViewport(390,1,()=>0,()=>'Cute!');
 const frames=[],poses=[];
 const add=(page,slot,x,i)=>viewport.register(page,slot,x,f=>{
  frames[i]=f;
  if(i===0&&poses.at(-1)!==f.pose)poses.push(f.pose);
 });
 const remove=[add(0,0,96,0),add(0,1,294,1),add(1,0,600,2)];
 viewport.motion(false);viewport.active(true);
 assert.deepEqual(frames.map(a=>a.breathing),[false,false,false]);
 advance(349);assert.equal(frames[0].pose,0);
 advance(1);assert.equal(frames[0].pose,1);
 advance(62);assert.equal(frames[0].lift,1);
 viewport.scrolling(true);
 const frozen=frames.slice();
 viewport.scroll(90);advance(5000);assert.deepEqual(frames,frozen);
 viewport.scrolling(false);
 advance(248);assert.deepEqual(poses,[0,1,2,0]);
 assert.equal(frames[0].offset,-10);
 advance(640);assert.equal(frames[1].phrase,'Cute!');
 assert.deepEqual(frames.map(a=>a.breathing),[false,true,false]);
 viewport.scrolling(true);assert.ok(frames.every(a=>!a.breathing));
 viewport.scrolling(false);assert.equal(frames[1].breathing,true);
 for(let i=0;i<499;i++){
  advance(10);
  assert.equal(frames[1].pose,0);assert.equal(frames[1].phrase,'Cute!');
  assert.ok(frames.filter(f=>f.pose).length<=1);
 }
 advance(10);assert.equal(frames[1].phrase,'');
 assert.ok(frames.every(a=>!a.breathing));
 advance(549);assert.equal(frames[1].pose,0);
 advance(1);assert.ok(frames[0].pose);assert.equal(frames[1].pose,0); // Still waiting for its neighbor.
 advance(111);assert.ok(frames[1].pose);
 viewport.motion(true);assert.ok(frames.every(a=>!a.pose&&!a.breathing));
 viewport.scrolling(true);viewport.scroll(300);viewport.scrolling(false);
 advance(1339);
 assert.deepEqual(frames.map(a=>a.phrase),['','','Cute!']);
 viewport.active(false);assert.equal(pending(),false);
 viewport.motion(false);viewport.active(true);assert.equal(frames[2].breathing,true);
 viewport.scroll(1200);assert.equal(pending(),false);
 assert.ok(frames.every(f=>!f.breathing&&!f.phrase));
 remove.forEach(fn=>fn());assert.equal(pending(),false);
});

test('short drags preserve the remaining speech time on a stationary screen',()=>{
 const {visitorViewport,advance}=audience();
 const viewport=visitorViewport(390,1,()=>0,()=>'Lovely!');
 let current;
 const leave=viewport.register(0,0,195,f=>{current=f;});
 viewport.active(true);
 advance(1300);
 assert.equal(current.phrase,'Lovely!');
 for(let i=0;i<4;i++){
  advance(1000);viewport.scrolling(true);
  advance(2000);viewport.scrolling(false);
 }
 advance(999);assert.equal(current.phrase,'Lovely!');
 advance(1);assert.equal(current.phrase,'');
 leave();
});

test('bubble stays above native breathing transform and reduced motion and focus clean up the loop',async()=>{
 const visitors=audience(),cleanup=[];
 let running=0,appState,reduce;
 const jsx=(type,props)=>({type,props});
 const {GalleryVisitors,useVisitorViewport}=load('apps/mobile/src/components/burrow/gallery-scenery.tsx',{
  'react/jsx-runtime':{jsx,jsxs:jsx},
  react:{useContext:()=>({}),useMemo:f=>f(),useCallback:f=>f,useEffect:fn=>cleanup.push(fn()),
   useState:value=>[{...value,breathing:true,phrase:'Lovely!'},()=>{}]},
  'expo-router':{useFocusEffect:f=>cleanup.push(f())},
  'react-native':{AppState:{currentState:'active',addEventListener:(_,fn)=>{appState=fn;return {remove(){}};}},
   Easing:{linear:x=>x},Animated:{View:'AnimatedView',
    Value:class{interpolate(config){return config;}setValue(v){assert.equal(v,0);}},
    timing:(_,config)=>config,loop:config=>{
     assert.equal(config.duration,533);assert.equal(config.useNativeDriver,true);assert.equal(config.isInteraction,false);
     return {start(){running++;},stop(){running--;}};
    }},
   AccessibilityInfo:{isReduceMotionEnabled:async()=>false,addEventListener:(_,fn)=>{reduce=fn;return {remove(){}};}}},
  'react-native-svg':{},'@/lib/gallery-floor':{},'@/lib/gallery-wall':{},'@/lib/gallery-theme':{},
  './gallery-visitor-sprite':{GalleryVisitorSprite:'Sprite'},'@/lib/gallery-visitors':visitors
 });
 const viewport=useVisitorViewport(370,1,false);
 const node=GalleryVisitors({viewport,page:0,screenWidth:370,cast:[0,1],left:0,width:370,scale:1,floorHeight:100}).props.children[0];
 const actor=node.type(node.props),[bubble,sprite]=actor.props.children;
 const [label,arrow]=bubble.props.children;
 await Promise.resolve();
 assert.equal(actor.props.style.transform,undefined);
 assert.equal(sprite.type,'AnimatedView');assert.equal(sprite.props.children.type,'Sprite');
 assert.equal(sprite.props.style.transformOrigin,'center bottom');
 assert.deepEqual([...sprite.props.style.transform[1].scaleY.outputRange],[1,1,.94,.94,1]);
 assert.equal(running,1);
 assert.equal(actor.props.style.alignItems,'center');
 assert.equal(bubble.props.style.alignItems,'center');
 assert.equal(bubble.props.style.width,90);
 assert.equal(bubble.props.style.transform,undefined);
 assert.equal(label.props.style.minWidth,undefined);
 assert.equal(arrow.props.style.transform,undefined);
 appState('background');assert.ok(!visitors.pending());appState('active');assert.ok(visitors.pending());
 reduce(true);cleanup.forEach(fn=>fn());assert.equal(running,0);assert.ok(!visitors.pending());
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

test('Museum header stays centered and both popovers keep their own geometry when switching directly',()=>{
 const {hooks}=require('./lifecycle-test-utils.cjs');
 const jsx=(type,props,key)=>({type,props,key});
 const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t?.props?[t,...nodes(t.props.children)]:[];
 for(const width of [320,375,390,430,512]){
  const h=hooks();
  const {GalleryScreen}=load('apps/mobile/src/components/burrow/gallery-screen.tsx',{
   react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
   'react-native':{View:'View',StyleSheet:{create:v=>v}},
   'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47})},
   '@/lib/app-viewport':{useAppViewport:()=>({width,height:844})},
   '@/lib/burrow-store':{useBurrowSelector:f=>f({data:{profile:{id:'user'}}})},
   '@/lib/session-lifecycle':{sessionUserId:()=>'user',sessionEpoch:()=>1},
   '@/lib/gallery-scope':{useGalleryScope:()=>1,useGalleryDisplayScope:()=>'pair'},
   '@/lib/gallery':{readArchive:()=>({dates:{pair:{}},remaining:{},jobs:[],items:{}}),subscribeGalleryArchive:()=>()=>{}},
   '@/lib/gallery-theme':{galleryThemes:{ruby:{}},GalleryThemeContext:{Provider:'Theme'}},
   '@/lib/gallery-model':model,'@/lib/gallery-art':{},'@/lib/gallery-source-photos':{useGallerySourcePhotos:()=>[]},
   'expo-router':{useFocusEffect(){}},'@react-navigation/native':{useIsFocused:()=>true},'react-native-gesture-handler':{},
   '@react-native-community/datetimepicker':{},'@/components/layout/app-modal':{},'@/components/ui/feedback-pressable':{},
   './gallery-photo':{},'./gallery-palette':{GalleryPalette:'Palette'},'./gallery-scenery':{},
   './burrow-image':{},'./frame-photo-flow':{},'./shop-item-price':{},
  });
  const room=GalleryScreen();
  const render=()=>nodes(h.render(()=>room.type(room.props)));
  const button=label=>render().find(n=>n.props.accessibilityLabel===label);
  const options='Gallery options',colors='Gallery colors';
  for(const label of [options,colors,options,options,colors,options,colors,colors]){
   const before=button(label).props;
   before.onPress();
   const tree=render(),menu=label===options;
   const title=tree.find(n=>n.props.children?.props?.accessibilityLabel==='Museum');
   assert.equal(title.props.style.left,0);assert.equal(title.props.style.right,0);
   assert.equal(title.props.style.alignItems,'center');
   const size=title.props.children.props.style;
   assert.equal(size.width,Math.min(144,width*.36)*.85);
   assert.equal(size.height,size.width/4);
   assert.ok((width-size.width)/2>=12+88+width*.015);
   const panels=tree.filter(n=>['themes','menu'].includes(n.key));
   if(before.accessibilityState.expanded){assert.equal(panels.length,0);continue;}
   assert.equal(panels.length,1);
   assert.equal(panels[0].key,menu?'menu':'themes');
   const style=Object.assign({},...panels[0].props.style);
   assert.equal(style.right,12);assert.equal(style.left,undefined);
   assert.equal(style.top,114);
   assert.equal(style.width,menu?Math.min(Math.round(width*.58),237):width-24);
   assert.equal(tree.some(n=>n.type==='Palette'),!menu);
  }
  h.unmount();
 }
});

test('Museum keeps open details live, coalesces private signals and dismisses a withdrawn photo',async()=>{
 const {hooks,clock,flush,deferred}=require('./lifecycle-test-utils.cjs');
 const jsx=(type,props,key)=>({type,props,key});
 const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t?.props?[t,...nodes(t.props.children)]:[];
 const width=390,time=clock();
 for(const scenario of ['live','missing','partner']){
 const initial=deferred();
 let changed,wake,refreshes=0;
 const photo={id:'p',generation:'pair',source:'import',local:true,width:90,height:90,taken:'2026-01-01'};
 let archive={dates:{pair:{anniversary:'2020-01-02'}},remaining:{},jobs:[],items:{p:photo}};
 if(scenario!=='live')archive={...archive,dates:{},items:{}};
  const h=hooks();
  const {GalleryScreen}=load('apps/mobile/src/components/burrow/gallery-screen.tsx',{
   react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
   'react-native':{Platform:{OS:scenario==='live'?'ios':'android'},AppState:{currentState:'active',addEventListener:()=>({remove(){}})},View:'View',StyleSheet:{create:v=>v}},
   'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47})},
   '@/lib/app-viewport':{useAppViewport:()=>({width,height:844})},
   '@/lib/burrow-store':{useBurrowSelector:f=>f({data:{profile:{id:'user'},partner:{id:'other'}}})},
   '@/lib/session-lifecycle':{sessionUserId:()=>'user',sessionEpoch:()=>1},
   '@/lib/gallery-scope':{useGalleryScope:()=>1,useGalleryDisplayScope:()=>'pair',subscribeGalleryChanges:f=>{wake=f;return()=>{wake=null;}}},
   '@/lib/gallery':{readArchive:()=>archive,subscribeGalleryArchive:(_,f)=>{changed=f;return()=>{}},
    galleryPresentation:(_,p)=>p,localPhoto:()=>'local',syncGallery:async()=>scenario==='live'?undefined:initial.promise,refreshGalleryAfterSource:()=>{refreshes++;changed();}},
   '@/lib/gallery-theme':{galleryThemes:{ruby:{}},GalleryThemeContext:{Provider:'Theme'}},
   '@/lib/gallery-model':model,'@/lib/gallery-art':{},'@/lib/gallery-source-photos':{useGallerySourcePhotos:()=>[]},
   'expo-router':{useFocusEffect:fn=>h.react.useEffect(fn,[fn])},'@react-navigation/native':{useIsFocused:()=>true},'react-native-gesture-handler':{},
   '@react-native-community/datetimepicker':{},'@/components/layout/app-modal':{AppModal:'Modal'},'@/components/ui/feedback-pressable':{},
   './gallery-photo':{GalleryPhoto:'Detail'},'./gallery-palette':{GalleryPalette:'Palette'},'./gallery-scenery':{},
   './burrow-image':{},'./frame-photo-flow':{},'./shop-item-price':{},
  },{...time.globals,setInterval:()=>1,clearInterval(){}});
  const room=GalleryScreen();
  const render=()=>nodes(h.render(()=>room.type(room.props)));
  if(scenario!=='live'){
   const control=label=>render().find(n=>n.props.accessibilityLabel===label);
   assert.ok(control('Checking special dates'));
   for(const label of ['Gallery colors','Gallery options'])assert.ok(control(label).props.disabled);
   assert.ok(!render().some(n=>n.props.empty===true));
   if(scenario==='partner')archive={...archive,dates:{pair:{anniversary:'2022-01-01'}}};
   initial.resolve();await flush();
   assert.equal(render().some(n=>n.type==='Modal'&&n.props.visible),scenario==='missing');
   if(scenario==='missing'){
    assert.equal(control('Dismiss panel').props.disabled,true);
    assert.ok(render().some(n=>n.props.label==='Back to Burrow'));
   }else{
    assert.ok(!control('Gallery options').props.disabled);
    assert.ok(render().some(n=>n.props.empty===true));
   }
   h.unmount();continue;
  }
  const wall=render().find(n=>typeof n.props.open==='function');
  wall.props.open(wall.props.pieces[0]);await flush();
  const detail=()=>render().find(n=>n.type==='Detail').props;
  assert.ok(detail().shared);
  assert.equal(detail().photo.taken,'2026-01-01');
  const notify=async()=>{wake('user');wake('user');time.advance(120);await flush();};
  wake('other');time.advance(120);await flush();assert.equal(refreshes,0);
  archive={...archive,items:{p:{...photo,taken:'2026-01-02',ratio:1.5,crop:{zoom:2,x:3,y:5}}}};
  await notify();assert.equal(refreshes,1);
  assert.equal(detail().photo.ratio,1.5);assert.equal(detail().photo.crop.zoom,2);
  assert.equal(detail().caption,'Anniversary');
  detail().onDate();assert.ok(render().some(n=>n.props.children==='Edit Date'));
  archive={...archive,items:{}};await notify();
  assert.equal(render().some(n=>n.type==='Modal'&&n.props.visible),false);
  assert.equal(render().find(n=>n.props.pieces).props.pieces.length,0);
  h.unmount();assert.equal(wake,null);
 }
});

test('open Museum photo redraws the image itself, preserves active framing drafts, and distinguishes shared deletion',()=>{
 const h=require('./lifecycle-test-utils.cjs').hooks();
 const jsx=(type,props,key)=>({type,props,key});
 const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t?.props?[t,...nodes(t.props.children)]:[];
 const gesture=()=>({maxPointers(){return this;},onStart(){return this;},onUpdate(){return this;}});
 const {GalleryPhoto,FramedPhoto}=load('apps/mobile/src/components/burrow/gallery-photo.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{View:'View',Text:'Text',StyleSheet:{create:v=>v},Platform:{OS:'ios'}},
  'react-native-gesture-handler':{Gesture:{Pan:gesture,Pinch:gesture,Simultaneous(){}},GestureDetector:'Gesture'},
  'react-native-reanimated':{useSharedValue:v=>h.react.useRef({value:v}).current,useAnimatedStyle:f=>f(),default:{View:'Animated'}},
  '@/lib/gallery-model':model,'@/lib/gallery-theme':{GalleryThemeContext:{value:{}}},
  '@/lib/gallery-art':{},'@/components/ui/feedback-pressable':{Pressable:'Pressable'},'./burrow-image':{Image:'Image'},
 });
 let photo={width:400,height:400,ratio:1,taken:'2026-12-13'},saved,shared=true;
 const render=()=>nodes(h.render(()=>GalleryPhoto({photo,shared,uri:'cached',size:{width:390,height:800},onSave:v=>{saved=v;}})));
 const press=label=>render().find(n=>n.props.accessibilityLabel===label).props.onPress();
 const frame=()=>render().find(n=>n.type===FramedPhoto).props;
 const image=()=>nodes(FramedPhoto(frame())).find(n=>n.type==='Image').props.style;
 assert.equal(image().width,290);
 photo={...photo,ratio:4/3,crop:{zoom:2,x:.25,y:0}};
 assert.equal(frame().windowSize.height,217.5);assert.equal(image().width,580);assert.equal(image().left,-72.5);
 press('Change Frame');press('1:1');
 photo={...photo,ratio:16/9,crop:{x:0,y:0,zoom:1}};
 assert.equal(frame().windowSize.height,290);
 press('Cancel');assert.equal(frame().windowSize.height,290*9/16);
 press('Adjust Photo');press('Save');assert.equal('ratio' in saved,false);
 press('Cancel');press('Delete');assert.ok(render().some(n=>String(n.props.children).includes('both of you')));
 shared=false;assert.ok(render().some(n=>n.props.children==='This photo will be removed from your Museum.'));
 h.unmount();
});
