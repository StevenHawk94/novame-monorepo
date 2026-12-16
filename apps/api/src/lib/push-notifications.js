import {SYSTEM_NOTIFICATION_TYPES,systemNotificationCopy} from './system-notification-copy.mjs'

const EXPO_PUSH_URL='https://exp.host/--/api/v2/push/send'
const EXPO_RECEIPTS_URL='https://exp.host/--/api/v2/push/getReceipts'
export const MAX_PUSH_ATTEMPTS=8
const minutes=[1,2,4,8,15,30,60]
export const nextPushAttemptAt=(attempts,now=Date.now(),random=Math.random)=>new Date(now+
  minutes[Math.min(Math.max(attempts-1,0),minutes.length-1)]*60_000*(.9+random()*.2)).toISOString()
const transient=code=>['MessageRateExceeded','ProviderError','InternalServerError'].includes(code)
const checked=async query=>{const result=await query;if(result?.error)throw result.error;return result?.data}
async function expoRequest(url,body){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000)
 try{
  const response=await fetch(url,{method:'POST',signal:controller.signal,headers:{Accept:'application/json','Content-Type':'application/json',
   ...(process.env.EXPO_ACCESS_TOKEN?{Authorization:`Bearer ${process.env.EXPO_ACCESS_TOKEN}`}:{})},body:JSON.stringify(body)})
  if(response.ok===false){const error=Error(`expo_http_${response.status}`);error.permanent=response.status>=400&&response.status<500&&response.status!==429;throw error}
  return await response.json()
 }finally{clearTimeout(timer)}
}

/** Business transactions already committed their event. Never call this before
 * replying to a paid action; routes schedule it with Next after(), cron retries. */
export async function drainPushNotificationOutbox(db,limit=50,{newestFirst=false,recipientId,eventTypes=SYSTEM_NOTIFICATION_TYPES}={}){
 const now=new Date().toISOString(),deadline=Date.now()+7000
 await checked(db.from('notification_outbox').update({status:'retry',next_attempt_at:now,locked_at:null,last_error:'stale_delivery_claim_recovered'})
  .eq('status','sending').lt('locked_at',new Date(Date.now()-10*60_000).toISOString()).in('event_type',eventTypes))
 let pending=db.from('notification_outbox').select('*').in('status',['pending','retry']).lte('next_attempt_at',now).in('event_type',eventTypes)
 if(recipientId)pending=pending.eq('recipient_user_id',recipientId)
 const rows=await checked(pending.order('created_at',{ascending:!newestFirst}).limit(limit))
 let sent=0,processed=0
 for(const row of rows||[]){
  if(Date.now()>deadline)break
  if(!SYSTEM_NOTIFICATION_TYPES.includes(row.event_type))continue
  if(Number(row.attempts||0)>=MAX_PUSH_ATTEMPTS){
   await checked(db.from('notification_outbox').update({status:'failed',locked_at:null,last_error:'delivery_attempt_limit'})
    .eq('id',row.id).in('status',['pending','retry']).gte('attempts',MAX_PUSH_ATTEMPTS));continue
  }
  const attempts=Number(row.attempts||0)+1
  let claim=db.from('notification_outbox').update({status:'sending',attempts,locked_at:now})
   .eq('id',row.id).in('status',['pending','retry']).lte('next_attempt_at',now)
  claim=row.attempts===null?claim.is('attempts',null):claim.eq('attempts',Number(row.attempts||0))
  const claimed=await checked(claim.select('id').maybeSingle())
  if(!claimed)continue
  processed++
  const finish=patch=>checked(db.from('notification_outbox').update({...patch,locked_at:null}).eq('id',row.id).eq('status','sending').eq('locked_at',now))
  try{
   if(attempts>MAX_PUSH_ATTEMPTS){await finish({status:'failed',last_error:'delivery_attempt_limit'});continue}
   const liveTouch=row.event_type==='plushie_touch'&&row.payload?.live===true
   const pressPass=row.event_type==='press_pass_nudge'
   const dateIdeas=['date_ideas_invite','date_ideas_result'].includes(row.event_type)
   const studio=row.event_type==='surprise_received'&&row.payload?.studio===true
   const note7=row.event_type==='plushie_touch'&&row.payload?.note7===true
   const context=row.event_type==='tame_update'?await db.rpc('tame_push_context_v1',{u:row.recipient_user_id,p:row.payload,queued:row.created_at}):note7?await db.rpc('touch7_push',{u:row.recipient_user_id,p:row.payload,q:row.created_at}):pressPass?await db.rpc('press_pass_push_context_v1',{p_user:row.recipient_user_id,p_payload:{...row.payload,_queuedAt:row.created_at}}):studio?await db.rpc('studio_push_context',{p_user:row.recipient_user_id,p_payload:row.payload}):dateIdeas?await db.rpc('date_ideas_push_context_v1',{p_user:row.recipient_user_id,p_type:row.event_type,p_payload:{...row.payload,_queuedAt:row.created_at}}):liveTouch?await db.rpc('touch_live_push_context_v6',{
    p_user:row.recipient_user_id,p_id:row.payload.messageId,p_pair:row.payload.pairVersion,p_queued:row.created_at,
   }):await db.rpc('system_notification_context_v1',{p_user:row.recipient_user_id,p_type:row.event_type,p_payload:{...row.payload,_queuedAt:row.created_at}})
   if(context.error)throw context.error
   if(row.event_type==='game_invite'&&row.payload?.nudge===true){
    const eligible=await db.rpc('burrow_game_nudge_eligible_v1',{p_user:row.recipient_user_id,p_session:row.payload.sessionId})
    if(eligible.error)throw eligible.error
    if(!eligible.data)context.data={...context.data,allowed:false}
   }
   if(!context.data?.allowed||(row.expires_at&&Date.parse(row.expires_at)<=Date.now())){
    await finish({status:'failed',last_error:'notification_no_longer_eligible'});continue
   }
   let query=db.from('device_push_tokens').select('id,expo_push_token,platform').eq('user_id',row.recipient_user_id).eq('enabled',true)
   if(['gift_received','adventure_completed','partner_daily_moment'].includes(row.event_type))query=query.gte('notification_version',3)
   else if(!['game_ready','game_invite'].includes(row.event_type))query=query.gte('notification_version',2)
   if(row.event_type==='adventure_reminder'&&!context.data.preferencesConfigured)query=query.eq('adventure_reminder_enabled',true)
   if(row.event_type==='tame_update')query=query.gte('tame_version',1)
   if(pressPass)query=query.gte('press_pass_version',1)
   if(dateIdeas)query=query.gte('date_ideas_version',1)
   if(row.event_type==='adventure_invite')query=query.gte('adventure_version',5)
   if(row.event_type==='plushie_touch'){
    const required=context.data.touchVersion
    if(note7?required!==7:liveTouch?required!==6:![1,2,3,4,5].includes(required))throw Error('unsupported_touch_version')
    query=query.gte('plushie_touch_version',required)
   }
   const tokens=await checked(query)
   if(!tokens?.length)throw Error('no_registered_device')
   const previous=await checked(db.from('notification_push_deliveries').select('*').eq('outbox_id',row.id))||[]
   const byDevice=new Map(previous.map(d=>[d.device_id,d]))
   // Accepted tickets are NEVER re-sent because another device failed, a
   // receipt is late, or the queue's final status update was interrupted.
   const pending=tokens.filter(t=>!byDevice.has(t.id)||byDevice.get(t.id).status==='retry')
   const copy=systemNotificationCopy(row.event_type,row.payload,context.data.partnerName)
   let retry=false,accepted=previous.some(d=>['accepted','receipt_ok'].includes(d.status))
   for(let offset=0;offset<pending.length;offset+=100){
    const batch=pending.slice(offset,offset+100)
    const payload=await expoRequest(EXPO_PUSH_URL,batch.map(t=>({to:t.expo_push_token,title:copy.title,body:copy.body,sound:'default',
     channelId:row.event_type==='adventure_reminder'?'daily-reminders-v2':'partner-updates',data:{...copy.data,recipientUserId:row.recipient_user_id},
     ...(row.expires_at?{ttl:Math.max(1,Math.floor((Date.parse(row.expires_at)-Date.now())/1000))}:{})})))
    const tickets=Array.isArray(payload?.data)?payload.data:[payload?.data],deliveries=[]
    for(let i=0;i<batch.length;i++){
     const ticket=tickets[i],code=ticket?.details?.error
     if(ticket?.status==='ok'&&typeof ticket.id==='string'){
      accepted=true;deliveries.push({outbox_id:row.id,device_id:batch[i].id,ticket_id:ticket.id,status:'accepted',last_error:null,
       receipt_checks:0,next_receipt_at:new Date(Date.now()+15*60_000).toISOString(),updated_at:new Date().toISOString()})
     }else{
      const temporary=!code||transient(code);retry||=temporary
      deliveries.push({outbox_id:row.id,device_id:batch[i].id,ticket_id:null,status:temporary?'retry':'failed',last_error:code||'invalid_push_ticket',next_receipt_at:null,updated_at:new Date().toISOString()})
      if(code==='DeviceNotRegistered')await checked(db.from('device_push_tokens').update({enabled:false}).eq('id',batch[i].id))
     }
    }
    await checked(db.from('notification_push_deliveries').upsert(deliveries,{onConflict:'outbox_id,device_id'}))
   }
   await finish({status:retry&&attempts<MAX_PUSH_ATTEMPTS?'retry':accepted?'sent':'failed',
    ...(accepted?{sent_at:new Date().toISOString()}:{}),next_attempt_at:nextPushAttemptAt(attempts),last_error:retry?'device_delivery_retry':accepted?null:'expo_push_rejected'})
   if(accepted)sent++
  }catch(error){
   await finish({status:error?.permanent||attempts>=MAX_PUSH_ATTEMPTS?'failed':'retry',next_attempt_at:nextPushAttemptAt(attempts),last_error:String(error?.message||error).slice(0,500)})
  }
 }
 return{processed,sent}
}

/** Receipt OK means handoff to APNs/FCM, not proof that the user saw a banner. */
export async function checkPushNotificationReceipts(db,limit=100){
 const now=new Date().toISOString()
 const rows=await checked(db.from('notification_push_deliveries').select('*').eq('status','accepted').lte('next_receipt_at',now)
  .order('next_receipt_at',{ascending:true}).limit(limit))||[]
 if(!rows.length)return{receipts:0}
 // Claim each receipt separately from sending. Duplicate cron invocations must
 // not double-apply a retry or disable a newly registered unrelated device.
 const claimed=[]
 for(const row of rows){
  const value=await checked(db.from('notification_push_deliveries').update({next_receipt_at:new Date(Date.now()+5*60_000).toISOString()})
   .eq('outbox_id',row.outbox_id).eq('device_id',row.device_id).eq('status','accepted').eq('next_receipt_at',row.next_receipt_at).select('*').maybeSingle())
  if(value)claimed.push(row)
 }
 if(!claimed.length)return{receipts:0}
 let receipts
 try{receipts=(await expoRequest(EXPO_RECEIPTS_URL,{ids:claimed.map(r=>r.ticket_id)}))?.data||{}}
 catch{receipts={}}
 for(const row of claimed){
  const receipt=receipts[row.ticket_id],checks=Number(row.receipt_checks||0)+1
  let patch={receipt_checks:checks,updated_at:now}
  if(receipt?.status==='ok')patch={...patch,status:'receipt_ok',next_receipt_at:null,last_error:null}
  else if(receipt?.status==='error'){
   const code=receipt.details?.error||'receipt_rejected'
   patch={...patch,status:transient(code)?'retry':'failed',next_receipt_at:null,last_error:code}
  }else patch={...patch,status:checks>=8||Date.now()-Date.parse(row.created_at)>=24*60*60_000?'unknown':'accepted',
   last_error:'receipt_unavailable',next_receipt_at:checks>=8?null:nextPushAttemptAt(checks)}
  await checked(db.rpc('apply_notification_push_receipt_v1',{
   p_outbox:row.outbox_id,p_device:row.device_id,p_ticket:row.ticket_id,p_patch:patch,
  }))
 }
 return{receipts:claimed.length}
}

/** Preparation failures never prevent delivery of committed queue entries. */
export async function runPushNotificationMaintenance(db){
 // Attach rejection handlers immediately, including while preparation is busy.
 const initial=Promise.allSettled([drainPushNotificationOutbox(db),checkPushNotificationReceipts(db)])
 const kinds=['affection','surprises','reminders','gifts','moments','adventure'],failures=[]
 let cursor=0
 await Promise.all([0,1].map(async()=>{
  while(cursor<kinds.length){const kind=kinds[cursor++]
   try{await checked(db.rpc('prepare_system_notification_batch_v2',{p_kind:kind,p_limit:50}))}
   catch{failures.push(kind);console.error('[notification] preparation batch failed:',kind)}
  }
 }))
 const results=await initial
 if(results[0].status==='rejected')throw results[0].reason
 if(results[1].status==='rejected')console.error('[notification] receipt check pending')
 // Pick up notices created by this tick without serializing the initial drain
 // behind any slow preparation batch.
 let extra
 try{extra=await drainPushNotificationOutbox(db,10)}catch{console.error('[notification] follow-up delivery pending')}
 return{...results[0].value,preparedFailures:failures,receiptCheck:results[1].status==='fulfilled'?results[1].value:null,extra}
}
