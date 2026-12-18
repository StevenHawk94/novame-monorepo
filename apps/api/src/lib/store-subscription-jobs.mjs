import {readAppleSubscription} from './apple-store-state.mjs'
import {applyStoreSnapshot} from './store-subscription-state.mjs'
import {reconcileGoogleSubscription} from './google-store-state.mjs'

async function reconcileJob(db,job){
 let done=false,reason='store_check_failed'
 try{
  if(job.store==='google'){
   const result=await reconcileGoogleSubscription(db,job.credential,job.user_id,{acknowledge:true})
   done=!result.acknowledgementPending
  }else{
   const snapshot=await readAppleSubscription({
    credential:job.credential,transactionId:job.snapshot.transactionId,
    environment:job.environment==='sandbox'?'Sandbox':'Production',expectedUser:job.user_id,boundWorker:true,
   })
   await applyStoreSnapshot(db,job.user_id,snapshot)
   done=true
  }
 }catch(error){
  const known=['subscription_state_unavailable','incomplete_store_response','store_app_mismatch',
   'purchase_account_conflict','sandbox_account_conflict','production_account_conflict','subscription_commit_pending']
  if(known.includes(error?.message))reason=error.message
  console.warn('[store-subscription] reconciliation deferred',{
   store:job.store,environment:job.environment,
   reason:known.includes(error?.message)?error.message:'store_check_failed',
   appleError:Number.isInteger(error?.apiError)?error.apiError:undefined,
  })
 }
 const saved=await db.rpc('complete_subscription_check_v2',{p_store:job.store,p_env:job.environment,
  p_credential:job.credential,p_lease:job.lease_id,p_observed_at:job.observed_at,p_success:done})
 if(saved.error)throw Error('subscription_queue_unavailable')
 const incident=await db.rpc('note_subscription_incident_v1',{p_store:job.store,p_env:job.environment,
  p_credential:job.credential,p_reason:done?'clear':reason})
 if(incident.error)console.warn('[store-subscription] incident tracking unavailable')
 return done
}

async function claimChecks(db,environment,limit){
 const jobs=await db.rpc('claim_subscription_checks_v2',{p_environment:environment,p_limit:limit})
 if(jobs.error)throw Error('subscription_queue_unavailable')
 const results=await Promise.allSettled((jobs.data??[]).map(job=>reconcileJob(db,job)))
 if(results.some(result=>result.status==='rejected'))throw Error('subscription_queue_unavailable')
 return {checked:results.filter(result=>result.value).length,deferred:results.filter(result=>!result.value).length}
}

/** Reserve capacity for paid users even when old Sandbox receipts keep retrying. */
export async function drainSubscriptionChecks(db){
 const lanes=[claimChecks(db,'sandbox',1)]
 if(process.env.BURROW_STORE_SANDBOX_ONLY!=='true')lanes.push(claimChecks(db,'production',3))
 const results=await Promise.allSettled(lanes)
 if(results.some(result=>result.status==='rejected'))throw Error('subscription_queue_unavailable')
 return {
  checked:results.reduce((count,result)=>count+result.value.checked,0),
  deferred:results.reduce((count,result)=>count+result.value.deferred,0),
 }
}
