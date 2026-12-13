const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/notification-preferences.ts');
function harness(){
 let owner='A',epoch=1,identityListener,appListener,saved,failDisk=false,offline=false,server={revision:0,preferences:null,promptSeen:false},uuid=0;
 const calls=[],seen=new Map(),time=clock();
 const lifecycle={sessionUserId:()=>owner,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{identityListener=fn;}};
 let get=async()=>{if(offline)throw Error('offline');return structuredClone(server);};
 let post=async body=>{
  calls.push(structuredClone(body));if(offline)throw Error('offline');
  if(body.action==='prompt-seen'){server.promptSeen=true;return structuredClone(server);}
  if(seen.has(body.idempotencyKey))return seen.get(body.idempotencyKey);
  if(body.expectedRevision!==server.revision)return{...structuredClone(server),conflict:true};
  server={...server,revision:server.revision+1,preferences:structuredClone(body.preferences)};
  const result=structuredClone(server);seen.set(body.idempotencyKey,result);return result;
 };
 const api=load('apps/mobile/src/lib/notification-preferences.ts',{
  '@novame/domain':domain,'expo-crypto':{randomUUID:()=>`intent-${++uuid}`},'react-native':{AppState:{currentState:'active',addEventListener:(_event,fn)=>{appListener=fn;}}},
  './api':{apiClient:{get:()=>get(),post:(_url,body)=>post(body)}},'./storage':{storage:{getString:()=>saved,set:(_key,v)=>{if(failDisk)throw Error('disk');saved=v;}}},
  '@/shared/storage/keys':{kNotificationPreferences:{name:'preferences'}},'./session-lifecycle':lifecycle,
 },time.globals);
 return{api,time,calls,lifecycle,snapshot:()=>api.getNotificationPreferences(),server:()=>server,
  identity(next){owner=next;epoch++;saved=undefined;identityListener();},failDisk(value){failDisk=value;},offline(value){offline=value;},
  get(fn){get=fn;},post(fn){post=fn;},app:state=>appListener(state),setServer(value){server=value;}};
}
test('contract has exactly eight categories, all default on, independent 20:00 reminder and minute validation',()=>{
 const p=domain.defaultNotificationPreferences();assert.equal(Object.keys(p.categories).length,8);assert.ok(Object.values(p.categories).every(Boolean));assert.deepEqual({...p.dailyReminder},{enabled:true,hour:20,min:0});
 for(const [hour,min]of[[0,0],[23,59],[8,1]])assert.ok(domain.validNotificationPreferences({...p,dailyReminder:{enabled:true,hour,min}}));
 for(const [hour,min]of[[24,0],[-1,0],[20,60],[2.5,0]])assert.equal(domain.validNotificationPreferences({...p,dailyReminder:{enabled:true,hour,min}}),false);
 assert.equal(domain.notificationTimeLabel(0,1),'12:01 AM');assert.equal(domain.notificationTimeLabel(20,30),'8:30 PM');
 assert.equal(domain.NOTIFICATION_EVENT_CATEGORY.press_pass_nudge,'games');
 assert.equal(domain.NOTIFICATION_EVENT_CATEGORY.game_ready,domain.NOTIFICATION_EVENT_CATEGORY.game_invite);
});
test('Save durably publishes immediately without waiting for network; draft is frozen',async()=>{
 const h=harness(),waiting=deferred();h.get(()=>waiting.promise);const p=domain.defaultNotificationPreferences();
 h.api.saveNotificationPreferences(p);p.dailyReminder.hour=9;
 assert.equal(h.snapshot().preferences.dailyReminder.hour,20);assert.equal(h.snapshot().pending.length,1);assert.equal(h.calls.length,0);
 waiting.resolve({revision:0,preferences:null,promptSeen:false});await flush();assert.equal(h.snapshot().pending.length,0);assert.equal(h.server().revision,1);
});
test('offline retries exact immutable key and choices, then acknowledges once',async()=>{
 const h=harness();h.offline(true);h.api.saveNotificationPreferences(domain.defaultNotificationPreferences());await flush();
 const intent=structuredClone(h.snapshot().pending[0]);assert.equal(h.snapshot().pending.length,1);h.offline(false);await h.api.syncNotificationPreferences();
 assert.equal(h.calls[0].idempotencyKey,intent.id);assert.equal(h.snapshot().pending.length,0);assert.equal(h.server().revision,1);
});
test('unknown POST outcome retries original key; server commit never becomes a second save',async()=>{
 const h=harness();let calls=0,first;
 h.post(async body=>{calls++;first??=body;assert.deepEqual(body,first);if(calls===1)throw Error('lost_receipt');return{revision:1,preferences:body.preferences,promptSeen:false};});
 h.api.saveNotificationPreferences(domain.defaultNotificationPreferences());await flush();await h.api.syncNotificationPreferences();
 assert.equal(calls,2);assert.equal(h.snapshot().pending.length,0);
});
test('rapid saves are serialized with immutable successive revisions, latest choice wins',async()=>{
 const h=harness(),waiting=deferred();h.get(()=>waiting.promise);const p=domain.defaultNotificationPreferences();h.api.saveNotificationPreferences(p);
 p.categories.games=false;h.api.saveNotificationPreferences(p);waiting.resolve({revision:0,preferences:null,promptSeen:false});await flush();
 assert.deepEqual(h.calls.map(c=>c.expectedRevision),[0,1]);assert.equal(new Set(h.calls.map(c=>c.idempotencyKey)).size,2);assert.equal(h.server().preferences.categories.games,false);
});
test('disk failure does not report save, enqueue HTTP or mutate current preferences',async()=>{
 const h=harness();h.failDisk(true);assert.throws(()=>h.api.saveNotificationPreferences(domain.defaultNotificationPreferences()),/disk/);await flush();assert.equal(h.snapshot().pending.length,0);assert.equal(h.calls.length,0);
});
test('another device revision causes explicit conflict, not stale overwrite or silent re-key',async()=>{
 const h=harness(),p=domain.defaultNotificationPreferences();p.categories.games=false;h.setServer({revision:2,preferences:p,promptSeen:true});
 h.api.saveNotificationPreferences(domain.defaultNotificationPreferences());await flush();assert.equal(h.snapshot().conflict,true);assert.equal(h.snapshot().pending.length,1);assert.equal(h.server().revision,2);
 await h.api.reloadNotificationPreferences();assert.equal(h.snapshot().pending.length,0);assert.equal(h.snapshot().preferences.categories.games,false);assert.equal(h.snapshot().revision,2);
});
test('late GET / POST cannot publish choices, prompt receipts or errors into another identity',async()=>{
 const h=harness(),waiting=deferred();h.get(()=>waiting.promise);const work=h.api.syncNotificationPreferences();h.identity('B');
 waiting.resolve({revision:8,preferences:domain.defaultNotificationPreferences(),promptSeen:true});assert.equal(await work,false);assert.equal(h.snapshot().owner,'B');assert.equal(h.snapshot().revision,0);assert.equal(h.snapshot().promptSeen,false);
});
test('first invitation is triggered only by closing a pairing success; Not Now/permission denial never re-prompts',async()=>{
 const h=harness();let listener;const invitation=load('apps/mobile/src/lib/notification-invitation.ts',{
  './session-lifecycle':{...h.lifecycle,subscribeSessionIdentity:fn=>{listener=fn;}},'./notification-preferences':h.api,
 });
 assert.equal(invitation.getNotificationInvitation(),null);invitation.inviteNotificationsAfterPairing('old','B');assert.equal(invitation.getNotificationInvitation(),null);
 invitation.inviteNotificationsAfterPairing('A','B');assert.equal(invitation.getNotificationInvitation().partner,'B');
 h.api.markNotificationPromptSeen();invitation.closeNotificationInvitation();invitation.inviteNotificationsAfterPairing('A','C');assert.equal(invitation.getNotificationInvitation(),null);
 await flush();assert.equal(h.server().promptSeen,true);listener();assert.equal(invitation.getNotificationInvitation(),null);
});
test('foreground presentation always silent; routing reuses prepared content without read consumption',()=>{
 const policy=load('apps/mobile/src/lib/notification-presentation.ts').foregroundNotificationPresentation;
 assert.deepEqual({...policy()},{shouldPlaySound:false,shouldSetBadge:false,shouldShowBanner:false,shouldShowList:false});
 const destination=load('apps/mobile/src/lib/system-notification-routing.ts').systemNotificationDestination;
 assert.equal(destination({type:'adventure_completed'}).params.screen,'index');assert.equal(destination({type:'gift_received'}).params.section,'shop');assert.equal(destination({type:'partner_daily_moment'}).params.section,'moments');
 const root=fs.readFileSync('apps/mobile/app/_layout.tsx','utf8');assert.match(root,/addNotificationReceivedListener/);assert.match(root,/recipientUserId!==sessionUserId\(\)/);
});
test('preferences API derives identity from token and rejects malformed saves; legacy registration cannot overwrite account choices',async()=>{
 const calls=[];let auth={id:'A'};const route=load('apps/api/src/app/api/notifications/preferences/route.js',{
  'next/server':{NextResponse:Response},'@/lib/auth-guard':{verifyToken:async()=>auth},'@novame/domain':domain,
  '@/lib/reflect-draft':{serviceClient:()=>({rpc:async(name,args)=>{calls.push([name,args]);return{data:{revision:1},error:null};}})},
 });
 const req=body=>new Request('https://test/api/notifications/preferences',{method:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify(body)});
 assert.equal((await route.POST(req({action:'save',preferences:{}}))).status,400);assert.equal(calls.length,0);
 await route.POST(req({userId:'B',action:'save',idempotencyKey:'11111111-1111-4111-8111-111111111111',expectedRevision:0,preferences:domain.defaultNotificationPreferences()}));assert.equal(calls[0][1].p_user,'A');
 auth=null;assert.equal((await route.GET(req({}))).status,401);
});
test('OS grant initializes all defaults without Save and a later initializer cannot reset saved choices',async()=>{
 const h=harness();h.post(async body=>{h.calls.push(body);assert.equal(body.action,'initialize');const receipt={revision:1,preferences:domain.defaultNotificationPreferences(),promptSeen:false};h.setServer(receipt);return receipt;});
 h.api.ensureNotificationDefaults();const key=h.snapshot().initializeKey;assert.ok(key);h.api.ensureNotificationDefaults();await flush();
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].idempotencyKey,key);assert.equal(h.snapshot().configured,true);assert.equal(h.snapshot().initializeKey,undefined);
 const saved=domain.defaultNotificationPreferences();saved.categories.touchNotes=false;saved.dailyReminder.hour=9;
 h.setServer({revision:2,preferences:saved,promptSeen:true});await h.api.syncNotificationPreferences();h.api.ensureNotificationDefaults();await flush();
 assert.equal(h.calls.length,1);assert.equal(h.snapshot().preferences.categories.touchNotes,false);assert.equal(h.snapshot().preferences.dailyReminder.hour,9);
});
test('a Save during pending default initialization freezes its selected values and starts at the resolved revision',async()=>{
 const h=harness(),initial=deferred();let initStarted=false;
 h.post(async body=>{h.calls.push(structuredClone(body));if(body.action==='initialize'){initStarted=true;return initial.promise;}
  assert.equal(body.expectedRevision,1);assert.equal(body.preferences.categories.games,false);
  const receipt={revision:2,preferences:body.preferences,promptSeen:false};h.setServer(receipt);return receipt;});
 h.api.ensureNotificationDefaults();await flush();assert.ok(initStarted);
 const choices=domain.defaultNotificationPreferences();choices.categories.games=false;h.api.saveNotificationPreferences(choices);choices.categories.games=true;
 const receipt={revision:1,preferences:domain.defaultNotificationPreferences(),promptSeen:false};h.setServer(receipt);initial.resolve(receipt);await flush();
 assert.equal(h.snapshot().pending.length,0);assert.equal(h.snapshot().preferences.categories.games,false);assert.equal(h.calls.filter(x=>x.action==='save').length,1);
});
test('lost initialization response recovers existing server defaults without a second initialization or replacing a later opt-out',async()=>{
 const h=harness();h.post(async body=>{h.calls.push(body);const p=domain.defaultNotificationPreferences();p.categories.gifts=false;h.setServer({revision:2,preferences:p,promptSeen:false});throw Error('lost_response');});
 h.api.ensureNotificationDefaults();await flush();const key=h.snapshot().initializeKey;assert.ok(key);
 await h.api.syncNotificationPreferences();assert.equal(h.calls.length,1);assert.equal(h.snapshot().initializeKey,undefined);assert.equal(h.snapshot().preferences.categories.gifts,false);
});
test('a disk failure cannot turn a granted OS permission into rejection or submit unpersisted defaults',async()=>{
 const h=harness();h.failDisk(true);assert.equal(h.api.ensureNotificationDefaults(),false);assert.equal(h.snapshot().initializeKey,undefined);await flush();assert.equal(h.calls.length,0);assert.equal(h.snapshot().configured,false);
});
