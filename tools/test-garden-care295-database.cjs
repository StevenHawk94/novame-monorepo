// Disposable real PostgreSQL/WASM: no credentials, production reads or writes.
const{test,before,after,beforeEach,afterEach}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const{PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
const sql=n=>fs.readFileSync('supabase/migrations/'+n+'.sql','utf8');let db,n=0,protectedBefore,protectedAfter;
const q=async(s,p=[])=>(await db.query(s,p)).rows;
const rpc=async(name,p=[])=>(await q(`select ${name}(${p.map((_,i)=>'$'+(i+1)).join(',')}) result`,p))[0].result;
const clock=stamp=>q("select set_config('burrow.test_at',$1,true)",[stamp]);
const pair=(a=A,b=B)=>rpc('burrow_pair_version_v1',[a,b]);
const day=async actor=>(await q('select economic_date_at_v2($1)::text as local_day',[actor]))[0].local_day;
async function care(actor,owner,action,key='care-'+(++n),options={}){
 const partner=actor===A?B:actor===B?A:null;
 return rpc('complete_room_care_v2',[actor,owner,action,partner,partner?await pair():null,await day(actor),key].map((v,i)=>Object.hasOwn(options,i)?options[i]:v));
}
async function protect(){const tables=await q("select tablename,rowsecurity from pg_tables where schemaname='public' order by tablename"),rows={};
 for(const{tablename}of tables)rows[tablename]=await q(`select to_jsonb(t)::text as value from "${tablename}" t order by value`);
 const functions=await q("select oid::regprocedure::text signature,pg_get_functiondef(oid) body,proacl::text acl from pg_proc where pronamespace='public'::regnamespace and prokind='f' and proname not in('room_care_state_v2','complete_room_care_v2','room_care_used_daily_v3') order by signature");
 const careACL=await q("select oid::regprocedure::text signature,proacl::text acl from pg_proc where pronamespace='public'::regnamespace and proname in('room_care_state_v2','complete_room_care_v2') order by signature");return{tables,rows,functions,careACL};}
before(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,timezone_name text default 'Asia/Shanghai');
 create table pairings(user_id uuid primary key,partner_user_id uuid);
 create table room_needs(owner_id uuid primary key,food_value smallint default 0,water_value smallint default 0,food_updated_at timestamptz default now(),water_updated_at timestamptz default now());
 create table moment_events(id uuid primary key default gen_random_uuid(),pair_low uuid,pair_high uuid,actor_id uuid,target_id uuid,event_type text,reference_type text,reference_id text,payload jsonb,created_at timestamptz default now(),idempotency_key text,unique(actor_id,idempotency_key));`);
 const foundation=sql('20260920000116_app_major_update_foundation'),commands=sql('20260920000119_app_major_update_commands');
 await db.exec(foundation.slice(foundation.indexOf('create or replace function public.lock_burrow_pair'),foundation.indexOf('-- ---- Versioned')));
 await db.exec(foundation.slice(foundation.indexOf('create table if not exists public.wallets'),foundation.indexOf('create table if not exists public.user_inventory')));
 await db.exec(commands.slice(commands.indexOf('create or replace function public.change_carrot_balance_v1'),commands.indexOf('create or replace function public.complete_affection_v1')));
 const interactions=sql('20260920000117_app_major_update_interactions');
 await db.exec(interactions.slice(interactions.indexOf('create table if not exists public.daily_quest_assignments'),interactions.indexOf('alter table public.daily_quest_assignments')));
 await db.exec(commands.slice(commands.indexOf('create or replace function public.assign_daily_quests_v1'),commands.indexOf('create or replace function public.claim_special_quest_v1')));
 const release=sql('20260920000144_burrow_release_quests');await db.exec(release.slice(release.indexOf('create or replace function public.assign_daily_quests_v1'),release.indexOf('create or replace function public.burrow_moment_quest_progress')));
 const trigger=sql('20261013000229_burrow_partner_care_quests');await db.exec(trigger.slice(trigger.indexOf('create or replace function public.burrow_moment_quest_progress'),trigger.indexOf('-- The underlying')));
 const toy=sql('20261022000258_plushie_moment_windows');await db.exec(toy.slice(toy.indexOf('do $$'),toy.indexOf('create function public.record_burrow_toy_window_v1')));
 await db.exec('create trigger care_quests after insert on moment_events for each row execute function burrow_moment_quest_progress()');
 await q('insert into profiles(id) values($1),($2),($3)',[A,B,C]);await db.exec(sql('20260920000137_burrow_pair_generation').split('alter function public.burrow_bootstrap_v1')[0]);
 await q('insert into pairings values($1,$2),($2,$1)',[A,B]);
 await db.exec(sql('20261024000272_fixed_economic_calendar').split('-- Replace only audited')[0]+'commit;');
 await db.exec(sql('20261028000284_independent_room_care'));
 // Install the real 291 calendar helpers and its exact scoped care date
 // substitution, without installing unrelated payment/photo/notification DTOs.
 await db.exec(sql('20261029000291_device_economic_calendar').split('-- Love Note\'s existing')[0]+'commit;');
 let body=(await q("select pg_get_functiondef('complete_room_care_v2(uuid,uuid,text,uuid,text,date,text)'::regprocedure) body"))[0].body;
 body=body.replace('(now() at time zone economic_timezone_v1(p_user_id))::date','(case when public.economic_timezone_v1(p_user_id) is not null then public.economic_date_at_v2(p_user_id) end)');await db.exec(body);
 protectedBefore=await protect();
 const bad=body.replace("interval '12 hours'","interval '13 hours'");await db.exec(bad);
 await assert.rejects(db.exec(sql('20261030000295_daily_room_care')),/Unexpected daily care migration baseline/);await db.exec('rollback');
 assert.equal((await q("select to_regprocedure('room_care_used_daily_v3(uuid,uuid,text,date)') name"))[0].name,null);
 await db.exec(body);
 // Rehearse the exact production wrapper, including baseline and function CAS.
 await db.exec("create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations values('20261030000294','fixture',array[]::text[]);");
 const {care295Transaction}=await import('./release-daily-care295.mjs');
 const expected=await q("select oid::regprocedure::text signature,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and proname in('room_care_state_v2','complete_room_care_v2')");
 await assert.rejects(db.exec(care295Transaction(expected.map(f=>({...f,body:'not-the-reviewed-hash'})))),/Reviewed function changed/);await db.exec('rollback');
 await db.exec(care295Transaction(expected));protectedAfter=await protect();
 assert.equal((await q("select count(*)::int n from supabase_migrations.schema_migrations where version='20261030000295'"))[0].n,1);
 // Test-only server clock; runtime has no caller-controlled timestamp API.
 await db.exec("create function public.care_test_now() returns timestamptz language sql stable as $$select coalesce(nullif(current_setting('burrow.test_at',true),'')::timestamptz,pg_catalog.now())$$;");
 const functions=await q("select pg_get_functiondef(oid) body from pg_proc where pronamespace='public'::regnamespace and prokind='f' and proname=any($1)",[[
  'economic_date_at_v2','economic_calendar_state_v2','sync_device_economic_calendar_v2','room_care_state_v2','complete_room_care_v2',
  'change_carrot_balance_v1','advance_daily_quest_v1','assign_daily_quests_v1','burrow_moment_quest_progress']]);
 for(const f of functions)await db.exec(f.body.replace(/\b(?:now|statement_timestamp|clock_timestamp)\(\)/g,'public.care_test_now()'));
 await db.exec('alter table moment_events alter column created_at set default care_test_now()');
});
beforeEach(async()=>{await db.exec('begin');await clock('2026-10-30T15:00:00Z');});afterEach(()=>db.exec('rollback'));after(()=>db?.close());
test('migration preserves every fixture row, existing ACL/RLS and unrelated function; new helper stays private',async()=>{
 assert.deepEqual(protectedAfter,protectedBefore);
 for(const role of ['anon','authenticated','service_role'])assert.equal((await q("select has_function_privilege($1,'room_care_used_daily_v3(uuid,uuid,text,date)','execute') ok",[role]))[0].ok,false);
 for(const role of ['anon','authenticated'])assert.equal((await q("select has_function_privilege($1,'complete_room_care_v2(uuid,uuid,text,uuid,text,date,text)','execute') ok",[role]))[0].ok,false);
});
test('all four actions grant five independently at 23:00, deny repeated same-day keys and reopen at exactly midnight',async()=>{
 for(const[action,owner]of[['carrot',A],['water',A],['leaf',B],['fertilizer',B]]){
  const first=await care(A,owner,action);assert.equal(first.reward,5);assert.equal(first.careCadence,'daily');assert.equal(first.localDate,'2026-10-30');
  assert.equal(new Date(first.nextAt).toISOString(),'2026-10-30T16:00:00.000Z');assert.equal((await care(A,owner,action)).error,'care_cooldown');
 }
 assert.equal((await q('select carrot_balance from wallets where user_id=$1',[A]))[0].carrot_balance,20);
 await clock('2026-10-30T15:59:59.999Z');assert.equal((await care(A,A,'carrot')).error,'care_cooldown');
 await clock('2026-10-30T16:00:00Z');for(const[action,owner]of[['carrot',A],['water',A],['leaf',B],['fertilizer',B]])assert.equal((await care(A,owner,action)).reward,5);
 assert.equal((await q('select carrot_balance from wallets where user_id=$1',[A]))[0].carrot_balance,40);
 assert.equal((await q('select * from currency_ledger')).length,8);
});
test('over twelve hours in the same local date never permits a second care',async()=>{
 await clock('2026-10-29T16:01:00Z');await care(A,A,'water');await clock('2026-10-30T15:00:00Z');
 assert.equal((await care(A,A,'water')).error,'care_cooldown');assert.equal((await q('select * from moment_events')).length,1);
});
test('helper midnight belongs to the actor phone, not partner timezone; state and command agree',async()=>{
 await clock('2026-10-29T15:00:00Z');await rpc('sync_device_economic_calendar_v2',[B,'America/Los_Angeles']);await clock('2026-10-30T15:00:00Z');
 const first=await care(A,B,'fertilizer');assert.equal(first.localDate,'2026-10-30');
 let s=await rpc('room_care_state_v2',[A]);assert.equal(s.cadence,'daily');assert.equal(s.partner.fertilizer.usedDate,'2026-10-30');
 await clock('2026-10-30T16:00:00Z');s=await rpc('room_care_state_v2',[A]);assert.equal(s.partner.fertilizer.usedDate,null);
 assert.equal((await care(A,B,'fertilizer')).reward,5);
});
test('wallet-cap zero credit still consumes the action; old helper ledger and own legacy care count today',async()=>{
 await rpc('change_carrot_balance_v1',[A,99999,'fixture','fixture',A,'fixture']);assert.equal((await care(A,A,'water')).reward,0);
 assert.equal((await care(A,A,'water')).error,'care_cooldown');
 await rpc('change_carrot_balance_v1',[A,5,'partner_feed','room_need',B,'room-need-reward:food:2026-10-30']);
 assert.equal((await care(A,B,'leaf')).error,'care_cooldown');
 await q("insert into moment_events(actor_id,target_id,event_type,payload,created_at,idempotency_key) values($1,$1,'room_need_refilled','{\"need\":\"food\"}',care_test_now(),'old-own')",[A]);
 assert.equal((await care(A,A,'carrot')).error,'care_cooldown');
 await clock('2026-10-30T16:00:00Z');assert.equal((await care(A,A,'carrot')).applied,true);
});
test('immutable same-key replay remains inert after midnight; changed day/action conflicts and no request can self-assign a date',async()=>{
 const version=await pair(),first=await care(A,A,'carrot','immutable');await clock('2026-10-30T16:00:00Z');
 const old=await rpc('complete_room_care_v2',[A,A,'carrot',B,version,'2026-10-30','immutable']);assert.equal(old.applied,false);assert.equal(old.reward,0);assert.equal(old.localDate,first.localDate);
 assert.equal((await care(A,A,'carrot','immutable')).error,'idempotency_conflict');assert.equal((await care(A,A,'water','fake-day',{5:'2050-01-01'})).error,'day_changed');
 assert.equal((await q('select * from currency_ledger')).length,1);
});
test('rematching never refreshes actor daily allowance; committed old receipt stays success without writing another room',async()=>{
 const version=await pair();await care(A,B,'leaf','old-pair');await db.exec('delete from pairings');await q('insert into pairings values($1,$2),($2,$1)',[A,C]);
 const nextVersion=await pair(A,C);assert.equal((await rpc('complete_room_care_v2',[A,C,'leaf',C,nextVersion,'2026-10-30','new-pair'])).error,'care_cooldown');
 const replay=await rpc('complete_room_care_v2',[A,B,'leaf',B,version,'2026-10-30','old-pair']);assert.equal(replay.applied,false);assert.equal(replay.reward,0);
 assert.equal((await q('select * from room_care_actions_v2')).length,1);
});
test('target permissions, solo access and owner-only quest progression remain unchanged',async()=>{
 for(const action of ['carrot','water'])assert.equal((await care(A,B,action)).error,'care_target_not_allowed');
 for(const action of ['leaf','fertilizer'])assert.equal((await care(A,A,action)).error,'care_target_not_allowed');
 assert.equal((await care(C,C,'water')).reward,5);assert.equal((await care(C,A,'leaf')).error,'care_target_not_allowed');
 await q("insert into daily_quest_assignments(user_id,local_date,quest_id,target) values($1,'2026-10-30','feed_partner_bunny',1),($1,'2026-10-30','water_partner_flower',1)",[A]);
 await db.exec('insert into quest_progress_vnext(assignment_id) select id from daily_quest_assignments on conflict do nothing');
 const ownQuests=()=>q("select p.progress from quest_progress_vnext p join daily_quest_assignments d on d.id=p.assignment_id where d.user_id=$1 and d.local_date='2026-10-30' and d.quest_id in('feed_partner_bunny','water_partner_flower')",[A]);
 await care(A,B,'leaf');await care(A,B,'fertilizer');assert.deepEqual((await ownQuests()).map(x=>x.progress),[0,0]);
 await care(A,A,'carrot');await care(A,A,'water');assert.deepEqual((await ownQuests()).map(x=>x.progress),[1,1]);
});
test('zone transition holds the used day until new-zone midnight; returning to a used date never refills',async()=>{
 await care(A,A,'water');await rpc('sync_device_economic_calendar_v2',[A,'America/Los_Angeles']);
 await clock('2026-10-30T16:00:00Z');assert.equal(await day(A),'2026-10-30');assert.equal((await care(A,A,'water')).error,'care_cooldown');
 await clock('2026-10-31T07:00:00Z');assert.equal((await care(A,A,'water')).reward,5);
});
test('DST nextResetAt uses the 23/25-hour calendar boundary, never a fixed twelve/twenty-four-hour timeout',async()=>{
 await clock('2026-03-07T23:00:00Z');await rpc('sync_device_economic_calendar_v2',[A,'America/Los_Angeles']);
 await clock('2026-03-08T08:01:00Z');let r=await care(A,A,'carrot');assert.equal(new Date(r.nextAt).toISOString(),'2026-03-09T07:00:00.000Z');
 await clock('2026-11-01T07:01:00Z');r=await care(A,A,'carrot');assert.equal(new Date(r.nextAt).toISOString(),'2026-11-02T08:00:00.000Z');
});
