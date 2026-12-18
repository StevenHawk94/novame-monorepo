const {test}=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {load}=require('./lifecycle-test-utils.cjs')

test('opens count cold start and background return, retry immutable IDs and fence a late response',async()=>{
 const session=load('apps/mobile/src/lib/session-lifecycle.ts')
 let timer,listener,data,ack
 const app={currentState:'active',addEventListener:(_,fn)=>{listener=fn;return {remove(){listener=null}}}}
 const calls=[]
 const {watchGrowthOpens}=load('apps/mobile/src/lib/growth-opens.ts',{
  'react-native':{AppState:app},'expo-crypto':{randomUUID},'../shared/storage/keys':{kGrowthOpens:{name:'test'}},
  './storage':{storage:{getString:()=>data,set:(_,s)=>data=s,remove:()=>data=undefined}},
  './session-lifecycle':session,'./api':{apiClient:{post:async(_,body)=>{
    calls.push(body)
    if(calls.length===1)throw Error('offline')
    return new Promise(resolve=>{ack=()=>resolve({success:true})})
  }}}
 },{setTimeout:fn=>timer=fn,clearTimeout:()=>timer=null})
 const tick=()=>new Promise(resolve=>setImmediate(resolve))
 watchGrowthOpens()()
 const stop=watchGrowthOpens()
 session.observeSessionIdentity('A')
 timer()
 listener('inactive');listener('active');session.observeSessionIdentity('A')
 assert.equal(JSON.parse(data).events.length,1)
 timer();await tick()
 listener('background');listener('inactive');listener('active')
 timer();await tick()
 assert.equal(calls[1].events[0].id,calls[0].events[0].id)
 assert.equal(calls[1].events.length,2)
 listener('background');session.observeSessionIdentity('B');listener('active')
 ack();await tick()
 assert.equal(JSON.parse(data).owner,'B')
 assert.equal(JSON.parse(data).events.length,1)
 timer();await tick();ack();await tick()
 assert.equal(data,undefined)
 stop();assert.equal(listener,null)
})

test('admin report authenticates first, validates days, returns aggregates without caching',async()=>{
 let blocked=true
 const {GET}=load('apps/admin/src/app/api/admin/growth/route.js',{
  '@/lib/auth/require-admin':{requireAdmin:async()=>blocked?{error:Response.json({}, {status:401})}:{}},
  '@/lib/supabase/admin':{createAdminClient:()=>({rpc:async(name,{p_days})=>{
   assert.equal(name,'admin_growth_v1');return {data:{days:p_days}}
  }})}
 },{Response,URL})
 const request=d=>GET({url:'https://example.org/?days='+d})
 assert.equal((await request(7)).status,401)
 blocked=false
 for(const n of [1,3,7,15,30]){
  const r=await request(n)
  assert.match(r.headers.get('cache-control'),/no-store/)
  assert.equal((await r.json()).days,n)
 }
 assert.equal((await request('14')).status,400)
})

test('real-only admin results use filtered sources for overview, CSV and paywall performance',async()=>{
 let blocked=true, fail=false
 const calls=[]
 const db={
  rpc:async name=>{
   calls.push(name)
   return fail?{error:{}}:{data:[{display_name:'Guest',paired:false}]}
  },
  from:name=>{
   calls.push(name)
   const result={
    data:name==='marketing_paywall_variants'?[{id:'one'}]:[],
    count:8,select(){return this},eq(k,v){if(v==='click')this.count=2;return this},
    neq(){this.count=3;return this},not(){return this},order(){return this},limit(){return this}
   }
   return result
  }
 }
 const route=key=>load('apps/admin/src/app/api/admin/'+key+'/route.js',{
   '@/lib/auth/require-admin':{requireAdmin:async()=>blocked?{error:Response.json({}, {status:401})}:{}},
   '@supabase/supabase-js':{createClient:()=>db},'@/lib/supabase/admin':{createAdminClient:()=>db}
 },{Response,process:{env:{}}}).GET
 const users=route('users'),stats=route('stats'),marketing=route('marketing-paywalls')
 for(const get of [users,stats,marketing])assert.equal((await get()).status,401)
 assert.deepEqual(calls,[])
 blocked=false
 assert.equal((await (await users()).json()).users.length,1)
 assert.deepEqual((await (await stats()).json()).dashboard,{users:8,activeSubs:3})
 assert.equal((await (await marketing()).json()).variants[0].ctr,0.25)
 assert.deepEqual(calls,['admin_real_users_v1','admin_real_profiles_v1','admin_real_profiles_v1','force_updates',
   'marketing_paywall_variants','admin_real_paywall_events_v1','admin_real_paywall_events_v1'])
 fail=true
 assert.equal((await users()).status,503)
 assert.equal(calls.at(-1),'admin_real_users_v1')
})
