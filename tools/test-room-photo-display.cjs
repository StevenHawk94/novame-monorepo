const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,clock,deferred,flush}=require('./lifecycle-test-utils.cjs');
const selector=load('apps/mobile/src/lib/current-room-photo.ts');
const old={id:'frame',ownerId:'B',kind:'frame',updatedAt:'2026-10-30T10:00:00Z'},fresh={...old,updatedAt:'2026-10-31T10:00:00Z'};
function harness(disk=new Map(),files=new Set()){
 const hook=hooks(),time=clock(),identities=[],requests=[],directory='file:///documents/burrow-room-photos/';let owner='A',epoch=1;
 const session={sessionEpoch:()=>epoch,sessionUserId:()=>owner,subscribeSessionIdentity:fn=>{identities.push(fn);return()=>{};}};
 const cache=load('apps/mobile/src/lib/burrow-room-photo-cache.ts',{
  'react-native':{Image:{getSize:async()=>({width:100,height:100})}},
  'expo-file-system/legacy':{EncodingType:{Base64:'base64'},makeDirectoryAsync:async()=>{},getInfoAsync:async p=>({exists:files.has(p)}),
   writeAsStringAsync:async p=>files.add(p),deleteAsync:async p=>files.delete(p),moveAsync:async({from,to})=>{files.delete(from);files.add(to);},
   downloadAsync:async(_u,p)=>{files.add(p);return{status:200};}},
  './app-major-update-api':{fetchRoomPhoto:p=>{const d=deferred();requests.push({id:p,...d});return d.promise;}},
  './session-lifecycle':session,'./storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},
  '../shared/storage/artifacts':{BURROW_ROOM_PHOTO_DIRECTORY:directory,waitForRoomPhotoCleanup:async()=>{}},
  '../shared/storage/keys':{kBurrowRoomPhotoCache:{name:'files'}},
 },time.globals);
 const display=load('apps/mobile/src/lib/room-photo-display.ts',{
  './storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},'../shared/storage/keys':{kBurrowRoomPhotoDisplay:{name:'display'}},
  './session-lifecycle':session,'./burrow-room-photo-cache':cache,'./current-room-photo':selector,
 },time.globals);
 const api=load('apps/mobile/src/lib/use-room-photo-uri.ts',{
  react:hook.react,'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},
  '@react-navigation/native':{useFocusEffect:f=>hook.react.useEffect(f,[f])},'./burrow-room-photo-cache':cache,
  './room-photo-display':display,'./session-lifecycle':session,
 },time.globals);
 let data;const context=(photos=[old],patch={})=>{data={profile:{id:'A'},partner:{id:'B'},pairVersion:'one',pairAccessVerified:true,roomPhotos:photos,...patch};display.configureRoomPhotoDisplay(data);};
 const render=(p=old,options={room:true})=>hook.render(()=>api.useRoomPhotoResource(p,undefined,undefined,options));
 return {hook,time,disk,files,cache,display,requests,context,render,seed:async p=>{const uri=await cache.keepRoomPhotoPreview(p,'data:image/jpeg;base64,anBlZw==');display.markRoomPhotoDisplayed(p,uri);return uri;},
  invalidate:()=>display.configureRoomPhotoDisplay(null,true),switchOwner:()=>{owner='C';epoch++;identities.forEach(fn=>fn());}};
}
test('room swaps only after native acknowledgement, preserves previous bytes and restores after restart',async()=>{
 const h=harness();h.context();const uri=await h.seed(old);assert.equal(h.render().uri,uri);await flush();
 h.context([fresh]);let r=h.render(fresh);assert.equal(r.uri,uri);assert.equal(r.pendingUri,null);await flush();
 assert.equal(h.requests.length,1);h.requests[0].resolve('https://private.invalid/new');await flush();
 r=h.render(fresh);assert.equal(r.uri,uri);assert.ok(r.pendingUri);assert.ok(h.files.has(uri),'download cannot delete displayed underlay');
 const next=r.pendingUri;r.onLoad(next);assert.equal(h.render(fresh).uri,next);
 const restarted=harness(h.disk,h.files);restarted.context([fresh]);assert.equal(restarted.render(fresh).uri,next);
 h.hook.unmount();restarted.hook.unmount();
});
test('download failure retains a good image; deletion and revocation clear it immediately',async()=>{
 const h=harness();h.context();const uri=await h.seed(old);h.render();await flush();
 h.context([fresh]);h.render(fresh);await flush();h.requests[0].reject(Error('offline'));await flush();
 assert.equal(h.render(fresh).uri,uri);h.context([]);assert.equal(h.render(undefined).uri,null);
 h.context([old]);h.render();h.invalidate();assert.equal(h.render().uri,null);h.hook.unmount();
});
test('photo targets, accounts and pair versions cannot borrow an old face or frame',async()=>{
 const h=harness();h.context();await h.seed(old);h.render();await flush();
 const doll={...old,id:'doll',kind:'doll',toyId:'toy-A'};h.context([doll]);assert.equal(h.render(doll).uri,null);
 const other={...doll,id:'doll2',toyId:'toy-B'};h.context([other]);assert.equal(h.render(other).uri,null);
 h.context([old],{pairVersion:'two'});assert.equal(h.render().uri,null);
 h.switchOwner();assert.equal(h.render().uri,null);h.hook.unmount();
});
test('a persisted pointer does not restore relationship verification',async()=>{
 const h=harness();h.context();await h.seed(old);
 const restarted=harness(h.disk,h.files);restarted.context([old],{pairAccessVerified:undefined});assert.equal(restarted.render().uri,null);
 h.hook.unmount();restarted.hook.unmount();
});
test('late native acknowledgement after a newer target or unmount never commits a display pointer',async()=>{
 const h=harness();h.context();await h.seed(old);h.context([fresh]);h.render(fresh);await flush();h.requests[0].resolve('https://private.invalid/new');await flush();
 const stale=h.render(fresh),third={...fresh,updatedAt:'2026-11-01T10:00:00Z'};h.context([third]);h.render(third);stale.onLoad(stale.pendingUri);
 assert.equal(h.display.displayedRoomPhoto(third).photo.updatedAt,old.updatedAt);
 h.hook.unmount();stale.onLoad(stale.pendingUri);assert.equal(h.display.displayedRoomPhoto(third).photo.updatedAt,old.updatedAt);
});
test('no SVG acknowledgement leaves the old image and retries the failed candidate within a bound',async()=>{
 const h=harness();h.context();const uri=await h.seed(old);h.context([fresh]);h.render(fresh);await flush();h.requests[0].resolve('https://private.invalid/new');await flush();
 const r=h.render(fresh);assert.ok(r.pendingUri);h.time.advance(8000);await flush();assert.equal(h.render(fresh).uri,uri);
 h.hook.unmount();assert.equal(h.time.timers.size,0);
});
test('immutable history path does not substitute the current room photo',async()=>{
 const h=harness();h.context();await h.seed(old);const archive={id:'archive',updatedAt:old.updatedAt};
 assert.equal(h.render(archive,{room:false}).uri,null);await flush();assert.equal(h.requests.length,1);h.hook.unmount();
});
test('frame selector is owner-scoped, timestamp/UUID ordered and keeps a durable local intent visible',()=>{
 assert.equal(selector.currentFramePhotoFor([old,fresh],'B'),fresh);
 assert.equal(selector.currentFramePhotoFor([old,fresh],'A'),undefined);
 const local={...old,id:'local-frame-key'};assert.equal(selector.currentFramePhotoFor([fresh,local],'B'),local);
 assert.equal(selector.currentFramePhotoFor([fresh,{...fresh,id:'z'}],'B').id,'z');
});
test('cloud receipt adopting an already-painted preview keeps the native source visible without another load event',async()=>{
 const h=harness(),local={...old,id:'local-frame-key'};h.context([local]);const uri=await h.seed(local);
 assert.equal(h.render(local).uri,uri);await flush();
 h.cache.adoptRoomPhotoPreview(fresh,local);h.context([fresh]);
 assert.equal(h.render(fresh).uri,uri);await flush();h.render(fresh);
 assert.equal(h.display.displayedRoomPhoto(fresh).photo.id,fresh.id);
 assert.equal(h.display.displayedRoomPhoto(fresh).uri,uri);assert.equal(h.requests.length,0);
 h.hook.unmount();
});
test('bounded display index also releases the byte-cache lease of an evicted target',async()=>{
 const h=harness(),photos=Array.from({length:41},(_,i)=>({...old,id:'doll-'+i,kind:'doll',toyId:'toy-'+i}));h.context(photos);
 for(const p of photos)await h.seed(p);
 assert.equal(h.display.displayedRoomPhoto(photos[0]),null);
 await h.cache.keepRoomPhotoPreview({...photos[40],updatedAt:fresh.updatedAt},'data:image/jpeg;base64,anBlZw==');
 assert.equal(h.cache.cachedRoomPhotoUri(photos[0]),null,'eviction must not leave a permanent file lease');
 assert.ok(h.display.displayedRoomPhoto(photos[1]));h.hook.unmount();
});
test('cold identity barrier preserves pointers; cached partner room restores identical photos without restoring business authorization',async()=>{
 const h=harness();h.context();const uri=await h.seed(old);
 const restarted=harness(h.disk,h.files);restarted.display.configureRoomPhotoDisplay(null,true,undefined,true);
 const dto={profile:{id:'A'},partner:{id:'B'},pairVersion:'one',roomPhotoCacheScope:'A:B:one',roomPhotos:[old]};
 restarted.display.configureRoomPhotoDisplay(dto,true,undefined,true);assert.equal(restarted.render().uri,uri);assert.equal(dto.pairAccessVerified,undefined);
 await flush();assert.equal(restarted.requests.length,0,'valid local bytes need no signed URL');
 restarted.invalidate();assert.equal(restarted.render().uri,null);h.hook.unmount();restarted.hook.unmount();
});
test('own cached photo does not wait for partner authorization; new version keeps old bytes until native display',async()=>{
 const own={...old,ownerId:'A'},h=harness();h.context([own]);const uri=await h.seed(own);
 h.disk.set('display',JSON.stringify([{scope:'A:old-partner:old-pair',target:'A:frame:',photo:own}]));
 const restored=harness(h.disk,h.files);restored.context([own],{pairAccessVerified:undefined});
 assert.equal(JSON.parse(h.disk.get('display'))[0].scope,'self:A','legacy own scope is migrated AND durably stored');assert.equal(restored.render(own).uri,uri);
 restored.context([own],{pairVersion:'two',pairAccessVerified:undefined});assert.equal(restored.render(own).uri,uri,'personal photo is account-scoped across pair changes');
 h.hook.unmount();restored.hook.unmount();
});
test('revoking a partner hides only that partner: the current owner photo retains its exact URI',async()=>{
 const own={...old,id:'own',ownerId:'A'},h=harness();h.context([own,old]);const ownUri=await h.seed(own),partnerUri=await h.seed(old);
 assert.equal(h.display.displayedRoomPhoto(old).uri,partnerUri);h.invalidate();
 assert.equal(h.display.displayedRoomPhoto(old),null);assert.equal(h.display.displayedRoomPhoto(own).uri,ownUri);
 h.switchOwner();assert.equal(h.display.displayedRoomPhoto(own),null);h.hook.unmount();
});
test('actual solo pairing barrier retains the painted own frame and plushie across confirmation and cold restore',async()=>{
 const own=[{...old,id:'own',ownerId:'A'},{...old,id:'toy-photo',ownerId:'A',kind:'doll',toyId:'toy'}],h=harness();
 h.context(own,{partner:null,pairVersion:null});const uris=await Promise.all(own.map(p=>h.seed(p)));
 h.display.configureRoomPhotoDisplay({profile:{id:'A'},partner:null,roomPhotos:own},true);
 own.forEach((p,i)=>assert.equal(h.display.displayedRoomPhoto(p)?.uri,uris[i]));
 h.context(own,{pairAccessVerified:undefined});
 own.forEach((p,i)=>assert.equal(h.display.displayedRoomPhoto(p)?.uri,uris[i]));
 const cold=harness(h.disk,h.files);cold.context(own);own.forEach((p,i)=>assert.equal(cold.display.displayedRoomPhoto(p)?.uri,uris[i]));
 h.context([]);own.forEach(p=>assert.equal(h.display.displayedRoomPhoto(p),null));h.hook.unmount();cold.hook.unmount();
});
test('read-only relationship revalidation retains both last-good photos, then authenticated deletion/unpair still clears',async()=>{
 const own={...old,id:'own',ownerId:'A'},h=harness();h.context([own,old]);
 const a=await h.seed(own),b=await h.seed(old);
 h.display.configureRoomPhotoDisplay(null,true,undefined,true);
 assert.equal(h.display.displayedRoomPhoto(own).uri,a);assert.equal(h.display.displayedRoomPhoto(old).uri,b);
 h.context([own,old]);assert.equal(h.render(old).uri,b);await flush();assert.equal(h.requests.length,0);
 h.context([own]);assert.equal(h.display.displayedRoomPhoto(old),null,'authoritative deletion still wins');
 assert.equal(h.display.displayedRoomPhoto(own).uri,a);h.invalidate();assert.equal(h.display.displayedRoomPhoto(old),null);h.hook.unmount();
});
test('native view error cannot delete a healthy last-good file; missing bytes still recover through the shared cache',async()=>{
 const h=harness();h.context();const uri=await h.seed(old);let r=h.render();await flush();
 r.onError(uri);await flush();assert.equal(h.render().uri,uri);assert.ok(h.files.has(uri));assert.equal(h.requests.length,0);
 h.files.delete(uri);r=h.render();r.onError(uri);await flush();assert.equal(h.render().uri,null);h.hook.unmount();
});
test('absent SVG paint acknowledgement never deletes a valid candidate or its visible underlay',async()=>{
 const h=harness();h.context();const uri=await h.seed(old);h.context([fresh]);h.render(fresh);await flush();h.requests[0].resolve('https://private.invalid/new');await flush();
 const r=h.render(fresh),candidate=r.pendingUri;assert.ok(candidate);h.time.advance(8000);await flush();h.render(fresh);
 assert.ok(h.files.has(candidate));assert.equal(h.cache.cachedRoomPhotoUri(fresh),candidate);assert.equal(h.display.displayedRoomPhoto(fresh).uri,uri);
 h.hook.unmount();assert.equal(h.time.timers.size,0);
});
