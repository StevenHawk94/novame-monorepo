const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
function harness({failures=new Set(),hangs=new Set(),globals={}}={}){
  const care=deferred(),calls=[],rpcArgs=[];let auth='me',careError=false;
  const snapshot={profile:{id:'me',timezone_name:'America/Los_Angeles'},economicTimezone:'UTC',partner:null,localDate:'2026-10-15',wallet:{balance:1}};
  const db={rpc:async(name,args)=>{
    calls.push(name);
    rpcArgs.push({name,args});
    if(name==='sync_device_economic_calendar_v2')return{data:{version:2,timezone:args.p_timezone,localDate:'2026-10-15'}};
    if(hangs.has(name))return new Promise(()=>{});
    if(failures.has(name))return {error:Error('read failed: '+name)};
    if(name==='burrow_bootstrap_v1'||name==='burrow_bootstrap_v2')return {data:snapshot};
    if(name==='daily_plus_bonus_state_v1')return {data:{eligible:true}};
    if(name==='adventure_collection_v2')return {data:{enabled:true,progress:[]}};
    if(name==='burrow_photo_usage_v1')return {data:{frame:{used:0}}};
    throw Error(name);
  },from:table=>{
    assert.equal(table,'moment_events');let need;
    const q={select:()=>q,eq:()=>q,contains:(_key,value)=>{need=value.need;return q;},order:()=>q,limit:async()=>{
      calls.push(`care:${need}`);await care.promise;return careError?{error:Error('care read failed')}:{data:[{created_at:`${need}-time`}]};
    }};return q;
  }};
  const route=load('apps/api/src/app/api/vnext/bootstrap/route.js',{
    'next/server':{NextResponse:{json:(body,options={})=>({body,...options})}},
    '@/lib/app-major-update':{authenticatedUserId:async()=>auth,appMajorUpdateServiceClient:()=>db,commandStatus:error=>error?400:200},
    '@/lib/burrow-unpaired-bootstrap.mjs':{unpairedBurrowBootstrap:async()=>{throw Error('unexpected fallback');}},
    '@/lib/burrow-reward-wallet.mjs':{readRewardWallet:async()=>{calls.push('wallet');if(failures.has('wallet'))throw Error('wallet supplement failed');return {wallet:{balance:10,version:2}};}},
    '@/lib/burrow-attention.mjs':{readBurrowAttention:async()=>{calls.push('attention');if(failures.has('attention'))throw Error('attention failed');return {moments:[]};}},
    '@/lib/adventure-bootstrap.mjs':{settleBootstrapAdventure:async(_db,_id,data)=>data},
    '@/lib/burrow-friend-visits.mjs':{projectFriendVisitBootstrap:data=>data},
    '@/lib/economic-calendar-contract.mjs':load('apps/api/src/lib/economic-calendar-contract.mjs'),
    '@/lib/device-economic-calendar.mjs':load('apps/api/src/lib/device-economic-calendar.mjs'),
  },{console:{error(){}},...globals});
  return {route,care,calls,rpcArgs,snapshot,setAuth:v=>auth=v,setCareError:v=>careError=v};
}
test('phone zone is synced after auth and before core, under JWT actor only; invalid zones do not fall back to a reset',async()=>{
 const h=harness();h.care.resolve();
 assert.equal((await h.route.GET({headers:{get:key=>key==='x-burrow-timezone'?'Asia/Shanghai':null},userId:'someone-else'})).status,200);
 assert.deepEqual(h.calls.slice(0,2),['sync_device_economic_calendar_v2','burrow_bootstrap_v1']);
 assert.deepEqual(JSON.parse(JSON.stringify(h.rpcArgs[0].args)),{p_user:'me',p_timezone:'Asia/Shanghai'});
 const bad=harness();assert.equal((await bad.route.GET({headers:{get:key=>key==='x-burrow-timezone'?'not/a-zone':null}})).status,400);assert.equal(bad.calls.length,0);
});
test('bootstrap starts all independent reads before care completes, then returns one atomic model',async()=>{
  const h=harness(),read=h.route.GET({});await flush();
  for(const expected of ['daily_plus_bonus_state_v1','adventure_collection_v2','wallet','burrow_photo_usage_v1','care:food','care:water','attention'])assert.ok(h.calls.includes(expected),expected);
  let completed=false;read.then(()=>completed=true);await flush();assert.equal(completed,false,'no partial bootstrap response');
  h.care.resolve();const response=await read;assert.equal(response.status,200);assert.equal(response.body.success,true);
  assert.deepEqual(JSON.parse(JSON.stringify(response.body.lastCareAt)),{food:'food-time',water:'water-time'});
  assert.equal(response.body.wallet.balance,10);assert.equal(response.body.adventureCollection.enabled,true);assert.equal(response.body.dailyPlusBonus.eligible,true);
  assert.equal(response.headers['Cache-Control'],'no-store');
});
test('capable startup explicitly selects the personal DTO; legacy startup remains unchanged',async()=>{
 const h=harness();h.care.resolve();const response=await h.route.GET({headers:{get:name=>name==='x-burrow-rooms'?'personal-v2':null}});
 assert.equal(h.calls[0],'burrow_bootstrap_v2');assert.equal(response.body.roomModel,'personal-v2');
 const old=harness();old.care.resolve();const legacy=await old.route.GET({});assert.equal(old.calls[0],'burrow_bootstrap_v1');assert.equal(legacy.body.roomModel,undefined);
});
test('failed optional care leaves the authoritative core usable without inventing cooldowns',async()=>{
  const h=harness();h.setCareError(true);h.care.resolve();const response=await h.route.GET({});assert.equal(response.status,200);
  assert.equal(response.body.lastCareAt,undefined);assert.equal(response.body.wallet.balance,10);
  assert.equal(response.body.success,true);assert.equal(response.body.dailyPlusBonus.eligible,true);
});
for(const name of ['daily_plus_bonus_state_v1','adventure_collection_v2','burrow_photo_usage_v1'])test(name+' failure does not fail Home or grant defaults',async()=>{
 const h=harness({failures:new Set([name])});h.care.resolve();const response=await h.route.GET({});
 assert.equal(response.status,200);assert.equal(response.body.profile.id,'me');
 const field={daily_plus_bonus_state_v1:'dailyPlusBonus',adventure_collection_v2:'adventureCollection',burrow_photo_usage_v1:'photoUsage'}[name];
 assert.equal(response.body[field],undefined);assert.equal(h.snapshot[field],undefined,'read does not mutate core object');
});
test('an unresponsive supplementary transport is bounded and late completion cannot mutate returned state',async()=>{
 const time=clock(),h=harness({globals:time.globals,hangs:new Set(['adventure_collection_v2'])});
 const read=h.route.GET({});await flush();let done=false;read.then(()=>done=true);
 time.advance(1199);await flush();assert.equal(done,false);
 time.advance(1);const response=await read;assert.equal(response.status,200);assert.equal(response.body.lastCareAt,undefined);
 assert.equal(response.body.adventureCollection,undefined);assert.equal(response.body.wallet.balance,10);
 h.care.resolve();await flush();assert.equal(response.body.lastCareAt,undefined);assert.equal(time.timers.size,0);
});
test('core failure still fails closed instead of inventing an authorized room',async()=>{
 const h=harness({failures:new Set(['burrow_bootstrap_v1'])});const response=await h.route.GET({});
 assert.equal(response.status,500);assert.deepEqual(h.calls,['burrow_bootstrap_v1']);assert.equal(response.body.success,undefined);
});
test('credit metadata failure preserves the authoritative core wallet; attention failure is independent',async()=>{
 const h=harness({failures:new Set(['wallet','attention'])});h.care.resolve();const response=await h.route.GET({});
 assert.equal(response.status,200);assert.equal(response.body.wallet.balance,1);
 assert.equal(response.body.coinState,undefined);assert.equal(response.body.attention,undefined);
 assert.equal(response.body.dailyPlusBonus.eligible,true);
});
test('authentication still precedes every bootstrap/database read',async()=>{
  const h=harness();h.setAuth(null);assert.equal((await h.route.GET({})).status,401);assert.deepEqual(h.calls,[]);
});
test('Home runs beside the production database and timing diagnostics expose no identity or content',async()=>{
 const h=harness();assert.equal(h.route.runtime,'nodejs');assert.equal(h.route.preferredRegion,'pdx1');
 h.care.resolve();const response=await h.route.GET({});
 assert.match(response.headers['Server-Timing'],/core;dur=\d+/);
 assert.match(response.headers['Server-Timing'],/app;dur=\d+/);
 assert.match(response.headers['Server-Timing'],/invocation;desc="first"/);
 assert.doesNotMatch(response.headers['Server-Timing'],/profile|partner|Bearer|userId|wallet|balance/);
 assert.match((await h.route.GET({})).headers['Server-Timing'],/invocation;desc="warm"/);
 const config=JSON.parse(require('node:fs').readFileSync('apps/api/vercel.json','utf8'));
 assert.deepEqual(config.functions['src/app/api/vnext/bootstrap/route.js'].regions,['pdx1']);
});
test('anonymous Home diagnostics correlate slow calls, never logging arbitrary client input',async()=>{
 const lines=[],h=harness({globals:{console:{info:(...args)=>lines.push(args),error(){}}}});
 h.care.resolve();
 const read=(id,sample)=>h.route.GET({headers:{get:name=>name==='x-burrow-trace'?id:name==='x-burrow-previous'?sample:null}});
 await read('sensitive text','abcdef0123456789.action.fetch.timeout.12.0.20000\nunsafe');
 assert.equal(lines.length,0);
 const previous='abcdef0123456789.action.fetch.timeout.12.0.20000';
 await read('deadbeef12345678',previous);
 assert.deepEqual(lines[0],['[home/client]',previous]);
 assert.equal(lines[1][1],'deadbeef12345678');assert.match(lines[1][3],/core;dur=\d+/);
 assert.doesNotMatch(JSON.stringify(lines),/sensitive|unsafe|profile|Bearer|Shanghai/);
});
