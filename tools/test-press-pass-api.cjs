const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const pair='a'.repeat(32),id='00000000-0000-4000-8000-000000000001';
function fixture(){let user='owner',enabled=true,data={accepted:true},error=null;const calls=[],after=[],push=[];
 const db={rpc:async(name,args)=>{calls.push({name,args});return{data,error}}};
 const api=load('apps/api/src/app/api/vnext/press-pass/route.js',{'next/server':{NextResponse:{json:(body,options)=>({body,...options})},after:fn=>after.push(fn)},
 '@/lib/app-major-update':{authenticatedUserId:async()=>user,majorUpdateEnabled:async()=>enabled,appMajorUpdateServiceClient:()=>db},'@/lib/push-notifications':{drainPushNotificationOutbox:async(...args)=>push.push(args)}},{TextDecoder,URL});
 const req=(body)=>({url:'https://qa.invalid/api/vnext/press-pass',body:new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(JSON.stringify(body)));c.close()}})});
 return{...api,req,calls,after,push,setUser:v=>user=v,setEnabled:v=>enabled=v,setData:v=>data=v,setError:v=>error=v};
}
test('Press or Pass API verifies actor, validates small immutable commands, and returns private receipts',async()=>{
 const h=fixture(),body={action:'vote',key:id,id,pair,ticket:id,vote:false};
 h.setUser(null);assert.equal((await h.POST(h.req(body))).status,401);assert.equal(h.calls.length,0);h.setUser('owner');
 for(const changed of [{vote:'false'},{key:'bad'},{ticket:null},{pair:'other'},{action:'choose'},{extra:'x'.repeat(3000)}])assert.equal((await h.POST(h.req({...body,...changed}))).status,400);
 const r=await h.POST(h.req({...body,userId:'attacker'}));assert.equal(r.status,200);assert.equal(r.headers['Cache-Control'],'private, no-store');assert.equal(h.calls[0].args.p_user,'owner');assert.equal(h.calls[0].args.p_input.vote,false);
 h.setData({error:'pair_changed'});assert.equal((await h.POST(h.req(body))).status,409);h.setError({code:'connection_failed'});assert.equal((await h.POST(h.req(body))).status,503);
});
test('History allows authenticated unpaired read; composite cursor validated; notifications only follow explicit Nudge',async()=>{
 const h=fixture();assert.equal((await h.GET({url:'https://qa.invalid/?action=history'})).status,200);assert.equal(h.calls[0].args.p_pair,null);
 assert.equal((await h.GET({url:'https://qa.invalid/?action=history&before=bad'})).status,400);
 const before=encodeURIComponent('2026-12-11T00:00:00Z|'+id);assert.equal((await h.GET({url:'https://qa.invalid/?action=history&before='+before})).status,200);
 await h.GET({url:'https://qa.invalid/?pair='+pair});assert.equal(h.after.length,0);
 await h.POST(h.req({action:'nudge',pair,key:id,id}));assert.equal(h.after.length,1);await h.after[0]();assert.deepEqual([...h.push[0][2].eventTypes],['press_pass_nudge']);
 h.setEnabled(false);assert.equal((await h.GET({url:'https://qa.invalid/?pair='+pair})).status,403);
});
