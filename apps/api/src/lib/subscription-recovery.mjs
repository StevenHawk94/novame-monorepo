import {createHash} from 'node:crypto'
import {verifyAppleTransaction,inspectAppleSubscription,currentAppleTransaction,appleClient,storeFailure,STORE_PRODUCTS,requireSandboxStoreEnvironment} from './apple-store-state.mjs'
import {readGoogleSubscription} from './google-store-state.mjs'
import {googleSubscriptionSnapshot} from './store-subscription-state.mjs'

const live=s=>['active','cancelled','grace_period'].includes(s.state)
const hash=value=>createHash('sha256').update(value).digest('hex')
const account=value=>typeof value==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)?value.toLowerCase():null

export async function reviewPurchase(db,user,store,receipt,diagnose=false){
 if(typeof receipt!=='string'||!receipt||receipt.length>64000)storeFailure('invalid_request',400)
 let snapshot,owner,family=false
 if(store==='apple'){
  const initial=await verifyAppleTransaction(receipt)
  if(!STORE_PRODUCTS[initial.productId]||initial.type!=='Auto-Renewable Subscription')storeFailure('invalid_store_transaction',400)
  const info=await inspectAppleSubscription({credential:initial.originalTransactionId,transactionId:initial.transactionId,environment:initial.environment})
  snapshot=info.snapshot
  owner=account(info.transaction.appAccountToken)
  family=info.transaction.inAppOwnershipType!=='PURCHASED'
 }else if(store==='google'){
  const {sub,observedAt}=await readGoogleSubscription(receipt)
  snapshot=googleSubscriptionSnapshot(sub,user,receipt,observedAt)
  owner=account(sub.externalAccountIdentifiers?.obfuscatedExternalProfileId)
 }else storeFailure('invalid_request',400)
 requireSandboxStoreEnvironment(snapshot.environment)
 if(!live(snapshot))storeFailure('SUBSCRIPTION_NOT_ENTITLED',409)
 const limited=await db.rpc('check_rate_limit',{p_bucket:'recovery:'+store+':'+hash(snapshot.credential),p_limit:20,p_window_seconds:600})
 if(limited.error||typeof limited.data?.allowed!=='boolean')storeFailure('security_check_unavailable')
 if(!limited.data.allowed)storeFailure('too_many_requests',429)
 if(diagnose){
  const {data,error}=await db.rpc('diagnose_subscription_review_v1',{p_user:user,p_store:store,p_env:snapshot.environment,
   p_credential:snapshot.credential,p_signed_owner:owner,p_family:family})
  if(error||!data)storeFailure('review_unavailable')
  return {...data,same:store==='apple'&&data.same,periodEnd:snapshot.periodEnd}
 }
 const {error,data}=await db.rpc('request_subscription_review_v1',{p_user:user,p_store:store,p_env:snapshot.environment,
  p_credential:snapshot.credential,p_transaction:snapshot.transactionId||snapshot.credential,p_signed_owner:owner,p_family:family})
 if(error||!data)storeFailure('review_unavailable')
 return {id:data}
}

// At most one Apple PUT per reviewed intent. A timeout leaves a durable
// confirming lease. Re-entry never guesses whether Apple accepted the write.
export async function processRecovery(db,environment,allowWrite){
 requireSandboxStoreEnvironment(environment)
 const {data:job,error}=await db.rpc('claim_subscription_recovery_v1',{p_env:environment,p_allow_write:allowWrite})
 if(error)storeFailure('review_queue_unavailable')
 if(!job)return 'idle'
 const advance=async(step,snapshot=null)=>{
  const r=await db.rpc('advance_subscription_recovery_v1',{p_case:job.id,p_lease:job.lease,p_step:step,p_snapshot:snapshot})
  if(r.error){
   if(step!=='block'&&(r.error.message==='recovery_guard'||job.attempts>=5))return advance('block')
   storeFailure('review_commit_pending')
  }
  return r.data
 }
 if(job.store!=='apple'||job.environment!==environment||!job.credential||hash(job.credential)!==job.digest||
    !account(job.requester)||!account(job.signed_owner)||!job.reviewer||!job.approver||job.reviewer===job.approver)
  return advance('block')
 const env=environment==='production'?'Production':'Sandbox'
 const client=appleClient(env)
 const inspect=async()=>{
  const info=await inspectAppleSubscription({environment:env,credential:job.credential},client)
  const current=await currentAppleTransaction(info.transaction,client)
  // These two signed endpoints may converge at different times after a PUT.
  // A disagreement cannot authorize a new write or a local transfer.
  if(current.originalTransactionId!==job.credential||current.inAppOwnershipType!=='PURCHASED'||
     current.revocationDate||current.purchaseDate!==info.transaction.purchaseDate||
     account(current.appAccountToken)!==account(info.transaction.appAccountToken))
   storeFailure('subscription_state_unavailable')
  return info
 }
 const valid=({transaction:tx,snapshot})=>live(snapshot)&&tx.inAppOwnershipType==='PURCHASED'&&
   tx.originalTransactionId===job.credential&&snapshot.credential===job.credential&&snapshot.environment===environment&&
   tx.environment===env&&tx.transactionId===snapshot.transactionId&&Number.isFinite(tx.purchaseDate)&&
   tx.purchaseDate<Date.parse(snapshot.periodEnd)&&Date.parse(snapshot.periodEnd)>Date.now()&&
   hash(snapshot.transactionId)===job.transaction_digest
 let info
 try{info=await inspect()}catch(error){
  if(job.attempts>=5)return advance('block')
  throw error
 }
 if(!valid(info))return advance('block')
 if(job.state==='checking'){
  if(!allowWrite||account(info.transaction.appAccountToken)!==job.signed_owner)return advance('block')
  const prepared=await advance('prepare',info.snapshot)
  if(prepared!=='confirming')return prepared
  if(job.signed_owner!==job.requester){
   try{await client.setAppAccountToken(job.credential,{appAccountToken:job.requester})}
   catch{/* An uncertain response must be resolved by a signed read. */}
  }
  info=await inspect()
 }else if(job.state!=='confirming')return advance('block')
 if(!valid(info))return advance('block')
 const latest=account(info.transaction.appAccountToken)
 if(latest!==job.requester){
  if(latest!==job.signed_owner||job.attempts>=5)return advance('block')
  return 'confirming'
 }
 return advance('commit',{...info.snapshot,purchaseDate:new Date(info.transaction.purchaseDate).toISOString()})
}

export async function drainRecoveryCases(db){
 const qa=process.env.BURROW_STORE_SANDBOX_ONLY==='true'
 const env=qa?'sandbox':'production'
 return processRecovery(db,env,process.env.BURROW_APPLE_RECOVERY_WRITES===env)
}
