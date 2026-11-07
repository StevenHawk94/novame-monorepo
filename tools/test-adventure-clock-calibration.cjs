const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,clock,deferred,flush}=require('./lifecycle-test-utils.cjs');
const base=Date.parse('2026-11-03T00:00:00Z'),iso=n=>new Date(base+n).toISOString();
function fixture(options={}){
 const h=hooks(),time=clock(),events=[],listeners=[];let epoch=1,reads=0,job=options.job;
 let snapshot={receivedAt:10000,data:{profile:{id:'A'},partner:{id:'B'},pairVersion:'pair',serverNow:iso(0),
  activeAdventure:{id:'trip',status:'in_progress',started_at:iso(-1000),ends_at:iso(options.left??360000)},adventurePlan:{adventureId:'trip'}}};
 const snap=()=>snapshot,now=()=>time.globals.Date.now(),app={currentState:'active',addEventListener:(_,fn)=>{listeners.push(fn);return{remove(){}};}};
 const refresh=options.refresh??(()=>Promise.resolve());
 const {AdventureArrivalGate}=load('apps/mobile/src/components/burrow/adventure-arrival-gate.tsx',{
  react:h.react,'react-native':{AppState:app},'@/lib/use-major-update':{useMajorUpdateEnabled:()=>true},
  '@/lib/burrow-store':{useBurrowSnapshot:snap,getBurrowSnapshot:snap,burrowClock:now,
   refreshBurrowAfterCurrent:async()=>{events.push(['refresh']);await refresh();},
   cacheAdventureDisplay:d=>{snapshot={data:{...snapshot.data,...d,activeAdventure:d.activeAdventure??snapshot.data.activeAdventure},receivedAt:now()};events.push(['cache']);},
   projectBurrowAdventureArrival:id=>events.push(['arrive',id,now()])},
  '@/lib/adventure-clock-calibration':{adventureIntentRemaining:()=>options.intentLeft,calibrateAdventureClock:(d,at)=>events.push(['align',d.serverNow,at])},
  '@/lib/app-major-update-api':{fetchAdventureDisplay:async()=>{reads++;events.push(['read',now()]);if(options.read)return options.read(snapshot,now());return {serverNow:iso(now()-10000),activeAdventure:snapshot.data.activeAdventure};},settleAdventure:async id=>events.push(['settle',id])},
  '@/lib/adventure-prefetch':{warmAdventureCompletion:async()=>{}},
  '@/lib/adventure-journal-jobs':{readAdventureJournalJob:()=>job,pauseAdventureJournalJobs(){},resumeAdventureJournalJobs(){},restoreAdventureJournalProjection(){}},
  '@/lib/adventure-delivery':{pauseAdventureDelivery(){},resumeAdventureDelivery(){}},'@/lib/session-lifecycle':{sessionEpoch:()=>epoch},
 },time.globals);
 return {h,time,events,render:()=>h.render(AdventureArrivalGate),get snapshot(){return snapshot;},set snapshot(v){snapshot=v;},get reads(){return reads;},
  state(value){app.currentState=value;listeners.forEach(fn=>fn(value));},switch(){epoch++;},setJob(v){job=v;}};
}
test('foreground gate starts final-five-minute calibration without opening Adventure; same segment reads once',async()=>{
 const x=fixture();x.render();await flush();x.time.advance(59999);assert.equal(x.reads,0);x.time.advance(1);await flush();assert.equal(x.reads,1);
 x.render();x.time.advance(20000);await flush();assert.equal(x.reads,1);assert.ok(x.events.some(e=>e[0]==='align'));x.h.unmount();
});
test('App resume refresh calibrates before any Adventure route; a new Start during an old refresh does not rewind',async()=>{
 const pending=deferred(),x=fixture({refresh:()=>pending.promise});x.render();
 x.snapshot={...x.snapshot,receivedAt:11000};pending.resolve();await flush();assert.ok(x.events.some(e=>e[0]==='align'));
 x.state('background');x.render();x.state('active');x.render();x.snapshot={...x.snapshot,receivedAt:12000};await flush();assert.equal(x.events.filter(e=>e[0]==='align').length,2);x.h.unmount();
 const slow=deferred(),y=fixture({refresh:()=>slow.promise});y.render();y.time.advance(20);y.setJob({localStartedAt:10020});y.snapshot={...y.snapshot,receivedAt:10020};slow.resolve();await flush();assert.equal(y.events.some(e=>e[0]==='align'),false);y.h.unmount();
});
test('a delayed receipt still calibrates when the optimistic display enters its final five minutes',async()=>{
 const x=fixture({left:400000,intentLeft:301000});x.render();x.time.advance(999);assert.equal(x.reads,0);x.time.advance(1);await flush();assert.equal(x.reads,1);x.h.unmount();
});
test('offline final-window read has finite retries, keeps trusted deadline and stops in background',async()=>{
 const x=fixture({left:300000,read:()=>Promise.reject(Error('offline'))});x.render();x.time.advance(0);await flush();
 for(const ms of [2000,4000,8000]){x.time.advance(ms);await flush();}assert.equal(x.reads,4);
 x.time.advance(10000);await flush();assert.equal(x.reads,4);assert.equal(x.events.some(e=>e[0]==='arrive'),false);
 x.state('background');x.render();assert.equal(x.time.timers.size,0);x.h.unmount();
});
test('late final-window responses after account/pair change cannot calibrate or reveal another trip',async()=>{
 for(const reason of ['account','pair','unmount']){const response=deferred(),x=fixture({left:300000,read:()=>response.promise});x.render();x.time.advance(0);await flush();const before=x.events.filter(e=>e[0]==='align').length;
  if(reason==='account')x.switch();else if(reason==='pair')x.snapshot={...x.snapshot,data:{...x.snapshot.data,pairVersion:'new'}};else x.h.unmount();
  response.resolve({serverNow:iso(0)});await flush();assert.equal(x.events.filter(e=>e[0]==='align').length,before);assert.equal(x.events.some(e=>e[0]==='cache'),false);x.h.unmount();}
});
test('trusted zero reveals prepared treasure before settlement request resolves; pending Start never authorizes it',async()=>{
 const x=fixture({left:2000});x.render();x.time.advance(0);await flush();x.render();x.time.advance(1999);assert.equal(x.events.some(e=>e[0]==='arrive'),false);
 x.time.advance(1);assert.ok(x.events.some(e=>e[0]==='arrive'),'local projection happens synchronously at the trusted deadline');x.h.unmount();
 const y=fixture({left:2000});y.snapshot.data.activeAdventure.localStartPending=true;y.render();y.time.advance(10000);await flush();assert.equal(y.reads,0);assert.equal(y.events.some(e=>e[0]==='arrive'),false);y.h.unmount();
});
test('durable optimistic anchor survives remount/restart, never changes immutable Start dates or wire intent',()=>{
 const life={subscribeSessionIdentity:()=>()=>{}},h=hooks();
 const api=load('apps/mobile/src/lib/adventure-clock-calibration.ts',{react:h.react,'./session-lifecycle':life});
 const job={localStartedAt:10000,startedAt:iso(0),previewEndsAt:iso(21600000)},before=JSON.stringify(job);
 assert.equal(api.adventureIntentRemaining(job,12000),21598000);assert.equal(api.adventureIntentRemaining(job,70000),21540000);assert.equal(JSON.stringify(job),before);
 assert.equal(api.adventureIntentRemaining({startedAt:iso(0)}),undefined);
});
test('numeric calibration can adjust upward once at final window, then ticks 1:1; real acceleration shortens only once',()=>{
 const {createAdventurePresentationClock}=load('apps/mobile/src/lib/adventure-presentation-clock.ts');const c=createAdventurePresentationClock();
 const input=(ms,patch={})=>({identity:'A:B:pair',adventureId:'trip',pending:false,startedAt:iso(0),endsAt:iso(360000),now:base+ms,clockNow:10000+ms,...patch});
 c.read(input(0));assert.equal(c.read(input(60000)).remaining,300000);
 const calibration={revision:1,serverNow:base+48000,endsAt:base+360000,receivedAt:70000};assert.equal(c.read(input(60000,{calibration})).remaining,312000);
 assert.equal(c.read(input(61000,{calibration})).remaining,311000);
 const next=c.read(input(62000,{endsAt:iso(260000)}));assert.equal(next.remaining,198000);
 assert.equal(c.read(input(63000,{endsAt:iso(260000)})).remaining,197000);
});

test('slow final verification first aligns numbers to the trusted arrival anchor, so an optimistic zero cannot strand the page',async()=>{
 const pending=deferred(),x=fixture({left:20000,intentLeft:2000,read:()=>pending.promise});x.render();x.time.advance(0);await flush();
 const initial=x.events.find(e=>e[0]==='align');assert.ok(initial,'the existing trusted deadline is adopted before awaiting network');
 const {createAdventurePresentationClock}=load('apps/mobile/src/lib/adventure-presentation-clock.ts'),c=createAdventurePresentationClock();
 const view=c.read({identity:'A:B:pair',adventureId:'trip',pending:false,startedAt:iso(-21600000),endsAt:iso(20000),now:base,clockNow:10000,
  optimisticRemaining:2000,calibration:{revision:1,serverNow:Date.parse(initial[1]),receivedAt:initial[2],endsAt:base+20000}});
 assert.equal(view.remaining,20000);x.time.advance(2000);assert.equal(x.events.some(e=>e[0]==='arrive'),false);x.h.unmount();
});
