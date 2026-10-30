import fs from 'node:fs';
import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {securityTestDb} from './security-test-db.mjs';
import {createRequire} from 'node:module';
import {notification290Transaction} from './release-notification290.mjs';
const {load}=createRequire(import.meta.url)('./lifecycle-test-utils.cjs');
const {defaultNotificationPreferences}=load('packages/domain/src/notification-preferences.ts');
const A='36b75655-a89b-45dd-b232-a35db4efe502', B='4d95e1b8-09e9-4904-aaaa-5e564dabb603';
let h,db,q,rpc,beforeFunctions,beforeRows,beforeContext;
const src=name=>fs.readFileSync('supabase/migrations/'+name+'.sql','utf8');
const prefs=()=>JSON.parse(JSON.stringify(defaultNotificationPreferences()));
const save=(user=A,p=prefs(),revision=0,key=randomUUID())=>rpc('notification_preferences_v1',[user,'save',key,revision,p]);
const context=(user,type,payload={})=>rpc('system_notification_context_v1',[user,type,payload]);
const messages=()=>q('select * from notification_outbox order by created_at,id');
const protectedRows=()=>q(`select 'wallet' t,to_jsonb(x) v from wallets x union all select 'inventory',to_jsonb(x) from user_inventory x
 union all select 'ledger',to_jsonb(x) from currency_ledger x union all select 'calendars',to_jsonb(x) from account_economic_calendars x order by t,v`);
before(async()=>{
 h=await securityTestDb();({db,query:q}=h);rpc=(name,args=[])=>h.rpc(name,args);
 await db.exec(`create table device_push_tokens(id uuid default gen_random_uuid(),user_id uuid,enabled boolean default true);
 alter table notification_outbox add column id uuid default gen_random_uuid(),add column status text default 'pending',add column locked_at timestamptz,add column last_error text,add column created_at timestamptz default now();
 alter table burrow_surprises add column id uuid default gen_random_uuid(),add column pair_version text,add column expired_at timestamptz,add column opened_at timestamptz;
 alter table burrow_surprises add primary key(id);`);
 await db.exec(src('20261020000254_system_notification_policy'));
 await q("insert into auth.users(id) values($1),($2)",[A,B]);
 await q("insert into profiles(id,display_name,timezone_name) values($1,'Alex','UTC'),($2,'Sam','UTC')",[A,B]);
 await q('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[A,B]);
 await q("update pairings set created_at='2000-01-01'");
 await q("insert into account_economic_calendars(user_id,timezone_name) values($1,'UTC'),($2,'UTC') on conflict do nothing",[A,B]);
 beforeRows=await protectedRows();
 beforeContext=(await q("select prosrc,proacl::text from pg_proc where oid='system_notification_context_v1(uuid,text,jsonb)'::regprocedure"))[0];
 beforeFunctions=await q(`select oid::text,proname,pg_get_functiondef(oid) definition,proacl::text grants from pg_proc where pronamespace='public'::regnamespace and prokind='f'
  and proname not in('prepare_system_notifications_v1','adventure_reminder_eligible_v1','system_notification_context_v1') order by oid`);
 await db.exec("create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations(version) values('20261029000289');");
 await db.exec(notification290Transaction());
});
beforeEach(async()=>{await db.exec('begin');await db.exec("update notification_preferences_policy set activated_at='2000-01-01';update system_notification_policy set activated_at='2000-01-01'");});
afterEach(()=>db.exec('rollback'));after(()=>db?.close());
test('migration preserves business data, functions and grants; account preferences are private',async()=>{
 assert.deepEqual(await protectedRows(),beforeRows);
 const after=await q(`select oid::text,proname,pg_get_functiondef(oid) definition,proacl::text grants from pg_proc where oid::text=any($1) order by oid`,[beforeFunctions.map(r=>r.oid)]);
 assert.deepEqual(after,beforeFunctions);
 assert.deepEqual((await q("select prosrc,proacl::text from pg_proc where oid='system_notification_context_before_preferences_v1(uuid,text,jsonb)'::regprocedure"))[0],beforeContext);
 for(const table of ['notification_preferences','notification_preference_receipts','notification_preferences_policy'])for(const role of ['anon','authenticated'])
  assert.equal((await q('select has_table_privilege($1,$2,\'select\') allowed',[role,table]))[0].allowed,false);
 await db.exec('set local role authenticated');await assert.rejects(()=>rpc('notification_preferences_v1',[A]),/permission denied/);
});
test('first configuration defaults all categories and 20:00; save, replay, CAS, and prompt receipt are separate',async()=>{
 const empty=await rpc('notification_preferences_v1',[A]);assert.equal(empty.preferences,null);assert.equal(empty.promptSeen,false);
 const p=prefs(),key=randomUUID(),receipt=await save(A,p,0,key);assert.equal(receipt.revision,1);assert.deepEqual(receipt.preferences,p);
 assert.deepEqual(await save(A,p,0,key),receipt);
 assert.equal((await save(A,p,0)).conflict,true);
 const seen=await rpc('notification_preferences_v1',[A,'prompt-seen']);assert.equal(seen.promptSeen,true);assert.equal(seen.revision,1);
 assert.equal((await rpc('notification_preferences_v1',[B])).preferences,null);
 await assert.rejects(()=>save(A,{...p,dailyReminder:{enabled:true,hour:24,min:0}},1),/invalid_preferences/);
});
test('all eight switches filter delivery, game invite/results share one switch; reminder independent',async()=>{
 const types={affection:['affection_received'],surprises:['surprise_received'],touchNotes:['plushie_touch'],gifts:['gift_received'],games:['game_invite','game_ready'],adventureCompleted:['adventure_completed'],partnerMoments:['partner_daily_moment'],adventureInvites:['adventure_invite']};
 let revision=0;
 for(const [key,events]of Object.entries(types)){
  const p=prefs();p.categories[key]=false;await save(A,p,revision++);
  for(const event of events)assert.equal(await rpc('notification_category_enabled_v1',[A,event]),false,event);
  assert.equal(await rpc('notification_category_enabled_v1',[A,'adventure_reminder']),true);
 }
 const p=prefs();p.dailyReminder.enabled=false;await save(A,p,revision);
 assert.equal(await rpc('notification_category_enabled_v1',[A,'adventure_reminder']),false);
 assert.equal(await rpc('notification_category_enabled_v1',[A,'game_ready']),true);
});
test('custom minute/AMPM uses notification zone; economic day cannot be reopened by changing display zone',async()=>{
 const p=prefs();p.dailyReminder.hour=23;p.dailyReminder.min=59;await save(A,p);
 const eligible=at=>rpc('adventure_reminder_eligible_v1',[A,'2026-10-29',at]);
 await q("update profiles set timezone_name='UTC' where id=$1",[A]);
 assert.equal(await eligible('2026-10-29T23:58:59Z'),false);assert.equal(await eligible('2026-10-29T23:59:00Z'),true);
 // A reminder's expiry window may cross midnight, but a new local day cannot replay yesterday's key.
 assert.equal(await eligible('2026-10-30T00:00:00Z'),false);
 await q("insert into adventures(user_id,partner_id,local_date,status,idempotency_key,content_revision,started_at) values($1,$1,'2026-10-29','completed',$2,(select id from content_revisions where status='published' limit 1),'2026-10-29T01:00:00Z')",[A,randomUUID()]);
 assert.equal(await eligible('2026-10-29T23:59:00Z'),false);
 assert.deepEqual(await protectedRows(),beforeRows);
});
test('DST duplicate wall-clock minute has one deterministic window; scheduler is once per user/day and expiry follows chosen minute',async()=>{
 const p=prefs();p.dailyReminder.hour=1;p.dailyReminder.min=30;await save(A,p);
 await q("update profiles set timezone_name='America/Los_Angeles' where id=$1",[A]);
 assert.equal(await rpc('adventure_reminder_eligible_v1',[A,'2026-11-01','2026-11-01T08:30:00Z']),false);
 assert.equal(await rpc('adventure_reminder_eligible_v1',[A,'2026-11-01','2026-11-01T09:30:00Z']),true);
 // Freeze only the timing predicate, not the actual scheduler/de-dupe/expiry.
 await db.exec('create or replace function adventure_reminder_eligible_v1(p_user uuid,p_day date,p_now timestamptz default now()) returns boolean language sql as $$select true$$');
 await q('insert into device_push_tokens(user_id,notification_version,adventure_reminder_enabled) values($1,3,false)',[A]);
 await rpc('prepare_system_notifications_v1');await rpc('prepare_system_notifications_v1');
 const rows=(await messages()).filter(r=>r.event_type==='adventure_reminder');assert.equal(rows.length,1);
 assert.equal((await q("select (expires_at at time zone 'America/Los_Angeles')::time::text expiry from notification_outbox where event_type='adventure_reminder'"))[0].expiry,'01:45:00');
});
test('gift notifications only after commit, once per gift; claimed or stale relation cannot be delivered',async()=>{
 await save(B);await q("update notification_preferences set configured_at='2000-01-01'");
 const item=(await q("select stable_id from catalog_items where status='active' limit 1"))[0].stable_id;
 const id=randomUUID();await q("insert into gifts(id,sender_id,recipient_id,item_id,reason,idempotency_key) values($1,$2,$3,$4,'test',$5)",[id,A,B,item,randomUUID()]);
 const row=(await messages()).find(r=>r.event_type==='gift_received');assert.ok(row);assert.equal((await context(B,row.event_type,row.payload)).allowed,true);
 await rpc('prepare_system_notifications_v1');assert.equal((await messages()).filter(r=>r.event_type==='gift_received').length,1);
 await q("update gifts set status='claimed' where id=$1",[id]);assert.equal((await context(B,row.event_type,row.payload)).allowed,false);
});
test('partner daily moments notify only committed Write Freely/Tap Your Day, once per economic local date',async()=>{
 await save(B);await q("update notification_preferences set configured_at='2000-01-01'");
 for(let i=0;i<2;i++){
  const record=randomUUID();await q("insert into reflects(id,user_id,local_date,journal_kind) values($1,$2,current_date,'write_freely')",[record,A]);
  await q("insert into moment_events(pair_low,pair_high,actor_id,event_type,reference_type,reference_id,payload,idempotency_key) values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid),$1,'adventure_record_saved','reflect',$3,'{}',$4)",[A,B,record,randomUUID()]);
 }
 const rows=(await messages()).filter(r=>r.event_type==='partner_daily_moment');assert.equal(rows.length,1);assert.equal((await context(B,rows[0].event_type,rows[0].payload)).allowed,true);
 await q('delete from pairings where user_id=$1',[B]);assert.equal((await context(B,rows[0].event_type,rows[0].payload)).allowed,false);
});
test('no new-category historical backfill; notification sidecar failure does not undo gift commit and repair is bounded/idempotent',async()=>{
 const item=(await q("select stable_id from catalog_items limit 1"))[0].stable_id;
 const gift=()=>q("insert into gifts(sender_id,recipient_id,item_id,reason,idempotency_key) values($1,$2,$3,'test',$4) returning id",[A,B,item,randomUUID()]);
 await gift();await save(B);await rpc('prepare_system_notifications_v1');assert.equal((await messages()).filter(r=>r.event_type==='gift_received').length,0);
 await q("update notification_preferences set configured_at='2000-01-01'");
 await db.exec('alter table notification_outbox rename to unavailable_outbox');const [{id}]=await gift();
 assert.equal((await q('select count(*)::int n from gifts where id=$1',[id]))[0].n,1);
 await db.exec('alter table unavailable_outbox rename to notification_outbox');await rpc('prepare_system_notifications_v1');await rpc('prepare_system_notifications_v1');
 assert.equal((await messages()).filter(r=>r.event_type==='gift_received').length,1);
});
test('due Adventure queues before claim only if frozen content exists; no auto reward/settlement; off then on does not backfill',async()=>{
 const p=prefs();p.categories.adventureCompleted=false;await save(A,p);await q("update notification_preferences set configured_at='2000-01-01'");
 const id=randomUUID();await q("insert into adventures(id,user_id,partner_id,local_date,status,idempotency_key,content_revision,started_at,ends_at) values($1,$2,$2,current_date,'in_progress',$3,(select id from content_revisions where status='published' limit 1),now()-interval '2 hours',now()-interval '1 minute')",[id,A,randomUUID()]);
 assert.equal(await rpc('notification_adventure_ready_v1',[A,id]),false);
 await q("insert into adventure_encounter_plans(user_id,adventure_id,status,snapshot) values($1,$2,'bound','{\"encounterV2\":true}')",[A,id]);
 await rpc('prepare_system_notifications_v1');assert.equal((await messages()).filter(r=>r.event_type==='adventure_completed').length,0);
 await save(A,prefs(),1);await rpc('prepare_system_notifications_v1');assert.equal((await messages()).filter(r=>r.event_type==='adventure_completed').length,0);
 await q("delete from system_notification_sources where kind='preferences:adventure'");
 await q('update adventures set ends_at=now() where id=$1',[id]);await rpc('prepare_system_notifications_v1');
 const row=(await messages()).find(r=>r.event_type==='adventure_completed');assert.ok(row);assert.equal((await context(A,row.event_type,row.payload)).allowed,true);
 assert.equal((await q('select status from adventures where id=$1',[id]))[0].status,'in_progress');assert.deepEqual(await protectedRows(),beforeRows);
 await q("update adventures set status='completed' where id=$1",[id]);assert.equal((await context(A,row.event_type,row.payload)).allowed,false);
});
test('re-enabling one category does not replay queued/late-repaired content or reset another category’s cutoff',async()=>{
 const p=prefs();await save(B,p);const original=await rpc('notification_event_since_v1',[B,'gift_received']);
 p.categories.games=false;await save(B,p,1);p.categories.games=true;await save(B,p,2);
 assert.equal(new Date(await rpc('notification_event_since_v1',[B,'gift_received'])).toISOString(),new Date(original).toISOString());
 const result=await context(B,'game_ready',{_queuedAt:'2000-01-01',sessionId:randomUUID()});assert.equal(result.allowed,false);
 const item=(await q('select stable_id from catalog_items limit 1'))[0].stable_id;
 const id=randomUUID();await q("insert into gifts(id,sender_id,recipient_id,item_id,reason,idempotency_key,created_at) values($1,$2,$3,$4,'test',$5,now()-interval '1 hour')",[id,A,B,item,randomUUID()]);
 await q("delete from system_notification_sources where kind='preferences:gifts' and id=$1",[id]);
 await rpc('prepare_system_notifications_v1');assert.equal((await messages()).filter(r=>r.event_type==='gift_received').length,0);
});
