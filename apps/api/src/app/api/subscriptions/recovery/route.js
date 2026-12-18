import {appMajorUpdateServiceClient} from '@/lib/app-major-update'
import {verifySensitiveSession} from '@/lib/auth-guard'
import {securityFailure,securityRateLimit} from '@/lib/security-boundary'
import {reviewPurchase} from '@/lib/subscription-recovery.mjs'
import {storeFailure} from '@/lib/apple-store-state.mjs'

export const runtime='nodejs'
export const maxDuration=45
const reply=data=>Response.json(data,{headers:{'Cache-Control':'no-store'}})
export async function POST(request){
 try{
  const db=appMajorUpdateServiceClient()
  const session=await verifySensitiveSession(request,db)
  if(!session)storeFailure('Unauthorized',401)
  const user=session.user.id
  const raw=await request.text()
  if(raw.length>66000)storeFailure('invalid_request',400)
  let body
  try{body=JSON.parse(raw)}catch{storeFailure('invalid_request',400)}
  if(body?.userId!==user)storeFailure('Unauthorized',401)
  if(body.action==='review'||body.action==='diagnose'){
   if(body.action==='review'&&session.user.is_anonymous)storeFailure('connect_account_first',409)
   if(body.action==='review'&&process.env.BURROW_SUBSCRIPTION_REVIEW_PAUSED==='true')storeFailure('review_paused')
   await securityRateLimit(db,request,user,'subscription-review',5,600)
   return reply(await reviewPurchase(db,user,body.store,body.receipt,body.action==='diagnose'))
  }
  if(body.action!=='status')storeFailure('invalid_request',400)
  await securityRateLimit(db,request,user,'subscription-check',30,60)
  const {data,error}=await db.rpc('subscription_recovery_status_v1',{p_user:user})
  if(error||!data)storeFailure('status_unavailable')
  const domainConflict=process.env.BURROW_STORE_SANDBOX_ONLY==='true'?data.sandboxBlocked:data.productionBlocked
  if(typeof domainConflict!=='boolean')storeFailure('status_unavailable')
  return reply({own:data.own,plus:data.plus,review:data.case,domainConflict})
 }catch(e){return securityFailure(e)}
}
