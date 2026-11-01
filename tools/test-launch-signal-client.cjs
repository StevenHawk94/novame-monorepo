const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
function harness({reply={},missing=false,required=false}={}){
 let epoch=1;const calls=[];
 const force=load('apps/mobile/src/lib/force-update.ts',{'react-native':{Platform:{OS:'ios'}},'expo-application':{nativeApplicationVersion:'1.0.26'},'./api':{apiClient:{}}});
 const api=load('apps/mobile/src/lib/launch-signal-client.ts',{
  '@novame/api-client':{ApiClient:class{async post(path,body,options){calls.push({path,body,options});if(missing)throw {status:404};return reply;}}},
  'expo-application':{nativeApplicationVersion:'1.0.26'},'react-native':{Platform:{OS:'ios'}},
  './session-lifecycle':{sessionEpoch:()=>epoch},
  './force-update':{...force,checkForceUpdate:async()=>{calls.push('version');return {required,message:null};}},
  './announcements-api':{closedAnnouncementIds:()=>['read'],fetchUnreadAnnouncement:async()=>{calls.push('legacy-announcement');return {id:'legacy'};}},
 },{process:{env:{EXPO_PUBLIC_API_URL:'https://invalid.local'}}});
 return {api,calls,switch:()=>epoch++,options:{userId:'A',token:'token-A',announcements:true,signal:new AbortController().signal}};
}
test('one request carries installed version and captured bearer; only verified matching-account metadata is adopted',async()=>{
 const h=harness({reply:{userId:'A',announcementStatus:'checked',announcement:{id:'news'}}});
 assert.equal((await h.api.fetchLaunchSignal(h.options)).announcement.id,'news');assert.equal(h.calls.length,1);
 assert.equal(h.calls[0].options.headers.Authorization,'Bearer token-A');assert.equal(h.calls[0].body.version,'1.0.26');
 for(const reply of [{userId:'B',announcementStatus:'checked',announcement:{id:'private'}},{userId:'A',announcementStatus:'unknown',announcement:{id:'unknown'}}]){
  const other=harness({reply});assert.equal((await other.api.fetchLaunchSignal(other.options)).announcement,null);
 }
});
test('client independently validates semantic minimum/platform; a required update cannot show an announcement',async()=>{
 const h=harness({reply:{forceUpdate:{min_version:'1.0.27',platform:'all',message:'Update'},userId:'A',announcementStatus:'checked',announcement:{id:'never'}}});
 const result=await h.api.fetchLaunchSignal(h.options);assert.equal(result.update.required,true);assert.equal(result.announcement,null);
});
test('older API fallback keeps version first and never queries announcements for a blocked install',async()=>{
 const h=harness({missing:true,required:true});assert.equal((await h.api.fetchLaunchSignal(h.options)).update.required,true);assert.equal(h.calls.includes('legacy-announcement'),false);
 const compatible=harness({missing:true});assert.equal((await compatible.api.fetchLaunchSignal(compatible.options)).announcement.id,'legacy');assert.deepEqual(compatible.calls.slice(1),['version','legacy-announcement']);
});
test('aborted request cannot publish a stale result',async()=>{
 const h=harness({reply:{userId:'A',announcementStatus:'checked',announcement:{id:'late'}}}),controller=new AbortController();controller.abort();
 await assert.rejects(h.api.fetchLaunchSignal({...h.options,signal:controller.signal}),/launch_scope_changed/);
});
