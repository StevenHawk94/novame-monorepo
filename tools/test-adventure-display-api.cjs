const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const id='11111111-1111-4111-8111-111111111111';
const json=(body,options={})=>({body,status:options.status??200,headers:options.headers});
const request=body=>({text:async()=>JSON.stringify(body),headers:new Headers(body.encounterVersion===5?{'x-burrow-adventure':'5'}:{})});
function harness(){
 let owner='me',display={userId:'me',adventurePlan:{version:'frozen'}},fail=false,coordination,result={applied:true,adventureId:id,endsAt:'2026-10-15T00:01:00Z'};
 const calls=[],after=[],common={
  'next/server':{NextResponse:{json},after:callback=>after.push(callback)},
  '@/lib/push-notifications':{drainPushNotificationOutbox:async()=>calls.push(['drain'])},
  '@/lib/app-major-update':{authenticatedUserId:async()=>owner,appMajorUpdateServiceClient:()=>({rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:name==='adventure_team_snapshot_v1'?coordination:result};}}),
   majorUpdateEnabled:async()=>true,commandStatus:error=>error?409:200},
  '@/lib/adventure-bootstrap.mjs':{readAdventureDisplay:async(_db,user,adventure)=>{calls.push(['display',user,adventure]);if(fail)throw Error('read failure');return display;}},
 };
 const get=load('apps/api/src/app/api/vnext/adventure/route.js',common,{console:{error(){}}});
 const post=load('apps/api/src/app/api/vnext/command/route.js',{...common,'@/lib/burrow-reward-wallet.mjs':{withRewardWallet:async(_db,_id,data)=>data}},{console:{error(){},warn(){}}});
 return {get,post,calls,after,setOwner:v=>owner=v,setDisplay:v=>display=v,setFail:v=>fail=v,setResult:v=>result=v,setCoordination:v=>coordination=v};
}
test('start and idempotent replay both attach the frozen display; read failure never turns a committed start into failure',async()=>{
 const h=harness(),body={action:'start_adventure',recordId:id,idempotencyKey:'same-key',encounterVersion:3};
 let response=await h.post.POST(request(body));assert.equal(response.status,200);assert.equal(response.body.adventureDisplay.adventurePlan.version,'frozen');
 assert.equal(h.calls[0][1],'start_adventure_v3');assert.deepEqual(h.calls[1],['display','me',id]);
 h.setResult({applied:false,adventureId:id});response=await h.post.POST(request(body));assert.equal(response.body.adventureDisplay.adventurePlan.version,'frozen');
 h.setFail(true);response=await h.post.POST(request(body));assert.equal(response.body.success,true);assert.equal(response.body.adventureId,id);assert.equal(response.body.adventureDisplay,undefined);
});
test('v5 committed Start includes only invitation eligibility matching the trip and pair', async () => {
 const h=harness(),pairVersion='1'.repeat(32),team={id:'party',partnerId:id,pairVersion};
 const body={action:'start_adventure',recordId:id,idempotencyKey:'start-key',encounterVersion:5,partnerId:id,pairVersion,catalogRelease:'published-catalog'};
 h.setResult({adventureId:id,team});
 const eligible={userId:'me',adventureId:id,partnerId:id,pairVersion,team,nudgeAvailable:true};
 h.setCoordination(eligible);
 const confirmed=await h.post.POST(request(body));
 assert.equal(confirmed.body.success,true);assert.equal(confirmed.body.adventureCoordination,eligible);
 for (const stale of [{...eligible,pairVersion:'old'},{...eligible,adventureId:'old'},{...eligible,team:{id:'old'}}]) {
  h.setCoordination(stale);
  const start=await h.post.POST(request(body));
  assert.equal(start.body.success,true);assert.equal(start.body.adventureCoordination,undefined);
 }
});
test('lightweight recovery is authenticated, UUID-validated, scoped to the caller and never cached publicly',async()=>{
 const h=harness(),req=value=>({nextUrl:new URL(`https://example.com/api/vnext/adventure?adventureId=${value}`)});
 h.setOwner(null);assert.equal((await h.get.GET(req(id))).status,401);assert.equal(h.calls.length,0);
 h.setOwner('me');assert.equal((await h.get.GET(req('bad'))).status,400);assert.equal(h.calls.length,0);
 const response=await h.get.GET(req(id));assert.equal(response.body.success,true);assert.equal(response.headers['Cache-Control'],'no-store');assert.deepEqual(h.calls,[['display','me',id]]);
 h.setDisplay({error:'adventure_cancelled'});assert.equal((await h.get.GET(req(id))).body.error,'adventure_cancelled');
 h.setDisplay(null);assert.equal((await h.get.GET(req(id))).status,503);h.setFail(true);assert.equal((await h.get.GET(req(id))).status,500);
});

test('confirmed v5 Start returns before optional reads or push delivery; Couple and failed Start do not invite',async()=>{
 const h=harness(),pairVersion='1'.repeat(32),team={id:'party',partnerId:id,pairVersion};
 const body={action:'start_adventure',recordId:id,idempotencyKey:'start-key',encounterVersion:5,
  partnerId:id,pairVersion,catalogRelease:'published-catalog',confirmedStart:true};
 const endsAt='2026-10-15T00:01:00Z';
 h.setResult({adventureId:id,endsAt,team});
 const response=await h.post.POST(request(body));
 assert.equal(response.status,200);
 assert.deepEqual({...response.body},{success:true,adventureId:id,endsAt,team});
 assert.deepEqual(h.calls.map(call=>call.slice(0,2)),[['rpc','start_adventure_v5']]);
 assert.equal(h.after.length,1);
 await h.after[0]();assert.deepEqual(h.calls.at(-1),['drain']);
 for(const result of [{adventureId:id,endsAt,team:{...team,followerId:'me'}},{error:'pair_changed'}]){
  h.setResult(result);
  await h.post.POST(request(body));assert.equal(h.after.length,1);
 }
});

test('planned Start validates the explicit target, uses a distinct RPC and never waits on display or push',async()=>{
 const h=harness(),partnerId='22222222-2222-4222-8222-222222222222';
 const body={action:'start_adventure_planned',recordId:id,encounterVersion:5,idempotencyKey:'same-key',
  partnerId,pairVersion:'1'.repeat(32),catalogRelease:'published-catalog'};
 for(const invalid of [body,{...body,joinTarget:'invalid'},{...body,joinTarget:id,partnerId:null},{...body,joinTarget:null,encounterVersion:4}])
  assert.equal((await h.post.POST(request(invalid))).status,400);
 assert.equal(h.calls.length,0);
 for(const joinTarget of [null,id]){
  assert.equal((await h.post.POST(request({...body,joinTarget}))).status,200);
  assert.equal(h.calls.at(-1)[1],'start_adventure_planned_v1');
  assert.equal(h.calls.at(-1)[2].p_join_target,joinTarget);
 }
 assert.equal(h.calls.length,2,'no supplemental display/eligibility reads');
});
