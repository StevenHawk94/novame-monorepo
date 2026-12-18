const {test}=require('node:test')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const {load}=require('./lifecycle-test-utils.cjs')
const hash=s=>crypto.createHash('sha256').update(s).digest('hex')

function fixture({state='checking',timeout=false,revoked=false,other=false,failPrepare=false,disagree=false,attempts=1}={}){
 const target=crypto.randomUUID(),source=crypto.randomUUID(),calls=[]
 const job={id:'case',lease:'lease',environment:'production',store:'apple',reviewer:'A',approver:'B',attempts,
  signed_owner:source,requester:target,state,credential:'123',digest:hash('123'),transaction_digest:hash('456')}
 let owner=other?crypto.randomUUID():source
 const client={async setAppAccountToken(id,body){
  assert.equal(calls.at(-1),'prepare')
  calls.push('put')
  assert.equal(id,'123')
  assert.equal(body.appAccountToken,target)
  owner=body.appAccountToken
  if(timeout)throw Error('timed out')
 }}
 const store={appleClient:()=>client,requireSandboxStoreEnvironment(){},storeFailure(code){throw Error(code)},
  async currentAppleTransaction(tx){return disagree?{...tx,appAccountToken:crypto.randomUUID()}:tx},
  async inspectAppleSubscription(){
   calls.push('read')
   return {transaction:{environment:'Production',inAppOwnershipType:'PURCHASED',purchaseDate:Date.now()-1000,originalTransactionId:'123',transactionId:'456',appAccountToken:owner},
    snapshot:{state:revoked?'revoked':'active',environment:'production',transactionId:'456',credential:'123',periodEnd:new Date(Date.now()+600000).toISOString()}}
  }}
 const api=load('apps/api/src/lib/subscription-recovery.mjs',{'node:crypto':crypto,'./apple-store-state.mjs':store,
  './store-subscription-state.mjs':{},'./google-store-state.mjs':{}},{process:{env:{}}})
 const db={async rpc(name,args){
  if(name==='claim_subscription_recovery_v1')return {data:job.state==='checking'&&!args.p_allow_write?null:job}
  assert.equal(args.p_case,job.id)
  calls.push(args.p_step)
  if(args.p_step==='prepare'&&failPrepare)return {error:{message:'recovery_guard'}}
  if(args.p_step==='commit')assert.equal(owner,target)
  return {data:{prepare:'confirming',block:'blocked',commit:'completed'}[args.p_step]}
 }}
 return {api,db,calls,job,confirm:()=>{owner=target},run:()=>api.processRecovery(db,'production',true)}
}
test('400: external timeout after success rechecks Apple before committing and never repeats PUT',async()=>{
 const h=fixture({timeout:true})
 assert.equal(await h.api.drainRecoveryCases(h.db),'idle')
 assert.equal(await h.run(),'completed')
 assert.deepEqual(h.calls,['read','prepare','put','read','commit'])
})
test('400: reclaim does read-only compensation even with new writes off',async()=>{
 const h=fixture({state:'confirming'})
 assert.equal(await h.api.drainRecoveryCases(h.db),'confirming')
 h.confirm()
 assert.equal(await h.api.drainRecoveryCases(h.db),'completed')
 assert.deepEqual(h.calls,['read','read','commit'])
})
test('400: revoked, changed owner, stale evidence, altered credentials and conflicting reviewers stop before PUT',async()=>{
 for(const opt of [{other:true},{revoked:true},{failPrepare:true},{state:'confirming',attempts:5},{}]){
  const h=fixture(opt)
  if(!Object.keys(opt).length)h.job.digest='wrong'
  assert.equal(await h.run(),'blocked')
  assert.equal(h.calls.includes('put'),false)
 }
 const inconsistent=fixture({disagree:true})
 await assert.rejects(inconsistent.run(),/subscription_state_unavailable/)
 assert.deepEqual(inconsistent.calls,['read'])
 const h=fixture()
 h.job.approver=h.job.reviewer
 assert.equal(await h.run(),'blocked')
 assert.deepEqual(h.calls,['block'])
})
test('400: support requests are session scoped and never return another account or the store token',async()=>{
 const db={rpc:async()=>({data:{own:false,plus:true,case:null,domain:'production',productionBlocked:false}})},calls=[]
 const route=load('apps/api/src/app/api/subscriptions/recovery/route.js',{
  '@/lib/app-major-update':{appMajorUpdateServiceClient:()=>db},
  '@/lib/auth-guard':{verifySensitiveSession:async()=>({user:{id:'caller'}})},
  '@/lib/apple-store-state.mjs':{storeFailure:(e,status)=>{throw Object.assign(Error(e),{status})}},
  '@/lib/security-boundary':{securityFailure:e=>Response.json({},{status:e.status}),securityRateLimit:async()=>{}},
  '@/lib/subscription-recovery.mjs':{reviewPurchase:async(_,id,store,receipt,diagnose)=>{calls.push([id,store,diagnose]);return {id:'ticket'}}},
 },{process:{env:{}},Response})
 const post=body=>route.POST({text:async()=>JSON.stringify(body)})
 assert.deepEqual(await (await post({action:'status',userId:'caller'})).json(),{own:false,plus:true,review:null,domainConflict:false})
 assert.equal((await post({action:'review',userId:'other'})).status,401)
 assert.equal((await post({action:'approve',userId:'caller'})).status,400)
 for(const action of ['diagnose','review']){
  const res=await post({action,userId:'caller',store:'apple',receipt:'secret',prior_owner:'other'})
  assert.deepEqual(await res.json(),{id:'ticket'})
  assert.equal(res.headers.get('cache-control'),'no-store')
 }
 assert.deepEqual(calls,[['caller','apple',true],['caller','apple',false]])
})
test('400: restore may locate a transferred Apple chain by old JWS, but only current matching ownership grants',async()=>{
 const old=crypto.randomUUID(),target=crypto.randomUUID(),third=crypto.randomUUID()
 const store=load('apps/api/src/lib/apple-store-state.mjs',{'@apple/app-store-server-library':{AppStoreServerAPIClient:class{}}},{Buffer})
 const paid=[]
 let user=target,owner=target,binding=target
 const db={from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:binding===undefined?null:{user_id:binding}})})}
 const route=load('apps/api/src/app/api/apple-iap/route.js',{
  '@supabase/supabase-js':{createClient:()=>db},'@/lib/auth-guard':{verifyToken:async()=>({id:user})},
  '@/lib/apple-store-state.mjs':{...store,verifyAppleTransaction:async()=>({originalTransactionId:'101',transactionId:'101',appAccountToken:old,
    productId:'novame.plus.yearly',type:'Auto-Renewable Subscription',environment:'Production'}),
    inspectAppleSubscription:async()=>({transaction:{appAccountToken:owner},snapshot:{state:'active'}})},
  '@/lib/store-subscription-state.mjs':{applyStoreSnapshot:async(_,id)=>{paid.push(id);return {tier:'plus'}}},
  '@/lib/security-boundary':{...load('apps/api/src/lib/security-boundary.js',{},{Response}),securityRateLimit:async()=>{}},
 },{Response,process:{env:{}}})
 const run=()=>route.POST({headers:new Headers(),text:async()=>JSON.stringify({userId:user,jws:'old-signed-transaction'})})
 assert.equal((await run()).status,200)
 for(const values of [[old,target,target],[third,target,target],[target,old,target],[target,undefined,target],[target,target,undefined],[target,target,null]]){
  ;[user,owner,binding]=values
  const denied=await run()
  assert.equal(denied.status,409)
  assert.equal((await denied.json()).code,'PURCHASE_ACCOUNT_CONFLICT')
 }
 assert.deepEqual(paid,[target])
})
test('400: admin approval requires authentication, same origin, and explicit confirmation',async()=>{
 const actor=crypto.randomUUID(),calls=[]
 let allowed=false
 const api=load('apps/admin/src/app/api/admin/subscription-recovery/route.js',{
  '@/lib/auth/require-admin':{requireAdmin:async()=>allowed?{user:{id:actor}}:{error:Response.json({},{status:403})}},
  '@/lib/supabase/admin':{createAdminClient:()=>({rpc:async(name,params)=>{calls.push(params);return {data:'approved'}}})},
 },{Response,URL})
 const post=(origin,confirmed=true)=>api.POST(new Request('https://console.example/api',{method:'POST',
  headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),admin:'spoof',action:'approve',confirmed,evidence:'SUPPORT-110'})}))
 assert.equal((await post('https://console.example')).status,403)
 allowed=true
 assert.equal((await post('https://third.example')).status,403)
 assert.equal((await post('https://console.example','false')).status,400)
 assert.equal((await post('https://console.example')).status,200)
 assert.equal(calls.length,1);assert.equal(calls[0].p_admin,actor)
})
