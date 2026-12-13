const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const fields=load('apps/admin/src/lib/announcement-fields.js',{}, {URL});
const valid={title:'News',content:'New outfits',image_url:'https://img.example.com/news.webp',button_text:'See more',action_url:'https://example.com/news'};
function admin(authorized=true){
 const writes=[];const db={from:()=>({insert(row){writes.push(row);return this;},update(row){writes.push(row);return this;},eq(){return this;},select(){return this;},single:async()=>({data:writes.at(-1)})})};
 const api=load('apps/admin/src/app/api/admin/announcements/route.js',{
  '@/lib/announcement-fields':fields,'@/lib/auth/require-admin':{requireAdmin:async()=>authorized?{}:{error:Response.json({error:'Unauthorized'},{status:401})}},
  '@supabase/supabase-js':{createClient:()=>db},
 },{Response,URL,process:{env:{}}});return {api,writes};
}
test('Admin persists button/link and permits information-only no-link announcements; legacy defaults remain compatible',async()=>{
 for(const url of [valid.action_url,'']){
  const h=admin(),response=await h.api.POST({json:async()=>({...valid,action_url:url})});assert.equal(response.status,200);
  assert.equal(h.writes[0].button_text,'See more');assert.equal(h.writes[0].action_url,url||null);
 }
 assert.equal(fields.announcementFields({...valid,button_text:undefined}).button_text,'Continue');
});
test('Admin rejects executable URLs, oversized/missing content and unauthenticated publishing without a write',async()=>{
 for(const patch of [{action_url:'javascript:alert(1)'},{action_url:'file:///private/x'},{action_url:'http://example.com'},
  {action_url:'https://user:pass@example.com'},{image_url:''},{button_text:''},{button_text:'x'.repeat(61)},{title:'x'.repeat(121)}]){
  const h=admin();assert.equal((await h.api.POST({json:async()=>({...valid,...patch})})).status,400);assert.equal(h.writes.length,0);
 }
 const h=admin(false);assert.equal((await h.api.POST({json:async()=>valid})).status,401);assert.equal(h.writes.length,0);
});
test('Admin partial update allowlists content; activation does not erase button or URL',async()=>{
 const h=admin();assert.equal((await h.api.PATCH({json:async()=>({id:'one',is_active:false,created_at:'attacker',priority:99})})).status,200);
 assert.deepEqual(JSON.parse(JSON.stringify(h.writes[0])),{is_active:false});
});
test('Admin publishes optional updates with fixed CTA and validates version targeting and per-platform URLs',async()=>{
 const input={mode:'optional_update',targetVersions:{ios:' 1.0.35 ',android:'1.0.36'}};
 const h=admin();
 assert.equal((await h.api.POST({json:async()=>({...valid,targeting:input})})).status,200);
 const [row]=h.writes;
 assert.equal(row.targeting.targetVersions.ios,'1.0.35');
 assert.equal(row.targeting.targetVersions.android,'1.0.36');
 assert.equal(row.type,'update');
 assert.equal(row.button_text,'Update now');
 assert.equal(row.action_url,null);
 for (const targeting of [
  {mode:'optional_update',targetVersions:{}},
  {mode:'optional_update',targetVersions:{ios:'1.35'}},
  {mode:'announcement',platform:'everything'},
  {mode:'announcement',platform:'all',version:{operator:'toString',value:'1.0.35'}},
  {mode:'announcement',platform:'ios',urls:{android:'https://example.com'}},
  {mode:'announcement',platform:'all',urls:{android:'javascript:alert(1)'}},
 ]) {
  const rejected=admin();
  assert.equal((await rejected.api.POST({json:async()=>({...valid,targeting})})).status,400);
  assert.equal(rejected.writes.length,0);
 }
});
test('public announcement API keeps auth, targeting, read receipt exclusion and returns action metadata',async()=>{
 let user='A';const news={...valid,id:'one',is_active:true,target_users:'all',start_at:'2026-01-01'};
 const notices=[{...news,id:'targeted',action_url:null,targeting:{mode:'announcement',platform:'all',
  version:{operator:'lt',value:'1.0.35'},urls:{ios:'https://example.com/ios'}}},news];
 const query=table=>{const q={select(){return q;},eq(){return q;},not(){return q;},lte(){return q;},order(){return q;},
  single:async()=>({data:{subscription_tier:'free'}}),then:resolve=>resolve({data:table==='app_announcements'?notices:[]})};return q;};
 const api=load('apps/api/src/app/api/announcements/route.js',{'@supabase/supabase-js':{createClient:()=>({from:query,rpc:async()=>({data:false})})},
  '@/lib/auth-guard':{verifyToken:async()=>({id:user})}},{URL,Response,process:{env:{}}});
 const req=(token,extra='')=>({url:'https://api.invalid/api/announcements?userId=A'+extra,headers:{get:()=>token}});
 assert.equal((await api.GET(req(''))).status,401);user='B';assert.equal((await api.GET(req('Bearer x'))).status,401);
 user='A';const result=await (await api.GET(req('Bearer x'))).json();assert.equal(result.announcement.action_url,valid.action_url);assert.equal(result.announcement.button_text,'See more');
 for (const [platform,url] of [['ios','https://example.com/ios'],['android',null]]) {
  const r=await api.GET(req('Bearer x','&version=1.0.34&platform='+platform));
  assert.equal(r.headers.get('Cache-Control'),'private, no-store');
  const {announcement}=await r.json();
  assert.equal(announcement.id,'targeted');assert.equal(announcement.action_url,url);assert.equal(announcement.targeting,undefined);
 }
});
