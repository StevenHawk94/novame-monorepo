import {after,NextResponse} from 'next/server'
import {appMajorUpdateServiceClient,authenticatedUserId,majorUpdateEnabled} from '@/lib/app-major-update'
import {drainPushNotificationOutbox} from '@/lib/push-notifications'
import {photoUUID} from '@/lib/burrow-photo.mjs'
import {readSurpriseBody} from '@/lib/burrow-surprise.mjs'
import {studioPayload,studioCleanup} from '@/lib/surprise-studio.mjs'
import {readRewardWallet} from '@/lib/burrow-reward-wallet.mjs'
export const runtime='edge'
export const maxDuration=60
const reply=(value,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}})
async function scoped(request,handler){
  try{
    const user=await authenticatedUserId(request)
    if(!user)return reply({error:'Unauthorized'},401)
    const db=appMajorUpdateServiceClient({expandedQuests:request.headers.get('x-burrow-quests')==='2'})
    if(!await majorUpdateEnabled(db))return reply({error:'feature_disabled'},403)
    const rpc=async(name,params)=>{
      const {error,data}=await db.rpc(name,params)
      if(error)throw error
      return data
    }
    return await handler(user,db,rpc)
  }catch(error){return error?.message==='invalid_request'?reply({error:'invalid_request'},400):reply({error:'studio_unavailable'},503)}
}
export function GET(request){
  return scoped(request,async(user,db,rpc)=>{
    const query=new URL(request.url).searchParams,id=query.get('id'),device=query.get('device')
    if(id){
      if(!photoUUID(id)||!photoUUID(device))throw Error('invalid_request')
      const result=await rpc('studio_gift_access',{p_user:user,p_id:id,p_device:device,p_action:'read'})
      if(result.error)return reply(result,result.error==='lease_busy'?409:404)
      const {data,error}=await db.storage.from('surprise-studio').createSignedUrl(result.path,60)
      if(error)throw error
      return reply({url:data.signedUrl,digest:result.digest})
    }
    const before=query.get('before'),beforeId=query.get('beforeId')
    if(Boolean(before)!==Boolean(beforeId)||before&&(!Number.isFinite(Date.parse(before))||!photoUUID(beforeId)))throw Error('invalid_request')
    return reply({items:await rpc('studio_gift_list',{p_user:user,p_before:before,p_before_id:beforeId})})
  })
}
export function POST(request){
  return scoped(request,async(user,db,rpc)=>{
    const body=await readSurpriseBody(request)
    if(!body||typeof body!=='object')throw Error('invalid_request')
    if(['ack','open'].includes(body.action)){
      if(!photoUUID(body.id)||!photoUUID(body.device))throw Error('invalid_request')
      const result=await rpc('studio_gift_access',{p_user:user,p_id:body.id,p_device:body.device,p_action:body.action})
      if(!result.error&&body.action==='ack')after(()=>studioCleanup(db,body.id))
      return reply(result,result.error?404:200)
    }
    const backup=body.action==='backup'
    if(backup?!photoUUID(body.id):body.action!=='send'||!photoUUID(body.key)||!photoUUID(body.partnerId)
      ||!/^[a-f0-9]{32}$/.test(body.pairVersion??'')||typeof body.starter!=='boolean'||!Number.isSafeInteger(body.expectedPrice)
      ||(body.starter?body.expectedPrice!==0:body.expectedPrice<1||body.expectedPrice>99999))throw Error('invalid_request')
    const payload=studioPayload(body), bytes=new TextEncoder().encode(payload)
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
    const limit=await rpc('check_rate_limit',{p_bucket:'studio-send:'+user,p_limit:90,p_window_seconds:3600})
    if(!limit?.allowed)return reply({error:'upload_limit'},429)
    const save=commit=>backup?rpc('studio_gift_restore',{p_user:user,p_id:body.id,p_digest:digest,p_commit:commit}):
      rpc('studio_gift_send_v2',{p_user:user,p_partner:body.partnerId,p_version:body.pairVersion,p_key:body.key,p_digest:digest,
        p_frame:body.frame,p_background:body.background,p_expected_price:body.expectedPrice,p_starter:body.starter,p_commit:commit})
    let result=await save(false)
    if(result.path){
      const upload=await db.storage.from('surprise-studio').upload(result.path,bytes,{contentType:'application/json',upsert:false,cacheControl:'0'})
      if(upload.error&&!['Duplicate','409'].includes(String(upload.error.statusCode??upload.error.code)))throw upload.error
      result=await save(true)
    }
    if(result.error)return reply(result,result.error==='retry_later'?503:409)
    if(!backup)after(()=>drainPushNotificationOutbox(db,10,{newestFirst:true}).catch(()=>{}))
    if(!backup&&!body.starter){
      const state=await readRewardWallet(db,user).catch(()=>null)
      if(state)return reply({...result,wallet:state.wallet,coinState:state})
    }
    return reply(result)
  })
}
