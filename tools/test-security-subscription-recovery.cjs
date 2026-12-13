const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,deferred}=require('./lifecycle-test-utils.cjs');

function fixture(sandboxOnly=false){
 const calls=[],sandbox=deferred();
 const m=load('apps/api/src/lib/store-subscription-jobs.mjs',{
  './apple-store-state.mjs':{readAppleSubscription:async details=>{
   if(details.environment==='Sandbox')return sandbox.promise;
   return {state:'active'};
  }},
  './store-subscription-state.mjs':{applyStoreSnapshot:async(db,user,snapshot)=>calls.push(['apply',user,snapshot.state])},
  './google-store-state.mjs':{reconcileGoogleSubscription:async()=>({acknowledgementPending:true})},
 },{process:{env:{BURROW_STORE_SANDBOX_ONLY:String(sandboxOnly)}}});
 const db={rpc:async(name,args)=>{
  calls.push([name,args]);
  if(name==='claim_subscription_checks_v2'){
   const environment=args.p_environment;
   return {data:[{store:'apple',environment,credential:environment,user_id:environment,snapshot:{},observed_at:'2026-11-20T00:00:00Z',lease_id:'lease'}]};
  }
  return {};
 }};
 return {run:()=>m.drainSubscriptionChecks(db),calls,sandbox};
}

test('slow Sandbox status does not delay paid subscription settlement',async()=>{
 const h=fixture(),job=h.run();
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(h.calls.some(([type,environment])=>type==='apply'&&environment==='production'));
 assert.ok(h.calls.some(([type,args])=>type==='complete_subscription_check_v2'&&args.p_env==='production'&&args.p_success));
 h.sandbox.resolve({state:'expired'});
 const result=await job;
 assert.equal(result.checked,2);
 assert.equal(result.deferred,0);
 assert.deepEqual(h.calls.filter(([type])=>type==='claim_subscription_checks_v2')
  .map(([,args])=>[args.p_environment,args.p_limit]),[['sandbox',1],['production',3]]);
});
test('QA has no production worker, and missing Apple state releases the Sandbox lease for retry',async()=>{
 const h=fixture(true),job=h.run();
 h.sandbox.reject(Object.assign(Error('missing'),{apiError:4040010}));
 const result=await job;
 assert.equal(result.checked,0);
 assert.equal(result.deferred,1);
 assert.equal(h.calls.some(([type])=>type==='apply'),false);
 const completion=h.calls.find(([type])=>type==='complete_subscription_check_v2')[1];
 assert.equal(completion.p_env,'sandbox');
 assert.equal(completion.p_success,false);
 assert.equal(completion.p_observed_at,'2026-11-20T00:00:00Z');
 assert.equal(h.calls.filter(([type])=>type==='claim_subscription_checks_v2').length,1);
});
