const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const id='11111111-1111-4111-8111-111111111111';
const json=(body,options={})=>({body,status:options.status??200,headers:options.headers});
const request=body=>({text:async()=>JSON.stringify(body),headers:new Headers(body.encounterVersion===5?{'x-burrow-adventure':'5'}:{})});
function harness(){
 let owner='me',display={userId:'me',adventurePlan:{version:'frozen'}},fail=false,coordination,result={applied:true,adventureId:id,endsAt:'2026-10-15T00:01:00Z'};
 const calls=[],common={
  'next/server':{NextResponse:{json}},
  '@/lib/app-major-update':{authenticatedUserId:async()=>owner,appMajorUpdateServiceClient:()=>({rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:name==='adventure_team_snapshot_v1'?coordination:result};}}),
   majorUpdateEnabled:async()=>true,commandStatus:error=>error?409:200},
  '@/lib/adventure-bootstrap.mjs':{readAdventureDisplay:async(_db,user,adventure)=>{calls.push(['display',user,adventure]);if(fail)throw Error('read failure');return display;}},
 };
 const get=load('apps/api/src/app/api/vnext/adventure/route.js',common,{console:{error(){}}});
 const post=load('apps/api/src/app/api/vnext/command/route.js',{...common,'@/lib/burrow-reward-wallet.mjs':{withRewardWallet:async(_db,_id,data)=>data}},{console:{error(){},warn(){}}});
 return {get,post,calls,setOwner:v=>owner=v,setDisplay:v=>display=v,setFail:v=>fail=v,setResult:v=>result=v,setCoordination:v=>coordination=v};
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
