const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const {hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
function contentFixture(disk=new Map()){
 let owner='me';const storage={getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v),remove:k=>disk.delete(k)};
 const api=load('apps/mobile/src/lib/notification-content-cache.ts',{'./storage':{storage},
  '../shared/storage/keys':{kNotificationContent:{keyFor:k=>'pending:'+k}},'./session-lifecycle':{sessionUserId:()=>owner}});
 return{api,disk,storage,owner:v=>owner=v};
}
function attentionFixture(){
 const disk=new Map(),registry=load('apps/mobile/src/lib/notification-readiness.ts').notificationReadiness;
 const data={profile:{id:'me'},partner:{id:'you'},pairVersion:'pair',serverNow:'2026-10-30T12:00:00Z',localDate:'2026-10-30',
  affectionInbox:[],memoryEntries:[],moments:[],gifts:[],unread:{affection:0,gifts:0},
  attention:{scope:'me:you:pair',letters:[{id:'note:revision',at:'2026-10-30'}],games:[{id:'round:invite',at:'2026-10-30'}],journal:[],moments:[]}};
 const api=load('apps/mobile/src/lib/burrow-attention.ts',{
  react:{},'./storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},
  '../shared/storage/keys':{kBurrowAttention:{keyFor:s=>s}},
  './session-lifecycle':{sessionUserId:()=> 'me',subscribeSessionIdentity(){}},
  './notification-readiness':{notificationReadiness:registry},'./notification-content-version':load('apps/mobile/src/lib/notification-content-version.ts'),
  './shop-gift-preparation':{preparedShopGiftIds:()=>[]},'./burrow-moments-model':{momentKind:()=>false},
 });return{api,data,registry};
}
test('cold launch restores known unread badges before content hydration, without making private content ready or read',()=>{
 const {api,data,registry}=attentionFixture();
 assert.equal(api.burrowAttentionCounts(data).letter,1);
 assert.equal(api.burrowAttentionCounts(data).rooms.game_room,1);
 assert.equal(api.notificationContentReady(data,'letters'),false);
 api.markBurrowUpdatesSeen(data,'letters');assert.equal(api.unreadBurrowUpdateIds(data,'letters').length,1);
 registry.reset();assert.equal(api.burrowAttentionCounts(data).letter,1,'process-local readiness is not unread');
});
test('metadata for a different relationship/account cannot produce a recovered badge',()=>{
 const {api,data}=attentionFixture();data.partner={id:'new'};data.pairVersion='next';
 assert.equal(api.burrowAttentionCounts(data).letter,0);assert.equal(api.burrowAttentionCounts(data).rooms.game_room,0);
 data.profile={id:'other'};assert.equal(api.burrowAttentionCounts(data).tabs.index,0);
});
test('encrypted accelerator requires current authorization, exact account/pair/version and bounded valid age; corrupt/missing storage is a cache miss',()=>{
 const h=contentFixture(),scope='me:you:pair',value={body:'private pending note'};
 h.api.saveNotificationContent(scope,'letters','v1',value);
 const reboot=contentFixture(h.disk);
 assert.deepEqual(JSON.parse(JSON.stringify(reboot.api.readNotificationContent(scope,'letters','v1',true))),value);
 for(const [s,v,authorized]of [[scope,'v1',false],['me:old:pair','v1',true],[scope,'v2',true],['other:you:pair','v1',true]])assert.equal(reboot.api.readNotificationContent(s,'letters',v,authorized),null);
 let row=JSON.parse(h.disk.get('pending:letters'));row.savedAt=Date.now()-8*86400_000;h.disk.set('pending:letters',JSON.stringify(row));assert.equal(h.api.readNotificationContent(scope,'letters','v1',true),null);
 row.savedAt=Date.now()+120000;h.disk.set('pending:letters',JSON.stringify(row));assert.equal(h.api.readNotificationContent(scope,'letters','v1',true),null);
 h.disk.set('pending:letters','{');assert.equal(h.api.readNotificationContent(scope,'letters','v1',true),null);
 h.api.saveNotificationContent(scope,'letters','v1','x'.repeat(128*1024));assert.equal(h.disk.size,0);
 h.api.saveNotificationContent(scope,'touch','v1',value);h.api.clearNotificationContent();assert.equal(h.disk.size,0);
});
test('Love Note body survives a real module restart and reuses the exact verified revision without another history GET',async()=>{
 const h=contentFixture(),requests=[];
 const data={profile:{id:'me'},partner:{id:'you'},pairVersion:'pair',pairAccessVerified:true,memoryEntries:[],attention:{letters:[{id:'note:2026-10-30'}]}};
 const boot=()=>load('apps/mobile/src/lib/use-love-notes.ts',{
  react:{},'@react-navigation/native':{},'./notification-content-cache':contentFixture(h.disk).api,
  './burrow-attention':{attentionScope:()=> 'me:you:pair'},'./burrow-history':{fetchBurrowHistory:()=>{const r=deferred();requests.push(r);return r.promise;}},
  './love-note-model':load('apps/mobile/src/lib/love-note-model.ts'),
  './session-lifecycle':{sessionEpoch:()=>1,sessionUserId:()=> 'me',subscribeSessionIdentity(){}},
 });
 const first=boot(),work=first.prepareLoveNotes(data);requests[0].resolve({rows:[{id:'note',author_id:'you',body:'💌 Hello',created_at:'2026-10-30',updated_at:'2026-10-30'}],next:null,hasMore:false});await work;
 assert.ok(h.disk.size);const second=boot();assert.equal(second.loveNotesReady(data),false);
 await second.prepareLoveNotes(data);assert.equal(second.loveNotesReady(data),true);assert.equal(requests.length,1);
 const changed={...data,attention:{letters:[{id:'note:2026-10-31'}]}};const third=boot(),pending=third.prepareLoveNotes(changed);assert.equal(requests.length,2);assert.equal(third.loveNotesReady(changed),false);
 requests[1].resolve({rows:[{id:'note',author_id:'you',body:'💌 Edited',created_at:'2026-10-30',updated_at:'2026-10-31'}],next:null,hasMore:false});await pending;assert.equal(third.loveNotesReady(changed),true);
});
test('launch waits for current pending content but not an empty catalogue/history; obsolete subscriptions are cleaned up',()=>{
 const h=hooks(),listeners=new Set(),ready=new Set();let data={profile:{id:'me'},partner:{id:'you'},pairVersion:'pair',pairAccessVerified:true,serverNow:'2026-10-30',unread:{affection:0},affectionInbox:[]},entry={pending:true,attempt:1,target:'home'},touch=false;
 const marks=[],revoked=[],visual=[],destinations=['letters','games'],subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn);};
 const gate=load('apps/mobile/src/components/burrow/burrow-notification-launch-gate.tsx',{
  react:h.react,'@/lib/use-home-entry':{useHomeEntry:()=>entry},'@/lib/home-entry-readiness':{setPersonalHomeReady:(ready,n)=>visual.push([ready,n]),markHomeEntryAsset:(a,n)=>marks.push([a,n]),revokeHomeEntryNotifications:n=>revoked.push(n)},
  '@/lib/burrow-store':{getBurrowSnapshot:()=>({data,receivedAt:0}),subscribeBurrowSnapshot:subscribe,burrowClock:()=>0},
  '@/lib/session-lifecycle':{sessionUserId:()=> 'me'},'@/lib/notification-content-version':{notificationScope:()=> 'me:you:pair'},
  '@/lib/burrow-attention':{pendingNotificationDestinations:()=>destinations,notificationContentReady:(_d,k)=>ready.has(k)},
  '@/lib/notification-readiness':{notificationReadiness:{subscribe}},'@/lib/plushie-touch-store':{subscribeTouch:subscribe,plushieTouchLaunchReady:()=>touch},
 }).BurrowNotificationLaunchGate;
 h.render(gate);assert.equal(marks.length,0);ready.add('letters');ready.add('games');listeners.forEach(fn=>fn());assert.equal(marks.length,0);
 touch=true;listeners.forEach(fn=>fn());assert.equal(marks.at(-1)[1],1);
 ready.delete('letters');listeners.forEach(fn=>fn());assert.equal(revoked.at(-1),1,'a newer incomplete revision revokes the handoff');
 data={...data,pairAccessVerified:undefined};listeners.forEach(fn=>fn());assert.equal(revoked.at(-1),1);
 const previouslyReady=marks.length;
 data={...data,catalogComplete:true,catalog:[{}]};listeners.forEach(fn=>fn());assert.deepEqual(visual.at(-1),[false,1]);
 destinations.length=0;listeners.forEach(fn=>fn());assert.deepEqual(visual.at(-1),[true,1]);
 assert.equal(marks.length,previouslyReady,'own visuals never signal verified notification readiness');
 for(const change of [{catalog:[]},{catalogComplete:false},{profile:{id:'elsewhere'}},{unread:{gifts:1}},{unread:{affection:1}},
   ...['moments','journal','letters','games'].map(k=>({attention:{moments:[],journal:[],letters:[],games:[],[k]:[{}]}}))]){
   const original=data;data={...data,...change};listeners.forEach(fn=>fn());assert.deepEqual(visual.at(-1),[false,1]);data=original;
 }
 entry={pending:false,attempt:1,target:'home'};h.render(gate);assert.equal(listeners.size,0,'after timeout/completion there is no gate subscription or post-reveal input lock');h.unmount();
});
test('small unread journal survives a kill before deferred full room persistence, never restores authorization or private bodies',()=>{
 const disk=new Map(),storage={getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v),remove:k=>disk.delete(k)};
 const keys={kBurrowSnapshot:{name:'room'},kBurrowWallet:{name:'wallet'},kBurrowActionKeys:{name:'actions'},kBurrowNotificationIndex:{name:'index'}};
 const boot=()=>load('apps/mobile/src/lib/burrow-cache.ts',{'./storage':{storage},'../shared/storage/keys':keys});
 const base={profile:{id:'me'},partner:{id:'you'},pairVersion:'pair',pairAccessVerified:true,catalog:[],inventory:[],loadouts:[],roomPhotos:[],moments:[],memoryEntries:[],wallet:{version:0,balance:0},unread:{affection:0,gifts:0}};
 const first=boot();first.persistBurrowSnapshot(base);
 const fresh={...base,unread:{affection:1,gifts:1},attention:{scope:'me:you:pair',localDate:'2026-10-30',letters:[{id:'note:rev',at:'now',body:'MUST NOT PERSIST'}],games:[],journal:[],moments:[]}};
 first.persistBurrowNotificationIndex(fresh);
 assert.ok(!disk.get('index').includes('MUST NOT PERSIST'));
 const reboot=boot(),restored=reboot.readBurrowSnapshot('me').data;
 assert.equal(restored.pairAccessVerified,undefined);assert.equal(restored.unread.affection,1);assert.equal(restored.attention.letters[0].id,'note:rev');
 assert.equal(reboot.readBurrowSnapshot('other'),null);
 first.persistBurrowSnapshot({...base,partner:{id:'different'},pairVersion:'new'});
 assert.equal(boot().readBurrowSnapshot('me').data.unread.affection,0,'old relationship index cannot cross into new room');
 reboot.clearBurrowSnapshot();assert.equal(disk.has('index'),false);
});
test('a synchronous identity revocation during timeline publication cannot write old private content back after cleanup',async()=>{
 let valid=true,saves=0;const data={profile:{id:'me'},partner:{id:'you'},pairVersion:'pair',moments:[],attention:{moments:[]}};
 const api=load('apps/mobile/src/lib/moments-cache-state.ts',{'./burrow-history':{mergeHistory:(_a,b)=>b}}).createMomentsCache({
  epoch:()=>1,valid:()=>valid,fetch:async()=>({rows:[{id:'one',created_at:'now'}],next:null,hasMore:false}),defer:async()=>{},save:()=>saves++,
 });
 api.subscribe(()=>{if(api.read(data).page)valid=false;});await api.prepare(data);assert.equal(saves,0);
});
