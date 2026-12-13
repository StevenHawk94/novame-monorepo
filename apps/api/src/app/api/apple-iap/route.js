import {createClient} from '@supabase/supabase-js'
import {verifyToken} from '@/lib/auth-guard'
import {verifyAppleTransaction,currentAppleSubscription,assertAppleOwner,storeFailure} from '@/lib/apple-store-state.mjs'
import {applyStoreSnapshot} from '@/lib/store-subscription-state.mjs'
import {securityRateLimit,securityFailure} from '@/lib/security-boundary'
export const runtime='nodejs'
export const maxDuration=60

export async function POST(request){
 let stage='authenticate'
 try{
  const token=(request.headers.get('authorization')||'').replace(/^Bearer\s+/i,'').trim()
  const user=await verifyToken(token)
  if(!user)storeFailure('Unauthorized',401)
  const raw=await request.text();if(raw.length>32000)storeFailure('invalid_request',400)
  let body;try{body=JSON.parse(raw)}catch{storeFailure('invalid_request',400)}
  if(body.userId!==user.id||typeof body.jws!=='string')storeFailure('invalid_request',400)
  const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  stage='rate_limit'
  await securityRateLimit(db,request,user.id,'apple-subscription',20,60)
  stage='verify_signature'
  const transaction=await verifyAppleTransaction(body.jws)
  stage='verify_owner'
  await assertAppleOwner(db,transaction,user.id)
  stage='apple_status'
  const snapshot=await currentAppleSubscription(transaction,user.id)
  stage='commit'
  const result=await applyStoreSnapshot(db,user.id,snapshot)
  if(!['active','grace_period','cancelled'].includes(snapshot.state))storeFailure('SUBSCRIPTION_NOT_ENTITLED',409)
  return Response.json({success:true,...result},{headers:{'Cache-Control':'no-store'}})
 }catch(error){
  const response=securityFailure(error)
  if(response.status===503){
   const known=['security_check_unavailable','apple_verification_not_configured','credential_lookup_pending',
    'incomplete_store_response','subscription_state_unavailable','subscription_commit_pending']
   console.warn('[apple-iap] verification unavailable',{
    stage,
    reason:known.includes(error?.message)?error.message:error?.name==='TimeoutError'?'timeout':'unexpected',
    ...(Number.isInteger(error?.httpStatusCode)?{appleStatus:error.httpStatusCode}:{}),
    ...(Number.isInteger(error?.apiError)?{appleError:error.apiError}:{}),
   })
  }
  return response
 }
}
