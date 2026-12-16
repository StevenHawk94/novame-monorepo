const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const copy=load('apps/api/src/lib/system-notification-copy.mjs');
function fixture({type='plushie_touch',attempts=0,devices=1,answer,prepareFailure}={}){
 const now=new Date().toISOString(),tables={notification_outbox:[{id:'event',recipient_user_id:'A',event_type:type,payload:{messageId:'message',roundId:'round',pairVersion:'pair'},status:'pending',attempts,created_at:now,next_attempt_at:now}],
  device_push_tokens:Array.from({length:devices},(_,i)=>({id:'d'+i,user_id:'A',expo_push_token:'ExpoPushToken[device'+i+']',enabled:true,notification_version:3,date_ideas_version:1,press_pass_version:1,tame_version:1,plushie_touch_version:3,adventure_version:5})),notification_push_deliveries:[]};
 const sends=[],calls=[];
 const db={rpc:async(name,args)=>{calls.push([name,args]);
  if(name==='prepare_system_notification_batch_v2'&&args.p_kind===prepareFailure)return{error:Error('statement timeout')};
  if(name==='tame_push_context_v1'||name==='date_ideas_push_context_v1'||name==='press_pass_push_context_v1')return{data:{allowed:true,partnerName:'Partner'}};
  if(name==='system_notification_context_v1')return{data:{allowed:true,touchVersion:3,partnerName:'Partner',preferencesConfigured:true}};
  if(name==='apply_notification_push_receipt_v1'){
   const q=tables.notification_outbox.find(x=>x.id===args.p_outbox),d=tables.notification_push_deliveries.find(x=>x.outbox_id===args.p_outbox&&x.device_id===args.p_device&&x.ticket_id===args.p_ticket&&x.status==='accepted');
   if(!d||q?.status==='sending')return{data:false};Object.assign(d,args.p_patch);if(d.last_error==='DeviceNotRegistered')tables.device_push_tokens.find(x=>x.id===d.device_id).enabled=false;
   if(d.status==='retry'&&q.attempts<8&&['sent','retry'].includes(q.status)){q.status='retry';q.next_attempt_at=now;}return{data:true};
  }return{data:{}};
 },from:table=>{
  const filters=[];let patch,limit=Infinity,order;
  const apply=()=>{let rows=tables[table].filter(r=>filters.every(fn=>fn(r)));if(order)rows.sort((a,b)=>String(a[order.key]).localeCompare(String(b[order.key]))*(order.ascending?1:-1));rows=rows.slice(0,limit);if(patch)rows.forEach(r=>Object.assign(r,patch));return{data:rows.map(r=>({...r})),error:null};};
  const q={select:()=>q,update:value=>{patch=value;return q;},eq:(key,value)=>{filters.push(r=>r[key]===value);return q;},
   in:(key,values)=>{filters.push(r=>values.includes(r[key]));return q;},lt:(key,value)=>{filters.push(r=>r[key]!=null&&r[key]<value);return q;},lte:(key,value)=>{filters.push(r=>r[key]!=null&&r[key]<=value);return q;},gte:(key,value)=>{filters.push(r=>r[key]>=value);return q;},
   order:(key,{ascending=true}={})=>{order={key,ascending};return q;},limit:n=>{limit=n;return q;},maybeSingle:async()=>{const v=apply();return{data:v.data[0]??null,error:null};},
   upsert:async rows=>{for(const r of rows){const old=tables[table].find(x=>x.outbox_id===r.outbox_id&&x.device_id===r.device_id);if(old)Object.assign(old,r);else tables[table].push({created_at:now,receipt_checks:0,...r});}return{data:null,error:null};},
   then:(resolve,reject)=>Promise.resolve(apply()).then(resolve,reject)};return q;
 }};
 const api=load('apps/api/src/lib/push-notifications.js',{'./system-notification-copy.mjs':copy},{process:{env:{}},fetch:async(url,options)=>{
  const body=JSON.parse(options.body);sends.push({url,body});if(answer)return answer(url,body,sends.length);
  return{ok:true,json:async()=>({data:body.map((_,i)=>({status:'ok',id:'ticket-'+sends.length+'-'+i}))})};
 }});
 return{...api,db,tables,sends,calls,row:tables.notification_outbox[0],due(){tables.notification_outbox[0].next_attempt_at='2000-01-01';},receiptsDue(){tables.notification_push_deliveries.forEach(d=>d.next_receipt_at='2000-01-01');}};
}
test('all event types use one immediate durable delivery path',async()=>{
 for(const type of copy.SYSTEM_NOTIFICATION_TYPES){const h=fixture({type});await h.drainPushNotificationOutbox(h.db);assert.equal(h.row.status,'sent',type);assert.equal(h.sends.length,1,type);assert.equal(h.tables.notification_push_deliveries[0].status,'accepted');}
});
test('one device failing never resends a ticket accepted by another device',async()=>{
 const h=fixture({devices:2,answer:async(_url,body,n)=>({ok:true,json:async()=>({data:n===1?[{status:'ok',id:'first'},{status:'error',details:{error:'MessageRateExceeded'}}]:[{status:'ok',id:'second'}]})})});
 await h.drainPushNotificationOutbox(h.db);assert.equal(h.row.status,'retry');h.due();await h.drainPushNotificationOutbox(h.db);
 assert.equal(h.row.status,'sent');assert.equal(h.sends[1].body.length,1);assert.equal(h.sends[1].body[0].to,'ExpoPushToken[device1]');assert.equal(h.tables.notification_push_deliveries.find(x=>x.device_id==='d0').ticket_id,'first');
});
test('a late/missing receipt is polled without re-sending an accepted notification',async()=>{
 const h=fixture({answer:async(url,body)=>({ok:true,json:async()=>({data:url.endsWith('getReceipts')?{}:body.map(()=>({status:'ok',id:'ticket'}))})})});
 await h.drainPushNotificationOutbox(h.db);h.receiptsDue();await h.checkPushNotificationReceipts(h.db);await h.drainPushNotificationOutbox(h.db);
 assert.equal(h.sends.filter(x=>x.url.endsWith('/send')).length,1);assert.equal(h.tables.notification_push_deliveries[0].receipt_checks,1);assert.equal(h.tables.notification_push_deliveries[0].status,'accepted');
});
test('DeviceNotRegistered receipt disables only its device and is not retried',async()=>{
 const h=fixture({devices:2,answer:async(url,body)=>({ok:true,json:async()=>({data:url.endsWith('getReceipts')?{'t0':{status:'error',details:{error:'DeviceNotRegistered'}},'t1':{status:'ok'}}:body.map((_,i)=>({status:'ok',id:'t'+i}))})})});
 await h.drainPushNotificationOutbox(h.db);h.receiptsDue();await h.checkPushNotificationReceipts(h.db);
 assert.equal(h.tables.device_push_tokens[0].enabled,false);assert.equal(h.tables.device_push_tokens[1].enabled,true);assert.equal(h.tables.notification_push_deliveries[1].status,'receipt_ok');
});
test('temporary transport errors stop after eight attempts; retry schedule is bounded with jitter',async()=>{
 const h=fixture({attempts:7,answer:async()=>{throw Error('offline');}});await h.drainPushNotificationOutbox(h.db);assert.equal(h.row.status,'failed');assert.equal(h.row.attempts,8);await h.drainPushNotificationOutbox(h.db);assert.equal(h.sends.length,1);
 assert.equal(Date.parse(h.nextPushAttemptAt(1,0,()=>.5)),60000);assert.equal(Date.parse(h.nextPushAttemptAt(7,0,()=>.5)),3600000);
});
test('permanent HTTP errors stop immediately and do not create accepted tickets',async()=>{
 const h=fixture({answer:async()=>({ok:false,status:400})});await h.drainPushNotificationOutbox(h.db);assert.equal(h.row.status,'failed');assert.equal(h.tables.notification_push_deliveries.length,0);
});
test('a preparation statement timeout cannot prevent an already committed Touch Note from sending',async()=>{
 const h=fixture({prepareFailure:'reminders'});const value=await h.runPushNotificationMaintenance(h.db);assert.equal(h.row.status,'sent');assert.equal(h.sends.length,1);assert.deepEqual([...value.preparedFailures],['reminders']);assert.equal(h.calls.filter(([n])=>n==='prepare_system_notification_batch_v2').length,6);
});
test('accepted tickets survive an interrupted final outbox update without a second send',async()=>{
 const h=fixture();await h.drainPushNotificationOutbox(h.db);h.row.status='retry';h.due();await h.drainPushNotificationOutbox(h.db);assert.equal(h.sends.length,1);assert.equal(h.row.status,'sent');
});

test('an immediate scoped send is not trapped behind unrelated old queue entries; cron still drains oldest first',async()=>{
 const h=fixture();h.tables.device_push_tokens.push({...h.tables.device_push_tokens[0],id:'other-device',user_id:'other',expo_push_token:'ExpoPushToken[other]'});h.tables.notification_outbox.unshift({...h.row,id:'old',recipient_user_id:'other',created_at:new Date(Date.now()-10000).toISOString(),next_attempt_at:'2000-01-01'});
 await h.drainPushNotificationOutbox(h.db,1,{newestFirst:true,recipientId:'A'});assert.equal(h.row.status,'sent');assert.equal(h.tables.notification_outbox[0].status,'pending');
 await h.drainPushNotificationOutbox(h.db,1);assert.equal(h.tables.notification_outbox[0].status,'sent');
});
test('overlapping workers atomically claim one attempt and cannot ignore a retry backoff',async()=>{
 const h=fixture({answer:async()=>{throw Error('temporary transport');}});await Promise.all([h.drainPushNotificationOutbox(h.db),h.drainPushNotificationOutbox(h.db)]);
 assert.equal(h.sends.length,1);assert.equal(h.row.attempts,1);assert.equal(h.row.status,'retry');
 h.row.attempts=8;h.due();await h.drainPushNotificationOutbox(h.db);assert.equal(h.row.status,'failed');assert.equal(h.row.attempts,8);assert.equal(h.sends.length,1);
});

test('Date Ideas uses its own eligibility and sends only to clients with the Date Ideas route',async()=>{
 const h=fixture({type:'date_ideas_result',devices:2});h.tables.device_push_tokens[0].date_ideas_version=0;
 await h.drainPushNotificationOutbox(h.db);
 assert.equal(h.row.status,'sent');
 assert.equal(h.sends[0].body.length,1);
 assert.equal(h.sends[0].body[0].to,'ExpoPushToken[device1]');
 assert.equal(h.sends[0].body[0].data.roundId,'round');
 assert.equal(h.sends[0].body[0].data.route,'date_ideas');
 assert.ok(h.calls.some(([name])=>name==='date_ideas_push_context_v1'));
 assert.ok(h.calls.every(([name])=>name!=='system_notification_context_v1'));
});
test('Press or Pass nudges use current-room eligibility and only a route-capable device',async()=>{
 const h=fixture({type:'press_pass_nudge',devices:2});h.tables.device_push_tokens[0].press_pass_version=0;
 await h.drainPushNotificationOutbox(h.db);assert.equal(h.sends[0].body.length,1);assert.equal(h.sends[0].body[0].to,'ExpoPushToken[device1]');
 const message=h.sends[0].body[0];
 assert.equal(message.title,'Press or Pass');assert.equal(message.body,'Partner made a choice. Will you press the button?');
 assert.deepEqual(message.data,{type:'press_pass_nudge',roundId:'round',pairVersion:'pair',recipientUserId:'A'});
 assert.ok(h.calls.some(([n])=>n==='press_pass_push_context_v1'));assert.ok(h.calls.every(([n])=>n!=='system_notification_context_v1'));
});
