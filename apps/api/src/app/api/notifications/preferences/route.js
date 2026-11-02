import { NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth-guard'
import { serviceClient } from '@/lib/reflect-draft'
import { validNotificationPreferences } from '@novame/domain'
import { securityRateLimit,securityFailure } from '@/lib/security-boundary'
export const runtime = 'edge'
async function execute(request, body) {
  const bearer=(request.headers.get('authorization')||'').replace(/^Bearer\s+/i,'').trim()
  const user=await verifyToken(bearer)
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401})
  const action=body?.action??'get'
  if(!['get','save','prompt-seen','initialize'].includes(action)||(action==='initialize'&&(
    typeof body.idempotencyKey!=='string'||!/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)))||(action==='save'&&(
    !validNotificationPreferences(body.preferences)||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0
    ||typeof body.idempotencyKey!=='string'||!/^[0-9a-f-]{36}$/i.test(body.idempotencyKey))))
    return NextResponse.json({error:'invalid_preferences'},{status:400})
  const client=serviceClient()
  await securityRateLimit(client,request,user.id,'notification-preferences',60,60)
  const {data,error}=await client.rpc(action==='initialize'?'initialize_notification_preferences_v1':'notification_preferences_v1',action==='initialize'?{
    p_user:user.id,p_key:body.idempotencyKey,
  }:{
    p_user:user.id,p_action:action,p_key:body?.idempotencyKey??null,p_expected:body?.expectedRevision??null,p_preferences:body?.preferences??null,
  })
  if(error)throw error
  return NextResponse.json(data,{headers:{'Cache-Control':'no-store'}})
}
export async function GET(request){try{return await execute(request,{action:'get'})}catch(error){return securityFailure(error)}}
export async function POST(request){try{return await execute(request,await request.json())}catch(error){return securityFailure(error)}}
