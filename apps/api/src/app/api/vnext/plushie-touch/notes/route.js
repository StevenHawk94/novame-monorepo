import {after,NextResponse} from 'next/server'
import {authenticatedUserId,appMajorUpdateServiceClient,majorUpdateEnabled} from '@/lib/app-major-update'
import {drainPushNotificationOutbox} from '@/lib/push-notifications'
import {securityRateLimit,securityFailure} from '@/lib/security-boundary'
export const runtime='edge'
const reply=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const uuid=v=>typeof v==='string'&&/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v)
function valid(n){
 if(!Number.isInteger(n?.mood)||n.mood<0||n.mood>5||!Number.isInteger(n.ms)||n.ms<1||n.ms>1000000||
 !Array.isArray(n.beats)||!n.beats.length||n.beats.length>64000||Object.keys(n).length!==3)return false
 let prev=0
 for(const v of n.beats){
  if(!Array.isArray(v)||v.length!==4||!v.every(Number.isSafeInteger))return false
  const [t,k,h,r]=v
  if(t<prev||t>n.ms||k<0||k>3||h<0||h>1||(h&&k!==0)||(k===1?r<1||r>t:r!==0))return false
  prev=t
 }
 return true
}
export async function POST(request){
 const bad=()=>reply({error:'invalid_request'},400)
 try{
  const u=await authenticatedUserId(request);if(!u)return reply({error:'Unauthorized'},401)
  let raw='',bytes=0
  const decoder=new TextDecoder(),reader=request.body?.getReader()
  if(!reader)return bad()
  while(true){const {done,value}=await reader.read();if(done)break
   bytes+=value.length;if(bytes>2000000){await reader.cancel();return bad()}
   raw+=decoder.decode(value,{stream:true})
  }
  let body;try{body=JSON.parse(raw+decoder.decode())}catch{return bad()}
  const {pair:p,action:a,id,photo,toy,ticket,start,note,seen}=body??{}
  if(typeof p!=='string'||!/^([a-f0-9]{32})$/.test(p)||!['state','get','send','ack'].includes(a)||a!=='state'&&!uuid(id))return bad()
  if(a==='send'&&(!uuid(photo)||!uuid(ticket)||typeof toy!=='string'||!toy||toy.length>160||typeof start!=='string'||!Number.isFinite(Date.parse(start))||Date.parse(start)>Date.now()+60000||!valid(note)))return bad()
  const db=appMajorUpdateServiceClient()
  if(!await majorUpdateEnabled(db))return reply({error:'feature_disabled'},403)
  await securityRateLimit(db,request,u,a==='send'?'touch-write':'touch7-transfer',a==='send'?30:360,60)
  const b=a==='send'?{id,photo,toy,ticket,start,note}:a==='state'?{}:{id,seen:seen===true}
  const {data,error}=await db.rpc('touch7_rpc',{u,p,a,b})
  if(error)throw error
  if(data?.error)return reply(data,data.error==='not_found'?404:409)
  if(a==='send')after(async()=>{try{await drainPushNotificationOutbox(db,10,{newestFirst:true,eventTypes:['plushie_touch']})}catch{}})
  return reply(data)
 }catch(error){return securityFailure(error)}
}
