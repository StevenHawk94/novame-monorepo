import {gunzipSync} from 'node:zlib';
// Disposable PostgreSQL/WASM only. Reviewed schema functions, no live users.
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {before,after,beforeEach,afterEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {securityTestDb} from './security-test-db.mjs';
import {calendar291Transaction,calendar291Consumers} from './release-device-calendar291.mjs';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const src=n=>fs.readFileSync('supabase/migrations/'+n+'.sql','utf8');
function definition(sql,name){const start=new RegExp('create(?: or replace)? function public\\.'+name+'\\s*\\(','i').exec(sql);
 const tail=sql.slice(start.index),d=/\bas\s+(\$[\w]*\$)/i.exec(tail),end=tail.indexOf(d[1],d.index+d[0].length);return tail.slice(0,end+d[1].length)+';';}
let h,db,q,rpc,beforeRows,beforeFunctions,beforeACL,protectedTables;
const at='2026-10-29T16:01:00Z';
const state=(user=A,time=at)=>rpc('economic_calendar_state_v2',[user,time]);
const day=async(time,user=A)=>new Date(await rpc('economic_date_at_v2',[user,time])).toISOString().slice(0,10);
const sync=(zone,user=A)=>rpc('sync_device_economic_calendar_v2',[user,zone]);
const verifiedPlus=()=>rpc('reconcile_store_subscription_v3',[A,{store:'apple',environment:'production',credential:randomUUID(),transactionId:randomUUID(),
 productId:'novame.plus.monthly',state:'active',periodEnd:new Date(Date.now()+86400000).toISOString(),observedAt:new Date().toISOString(),eventAt:new Date().toISOString()}]);
// Move only the TEST database's server clock; runtime SQL has no p_now sync API.
async function clock(time){await q("select set_config('burrow.test_at',$1,true)",[time]);}
const testClock=sql=>sql.replace(/\b(?:now|statement_timestamp|clock_timestamp)\(\)/g,'public.calendar_test_now()');
const protectedRows=()=>q(protectedTables.map(name=>`select '${name}' t,to_jsonb(x) v from "${name}" x`).join(' union all ')+' order by t,v');
async function prepareLoveLimit(){await db.exec(`do $$begin if not exists(select 1 from pg_trigger where tgfoid='enforce_love_note_send_limits_v1()'::regprocedure) then
 create trigger calendar291_love_limit before insert on memory_room_entries for each row execute function enforce_love_note_send_limits_v1();end if;end $$;
 alter table memory_room_entries alter column created_at set default public.calendar_test_now();`);}
before(async()=>{
 const release=JSON.parse(gunzipSync(fs.readFileSync('tools/fixtures/shop-20261030-release.json.gz')));
 h=await securityTestDb({release});({db,query:q,rpc}=h);
 await db.exec(`create table friendships(id uuid primary key default gen_random_uuid(),user_a uuid,user_b uuid,status text,requested_by uuid,relationship text,relationship_since date,accepted_at timestamptz,created_at timestamptz default now(),unique(user_a,user_b));
 alter table pairings add column relationship text;alter table pairings add column relationship_since date;
 create function public.calendar_test_now() returns timestamptz language sql stable as $$select coalesce(nullif(current_setting('burrow.test_at',true),'' )::timestamptz,pg_catalog.now())$$;`);
 await db.exec(src('20260920000098_instant_pairing_and_onboarding_profiles'));
 await db.exec(definition(src('20260724000028_pairing_relationship_insights'),'set_pairing'));
 await db.exec(definition(src('20261020000254_system_notification_policy'),'system_notification_context_v1'));
 // Install schema dependencies of the reviewed current consumers (not a fake
 // replacement for their date/quota/wallet implementations).
 await db.exec(src('20261021000257_adventure_production_duration'));
 await db.exec(src('20261025000273_bunny_identity'));
 await db.exec('create table device_push_tokens(id uuid,user_id uuid);alter table notification_outbox add column expires_at timestamptz;');
 await db.exec(src('20261025000274_cooperative_adventure'));
 await db.exec(src('20261028000284_independent_room_care'));
 const touch=src('20261026000277_touch_note_v2');
 await db.exec(src('20261025000276_plushie_touch'));
 await db.exec(touch);
 const exception=src('20261027000280_touch_note_test_pair');
 await db.exec(exception.slice(exception.indexOf('create table'),exception.indexOf('-- Freeze this relationship')));
 await db.exec(definition(exception,'plushie_touch_test_pair_allowed_v1'));
 const temporary=src('20261028000285_temporary_paired_testing');
 await db.exec(temporary.slice(temporary.indexOf('create table'),temporary.indexOf('insert into public.burrow_temporary_test_pair')));
 for(const name of ['burrow_test_pair_allowed_v1','burrow_pair_economy_allowed_v1'])await db.exec(definition(temporary,name));
 const reviewed=JSON.parse(fs.readFileSync('tools/fixtures/economic-calendar291-reviewed-functions.json')).rows;
 for(const row of reviewed)await db.exec(row.definition);
 await db.exec('alter table affection_events alter column completed_at set default public.calendar_test_now();');
 await q('insert into auth.users(id) values($1),($2)',[A,B]);
 await q("insert into profiles(id,timezone_name) values($1,'UTC'),($2,'UTC')",[A,B]);
 await q('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[A,B]);
 await q('insert into wallets(user_id,carrot_balance) values($1,123),($2,456) on conflict(user_id) do update set carrot_balance=excluded.carrot_balance',[A,B]);
 await q("insert into account_economic_calendars(user_id,timezone_name) values($1,'UTC'),($2,'UTC') on conflict do nothing",[A,B]);
 protectedTables=(await q("select tablename from pg_tables where schemaname='public' order by tablename")).map(r=>r.tablename);
 beforeRows=await protectedRows();
 beforeACL=await q("select oid::text,proacl::text acl from pg_proc where pronamespace='public'::regnamespace order by oid");
 const allowed=[...reviewed.map(r=>r.signature.split('(')[0]),'economic_calendar_v1','room_care_state_v2'];
 beforeFunctions=await q("select oid::text,pg_get_functiondef(oid) body,proacl::text acl from pg_proc where pronamespace='public'::regnamespace and prokind='f' and not(proname=any($1)) order by oid",[allowed]);
 const original=(await q("select pg_get_functiondef('daily_plus_bonus_state_v1(uuid)'::regprocedure) body"))[0].body;
 await db.exec(original.replace('(now() at time zone zone)::date','current_date'));
 await assert.rejects(db.exec(src('20261029000291_device_economic_calendar')),/Unexpected calendar consumer/);
 await db.exec('rollback');
 assert.equal((await q("select to_regclass('account_economic_calendar_changes') name"))[0].name,null,'failed migration is fully atomic');
 assert.deepEqual(await protectedRows(),beforeRows);await db.exec(original);
 await db.exec("create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations(version) values('20261029000290');");
 const expected=await q("select oid::regprocedure::text signature,md5(pg_get_functiondef(oid)) digest from pg_proc where pronamespace='public'::regnamespace and proname=any($1)",[calendar291Consumers]);
 await assert.rejects(db.exec(calendar291Transaction(expected.map((f,i)=>i?f:{...f,digest:'00000000000000000000000000000000'}))),/Reviewed calendar consumer changed/);await db.exec('rollback');
 const applied=await db.exec(calendar291Transaction(expected));assert.ok(applied.some(r=>r.rows.some(row=>row.verified?.protectedDataUnchanged)));
 await assert.rejects(db.exec(calendar291Transaction(expected)),/Unexpected calendar migration baseline/);await db.exec('rollback');
 const calendar404=fs.readFileSync(new URL('../supabase/migrations/20261218000404_home_calendar_fast_path.sql',import.meta.url),'utf8');
 const originalCalendar=await q("select oid::text,proacl::text acl from pg_proc where oid='sync_device_economic_calendar_v2(uuid,text)'::regprocedure");
 await db.exec(calendar404);
 assert.deepEqual(await q("select oid::text,proacl::text acl from pg_proc where oid='sync_device_economic_calendar_v2(uuid,text)'::regprocedure"),originalCalendar);
 const clocks=await q("select pg_get_functiondef(oid) body from pg_proc where pronamespace='public'::regnamespace and prokind='f' and proname=any($1)",[[...allowed,'economic_date_at_v2','economic_calendar_state_v2','sync_device_economic_calendar_v2']]);
 for(const f of clocks)await db.exec(testClock(f.body));
});
beforeEach(async()=>{await db.exec('begin');await clock(at);});afterEach(()=>db.exec('rollback'));after(()=>db?.close());
test('migration changes no existing rows/ACLs or unrelated function definitions; new helpers are private',async()=>{
 assert.deepEqual(await protectedRows(),beforeRows);
 assert.deepEqual(await q('select oid::text,proacl::text acl from pg_proc where oid::text=any($1) order by oid',[beforeACL.map(r=>r.oid)]),beforeACL);
 assert.deepEqual(await q('select oid::text,pg_get_functiondef(oid) body,proacl::text acl from pg_proc where oid::text=any($1) order by oid',[beforeFunctions.map(r=>r.oid)]),beforeFunctions);
 for(const role of ['anon','authenticated'])for(const fn of ['economic_date_at_v2(uuid,timestamptz)','economic_calendar_state_v2(uuid,timestamptz)','economic_day_floor_v2(uuid,date)','sync_device_economic_calendar_v2(uuid,text)'])
  assert.equal((await q("select has_function_privilege($1,$2,'execute') ok",[role,fn]))[0].ok,false);
 for(const table of ['account_economic_calendar_changes','love_note_economic_usage']){
  for(const role of ['anon','authenticated','service_role'])assert.equal((await q("select has_table_privilege($1,$2,'insert,update,delete') ok",[role,table]))[0].ok,false);
  for(const role of ['anon','authenticated'])assert.equal((await q("select has_table_privilege($1,$2,'select') ok",[role,table]))[0].ok,false);
 }
});
test('UTC -> Beijing holds the existing date through old midnight; next local midnight opens the new day',async()=>{
 const s=await sync('Asia/Shanghai');assert.equal(s.localDate,'2026-10-29');assert.equal(s.timezone,'Asia/Shanghai');
 assert.equal(new Date(s.holdUntil).toISOString(),'2026-10-30T16:00:00.000Z');
 assert.equal(await day('2026-10-30T00:01:00Z'),'2026-10-29');
 assert.equal(await day('2026-10-30T15:59:59.999Z'),'2026-10-29');
 assert.equal(await day('2026-10-30T16:00:00Z'),'2026-10-31');
 assert.equal(await day('2026-10-29T15:59:59Z'),'2026-10-29','historical dates are not rewritten');
 assert.equal((await state(B)).timezone,'UTC');
});
test('same-zone retries keep the original boundary, no phantom refill or sliding delay',async()=>{
 const a=await sync('Asia/Shanghai');await clock('2026-10-30T01:00:00Z');
 assert.deepEqual(await sync('Asia/Shanghai'),a);
 assert.equal((await q('select count(*)::int n from account_economic_calendar_changes where user_id=$1',[A]))[0].n,2);
});
test('switching repeatedly freezes the already-held date and timestamps retain their original attribution',async()=>{
 await sync('Asia/Shanghai');await clock('2026-10-30T00:30:00Z');await sync('America/Los_Angeles');
 assert.equal(await day('2026-10-30T00:30:01Z'),'2026-10-29');
 assert.equal(await day('2026-10-30T07:00:00Z'),'2026-10-30');
 assert.equal(await day('2026-10-30T00:01:00Z'),'2026-10-29');
 assert.equal((await state(A,'2026-10-30T07:00:00Z')).localDate,'2026-10-30');
});
test('first ever calendar can adopt phone zone immediately, invalid values never fall back to a free reset',async()=>{
 await q('delete from account_economic_calendar_changes where user_id=$1',[B]);await q('delete from account_economic_calendars where user_id=$1',[B]);
 const first=await sync('Asia/Shanghai',B);assert.equal(first.localDate,'2026-10-30');assert.equal(first.holdUntil,null);
 await assert.rejects(sync('not/a-zone'),/invalid_timezone/);
});
test('DST uses 23/25-hour natural days, not a 24-hour duration; next boundary is server-derived',async()=>{
 await clock('2026-03-07T23:00:00Z');await sync('America/Los_Angeles');
 const spring=await state(A,'2026-03-08T08:00:00Z');
 assert.equal(new Date(spring.nextResetAt).toISOString(),'2026-03-09T07:00:00.000Z');
 assert.equal((Date.parse(spring.nextResetAt)-Date.parse('2026-03-08T08:00:00Z'))/3600000,23);
 const fall=await state(A,'2026-11-01T07:00:00Z');assert.equal(new Date(fall.nextResetAt).toISOString(),'2026-11-02T08:00:00.000Z');
});
test('real Affection writer retains Free daily slot and reward throughout the hold, then opens at new midnight',async()=>{
 const first=await rpc('complete_affection_v1',[A,'hug',{durationMs:3000},'before-zone']);assert.equal(first.error,null);assert.equal(first.reward,10);
 await sync('Asia/Shanghai');await clock('2026-10-30T01:00:00Z');
 assert.equal((await rpc('burrow_affection_state_v1',[A,B])).affectionUsage.used,1);
 assert.equal((await rpc('complete_affection_v1',[A,'hug',{durationMs:3000},'during-hold'])).error,'daily_limit_reached');
 await clock('2026-10-30T16:00:00Z');
 const next=await rpc('complete_affection_v1',[A,'hug',{durationMs:3000},'after-hold']);assert.equal(next.error,null);assert.equal(next.reward,10);
});
test('real Plus bonus cannot be claimed twice by changing zones; old date/key replay remains inert',async()=>{
 assert.equal((await verifiedPlus()).success,true);
 assert.equal((await rpc('claim_daily_plus_bonus_v1',[A,'2026-10-29'])).reward,50);
 await sync('Asia/Shanghai');await clock('2026-10-30T01:00:00Z');
 assert.equal((await rpc('claim_daily_plus_bonus_v1',[A,'2026-10-29'])).reward,0);
 assert.equal((await rpc('claim_daily_plus_bonus_v1',[A,'2026-10-30'])).error,'day_changed');
 await clock('2026-10-30T16:00:00Z');assert.equal((await rpc('claim_daily_plus_bonus_v1',[A,'2026-10-31'])).reward,50);
});
test('Touch Note keeps its Plus daily allowance during handoff, Free monthly allowance and transport permissions are unchanged',async()=>{
 const pair=await rpc('burrow_pair_version_v1',[A,B]);
 await q("insert into plushie_touch_sends(user_id,command_key,local_date,request_hash,receipt) values($1,$2,'2026-10-29','test','{}')",[A,randomUUID()]);
 await sync('Asia/Shanghai');await clock('2026-10-30T01:00:00Z');
 let s=await rpc('plushie_touch_state_v2',[A,pair]);assert.equal(s.localDate,'2026-10-29');assert.equal(s.remaining,0);assert.equal(s.sameDomain,true);
 assert.equal((await verifiedPlus()).success,true);s=await rpc('plushie_touch_state_v2',[A,pair]);assert.equal(s.sendHasPlus,true);assert.equal(s.remaining,0);
 await clock('2026-10-30T16:00:00Z');s=await rpc('plushie_touch_state_v2',[A,pair]);assert.equal(s.localDate,'2026-10-31');assert.equal(s.remaining,1);
});
test('real Adventure writer never reopens during handoff; after midnight it still requires old settlement completion',async()=>{
 const record=async date=>{const id=randomUUID();await q("insert into reflects(id,user_id,local_date,journal_kind) values($1,$2,$3,'write_freely')",[id,A,date]);
  await q('delete from reflect_drafts where user_id=$1',[A]);await q('insert into reflect_drafts(user_id,finalized_reflect_id) values($1,$2)',[A,id]);return id;};
 const firstRecord=await record('2026-10-29'),first=await rpc('start_adventure_v1',[A,firstRecord,'journey-1']);assert.equal(first.error,null);assert.equal(first.durationSeconds,21600);
 const before=(await q('select * from adventures where id=$1',[first.adventureId]))[0];await sync('Asia/Shanghai');await clock('2026-10-30T01:00:00Z');
 assert.equal((await rpc('start_adventure_v1',[A,firstRecord,'during-hold'])).error,'daily_adventure_used');
 assert.deepEqual((await q('select * from adventures where id=$1',[first.adventureId]))[0],before);
 await clock('2026-10-30T16:00:00Z');const nextRecord=await record('2026-10-31');
 assert.equal((await rpc('start_adventure_v1',[A,nextRecord,'next-journey'])).error,'adventure_pending');
 // Model the existing final claim committing; this test never bypasses that
 // check in a runtime writer or changes how real rewards are settled.
 await q("update adventures set status='completed' where id=$1",[first.adventureId]);
 const next=await rpc('start_adventure_v1',[A,nextRecord,'next-journey']);assert.equal(next.error,null);
 assert.notEqual(next.adventureId,first.adventureId);assert.equal(next.durationSeconds,21600);
});
test('all four care rewards remain 5 coins and the 12-hour cooldown survives local midnight',async()=>{
 const pair=await rpc('burrow_pair_version_v1',[A,B]);
 const care=(action,owner=A,date='2026-10-29',key=randomUUID())=>rpc('complete_room_care_v2',[A,owner,action,B,pair,date,key]);
 for(const [action,owner]of [['carrot',A],['water',A],['leaf',B],['fertilizer',B]])assert.equal((await care(action,owner)).reward,5);
 await sync('Asia/Shanghai');await clock('2026-10-30T05:00:00Z');
 assert.equal((await care('water')).reward,0,'same held day, cooldown over but no second reward');
 await clock('2026-10-30T16:00:00Z');assert.equal((await care('water',A,'2026-10-31')).error,'care_cooldown');
 await clock('2026-10-30T17:00:01Z');assert.equal((await care('water',A,'2026-10-31')).reward,5);
 const proof=(await rpc('room_care_state_v2',[A])).own.water;assert.equal(proof.lastEconomicDate,'2026-10-31');
});
test('frame, Release Room and record readers agree on the held date, not the phone display day',async()=>{
 await sync('Asia/Shanghai');await clock('2026-10-30T01:00:00Z');
 assert.equal((await rpc('burrow_photo_quota_v1',[A,A,'frame'])).localDate,'2026-10-29');
 assert.equal((await rpc('burrow_photo_quota_v1',[A,A,'doll'])).unlimited,true);
 assert.equal((await rpc('release_room_status_v1',[A])).localDate,'2026-10-29');
 assert.equal(new Date(await rpc('burrow_record_date_v1',[A])).toISOString().slice(0,10),'2026-10-29');
});
test('Love Note technical limit cannot refill at old midnight or by deleting letters; new local day opens normally',async()=>{
 await prepareLoveLimit();
 await q("insert into love_note_send_limits(user_id,day_start,day_end,daily_count,minute_sends) values($1,'2026-10-29','2026-10-30',99,'{}')",[A]);
 await q("insert into love_note_economic_usage values($1,'2026-10-29',99)",[A]);
 const send=()=>q("insert into memory_room_entries(pair_low,pair_high,author_id,body,local_date) values($1,$2,$1,'💌 testing',public.economic_date_at_v2($1))",[A,B]);
 await sync('Asia/Shanghai');await send();await q('delete from memory_room_entries where author_id=$1',[A]);
 await clock('2026-10-30T01:00:00Z');await db.exec('savepoint expected_limit');await assert.rejects(send(),/love_note_daily_limit/);await db.exec('rollback to savepoint expected_limit');
 await clock('2026-10-30T16:00:00Z');await send();
 assert.equal((await q("select sent_count from love_note_economic_usage where user_id=$1 and local_date='2026-10-31'",[A]))[0].sent_count,1);
});
test('a new-zone midnight earlier than the old window still opens Love Note at the correct instant, not an hour later',async()=>{
 await prepareLoveLimit();await clock('2026-10-29T18:00:00Z');
 await q("update account_economic_calendars set timezone_name='Pacific/Pago_Pago' where user_id=$1",[A]);
 await q("update account_economic_calendar_changes set timezone_name='Pacific/Pago_Pago' where user_id=$1",[A]);
 await q("insert into love_note_send_limits(user_id,day_start,day_end,daily_count,minute_sends) values($1,'2026-10-29T11:00:00Z','2026-10-30T11:00:00Z',100,'{}')",[A]);
 await q("insert into love_note_economic_usage values($1,'2026-10-29',100)",[A]);
 const s=await sync('Pacific/Kiritimati');assert.equal(new Date(s.holdUntil).toISOString(),'2026-10-30T10:00:00.000Z');
 await clock('2026-10-30T10:00:00Z');await q("insert into memory_room_entries(pair_low,pair_high,author_id,body,local_date) values($1,$2,$1,'💌 testing',public.economic_date_at_v2($1))",[A,B]);
 assert.equal((await q("select sent_count from love_note_economic_usage where user_id=$1 and local_date='2026-10-31'",[A]))[0].sent_count,1);
});
