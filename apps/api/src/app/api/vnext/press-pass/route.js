import {after,NextResponse} from 'next/server'
import {appMajorUpdateServiceClient,authenticatedUserId,majorUpdateEnabled} from '@/lib/app-major-update'
import {drainPushNotificationOutbox} from '@/lib/push-notifications'
export const runtime='nodejs'
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
async function handle(request,post){
 try{
  const user=await authenticatedUserId(request);if(!user)return reply({error:'Unauthorized'},401)
  let action,pair,input
  try{
   if(post){
    const reader=request.body?.getReader();if(!reader)throw Error();let bytes=0,text='';const decoder=new TextDecoder()
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>2048){await reader.cancel();throw Error()}text+=decoder.decode(value,{stream:true})}
    const b=JSON.parse(text+decoder.decode());({action,pair}=b);input={...b};delete input.action;delete input.pair
    if(!uuid(input.key)||!['start','vote','entry','seen','nudge'].includes(action))throw Error()
    if(action==='entry'){if(!/^\d{4}-\d{2}-\d{2}$/.test(input.day))throw Error()}
    else if(!uuid(input.id))throw Error()
    if(action==='start'&&!uuid(input.ticket)||action==='vote'&&(typeof input.vote!=='boolean'||!uuid(input.ticket)))throw Error()
   }else{
    const q=new URL(request.url).searchParams;pair=q.get('pair');action=q.get('action')??'prepare';input={}
    if(!['prepare','history'].includes(action))throw Error()
    if(q.get('before')){const [stamp,id]=q.get('before').split('|');if(!Number.isFinite(Date.parse(stamp))||!uuid(id))throw Error();input.before=q.get('before')}
   }
   if(action!=='history'&&(typeof pair!=='string'||!/^[a-f0-9]{32}$/.test(pair)))throw Error()
  }catch{return reply({error:'invalid_request'},400)}
  const db=appMajorUpdateServiceClient();if(!await majorUpdateEnabled(db))return reply({error:'feature_disabled'},403)
  const {data,error}=await db.rpc('burrow_press_pass_v1',{p_user:user,p_pair:pair,p_action:action,p_input:input})
  if(error||!data)throw error??Error('missing_reply')
  if(data.error)return reply(data,{invalid_request:400,pair_changed:409,economy_not_available:403,round_not_found:404,catalog_unavailable:503}[data.error]??409)
  if(action==='nudge')after(async()=>{try{await drainPushNotificationOutbox(db,10,{newestFirst:true,eventTypes:['press_pass_nudge']})}catch{}})
  return reply(data)
 }catch(error){console.warn('[press-pass]',error?.code??error?.message);return reply({error:'press_pass_unavailable'},503)}
}
export const GET=request=>handle(request,false)
export const POST=request=>handle(request,true)
