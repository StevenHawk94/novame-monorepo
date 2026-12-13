// Synthetic, disposable PostgreSQL only. No production connection or user data.
import fs from 'node:fs';import {randomUUID} from 'node:crypto';
import {before,after,beforeEach,afterEach,test} from 'node:test';import assert from 'node:assert/strict';
import {securityTestDb} from './security-test-db.mjs';
import {touch292Transaction,touch292Functions} from './release-touch-shop292293.mjs';
import {touch314Transaction,digest as touch314Digest} from './release-touch-note314.mjs';
import {touch312Transaction,digest as touch312Digest} from './release-touch-note312.mjs';
import {createRequire} from 'node:module';
const {load}=createRequire(import.meta.url)('./lifecycle-test-utils.cjs'),domain=load('packages/domain/src/plushie-touch.ts');
const recorder=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':domain});
const A=randomUUID(),B=randomUUID(),C=randomUUID(),src=n=>fs.readFileSync('supabase/migrations/'+n+'.sql','utf8');
function definition(sql,name){const start=new RegExp('create(?: or replace)? function public\\.'+name+'\\s*\\(','i').exec(sql);
 const tail=sql.slice(start.index),d=/\bas\s+(\$[\w]*\$)/i.exec(tail),end=tail.indexOf(d[1],d.index+d[0].length);return tail.slice(0,end+d[1].length)+';';}
let h,db,q,rpc,toy,photoA,photoB,pv,beforeRows,beforeFunctions,beforeACL;
const clip=(version=3)=>({version,durationMs:version===3?30000:60000,touches:1,events:[[0,4,0,0,0]]});
before(async()=>{
 h=await securityTestDb();({db,query:q,rpc}=h);
 await db.exec(`create table friendships(id uuid primary key default gen_random_uuid(),user_a uuid,user_b uuid,status text,requested_by uuid,relationship text,relationship_since date,accepted_at timestamptz,created_at timestamptz default now(),unique(user_a,user_b));
 alter table pairings add column relationship text;alter table pairings add column relationship_since date;create table device_push_tokens(id uuid,user_id uuid);alter table notification_outbox add column expires_at timestamptz;`);
 await db.exec(src('20260920000098_instant_pairing_and_onboarding_profiles'));await db.exec(definition(src('20260724000028_pairing_relationship_insights'),'set_pairing'));
 await db.exec(definition(src('20261020000254_system_notification_policy'),'system_notification_context_v1'));
 for(const n of ['20261021000257_adventure_production_duration','20261025000273_bunny_identity','20261025000274_cooperative_adventure','20261028000284_independent_room_care','20261025000276_plushie_touch','20261026000277_touch_note_v2'])await db.exec(src(n));
 const exception=src('20261027000280_touch_note_test_pair');await db.exec(exception.slice(exception.indexOf('create table'),exception.indexOf('-- Freeze this relationship')));await db.exec(definition(exception,'plushie_touch_test_pair_allowed_v1'));
 const temporary=src('20261028000285_temporary_paired_testing');await db.exec(temporary.slice(temporary.indexOf('create table'),temporary.indexOf('insert into public.burrow_temporary_test_pair')));
 for(const name of ['burrow_test_pair_allowed_v1','burrow_pair_economy_allowed_v1'])await db.exec(definition(temporary,name));
 for(const row of JSON.parse(fs.readFileSync('tools/fixtures/economic-calendar291-reviewed-functions.json')).rows)await db.exec(row.definition);
 // The reviewed date consumers include current state/send. Detail has no date
 // expression; apply the exact 282 recipient-only clause to its 277 definition.
 const detail=(await q("select pg_get_functiondef('read_plushie_touch_v2(uuid,text,uuid,boolean)'::regprocedure) d"))[0].d;
 const old='((recipient_id=p_user and sender_id=partner) or (sender_id=p_user and recipient_id=partner and burrow_has_plus_v1(p_user) and same_economic_domain_v1(p_user,partner)))';
 assert.ok(detail.includes(old));await db.exec(detail.replace(old,'(recipient_id=p_user and sender_id=partner)'));
 await db.exec(src('20261029000291_device_economic_calendar'));
 if(process.env.BURROW_TOUCH292_REVIEWED_FUNCTIONS){
  const reviewed=JSON.parse(fs.readFileSync(process.env.BURROW_TOUCH292_REVIEWED_FUNCTIONS)).functions;
  assert.equal(reviewed.length,5);for(const row of reviewed)await db.exec(row.definition+';');
 }
 await q('insert into auth.users(id) values($1),($2),($3)',[A,B,C]);await q("insert into profiles(id,timezone_name) values($1,'UTC'),($2,'UTC'),($3,'UTC')",[A,B,C]);
 await q('insert into wallets(user_id,carrot_balance) values($1,500),($2,600),($3,700) on conflict do nothing',[A,B,C]);await rpc('pair_immediately',[A,B,'Partner',null]);pv=await rpc('burrow_pair_version_v1',[A,B]);
 toy=(await q("select stable_id from catalog_items where category='couple_dolls' and status='active' order by stable_id limit 1"))[0].stable_id;
 for(const user of [A,B]){await q("insert into user_inventory(owner_id,item_id,source) values($1,$2,'purchase') on conflict do nothing",[user,toy]);const id=randomUUID();
  await q("insert into room_photos(id,pair_low,pair_high,owner_id,kind,toy_id,private_path,updated_by) values($1,least($2::uuid,$4::uuid),greatest($2::uuid,$4::uuid),$2,'doll',$3,'private/synthetic.jpg',$2)",[id,user,toy,user===A?B:A]);if(user===A)photoA=id;else photoB=id;}
 const tables=(await q("select tablename from pg_tables where schemaname='public' order by tablename")).map(r=>r.tablename);
 const rows=()=>q(tables.map(t=>`select '${t}' t,to_jsonb(x) v from "${t}" x`).join(' union all ')+' order by t,v');beforeRows=await rows();
 beforeACL=await q("select oid::text,proacl::text acl from pg_proc where pronamespace='public'::regnamespace order by oid");
 const changed=['valid_plushie_touch_clip_v1','prune_plushie_touch_v1','cleanup_plushie_touch_v1','plushie_touch_state_v2','read_plushie_touch_v2'];
 beforeFunctions=await q("select oid::text,pg_get_functiondef(oid) d from pg_proc where pronamespace='public'::regnamespace and prokind='f' and not(proname=any($1)) order by oid",[changed]);
 await db.exec("create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations(version) values('20261029000291');");
 const expected=await q("select oid::regprocedure::text signature,md5(pg_get_functiondef(oid)) digest from pg_proc where pronamespace='public'::regnamespace and proname=any($1)",[touch292Functions]);
 await db.exec(touch292Transaction(expected));assert.deepEqual(await rows(),beforeRows,'guarded production transaction performs no data mutation');
});
beforeEach(()=>db.exec('begin'));afterEach(()=>db.exec('rollback'));after(()=>db?.close());
const args=async(user=A,patch={})=>Object.values({user,partner:user===A?B:A,pair:pv,day:await rpc('economic_date_at_v2',[user]),key:randomUUID(),toy,photo:user===A?photoA:photoB,clip:clip(),...patch});
async function plus(offset=0){return rpc('reconcile_store_subscription_v3',[A,{store:'apple',environment:'production',credential:randomUUID(),transactionId:randomUUID(),productId:'novame.plus.monthly',state:'active',periodEnd:new Date(Date.now()+86400000).toISOString(),observedAt:new Date(Date.now()+offset).toISOString(),eventAt:new Date(Date.now()+offset).toISOString()}]);}
test('292 preserves every preexisting table row, function ACL and unrelated function; new readers are private',async()=>{
 assert.deepEqual(await q('select oid::text,proacl::text acl from pg_proc where oid::text=any($1) order by oid',[beforeACL.map(r=>r.oid)]),beforeACL);
 assert.deepEqual(await q('select oid::text,pg_get_functiondef(oid) d from pg_proc where oid::text=any($1) order by oid',[beforeFunctions.map(r=>r.oid)]),beforeFunctions);
 for(const role of ['anon','authenticated'])for(const fn of ['plushie_touch_state_v3(uuid,text)','read_plushie_touch_v3(uuid,text,uuid,boolean)','valid_plushie_touch_clip_v3(jsonb)'])assert.equal((await q('select has_function_privilege($1,$2,\'execute\') ok',[role,fn]))[0].ok,false);
 for(const fn of ['plushie_touch_state_v3(uuid,text)','read_plushie_touch_v3(uuid,text,uuid,boolean)'])assert.equal((await q("select has_function_privilege('service_role',$1,'execute') ok",[fn]))[0].ok,true);
});
test('v3 SQL validates 30s terminal/two-pointer counts, strict schema and legacy 60s independently',async()=>{
 for(const v of [1,2,3])assert.equal(await rpc('valid_plushie_touch_clip_v3',[clip(v)]),true);
 const hold={version:3,durationMs:30000,touches:60,events:[[0,0,0,500,500],[100,0,1,500,500],[29999,2,0,500,500],[30000,3,1,500,500]]};assert.equal(await rpc('valid_plushie_touch_clip_v3',[hold]),true);
 for(const c of [null,{}, {...hold,durationMs:60000},{...hold,touches:150},{...hold,version:2},{...hold,extra:1},{...clip(),events:[[0,4,0,0,0],[30000,5,0,0,0]],touches:2}])assert.equal(await rpc('valid_plushie_touch_clip_v3',[c]),false);
});
test('v3 JS and SQL validators agree on generated held/moved/cancelled/button/capped clips and malformed counts',async()=>{
 for(let variant=0;variant<12;variant++){
  const r=recorder.createTouchRecorder(null,3);r.input([0,0,901,500,500]);
  for(let t=200;t<29000;t+=variant===11?25:137+variant*17){if(t%3===0)r.input([t,4,0,0,0]);else r.input([t,1,901,500+t%300,400]);}
  r.pause(29000);const c=r.finishElapsed(30000);assert.ok(domain.validateTouchClip(c));assert.equal(await rpc('valid_plushie_touch_clip_v3',[c]),true);
  for(const bad of [{...c,touches:0},{...c,durationMs:60000},{...c,extra:1},{...c,events:[...c.events,[30001,4,0,0,0]]}])assert.equal(await rpc('valid_plushie_touch_clip_v3',[bad]),domain.validateTouchClip(bad));
 }
});
test('held economic day still controls new v3 allowances across timezone handoff, never device wall-clock dates',async()=>{
 const before=await rpc('economic_calendar_state_v2',[A]);await rpc('send_plushie_touch_v1',await args());
 const state=await rpc('sync_device_economic_calendar_v2',[A,'Asia/Shanghai']);assert.equal(state.localDate,before.localDate);
 assert.equal((await rpc('plushie_touch_state_v3',[A,pv])).remaining,0);assert.equal((await rpc('send_plushie_touch_v1',await args(A,{day:'2099-01-01'}))).error,'touch_period_expired');
});
test('cross-economic history uses only the existing pair admission; adding v3 never authorizes a transfer',async()=>{
 await rpc('admit_store_economic_domain_v1',[A,'sandbox']);assert.equal(await rpc('same_economic_domain_v1',[A,B]),false);
 assert.equal((await rpc('plushie_touch_state_v3',[A,pv])).sendAllowed,false);
 assert.equal((await rpc('send_plushie_touch_v1',await args())).error,'economic_domain_conflict');
});
test('Free retains one incoming EACH including unread; successful v3 send charges once, replay does not charge and upgrade does not refill',async()=>{
 const input=await args(),r=await rpc('send_plushie_touch_v1',input);assert.equal(r.success,true);assert.deepEqual(await rpc('send_plushie_touch_v1',input),r);
 assert.equal((await rpc('send_plushie_touch_v1',await args())).error,'touch_quota_used');await plus();assert.equal((await rpc('plushie_touch_state_v3',[A,pv])).remaining,0);
 // Remove synthetic entitlement to test the original Free/monthly writer.
 const store=(await q('select snapshot from store_subscription_states where user_id=$1',[A]))[0].snapshot;
 await rpc('reconcile_store_subscription_v3',[A,{...store,state:'expired',observedAt:new Date(Date.now()+1000).toISOString(),eventAt:new Date(Date.now()+1000).toISOString()}]);assert.equal(await rpc('burrow_has_plus_v1',[A]),false);
 await rpc('send_plushie_touch_v1',await args(B));await q('update plushie_touch_sends set local_date=current_date-40 where user_id=$1',[A]);const newer=await rpc('send_plushie_touch_v1',await args());
 assert.equal((await q('select count(*)::int n from plushie_touch_messages'))[0].n,2);const rows=await rpc('plushie_touch_state_v3',[B,pv]);assert.deepEqual(rows.items.map(m=>m.id),[newer.messageId]);assert.equal(rows.items[0].read_at,null);
 await rpc('read_plushie_touch_v3',[B,pv,newer.messageId,true]);assert.equal((await q('select count(*)::int n from plushie_touch_sends'))[0].n,3);
});
test('Plus keeps ten RECEIVED per direction (20 total), evicts oldest unread, never sender-readable; lapse is irreversible',async()=>{
 await plus();const ids={a:[],b:[]};
 for(let i=0;i<12;i++)for(const user of [A,B]){await q('update plushie_touch_sends set local_date=current_date-40 where user_id=$1',[user]);await q("update plushie_touch_messages set created_at=created_at-interval '1 second'");const r=await rpc('send_plushie_touch_v1',await args(user));assert.equal(r.success,true);ids[user===A?'a':'b'].push(r.messageId);}
 const a=await rpc('plushie_touch_state_v3',[A,pv]),b=await rpc('plushie_touch_state_v3',[B,pv]);assert.equal(a.items.length,10);assert.equal(b.items.length,10);
 assert.deepEqual(new Set(a.items.map(m=>m.id)),new Set(ids.b.slice(-10)));assert.deepEqual(new Set(b.items.map(m=>m.id)),new Set(ids.a.slice(-10)));
 assert.equal((await q('select count(*)::int n from plushie_touch_messages'))[0].n,20);assert.equal((await rpc('read_plushie_touch_v3',[A,pv,ids.a.at(-1),true])).error,'not_found');
 const store=(await q('select snapshot from store_subscription_states where user_id=$1',[A]))[0].snapshot;
 await rpc('reconcile_store_subscription_v3',[A,{...store,state:'expired',observedAt:new Date(Date.now()+1000).toISOString(),eventAt:new Date(Date.now()+1000).toISOString()}]);
 await rpc('cleanup_plushie_touch_v1',[]);assert.equal((await q('select count(*)::int n from plushie_touch_messages'))[0].n,2);await plus(2000);assert.equal(await rpc('burrow_has_plus_v1',[A]),true);assert.equal((await rpc('plushie_touch_state_v3',[A,pv])).items.length,1);
});
test('old v1/v2 clients cannot consume v3 seen or content; v3 reads old 60s; push capability is message-derived; outsiders and old relations fail',async()=>{
 await plus();const old=await rpc('send_plushie_touch_v1',await args(A,{clip:clip(2)}));await q('update plushie_touch_sends set local_date=current_date-40 where user_id=$1',[A]);const fresh=await rpc('send_plushie_touch_v1',await args());
 assert.equal((await rpc('read_plushie_touch_v3',[B,pv,old.messageId,false])).message.clip.durationMs,60000);
 assert.deepEqual((await rpc('plushie_touch_state_v2',[B,pv])).items.map(m=>m.id),[old.messageId]);
 for(const v of [1,2])assert.equal((await rpc('read_plushie_touch_v'+v,[B,pv,fresh.messageId,true])).error,'not_found');
 assert.equal((await q('select read_at from plushie_touch_messages where id=$1',[fresh.messageId]))[0].read_at,null);
 const payload=(await q("select payload from notification_outbox where event_type='plushie_touch' and payload->>'messageId'=$1",[fresh.messageId]))[0].payload;
 assert.equal((await rpc('system_notification_context_v1',[B,'plushie_touch',payload])).touchVersion,3);
 assert.equal((await rpc('read_plushie_touch_v3',[C,pv,fresh.messageId,false])).error,'pair_changed');await q('delete from pairings where user_id in($1,$2)',[A,B]);
 assert.equal((await q('select count(*)::int n from plushie_touch_messages'))[0].n,0);assert.equal((await rpc('read_plushie_touch_v3',[B,pv,fresh.messageId,false])).error,'pair_changed');
});
test('312 registers v4 without touching data, preserves the writer and prevents v3 seen or push capability downgrades',async()=>{
 const sql=src('20261106000312_touch_note_v4').replace(/^begin;$/m,'').replace(/^commit;$/m,'');
 const rows=()=>q('select id,clip,read_at from plushie_touch_messages order by id');
 const before=await rows();
 const writer=(await q("select pg_get_functiondef('send_plushie_touch_v1(uuid,uuid,text,date,uuid,text,uuid,jsonb)'::regprocedure) d"))[0].d;
 await db.exec(sql);
 assert.deepEqual(await rows(),before);
 assert.equal((await q("select pg_get_functiondef('send_plushie_touch_v1(uuid,uuid,text,date,uuid,text,uuid,jsonb)'::regprocedure) d"))[0].d,writer);
 const v4={version:4,durationMs:30000,touches:4,events:[[0,0,0,500,500],[800,7,0,750,0],[1700,7,0,760,0],[1800,2,0,500,500],
  [2100,0,0,500,500],[2190,6,0,500,500],[2190,2,0,500,500],[2500,4,0,0,0]]};
 for(const c of [v4,clip(),{...v4,touches:3},{...v4,events:[...v4.events,[30000,4,0,0,0]]},{...v4,events:v4.events.filter(e=>e[1]!==2)}]){
  assert.equal(await rpc('valid_plushie_touch_clip_v4',[c]),domain.validateTouchClip(c));
 }
 const input=await args(A,{clip:v4}),sent=await rpc('send_plushie_touch_v1',input);
 assert.equal(sent.success,true);assert.deepEqual(await rpc('send_plushie_touch_v1',input),sent);
 assert.equal((await rpc('plushie_touch_state_v3',[B,pv])).items.length,0);
 assert.equal((await rpc('read_plushie_touch_v3',[B,pv,sent.messageId,true])).error,'not_found');
 assert.equal((await rpc('plushie_touch_state_v4',[B,pv])).items[0].id,sent.messageId);
 assert.equal((await rpc('read_plushie_touch_v4',[A,pv,sent.messageId,true])).error,'not_found');
 assert.equal((await rpc('system_notification_context_v1',[B,'plushie_touch',{messageId:sent.messageId,pairVersion:pv}])).touchVersion,4);
 assert.equal((await rpc('read_plushie_touch_v4',[B,pv,sent.messageId,false])).message.read_at,null);
 assert.ok((await rpc('read_plushie_touch_v4',[B,pv,sent.messageId,true])).message.read_at);
 for(const name of ['plushie_touch_state_v4(uuid,text)','read_plushie_touch_v4(uuid,text,uuid,boolean)']){
  for(const role of ['anon','authenticated'])assert.equal((await q("select has_function_privilege($1,$2,'execute') ok",[role,name]))[0].ok,false);
  assert.equal((await q("select has_function_privilege('service_role',$1,'execute') ok",[name]))[0].ok,true);
 }
});

async function release312Fixture(){
 await db.exec("insert into supabase_migrations.schema_migrations(version) values('20261105000311');create schema if not exists cron;create table if not exists cron.job(jobid bigint primary key,schedule text);insert into cron.job values(312,'25 * * * *');");
 const expected=await q("select oid::regprocedure::text signature,md5(pg_get_functiondef(oid)) digest from pg_proc where pronamespace='public'::regnamespace and prokind='f'");
 return touch312Transaction(expected).replace(/^begin isolation level repeatable read;\n/,'').replace(/commit;$/,'');
}
test('312 production wrapper registers the exact source and preserves all protected rows, settings and permissions',async()=>{
 const sql=await release312Fixture();
 const result=(await db.exec(sql)).flatMap(r=>r.rows??[]).find(r=>r.verified)?.verified;
 assert.equal(result?.protectedDataUnchanged,true);assert.ok(result.protectedSets>0);
 assert.equal(result.existingFunctionSettingsAndPermissionsUnchanged,true);
 assert.equal((await q("select encode(sha256(convert_to(statements[1],'UTF8')),'hex') digest from supabase_migrations.schema_migrations where version='20261106000312'"))[0].digest,touch312Digest);
});
test('312 preserves its private boundary with Supabase production default function grants',async()=>{
 await db.exec('alter default privileges in schema public grant execute on functions to service_role,anon,authenticated;');
 await db.exec(await release312Fixture());
 for(const role of ['service_role','anon','authenticated'])assert.equal((await q("select has_function_privilege($1,'valid_plushie_touch_clip_v4(jsonb)','execute') ok",[role]))[0].ok,false);
 for(const name of ['plushie_touch_state_v4(uuid,text)','read_plushie_touch_v4(uuid,text,uuid,boolean)']){
  assert.equal((await q("select has_function_privilege('service_role',$1,'execute') ok",[name]))[0].ok,true);
  for(const role of ['anon','authenticated'])assert.equal((await q("select has_function_privilege($1,$2,'execute') ok",[role,name]))[0].ok,false);
 }
});
test('312 production wrapper rejects stale reviewed dependencies before creating functions',async()=>{
 const sql=(await release312Fixture()).replace(/is distinct from '[0-9a-f]{32}'/,"is distinct from '00000000000000000000000000000000'");
 await db.exec('savepoint rejected312');await assert.rejects(db.exec(sql),/Reviewed312 dependency changed/);
 await db.exec('rollback to savepoint rejected312');
 assert.equal((await q("select count(*)::int n from pg_proc where proname='read_plushie_touch_v4'"))[0].n,0);
});
for(const [label,mutation,error] of [
 ['business data',"update wallets set carrot_balance=carrot_balance+1;",/312 protected rows changed/],
 ['table permissions',"revoke all on wallets from authenticated;",/312 table security changed/],
 ['function settings',"alter function public.read_plushie_touch_v3(uuid,text,uuid,boolean) set statement_timeout='1s';",/312 existing function settings or permissions changed/],
 ['new reader permissions',"grant execute on function public.read_plushie_touch_v4(uuid,text,uuid,boolean) to authenticated;",/312 private function boundary changed/],
 ['unrelated functions',"alter function public.send_plushie_touch_v1(uuid,uuid,text,date,uuid,text,uuid,jsonb) set statement_timeout='1s';",/312 unrelated function changed/],
])test('312 production wrapper rolls back unauthorized '+label,async()=>{
 const sql=(await release312Fixture()).replace("notify pgrst,'reload schema';",mutation+"notify pgrst,'reload schema';");
 await db.exec('savepoint rejected312');await assert.rejects(db.exec(sql),error);
 await db.exec('rollback to savepoint rejected312');
 assert.equal((await q("select count(*)::int n from pg_proc where proname='read_plushie_touch_v4'"))[0].n,0);
 assert.equal((await q("select count(*)::int n from supabase_migrations.schema_migrations where version='20261106000312'"))[0].n,0);
});

// V5 only widens the private content protocol, never the economic transaction.
test('314 v5: immutable send, 200ms SQL/JS agreement, private readers, legacy unread preservation and quota isolation',async()=>{
 for(const migration of ['20261106000312_touch_note_v4','20261107000314_touch_note_v5'])await db.exec(src(migration).replace(/^begin;$/m,'').replace(/^commit;$/m,''));
 const record=recorder.createTouchRecorder(null,5);record.input([0,0,77,500,500]);for(let t=200;t<=1200;t+=200)record.input([t,8,77,500,500]);record.input([1310,7,77,100,0]);record.input([1450,2,77,700,500]);const c=record.finishElapsed(30000);
 assert.ok(domain.validateTouchClip(c));assert.equal(await rpc('valid_plushie_touch_clip_v5',[c]),true);
 for(const bad of [{...c,touches:999},{...c,version:4},{...c,events:[c.events[0],[199,8,0,500,500],...c.events.slice(1)]},{...c,events:[...c.events.slice(0,2),c.events[1],...c.events.slice(2)]},{...c,events:[...c.events.slice(0,-1),[1400,8,0,500,500],c.events.at(-1)]}])assert.equal(await rpc('valid_plushie_touch_clip_v5',[bad]),domain.validateTouchClip(bad));
 for(let variant=0;variant<12;variant++){const r=recorder.createTouchRecorder(null,5);r.input([0,0,77,500,500]);for(let t=200;t<28000;t+=200+variant*19)r.input([t,8,77,500,500]);r.pause(29000);const v=r.finishElapsed(30000);assert.ok(domain.validateTouchClip(v));assert.equal(await rpc('valid_plushie_touch_clip_v5',[v]),true);}
 const input=await args(A,{clip:c}),sent=await rpc('send_plushie_touch_v1',input);assert.equal(sent.success,true);assert.deepEqual(await rpc('send_plushie_touch_v1',input),sent);
 for(const version of [2,3,4]){assert.equal((await rpc('plushie_touch_state_v'+version,[B,pv])).items.length,0);assert.equal((await rpc('read_plushie_touch_v'+version,[B,pv,sent.messageId,true])).error,'not_found');}
 assert.equal((await rpc('read_plushie_touch_v5',[B,pv,sent.messageId,false])).message.read_at,null);
 assert.equal((await rpc('plushie_touch_state_v5',[B,pv])).version,5);
 assert.equal((await rpc('read_plushie_touch_v5',[A,pv,sent.messageId,true])).error,'not_found');
 assert.ok((await rpc('read_plushie_touch_v5',[B,pv,sent.messageId,true])).message.read_at);
 assert.equal((await rpc('send_plushie_touch_v1',await args(A,{clip:c}))).error,'touch_quota_used');
 for(const role of ['service_role','anon','authenticated'])assert.equal((await q("select has_function_privilege($1,'valid_plushie_touch_clip_v5(jsonb)','execute') ok",[role]))[0].ok,false);
 for(const name of ['plushie_touch_state_v5(uuid,text)','read_plushie_touch_v5(uuid,text,uuid,boolean)'])for(const role of ['anon','authenticated'])assert.equal((await q("select has_function_privilege($1,$2,'execute') ok",[role,name]))[0].ok,false);
});

test('314 guarded release preserves all rows/settings/ACLs and records the exact reviewed source',async()=>{
 await db.exec(src('20261106000312_touch_note_v4').replace(/^begin;$/m,'').replace(/^commit;$/m,''));
 await db.exec("insert into supabase_migrations.schema_migrations(version) values('20261106000313');");
 const before=await q("select oid::text,proacl::text acl,proowner,proconfig,prosecdef from pg_proc where pronamespace='public'::regnamespace order by oid");
 const sql=touch314Transaction();await db.exec(sql.replace('begin isolation level repeatable read;','').replace(/commit;$/,''));
 assert.deepEqual(await q("select oid::text,proacl::text acl,proowner,proconfig,prosecdef from pg_proc where oid::text=any($1) order by oid",[before.map(r=>r.oid)]),before);
 assert.equal((await q("select encode(sha256(convert_to(statements[1],'UTF8')),'hex') digest from supabase_migrations.schema_migrations where version='20261107000314'"))[0].digest,touch314Digest);
});

test('314 guard rejects an unrelated wallet mutation before committing the candidate',async()=>{
 await db.exec(src('20261106000312_touch_note_v4').replace(/^begin;$/m,'').replace(/^commit;$/m,''));await db.exec("insert into supabase_migrations.schema_migrations(version) values('20261106000313');");
 const sql=touch314Transaction().replace('begin isolation level repeatable read;','').replace(/commit;$/,'').replace('create temporary table touch314_after','update wallets set carrot_balance=carrot_balance+1;create temporary table touch314_after');
 await assert.rejects(db.exec(sql),/314 protected rows changed/);
});

async function live331Fixture(){
 const policy=src('20261029000290_notification_preferences');
 await db.exec(policy.slice(policy.indexOf('create table public.notification_preferences ('),policy.indexOf('create table public.notification_preference_receipts')));
 for(const name of ['notification_event_since_v1','notification_category_enabled_v1'])await db.exec(definition(policy,name));
 await db.exec(`create schema if not exists realtime;
  create table public.touch_live_test_broadcasts(payload jsonb,event text,topic text,private boolean);
  create or replace function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language sql as $fixture$
   insert into public.touch_live_test_broadcasts values($1,$2,$3,$4);
  $fixture$;`);
 for(const migration of ['20261106000312_touch_note_v4','20261107000314_touch_note_v5','20261114000331_live_touch_note'])
  await db.exec(src(migration).replace(/^begin;$/m,'').replace(/^commit;$/m,''));
}

test('331 dual-capability start, bounded timeline, private resume and first-play receipt',async()=>{
 await live331Fixture();
 const id=randomUUID(),first=[[0,0,0,0]],start=[A,pv,id,toy,photoA,first];
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveEnabled,false);
 assert.equal((await rpc('touch_live_start_v6',start)).error,'live_unavailable');
 await rpc('touch_live_state_v6',[B,pv]);
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,1);
 const receipt=await rpc('touch_live_start_v6',start);
 assert.equal(receipt.id,id,JSON.stringify(receipt));assert.deepEqual(await rpc('touch_live_start_v6',start),receipt);
 assert.deepEqual(await rpc('touch_live_receipt_v6',[A,pv,id]),receipt);
 assert.equal(await rpc('touch_live_receipt_v6',[B,pv,id]),null);
 assert.equal(await rpc('touch_live_receipt_v6',[A,pv,randomUUID()]),null);
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,0);
 assert.equal((await rpc('touch_live_state_v6',[B,pv])).liveActive.id,id);
 for(const v of [2,3,4,5])assert.equal((await rpc('read_plushie_touch_v'+v,[B,pv,id,true])).error,'not_found');
 assert.equal((await rpc('touch_live_read_v6',[A,pv,id,0,false])).error,'not_found');
 assert.equal((await rpc('touch_live_read_v6',[B,'wrong',id,0,false])).error,'pair_changed');
 const join=await rpc('touch_live_read_v6',[B,pv,id,0,false]);assert.equal(join.status,'live');assert.equal(join.readAt,null);assert.deepEqual(join.beats,first);
 const more=[[200,0,1,0],[450,1,0,220],[700,3,0,0]];
 assert.equal((await rpc('touch_live_append_v6',[A,pv,id,9,more])).error,'touch_sequence_changed');
 assert.deepEqual(await rpc('touch_live_append_v6',[A,pv,id,1,more]),{next:4});
 assert.deepEqual(await rpc('touch_live_append_v6',[A,pv,id,1,more]),{next:4});
 assert.equal((await rpc('touch_live_append_v6',[A,pv,id,1,[[200,3,0,0]]])).error,'idempotency_conflict');
 assert.deepEqual(await q("select payload,event,topic,private from touch_live_test_broadcasts where payload->>'id'=$1 order by event",[id]),
  ['plushie_touch_live_batch','plushie_touch_live_started'].map(event=>({payload:{id},event,topic:`burrow:${B}`,private:true})));
 assert.deepEqual((await rpc('touch_live_read_v6',[B,pv,id,1,false])).beats,more);
 assert.equal((await rpc('touch_live_read_v6',[B,pv,id,4,false])).readAt,null);
 assert.ok((await rpc('touch_live_read_v6',[B,pv,id,999,true])).readAt);
 assert.equal((await q('select count(*)::int n from notification_outbox where event_key=$1',['plushie-touch:'+id]))[0].n,1);
 await q("update plushie_touch_messages set created_at=clock_timestamp()-interval '61 seconds' where id=$1",[id]);
 assert.equal((await rpc('touch_live_read_v6',[B,pv,id,0,false])).status,'settling');
 assert.equal((await rpc('touch_live_state_v6',[B,pv])).liveActive.id,id);
 await q("update plushie_touch_messages set created_at=clock_timestamp()-interval '69 seconds' where id=$1",[id]);
 const replay=await rpc('touch_live_read_v6',[B,pv,id,0,false]);assert.equal(replay.status,'complete');assert.deepEqual(replay.beats,[...first,...more]);
 assert.deepEqual((await rpc('touch_live_state_v6',[B,pv])).items[0].flavor_points,[220,2,0,1]);
 assert.equal((await rpc('touch_live_append_v6',[A,pv,id,4,[[800,2,0,0]]])).error,'touch_period_expired');
 const hidden=await q("select has_table_privilege('authenticated','plushie_touch_live_batches','select') allowed");
 assert.equal(hidden[0].allowed,false);
});
test('331 quota uses the economic week and keeps previous clients on the original sender',async()=>{
 await live331Fixture();
 await rpc('touch_live_state_v6',[A,pv]);await rpc('touch_live_state_v6',[B,pv]);
 const now=await rpc('economic_date_at_v2',[A]);
 const old=await rpc('send_plushie_touch_v1',await args(A,{clip:{version:5,durationMs:30000,touches:1,events:[[0,4,0,0,0]]}}));
 assert.equal(old.success,true);
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,0);
 await q("update plushie_touch_sends set local_date=date_trunc('week',$2::date::timestamp)::date-1 where user_id=$1",[A,now]);
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,1);
 assert.equal((await rpc('plushie_touch_state_v5',[B,pv])).items[0].id,old.messageId);
 const id=randomUUID();
 assert.equal((await rpc('touch_live_start_v6',[A,pv,id,toy,photoA,[[0,2,0,0]]])).id,id);
 assert.equal((await rpc('touch_live_read_v6',[B,pv,id,0,false])).readAt,null);
 await plus();
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,0);
 await q('update plushie_touch_sends set local_date=$2::date-1 where user_id=$1',[A,now]);
 await q("update plushie_touch_messages set created_at=clock_timestamp()-interval '69 seconds' where id=$1",[id]);
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,1);
 const next=randomUUID();
 assert.equal((await rpc('touch_live_start_v6',[A,pv,next,toy,photoA,[[0,3,0,0]]])).id,next);
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,0);
});

async function live333Fixture() {
 await live331Fixture();
 await db.exec(src('20261115000333_live_touch_archive').replace(/^begin;$/m,'').replace(/^commit;$/m,''));
 await rpc('touch_live_state_v6',[A,pv]);await rpc('touch_live_state_v6',[B,pv]);
}

test('333 keeps the v5 send and historical replay contract',async()=>{
 await live333Fixture();
 const clipV5={version:5,durationMs:30000,touches:1,events:[[0,4,0,0,0]]};
 const input=await args(A,{clip:clipV5}),sent=await rpc('send_plushie_touch_v1',input);
 assert.equal(sent.success,true);
 assert.deepEqual(await rpc('send_plushie_touch_v1',input),sent);
 const replay=await rpc('read_plushie_touch_v5',[B,pv,sent.messageId,false]);
 assert.deepEqual(replay.message.clip,clipV5);
 assert.equal(replay.message.read_at,null);
 assert.ok((await rpc('read_plushie_touch_v5',[B,pv,sent.messageId,true])).message.read_at);
});

test('333 a late tail stays available after the receiver leaves, including on a fresh history read',async()=>{
 await live333Fixture();
 const id=randomUUID(),first=[[0,0,0,0]],tail=[[59870,3,0,0]];
 const start=[A,pv,id,toy,photoA,first],receipt=await rpc('touch_live_start_sealing_v6',start);
 assert.equal(receipt.sealsArchive,true);
 assert.deepEqual(await rpc('touch_live_start_sealing_v6',start),receipt);
 assert.deepEqual(await rpc('touch_live_receipt_v6',[A,pv,id]),receipt);
 assert.deepEqual((await rpc('touch_live_read_v6',[B,pv,id,0,true])).beats,first);
 assert.equal((await rpc('touch_live_append_v6',[A,pv,id,1,tail])).error,'touch_batch_early');
 await q("update plushie_touch_messages set created_at=clock_timestamp()-interval '61 seconds' where id=$1",[id]);
 assert.equal((await rpc('touch_live_read_v6',[B,pv,id,1,false])).status,'settling');
 assert.equal((await rpc('touch_live_seal_v6',[A,pv,id,2])).error,'touch_sequence_changed');
 assert.deepEqual(await rpc('touch_live_append_v6',[A,pv,id,1,tail]),{next:2});
 assert.deepEqual(await rpc('touch_live_seal_v6',[A,pv,id,2]),{total:2});
 assert.equal((await rpc('touch_live_seal_v6',[A,pv,id,1])).error,'idempotency_conflict');
 assert.equal((await rpc('touch_live_append_v6',[A,pv,id,2,[[59999,2,0,0]]])).error,'touch_period_expired');
 assert.deepEqual(await rpc('touch_live_append_v6',[A,pv,id,1,tail]),{next:2});
 const resumed=await rpc('touch_live_read_v6',[B,pv,id,1,false]);
 assert.equal(resumed.archive,'sealed');assert.equal(resumed.status,'complete');assert.equal(resumed.total,2);
 assert.deepEqual(resumed.beats,tail);assert.equal(resumed.next,2);
 await q("update plushie_touch_messages set created_at=clock_timestamp()-interval '69 seconds' where id=$1",[id]);
 assert.equal((await rpc('touch_live_state_v6',[B,pv])).items[0].id,id);
 const replay=await rpc('touch_live_read_v6',[B,pv,id,0,false]);
 assert.deepEqual(replay.beats,[...first,...tail]);assert.equal(replay.total,2);assert.ok(replay.readAt);
 assert.deepEqual(await rpc('touch_live_seal_v6',[A,pv,id,2]),{total:2});
 assert.equal((await rpc('touch_live_seal_v6',[B,pv,id,2])).error,'not_found');
 assert.equal((await rpc('touch_live_read_v6',[B,'wrong',id,0,false])).error,'pair_changed');
 assert.equal((await q('select count(*)::int n from plushie_touch_sends where command_key=$1',[id]))[0].n,1);
 assert.equal((await q('select count(*)::int n from notification_outbox where event_key=$1',['plushie-touch:'+id]))[0].n,1);
});

test('333 expired unsealed notes are explicit partials and original v6 writers still work',async()=>{
 await live333Fixture();
 const first=[[0,2,0,0]];
 for(const [sender,recipient,photo,method,archive] of [
  [A,B,photoA,'touch_live_start_sealing_v6','partial'],[B,A,photoB,'touch_live_start_v6','legacy'],
 ]){
  const id=randomUUID(),receipt=await rpc(method,[sender,pv,id,toy,photo,first]);
  assert.equal(receipt.sealsArchive,archive==='partial'?true:undefined);
  await q("update plushie_touch_messages set created_at=clock_timestamp()-interval '69 seconds' where id=$1",[id]);
  const replay=await rpc('touch_live_read_v6',[recipient,pv,id,0,false]);
  assert.equal(replay.archive,archive);assert.equal(replay.status,'complete');assert.deepEqual(replay.beats,first);assert.equal(replay.total,undefined);
  assert.equal((await rpc('touch_live_seal_v6',[sender,pv,id,1])).error,archive==='partial'?'touch_period_expired':'not_found');
 }
 for(const fn of ['touch_live_start_sealing_v6(uuid,text,uuid,text,uuid,jsonb)','touch_live_seal_v6(uuid,text,uuid,integer)']){
  for(const role of ['anon','authenticated','service_role'])assert.equal((await q("select has_function_privilege($1,$2,'execute') allowed",[role,fn]))[0].allowed,role==='service_role');
 }
});

test('QA overlay supports repeated live and fallback sends without dropping receipts or production-style guards',async()=>{
 await live333Fixture();
 await db.exec('create table if not exists public.app_config(key text primary key,value text not null)');
 const overlay=fs.readFileSync('supabase/qa/touch-note-unlimited.sql','utf8')
  .replace(/^begin;$/m,'').replace(/^commit;$/m,'');
 await db.exec('savepoint quota_overlay_guard');
 await assert.rejects(db.exec(overlay),/database-level burrow.environment=qa/);
 await db.exec('rollback to quota_overlay_guard');
 await db.exec("alter database "+(await q('select quote_ident(current_database()) as name'))[0].name+" set burrow.environment = 'qa'");
 await db.exec(overlay);
 await db.exec(overlay);

 const first=[[0,0,0,0]],start=id=>[A,pv,id,toy,photoA,first];
 const id=randomUUID();
 const receipt=await rpc('touch_live_start_sealing_v6',start(id));
 assert.equal(receipt.id,id);
 assert.equal(receipt.sealsArchive,true);
 assert.deepEqual(await rpc('touch_live_start_sealing_v6',start(id)),receipt);
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,1);
 assert.equal((await rpc('touch_live_start_v6',start(randomUUID()))).error,'touch_pending');
 assert.equal((await rpc('touch_live_start_v6',[A,'wrong',randomUUID(),toy,photoA,first])).error,'pair_changed');

 await db.exec("update plushie_touch_messages set created_at=clock_timestamp()-interval '69 seconds' where clip->>'version'='6'");
 const next=randomUUID();
 assert.equal((await rpc('touch_live_start_sealing_v6',start(next))).id,next);
 assert.equal((await rpc('touch_live_start_sealing_v6',[B,pv,randomUUID(),toy,photoB,first])).recipientId,A);
 for(const version of [1,2,3,4,5]) assert.equal((await rpc('plushie_touch_state_v'+version,[B,pv])).remaining,1);
 const clipV5={version:5,durationMs:30000,touches:1,events:[[0,4,0,0,0]]};
 const legacy=()=>args(B,{clip:clipV5,key:randomUUID()});
 const input=await legacy(), sent=await rpc('send_plushie_touch_v1',input);
 assert.equal(sent.success,true);
 assert.deepEqual(await rpc('send_plushie_touch_v1',input),sent);
 assert.equal((await rpc('send_plushie_touch_v1',await legacy())).success,true);

 await db.exec("update app_config set value='false' where key='qa_touch_note_unlimited'");
 assert.equal((await rpc('touch_live_state_v6',[A,pv])).liveRemaining,0);
 assert.equal((await rpc('touch_live_start_v6',start(randomUUID()))).error,'touch_quota_used');
 assert.equal((await rpc('plushie_touch_state_v5',[B,pv])).remaining,0);
 assert.equal((await rpc('send_plushie_touch_v1',await legacy())).error,'touch_quota_used');
});
