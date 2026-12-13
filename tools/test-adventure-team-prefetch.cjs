const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,clock,deferred,flush}=require('./lifecycle-test-utils.cjs');
const base=Date.parse('2026-10-26T00:00:00Z'),iso=n=>new Date(n).toISOString();
const model=load('apps/mobile/src/lib/cooperative-adventure.ts');
const team=()=>({id:'party',version:1,ruleVersion:5,leaderId:'b',followerId:null,partnerId:'a',pairVersion:'pair',plus:false,
 startedAt:iso(base-7200000),progressAt:iso(base-7200000),progressFraction:0,endsAt:iso(base+14400000),leaderVariant:'pinky',followerVariant:'biscuit'});
const state=()=>({userId:'a',partnerId:'b',pairVersion:'pair',adventureId:null,team:null,joinable:team(),nudgeAvailable:false});
function harness(){
 const time=clock();let now=10000,owner='a',epoch=1;const requests=[],events=[];
 let snap={receivedAt:now,data:{profile:{id:'a'},partner:{id:'b'},pairVersion:'pair',localDate:'2026-10-26',serverNow:iso(base),activeAdventure:null}};
 const api=load('apps/mobile/src/lib/adventure-team-prefetch.ts',{
  './api':{apiClient:{get:url=>{const d=deferred();requests.push({url,...d});return d.promise;}}},
  './async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},time.globals),
  './burrow-store':{getBurrowSnapshot:()=>snap,burrowClock:()=>now},
  './session-lifecycle':{sessionUserId:()=>owner,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>events.push(fn)},
  './adventure-entry-state':{adventureEntryState:data=>({kind:data.activeAdventure?'ongoing':data.dailyAdventureUsed?'napping':'log'})},
 },time.globals);
 return{api,requests,advance:n=>{now+=n;time.advance(n);},snapshot:patch=>snap={...snap,...patch},data:patch=>snap={...snap,data:{...snap.data,...patch}},
  change:()=>{owner='c';epoch++;events.forEach(fn=>fn());},reply:(i,value=state())=>requests[i].resolve({success:true,serverNow:iso(base+now-10000),adventureTeam:value})};
}
test('paired entry is single flight, refreshes each minute and Start reads the newest local result',async()=>{
 const h=harness(),one=h.api.prefetchAdventureTeam(),two=h.api.prefetchAdventureTeam();
 assert.equal(one,two);assert.equal(h.requests.length,1);assert.equal(h.requests[0].url,'/api/vnext/adventure?coordination=1');
 assert.equal(h.api.readAdventureStartDecision(),undefined);h.reply(0);await one;
 assert.equal(h.api.readAdventureStartDecision().joinTarget,'party');
 h.advance(59999);await h.api.prefetchAdventureTeam();assert.equal(h.requests.length,1);
 assert.equal(h.api.nextAdventureTeamRefreshDelay(),1);
 h.advance(1);const next=h.api.prefetchAdventureTeam();assert.equal(h.requests.length,2);
 assert.equal(h.api.readAdventureStartDecision().joinTarget,'party','in-flight refresh does not block the cached decision');
 h.reply(1,{...state(),joinable:null});await next;
 assert.equal(h.api.readAdventureStartDecision().joinTarget,null,'latest negative clears an earlier positive');
 assert.equal(h.requests.length,2,'reading the latest result never issues another request');
});
test('remaining time is recomputed locally and is strictly greater than 20 minutes',async()=>{
 const h=harness(),first=h.api.prefetchAdventureTeam();
 h.reply(0,{...state(),joinable:{...team(),endsAt:iso(base+30*60000)}});await first;
 h.advance(59999);assert.equal(h.api.readAdventureStartDecision().joinTarget,'party');
 h.advance(9*60000+1);assert.equal(h.api.readAdventureStartDecision().joinTarget,null);
 assert.equal(h.requests.length,1,'elapsed time requires no network roundtrip');
});
test('old scope or identity replies cannot arm Start; unpaired and used quota skip the read',async()=>{
 const h=harness(),stale=h.api.prefetchAdventureTeam();
 h.data({pairVersion:'new'});h.reply(0);await stale;assert.equal(h.api.readAdventureStartDecision(),undefined);
 const late=h.api.prefetchAdventureTeam();h.change();h.reply(1);await late;assert.equal(h.api.readAdventureStartDecision(),undefined);
 const unpaired=harness();unpaired.data({partner:null,pairVersion:null});await unpaired.api.prefetchAdventureTeam();
 assert.equal(unpaired.api.readAdventureStartDecision().joinTarget,null);assert.equal(unpaired.requests.length,0);
 for(const patch of [{activeAdventure:{id:'mine'}},{dailyAdventureUsed:true}]){
  const used=harness();used.data(patch);await used.api.prefetchAdventureTeam();assert.equal(used.requests.length,0);
 }
});
test('no result gets one five-second click budget; a late response cannot change the chosen Solo',async()=>{
 const h=harness(),entry=h.api.prefetchAdventureTeam(),choice=h.api.waitForAdventureStartDecision();
 let finished=false;void choice.then(()=>{finished=true;});
 h.advance(4999);await flush();assert.equal(finished,false);
 h.advance(1);assert.equal((await choice).joinTarget,null);assert.equal(h.requests.length,1);
 h.reply(0);await entry;assert.equal(h.api.readAdventureStartDecision().joinTarget,'party');
 assert.equal((await choice).joinTarget,null);
 const fast=harness(),early=fast.api.waitForAdventureStartDecision();fast.reply(0);
 assert.equal((await early).joinTarget,'party');
});
test('refresh failure or invalid identity retains the last valid result; no result on failure falls back Solo',async()=>{
 const h=harness(),p=h.api.prefetchAdventureTeam();h.reply(0);await p;
 h.advance(60000);const next=h.api.prefetchAdventureTeam();h.requests[1].reject(Error('offline'));await next;
 assert.equal(h.api.readAdventureStartDecision().joinTarget,'party');
 h.advance(60000);const malformed=h.api.prefetchAdventureTeam();h.reply(2,{...state(),userId:'other'});await malformed;
 assert.equal(h.api.readAdventureStartDecision().joinTarget,'party');
 const empty=harness(),choice=empty.api.waitForAdventureStartDecision();empty.requests[0].reject(Error('offline'));assert.equal((await choice).joinTarget,null);
});
test('join preview inherits only remaining time/progress, checks exact identity and inclusive ten-minute cutoff',()=>{
 const scope={userId:'a',partnerId:'b',pairVersion:'pair'},s=state(),p=model.previewAdventureJoin(s,scope,base);
 assert.equal(p.followerId,'a');assert.equal(p.progressFraction,1/3);assert.equal(Date.parse(p.endsAt)-base,14400000/1.5);
 assert.equal(s.joinable.followerId,null,'cached eligibility stays immutable');
 for(const patch of [{userId:'c'},{partnerId:'c'},{pairVersion:'new'},{adventureId:'own'}])assert.equal(model.previewAdventureJoin({...s,...patch},scope,base),undefined);
 for(const patch of [{ruleVersion:4},{leaderId:'c'},{partnerId:'c'},{pairVersion:'new'},{followerId:'c'},
  {endsAt:iso(base+600000)},{endsAt:'bad'},{progressAt:'bad'},{progressAt:iso(base+1)},{progressFraction:NaN}])
  assert.equal(model.previewAdventureJoin({...s,joinable:{...s.joinable,...patch}},scope,base),undefined);
 assert.ok(model.previewAdventureJoin({...s,joinable:{...s.joinable,endsAt:iso(base+601000)}},scope,base));
});
test('pending Couple clock starts inherited progress immediately, receipt corrections keep one lifetime and nondecreasing position',()=>{
 const clock=load('apps/mobile/src/lib/adventure-presentation-clock.ts').createAdventurePresentationClock();
 const predicted=model.previewAdventureJoin(state(),{userId:'a',partnerId:'b',pairVersion:'pair'},base);
 const input={identity:'a:b:pair',adventureId:'pending:mine',pending:true,startedAt:iso(base),endsAt:predicted.endsAt,team:predicted,now:base,clockNow:0};
 const first=clock.read(input);assert.equal(first.progress,1/3);assert.equal(first.remaining,9600000);assert.ok(first.motion.target>first.progress);
 const next=clock.read({...input,now:base+1000,clockNow:1000});assert.ok(next.progress>first.progress);assert.equal(next.remaining,first.remaining-1000);
 const accepted=clock.read({...input,adventureId:'own-personal-id',pending:false,team:{...predicted,version:2},now:base+2000,clockNow:2000});
 assert.equal(accepted.lifetime,first.lifetime);assert.ok(accepted.progress>=next.progress);
});
test('only focused foreground input owns bounded refresh; blur/background/unmount release timers and listeners',()=>{
 const h=hooks(),events=new Set(),calls=[];let focused=true,scope='a:b:pair:',enabled=true;const timers=new Map();let seq=0;
 const app={currentState:'active',addEventListener:(_name,fn)=>{events.add(fn);return{remove:()=>events.delete(fn)};}};
 const hook=load('apps/mobile/src/lib/use-adventure-team-prefetch.ts',{
  react:h.react,'react-native':{AppState:app},'@react-navigation/native':{useIsFocused:()=>focused},
  './burrow-store':{useBurrowSelector:()=>scope},'./adventure-team-prefetch':{prefetchAdventureTeam:async()=>calls.push(scope),nextAdventureTeamRefreshDelay:()=>60000},
 },{setTimeout:(fn,ms)=>{assert.equal(ms,60000);timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id)});
 const render=()=>h.render(()=>hook.useAdventureTeamPrefetch(enabled));render();assert.equal(calls.length,1);assert.equal(timers.size,1);
 app.currentState='background';events.forEach(fn=>fn());assert.equal(timers.size,0);
 app.currentState='active';events.forEach(fn=>fn());assert.equal(calls.length,2);
 focused=false;render();assert.equal(timers.size,0);assert.equal(events.size,0);
 focused=true;scope='a:c:new:';render();assert.equal(calls.at(-1),scope);
 enabled=false;render();assert.equal(timers.size,0);h.unmount();assert.equal(events.size,0);
 for(const file of ['apps/mobile/src/components/burrow/burrow-screen.tsx','apps/mobile/src/components/burrow/adventure-journal-screen.tsx','apps/mobile/app/(main)/reflect-guided.tsx','apps/mobile/src/components/burrow/adventure-record-completion.tsx'])
  assert.match(fs.readFileSync(file,'utf8'),/useAdventureTeamPrefetch\(/);
});
test('narrow API authenticates/capability-gates/rate-limits and uses same service RPC without exposing personal content',async()=>{
 let owner='a',limited=false;const calls=[];
 const route=load('apps/api/src/app/api/vnext/adventure/route.js',{
  'next/server':{NextResponse:{json:(body,options={})=>({body,...options})}},
  '@/lib/app-major-update':{authenticatedUserId:async()=>owner,appMajorUpdateServiceClient:()=>({rpc:async(name,args)=>{calls.push([name,args]);return{data:state()};}}),commandStatus:()=>200},
  '@/lib/adventure-bootstrap.mjs':{readAdventureDisplay:async()=>{throw Error('must not read private display');}},
  '@/lib/security-boundary':{securityRateLimit:async()=>{if(limited)throw Object.assign(Error('rate'),{status:429});},securityFailure:()=>({status:429})},
 });
 const request=cap=>({nextUrl:{searchParams:new URLSearchParams('coordination=1')},headers:{get:key=>key==='x-burrow-adventure'&&cap?'5':null}});
 assert.equal((await route.GET(request(false))).status,426);assert.equal(calls.length,0);
 const value=await route.GET(request(true));assert.equal(value.headers['Cache-Control'],'no-store');assert.equal(value.body.adventureTeam.userId,'a');
 assert.deepEqual(Object.keys(value.body).sort(),['adventureTeam','serverNow','success']);assert.equal(calls[0][0],'adventure_team_snapshot_v1');assert.equal(calls[0][1].p_user,'a');
 limited=true;assert.equal((await route.GET(request(true))).status,429);assert.equal(calls.length,1);
 owner=null;assert.equal((await route.GET(request(true))).status,401);
});
test('closer following and wider dirt remain bounded with six slots and no per-frame bridge work',()=>{
 const p=load('apps/mobile/src/lib/adventure-digging-path.ts');assert.equal(p.DIGGING_FOLLOWER_DISTANCE,48);
 let maxX=0,minY=0;for(let i=0;i<6;i++)for(let t=0;t<=1;t+=.01){const v=p.diggingDirtParticle(t,i,1);if(v.opacity){maxX=Math.max(maxX,v.x);minY=Math.min(minY,v.y);}}
 assert.ok(maxX>80&&maxX<100);assert.ok(minY< -25&&minY> -40);
 const source=fs.readFileSync('apps/mobile/src/components/burrow/adventure-digging-route.tsx','utf8');
 assert.match(source,/length:6/);assert.doesNotMatch(source,/runOnJS|setInterval|setTimeout|Skia/);
});

test('if the exact predicted trip is no longer joinable, the accepted Solo deadline replaces its forecast without remount',()=>{
 const clock=load('apps/mobile/src/lib/adventure-presentation-clock.ts').createAdventurePresentationClock();
 const predicted=model.previewAdventureJoin(state(),{userId:'a',partnerId:'b',pairVersion:'pair'},base);
 const input={identity:'a:b:pair',adventureId:'pending:mine',pending:true,startedAt:iso(base),endsAt:predicted.endsAt,team:predicted,now:base,clockNow:0};
 const first=clock.read(input),now=base+5000,endsAt=iso(now+21600000);
 const solo={...predicted,id:'own',leaderId:'a',followerId:null,partnerId:'b',progressAt:iso(now),progressFraction:0,endsAt};
 const settled=clock.read({...input,now,clockNow:5000,pending:false,adventureId:'confirmed',startedAt:iso(now),endsAt,team:solo});
 assert.equal(settled.remaining,21600000);assert.equal(settled.lifetime,first.lifetime);assert.ok(settled.progress>=first.progress);
 assert.equal(clock.read({...input,now:now+1000,clockNow:6000,pending:false,adventureId:'confirmed',startedAt:iso(now),endsAt,team:solo}).remaining,21599000);
});
