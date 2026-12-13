const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const contract=load('apps/api/src/lib/launch-notice-contract.mjs');
function harness({force=null,notices=[],reads=[],plus=false,user={id:'A'},readError=false}={}){
 const calls=[];
 const supabase={from(table){calls.push(table);const filters=[];const rows={force_updates:force?[force]:[],app_announcements:notices,user_read_announcements:reads}[table];
  const q={select(){return q;},eq(key,value){filters.push(row=>row[key]===undefined||row[key]===value);return q;},not(key,_op,value){filters.push(row=>row[key]!==value);return q;},lte(key,value){filters.push(row=>row[key]<=value);return q;},order(){return q;},limit(){return q;},then(resolve){return Promise.resolve({data:rows.filter(row=>filters.every(fn=>fn(row))),error:table==='user_read_announcements'&&readError?Error('read failed'):null}).then(resolve);}};return q;
 }};
 const api=load('apps/api/src/app/api/launch-status/route.js',{
  '@supabase/supabase-js':{createClient:()=>supabase},'@/lib/auth-guard':{verifyToken:async()=>{calls.push('auth');return user;}},
  '@/lib/store-entitlement':{effectiveHasPlus:async(_db,id)=>{calls.push('plus:'+id);return plus;}},'@/lib/launch-notice-contract.mjs':contract,
 },{Response,process:{env:{}}});
 return {calls,post:async(body={},token='token')=>api.POST(new Request('https://api.invalid/api/launch-status',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({platform:'ios',version:'1.0.26',announcements:true,...body})}))};
}
const notice=(id,extra={})=>({id,title:id,content:'Copy',is_active:true,start_at:'2020-01-01',image_url:'https://img.invalid/'+id,target_users:'all',...extra});
test('a required update returns before auth, entitlement, announcements or images are touched',async()=>{
 const h=harness({force:{min_version:'1.0.27',platform:'ios',message:'Update'}}),response=await h.post();
 assert.equal((await response.json()).announcementStatus,'blocked');assert.deepEqual(h.calls,['force_updates']);
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');
});
test('public version-only request does not require a session; wrong platform/invalid version cannot falsely force',async()=>{
 for(const force of [{min_version:'1.0.27',platform:'android'},{min_version:'broken',platform:'all'}]){
  const h=harness({force}),body=await(await h.post({announcements:false},null)).json();
  assert.equal(body.announcementStatus,'not-requested');assert.deepEqual(h.calls,['force_updates']);
 }
});
test('no active announcement skips entitlement and read-history work',async()=>{
 const h=harness(),body=await(await h.post()).json();assert.equal(body.announcement,null);assert.equal(body.announcementStatus,'checked');
 assert.deepEqual(h.calls,['force_updates','auth','app_announcements']);
});
test('expired, read, local-closed and wrong-tier notices cannot extend Splash; user identity and Plus are server-derived',async()=>{
 const h=harness({notices:[notice('expired',{end_at:'2020-02-01'}),notice('read'),notice('closed'),notice('paid',{target_users:'paid'}),notice('eligible',{internal_admin_note:'secret'})],reads:[{announcement_id:'read'}]});
 const body=await(await h.post({userId:'victim',userTier:'plus',closedIds:['closed']})).json();
 assert.equal(body.announcement.id,'eligible');assert.equal(body.announcement.internal_admin_note,undefined);assert.ok(h.calls.includes('plus:A'));
 const p=harness({plus:true,notices:[notice('paid',{target_users:'paid'})]});assert.equal((await(await p.post()).json()).announcement.id,'paid');
});
test('invalid token returns no private content; a read failure is unknown, never fabricated unread',async()=>{
 const h=harness({user:null,notices:[notice('private')]});const body=await(await h.post()).json();assert.equal(body.announcementStatus,'unknown');assert.equal(body.announcement,null);assert.ok(!h.calls.includes('app_announcements'));
 const r=harness({notices:[notice('private')],readError:true});assert.equal((await(await r.post()).json()).announcementStatus,'unknown');
});
test('semantic versions compare numerically and only an applicable current minimum blocks',()=>{
 assert.equal(contract.requiresLaunchUpdate({platform:'all',min_version:'1.0.100'},'1.0.26','ios'),true);
 assert.equal(contract.requiresLaunchUpdate({platform:'all',min_version:'1.0.26'},'1.0.26','ios'),false);
 assert.equal(contract.requiresLaunchUpdate({platform:'all',min_version:' 1.0.27 '},'1.0.26','ios'),true);
 assert.equal(contract.requiresLaunchUpdate({platform:'all',min_version:'1.0.'+'9'.repeat(400)},'1.0.26','ios'),false);
});
test('optional update uses independent platform versions and the built-in store links',async()=>{
 const h=harness({notices:[notice('upgrade',{button_text:'custom',action_url:'https://example.com',targeting:{
  mode:'optional_update',targetVersions:{ios:'1.0.35',android:'1.0.36'},
 }}),notice('news')]});
 const read=async(platform,version)=>(await(await h.post({platform,version})).json()).announcement;
 const ios=await read('ios','1.0.9');
 assert.equal(ios.button_text,'Update now');
 assert.equal(ios.action_url,'https://apps.apple.com/app/id6763723281');
 assert.equal(ios.targeting,undefined);
 assert.equal((await read('ios','1.0.35')).id,'news');
 assert.equal((await read('android','1.0.35')).action_url,'https://play.google.com/store/apps/details?id=com.burrow.app');
 assert.equal((await read('android','1.0.36')).id,'news');
 assert.equal((await read('web','1.0.12')).id,'news');
 assert.equal((await read('android',null)).id,'news');
});
test('ordinary announcements combine platform, tier and numeric version bounds',async()=>{
 for (const [operator,available] of Object.entries({lt:[true,false,false],lte:[true,true,false],gt:[false,false,true],gte:[false,true,true]})) {
  const h=harness({plus:true,notices:[notice('targeted',{target_users:'paid',action_url:'https://example.com/general',targeting:{
   mode:'announcement',platform:'android',version:{operator,value:'1.0.10'},urls:{android:'https://example.com/android'},
  }}),notice('news')]});
  for (const [index,version] of ['1.0.9','1.0.10','1.0.100'].entries()) {
   const result=(await(await h.post({platform:'android',version})).json()).announcement;
   assert.equal(result.id,available[index]?'targeted':'news');
   if (available[index]) assert.equal(result.action_url,'https://example.com/android');
  }
  h.calls.length=0;
  assert.equal((await(await h.post({platform:'ios'})).json()).announcement.id,'news');
  assert.ok(!h.calls.includes('plus:A'));
 }
 const h=harness({notices:[notice('targeted',{target_users:'paid',targeting:{mode:'announcement',platform:'all'}}),notice('news')]});
 assert.equal((await(await h.post()).json()).announcement.id,'news');
});
