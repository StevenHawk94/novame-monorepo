const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const copy=load('apps/api/src/lib/system-notification-copy.mjs');
function fixture({type='gift_received',version=3,touchVersion=3,deviceTouchVersion=3,allowed=true,configured=true,deviceReminder=false,failed=false,live=false}={}){
 const sends=[],writes=[],filters=[],row={id:'event',recipient_user_id:'recipient',event_type:type,payload:live?{live:true,messageId:'note',pairVersion:'pair'}:{},attempts:0};
 const db={rpc:async()=>({data:{allowed,preferencesConfigured:configured,partnerName:'Alex',touchVersion}}),from:table=>{
  let patch;const f=[];const chain={upsert:()=>Promise.resolve({data:null,error:null}),update:p=>{patch=p;writes.push({table,patch:p});return chain;},select:()=>chain,eq:(k,v)=>{f.push([k,'eq',v]);return chain;},
    in:()=>chain,lt:()=>chain,lte:()=>chain,gte:(k,v)=>{f.push([k,'gte',v]);return chain;},order:()=>chain,limit:()=>chain,maybeSingle:async()=>({data:{id:'event'}}),
    then(resolve,reject){let data=null;if(!patch&&table==='notification_outbox')data=[row];
      if(!patch&&table==='device_push_tokens'){filters.push(...f);data=f.some(([k,op,v])=>(k==='notification_version'&&op==='gte'&&version<v)||(k==='plushie_touch_version'&&op==='gte'&&deviceTouchVersion<v)||(k==='adventure_reminder_enabled'&&!deviceReminder))?[]:[{id:'device',expo_push_token:'ExpoPushToken[qa]'}];}
      return Promise.resolve({data,error:null}).then(resolve,reject);}};return chain;
 }};
 const api=load('apps/api/src/lib/push-notifications.js',{'./system-notification-copy.mjs':copy},{process:{env:{}},fetch:async(_url,options)=>{
  sends.push(JSON.parse(options.body));if(failed)throw Error('offline');return{ok:true,json:async()=>({data:[{status:'ok',id:'ticket-qa'}]})};
 }});
 return{sends,writes,filters,run:()=>api.drainPushNotificationOutbox(db)};
}
test('new content notices require v3 devices; earlier notifications keep their existing capability gates',async()=>{
 for(const type of ['gift_received','adventure_completed','partner_daily_moment'])for(const version of [1,2,3]){
  const h=fixture({type,version});await h.run();assert.equal(h.sends.length,version===3?1:0,`${type} v${version}`);
 }
});
test('Touch Note delivery uses authoritative message protocol, never sends a newer clip to older devices or guesses unknown protocols',async()=>{
 for(const touchVersion of [1,2,3,4,5])for(const deviceTouchVersion of [1,2,3,4,5]){
  const h=fixture({type:'plushie_touch',touchVersion,deviceTouchVersion});await h.run();assert.equal(h.sends.length,deviceTouchVersion>=touchVersion?1:0);
  assert.ok(h.filters.some(([k,op,v])=>k==='plushie_touch_version'&&op==='gte'&&v===touchVersion));
 }
 const h=fixture({type:'plushie_touch',touchVersion:6});await h.run();assert.equal(h.sends.length,0);
 assert.ok(h.writes.some(w=>w.patch.last_error==='unsupported_touch_version'));
});
test('live Touch Note dispatch targets only v6 devices and carries the exact message link',async()=>{
 const old=fixture({type:'plushie_touch',touchVersion:6,deviceTouchVersion:5,live:true});await old.run();assert.equal(old.sends.length,0);
 const current=fixture({type:'plushie_touch',touchVersion:6,deviceTouchVersion:6,live:true});await current.run();
 assert.equal(current.sends[0][0].title,'Alex is sending you some touches💗💗💗');
 assert.equal(current.sends[0][0].data.touchLive,true);assert.equal(current.sends[0][0].data.messageId,'note');
});
test('delivery-time disabled category is final and never reaches Expo; transport failure remains retryable',async()=>{
 const off=fixture({allowed:false});await off.run();assert.equal(off.sends.length,0);assert.ok(off.writes.some(w=>w.patch.status==='failed'));
 const network=fixture({failed:true});await network.run();assert.ok(network.writes.some(w=>w.patch.status==='retry'));assert.ok(!network.writes.some(w=>w.patch.status==='sent'));
});
test('configured account reminder does not depend on obsolete per-device 20:00 toggle; legacy device opt-in stays intact',async()=>{
 const modern=fixture({type:'adventure_reminder',configured:true,deviceReminder:false});await modern.run();assert.equal(modern.sends.length,1);
 const old=fixture({type:'adventure_reminder',configured:false,deviceReminder:false});await old.run();assert.equal(old.sends.length,0);
});
test('normal background push has sound/channel and identity routing but never carries private journal contents',async()=>{
 const h=fixture({type:'partner_daily_moment'});await h.run();const message=h.sends[0][0];
 assert.equal(message.sound,'default');assert.equal(message.channelId,'partner-updates');assert.equal(message.data.recipientUserId,'recipient');assert.equal(message.contentAvailable,undefined);
 assert.equal(message.data.body,undefined);assert.equal(message.body,'Your partner shared a little of their day.');
});
test('registration v3 checks deployed preference capability but never saves choices; v2 cannot overwrite account preferences',async()=>{
 const calls=[],writes=[];let ready=true;
 const route=load('apps/api/src/app/api/notifications/register/route.js',{
  'next/server':{NextResponse:Response},'@/lib/auth-guard':{verifyToken:async()=>({id:'A'})},
  '@/lib/reflect-draft':{serviceClient:()=>({rpc:async(name,args)=>{calls.push([name,args]);return ready?{data:{revision:1},error:null}:{error:{message:'capability_unavailable'}};},from:()=>({upsert:async row=>{writes.push(row);return{error:null};}})})},
 });
 const request=version=>new Request('https://test/notifications/register',{method:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify({userId:'A',token:'ExpoPushToken[qa]',platform:'ios',notificationVersion:version,dailyReminderEnabled:false})});
 assert.equal((await(await route.POST(request(3))).json()).notificationVersion,3);assert.equal(calls[0][1].p_action,'get');assert.equal(writes[0].notification_version,3);
 await route.POST(request(2));assert.equal(calls.length,1);assert.equal(writes[1].adventure_reminder_enabled,false);
 ready=false;assert.equal((await route.POST(request(3))).status,500);assert.equal(writes.length,2);
});
