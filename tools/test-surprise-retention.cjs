const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,flush}=require('./lifecycle-test-utils.cjs');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',PV='a'.repeat(32),SCOPE=`${A}:${B}:${PV}`;
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function harness(){
 const disk=new Map(),files=new Map(),requests=[];let identity,epoch=1,seq=0;
 const storage={getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v),remove:k=>disk.delete(k)};
 const fs={getInfoAsync:async u=>({exists:files.has(u),isDirectory:false,size:files.get(u)??0}),makeDirectoryAsync:async()=>{},
 copyAsync:async({from,to})=>{files.set(to,files.get(from));},moveAsync:async({from,to})=>{files.set(to,files.get(from));files.delete(from);},deleteAsync:async u=>files.delete(u),readDirectoryAsync:async()=>[],FileSystemSessionType:{BACKGROUND:0},
 createDownloadResumable:(url,to)=>({downloadAsync:async()=>{requests.push(url);files.set(to,100);return{status:200};},cancelAsync:async()=>{}})};
 const media=load('apps/mobile/src/lib/surprise-media-cache.ts',{'expo-file-system/legacy':fs,'expo-crypto':{randomUUID:()=>String(++seq)},'./storage':{storage},
 '@/shared/storage/keys':{kSurpriseMedia:{keyFor:s=>'media:'+s}},'@/shared/storage/artifacts':{SURPRISE_MEDIA_DIRECTORY:'doc/',SURPRISE_LEGACY_MEDIA_DIRECTORY:null,waitForSurpriseCleanup:async()=>{}},
 './session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:()=>{}},'./async-lifecycle':{withDeadline:p=>p}});
 const cache=load('apps/mobile/src/lib/surprise-history-cache.ts',{react:{useSyncExternalStore:(_s,get)=>get()},'./surprise-media-cache':media,'./storage':{storage},
 '../shared/storage/keys':{kSurpriseHistory:{keyFor:s=>'history:'+s}},'./session-lifecycle':{sessionUserId:()=>A,subscribeSessionIdentity:fn=>{identity=fn;}}});
 const rows=Array.from({length:16},(_,i)=>({id:id(i+1),sender_id:i%2?A:B,recipient_id:i%2?B:A,frame:'santa',duration_ms:12000,sent_at:new Date(Date.UTC(2026,10,4,0,i)).toISOString(),opened_at:null}));
 const own=rows.filter(r=>r.sender_id===A).reverse(),received=rows.filter(r=>r.recipient_id===A).reverse(),latest=[...own.slice(0,5),...received.slice(0,5)];
 async function seedMedia(){files.set('draft/photo',50);files.set('draft/voice',100);for(const r of rows)await media.keepSentSurpriseMedia(A,PV,r.id,'draft/photo','draft/voice');}
 return {...cache,media,disk,files,requests,rows,own,received,latest,seedMedia,signOut(){epoch++;identity();}};
}
test('Free immediately shows five per tab, removes older cache/media, but never touches originals/drafts',async()=>{
 const h=harness();h.configureSurpriseHistory(SCOPE,true);await h.seedMedia();h.saveSurpriseHistoryPage(SCOPE,'received',{items:h.received,nextCursor:null,historyLimit:null});h.saveSurpriseHistoryPage(SCOPE,'sent',{items:h.own,nextCursor:null,historyLimit:null});
 h.rememberSurpriseInbox(SCOPE,h.latest,5);await flush();
 for(const direction of ['received','sent']){const page=h.cachedSurpriseHistory(SCOPE,direction);assert.equal(page.items.length,5);assert.equal(page.nextCursor,null);}
 const old=h.received[7],kept=h.received[0];assert.equal(h.media.cachedSurpriseMedia(A,PV,old.id),null);assert.ok(h.media.cachedSurpriseMedia(A,PV,kept.id));assert.equal(h.canReadCachedSurprise(SCOPE,old.id,false),false);assert.equal(h.canReadCachedSurprise(SCOPE,kept.id,false),true);
 assert.ok(h.files.has('draft/photo'));assert.ok(h.files.has('draft/voice'));assert.equal(h.requests.length,0);
 const saved=JSON.parse(h.disk.get('history:'+SCOPE));assert.equal(saved.pages.received.items.length,5);assert.equal(saved.pages.sent.items.length,5);
});
test('partial/cold metadata cannot delete the other direction’s still-valid local media',async()=>{
 const h=harness();await h.seedMedia();h.configureSurpriseHistory(SCOPE,false);h.rememberSurprises(SCOPE,[h.received[0]]);await flush();assert.ok(h.media.cachedSurpriseMedia(A,PV,h.own[0].id));
 h.rememberSurpriseInbox(SCOPE,h.latest,5);await flush();assert.ok(h.media.cachedSurpriseMedia(A,PV,h.own[0].id));assert.equal(h.media.cachedSurpriseMedia(A,PV,h.own[7].id),null);
});
test('upgrading restores server history and re-downloads only missing media; complete local pairs stay offline',async()=>{
 const h=harness();await h.seedMedia();h.rememberSurpriseInbox(SCOPE,h.latest,5);await flush();
 h.configureSurpriseHistory(SCOPE,true);const page=h.saveSurpriseHistoryPage(SCOPE,'received',{items:h.received,nextCursor:null,historyLimit:null});assert.equal(page.items.length,8);assert.equal(h.canReadCachedSurprise(SCOPE,h.received[7].id),true);
 await h.media.resolveSurpriseMedia(A,PV,h.received[0].id,async()=>{throw Error('must remain offline');});
 await h.media.resolveSurpriseMedia(A,PV,h.received[7].id,async()=>({photoUrl:'private/photo',audioUrl:'private/voice'}));assert.deepEqual(h.requests,['private/photo','private/voice']);
});
test('an active playback pin survives trimming; after release the next reconciliation removes excess media',async()=>{
 const h=harness();await h.seedMedia();const old=h.received[7],release=h.media.pinSurpriseMedia(A,PV,old.id);h.rememberSurpriseInbox(SCOPE,h.latest,5);await flush();assert.ok(h.media.cachedSurpriseMedia(A,PV,old.id));
 release();h.rememberSurpriseInbox(SCOPE,h.latest,5);await flush();assert.equal(h.media.cachedSurpriseMedia(A,PV,old.id),null);
});
test('a stale Plus cache never grants a free deep-link above five; authoritative Free response wins',()=>{
 const h=harness();h.configureSurpriseHistory(SCOPE,true);h.saveSurpriseHistoryPage(SCOPE,'received',{items:h.received,nextCursor:null});assert.equal(h.canReadCachedSurprise(SCOPE,h.received[7].id,false),false);
 const p=h.saveSurpriseHistoryPage(SCOPE,'received',{items:h.received,nextCursor:{sentAt:'old',id:'old'},historyLimit:5});assert.equal(p.items.length,5);assert.equal(p.nextCursor,null);assert.equal(h.canReadCachedSurprise(SCOPE,h.received[7].id,true),false);
});

test('a Plus response begun before downgrade cannot republish excess history or enable a deep link',()=>{
 const h=harness();h.configureSurpriseHistory(SCOPE,true);const old=h.surpriseHistoryRevision();h.configureSurpriseHistory(SCOPE,false);
 h.saveSurpriseHistoryPage(SCOPE,'received',{items:h.received,nextCursor:{sentAt:'old',id:'old'},historyLimit:null},false,old);
 h.rememberSurpriseInbox(SCOPE,h.rows,null,old);assert.equal(h.cachedSurpriseHistory(SCOPE,'received').items.length,5);assert.equal(h.canReadCachedSurprise(SCOPE,h.received[7].id),false);
});
function cleanupHarness(options={}){
 const calls=[],removed=[],photo='11111111-1111-4111-8111-111111111111/33333333-3333-4333-8333-333333333333/face.jpg';
 const api=load('apps/api/src/app/api/cron/surprise-cleanup/route.js',{
  'next/server':{NextResponse:{json:(data,meta={})=>({data,...meta})}},'@/lib/app-major-update':{appMajorUpdateServiceClient:()=>({rpc:async name=>{calls.push(name);return{name,data:name==='collect_surprise_garbage_v1'?[photo]:{expired:1},error:options.failRpc===name?Error('retry'):undefined};},storage:{from:()=>({remove:async paths=>{removed.push(paths);return{error:options.failRemove?Error('retry'):undefined};}})}})},
  '@/lib/surprise-studio.mjs':{studioCleanup:async()=>{}},'@/lib/burrow-photo.mjs':{photoUUID:value=>/^[a-f0-9-]{36}$/.test(value)},'@/lib/burrow-surprise.mjs':{SURPRISE_BUCKET:'burrow-surprises'},
 },{process:{env:{CRON_SECRET:'isolated-secret'}}});return{...api,calls,removed,request:{headers:{get:()=> 'Bearer isolated-secret'}}};
}
test('cleanup preserves paid recovery before retention and removes only validated expired media',async()=>{
 const h=cleanupHarness(),r=await h.GET(h.request);assert.equal(r.data.success,true);assert.deepEqual(h.calls,['recover_paid_burrow_surprises_v1','maintain_surprise_history_v1','collect_surprise_garbage_v1']);assert.equal(h.removed.length,1);
});
test('cleanup storage failure stays retryable and unauthorized calls cannot mutate retention',async()=>{
 const h=cleanupHarness({failRemove:true});assert.equal((await h.GET(h.request)).status,503);assert.equal((await h.GET(h.request)).status,503);assert.equal(h.removed.length,2);
 const denied=cleanupHarness();assert.equal((await denied.GET({headers:{get:()=>null}})).status,401);assert.equal(denied.calls.length,0);
});

test('a queued Free media trim is cancelled when Plus returns before cleanup can publish',async()=>{
 const h=harness();await h.seedMedia();h.rememberSurpriseInbox(SCOPE,h.latest,5);h.rememberSurpriseInbox(SCOPE,h.rows,null);await flush();
 assert.ok(h.media.cachedSurpriseMedia(A,PV,h.received[7].id));assert.ok(h.media.cachedSurpriseMedia(A,PV,h.own[7].id));
});

test('remounting an old Plus bootstrap cannot undo the latest authoritative Free history rule',()=>{
 const h=harness();h.rememberSurpriseInbox(SCOPE,h.latest,5);h.configureSurpriseHistory(SCOPE,true);
 assert.equal(h.surpriseHistoryLimit(SCOPE),5);assert.equal(h.canReadCachedSurprise(SCOPE,h.received[7].id),false);
 h.rememberSurpriseInbox(SCOPE,h.rows,null);assert.equal(h.surpriseHistoryLimit(SCOPE),null);assert.equal(h.canReadCachedSurprise(SCOPE,h.received[7].id),true);
});
