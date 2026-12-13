import {after,NextResponse} from 'next/server'
import {LIVE_TOUCH,validLiveTouchBeats} from '@novame/domain'
import {drainPushNotificationOutbox} from '@/lib/push-notifications'
import {authenticatedUserId,appMajorUpdateServiceClient,majorUpdateEnabled} from '@/lib/app-major-update'
import {securityRateLimit,securityFailure} from '@/lib/security-boundary'

export const runtime='edge'
const uuid=value=>typeof value==='string'&&/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value)
const validPair=value=>typeof value==='string'&&/^[a-f\d]{32}$/i.test(value)
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
function result({data,error}){
 if(error?.code==='PGRST202'||error?.code==='42883')return reply({error:'live_not_supported'},404)
 if(error)throw error
 return reply(data,data?.error?(data.error==='not_found'?404:409):200)
}
export async function GET(request){
 try{
  const user=await authenticatedUserId(request)
  if(!user)return reply({error:'Unauthorized'},401)
  const url=new URL(request.url),pair=url.searchParams.get('pair'),id=url.searchParams.get('id'),receipt=url.searchParams.get('receipt'),from=Number(url.searchParams.get('from')??0)
  if(!validPair(pair)||(id&&!uuid(id))||(receipt&&(!uuid(receipt)||id))||!Number.isInteger(from)||from<0||from>LIVE_TOUCH.maxBeats)return reply({error:'invalid_request'},400)
  const db=appMajorUpdateServiceClient()
  if(!await majorUpdateEnabled(db))return reply({error:'feature_disabled'},403)
  await securityRateLimit(db,request,user,id?'touch-live-read':'touch-live-state',id?150:50,60)
  if(receipt)return result(await db.rpc('touch_live_receipt_v6',{p_user:user,p_pair:pair,p_id:receipt}))
  return result(await db.rpc(id?'touch_live_read_v6':'touch_live_state_v6',
   id?{p_user:user,p_pair:pair,p_id:id,p_from:from,p_seen:false}:{p_user:user,p_pair:pair}))
 }catch(error){return securityFailure(error)}
}

export async function POST(request){
 try{
  const user=await authenticatedUserId(request)
  if(!user)return reply({error:'Unauthorized'},401)
  const raw=await request.text()
  if(raw.length>4096)return reply({error:'invalid_request'},400)
  let body
  try{body=JSON.parse(raw)}catch{return reply({error:'invalid_request'},400)}
  if(!validPair(body?.pair)||!uuid(body.id))return reply({error:'invalid_request'},400)
  const {action,pair,id,beats,first,toy,photo,total,sealArchive}=body
  if(!['start','append','seen','seal'].includes(action)||
   (action==='start'||action==='append')&&!validLiveTouchBeats(beats,LIVE_TOUCH.maxBatch)||
   action==='seal'&&(!Number.isInteger(total)||total<1||total>LIVE_TOUCH.maxBeats)||
   action==='start'&&(beats.length!==1||typeof toy!=='string'||toy.length>160||!uuid(photo))||
   action==='append'&&(!Number.isInteger(first)||first<1||first+beats.length>LIVE_TOUCH.maxBeats))
   return reply({error:'invalid_request'},400)
  const db=appMajorUpdateServiceClient()
  if(!await majorUpdateEnabled(db))return reply({error:'feature_disabled'},403)
  await securityRateLimit(db,request,user,`touch-live-${action}`,action==='append'?100:25,60)
  const args={p_user:user,p_pair:pair,p_id:id}
  let value
  if(action==='start'){
   const startArgs={...args,p_toy:toy,p_photo:photo,p_beats:beats}
   if(sealArchive===true)value=await db.rpc('touch_live_start_sealing_v6',startArgs)
   if(!value||value.error?.code==='PGRST202'||value.error?.code==='42883')value=await db.rpc('touch_live_start_v6',startArgs)
  }else if(action==='append')value=await db.rpc('touch_live_append_v6',{...args,p_first:first,p_beats:beats})
  else if(action==='seal')value=await db.rpc('touch_live_seal_v6',{...args,p_total:total})
  else value=await db.rpc('touch_live_read_v6',{...args,p_from:LIVE_TOUCH.maxBeats,p_seen:true})
  if(action==='start'&&!value.error&&!value.data?.error&&value.data?.recipientId)
   after(async()=>{try{await drainPushNotificationOutbox(db,10,{newestFirst:true,recipientId:value.data.recipientId})}
    catch{console.warn('[notification] Live Touch Note delivery pending')}})
  return result(value)
 }catch(error){return securityFailure(error)}
}
