const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,clock}=require('./lifecycle-test-utils.cjs');
const lib='apps/mobile/src/lib/';
function harness(plus=false){
 const time=clock(10000),rows=[],calls=[];let reads=0;
 let server={profile:{id:'A',timezone_name:'Asia/Shanghai'},partner:{id:'B'},pairVersion:'one',pairAccessVerified:true,
  economicTimezone:'America/Los_Angeles',serverNow:'2026-10-29T06:59:59Z',localDate:'2026-10-28',hasPlus:plus,
  affectionUsage:{localDate:'2026-10-28',used:plus?6:1,remaining:0,limit:plus?6:1},lastAffectionAt:'2026-10-29T06:30:00Z',dailyAdventureUsed:true,
  activeAdventure:null,adventureResult:null,catalog:[],inventory:[],loadouts:[],roomPhotos:[],moments:[],memoryEntries:[],gifts:[],affectionInbox:[],wallet:{balance:20,version:1},quests:{quests:[]},specialQuests:[]};
 const api=load(lib+'burrow-store.ts',{
  react:{useCallback:f=>f,useRef:x=>({current:x}),useSyncExternalStore:(_s,get)=>get()},'expo-router':{useFocusEffect(){}},'@react-navigation/native':{useIsFocused:()=>true},
  'expo-crypto':{randomUUID:()=> 'ticket'},'./coin-reward-store':{syncCoinWallet(){},useCoinBalance:()=>null,setCoinRewardReconciler(){},subscribeCoinWallet(){},getConfirmedCoinWallet:()=>null},
  './adventure-arrival':load(lib+'adventure-arrival.ts'),'./async-lifecycle':load(lib+'async-lifecycle.ts',{},time.globals),
  './ui-idle':{yieldToUi:async()=>{},afterUiSettles:()=>()=>{}},
  './session-lifecycle':{sessionUserId:()=> 'A',sessionEpoch:()=>1,subscribeSessionIdentity(){}},
  'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},
  './burrow-cache':{readBurrowSnapshot:()=>null,readBurrowActionKeys:()=>[],persistBurrowSnapshot(){},persistBurrowActionKeys(){},clearBurrowSnapshot(){}},
  './app-major-update-api':{fetchMajorUpdateBootstrap:async()=>{reads++;return structuredClone(server);}},
  './coin-command-outbox':{coinOperations:{pending:()=>rows,subscribeSettled:()=>()=>{},wake(){},has:()=>false},enqueueAffectionCommand:(type,metrics,key,quest)=>{
   calls.push({type,metrics,key,quest});rows.push({id:key,payload:{action:'complete_affection',idempotencyKey:key},quest:quest??{scope:'A:B:one',day:'2026-10-28',questId:'send_affection'}});return key;
  }},
 },{...time.globals,performance:{now:()=>time.globals.Date.now()}});
 return{api,time,calls,get reads(){return reads;},get server(){return server;},set server(v){server=v;}};
}
for(const plus of [false,true])test(`real store admits a fresh fixed-zone day without stale ${plus?'Plus':'Free'} usage; durable pending sends still reserve quota`,async()=>{
 const h=harness(plus);await h.api.refreshBurrow();let d=h.api.getBurrowSnapshot().data;
 assert.throws(()=>h.api.enqueueBurrowAffection('hug',{},'old',d),/daily_limit_reached/);
 h.time.advance(1000);d=h.api.getBurrowSnapshot().data;
 const count=plus?6:1;for(let i=0;i<count;i++)assert.doesNotThrow(()=>h.api.enqueueBurrowAffection('hug',{},'new-'+i,d));
 assert.throws(()=>h.api.enqueueBurrowAffection('hug',{},'too-many',d),/daily_limit_reached/);
 assert.equal(h.calls[0].quest.day,'2026-10-29');assert.equal(h.calls[0].quest.assignmentId,undefined);
 const current=h.api.getBurrowSnapshot().data;assert.equal(current.localDate,'2026-10-28','not a fabricated whole-day bootstrap');assert.equal(current.affectionUsage.localDate,'2026-10-29');assert.equal(current.affectionUsage.used,0);assert.equal(current.affectionUsage.pending,count);
 const entry=load(lib+'adventure-entry-state.ts');assert.equal(entry.adventureEntryState(current,Date.parse(h.server.serverNow)+1000).kind,'log');
 h.server={...h.server,serverNow:'2026-10-29T07:00:00Z',localDate:'2026-10-29',dailyAdventureUsed:false,affectionUsage:{localDate:'2026-10-29',used:0,limit:count,remaining:count}};
 await h.api.refreshBurrowIfStale();assert.equal(h.reads,2,'navigation refreshes the stale day even with an existing cache');assert.equal(h.api.getBurrowSnapshot().data.localDate,'2026-10-29');
 const before=h.api.getBurrowSnapshot().data;
 h.api.confirmBurrowAffectionLocally('A',{localDate:'2026-10-28',used:count,limit:count,remaining:0},'2026-10-28');
 assert.equal(h.api.getBurrowSnapshot().data.lastAffectionAt,before.lastAffectionAt,'a late old-day receipt cannot consume the new day');
 assert.equal(h.api.getBurrowSnapshot().data.affectionUsage.localDate,'2026-10-29');
});
test('retained daily pages observe economic timezone independently of display timezone and wallet updates',()=>{
 const {retainedPageChanged}=load(lib+'retained-page-model.ts'),before={profile:{id:'A'},localDate:'2026-10-29',economicTimezone:'UTC'};
 for(const page of ['home','affection','adventure','quests'])assert.equal(retainedPageChanged(before,{...before,economicTimezone:'America/Los_Angeles'},page),true);
});
