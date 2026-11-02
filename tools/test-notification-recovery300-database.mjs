import fs from 'node:fs';
import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {securityTestDb} from './security-test-db.mjs';
import {createRequire} from 'node:module';
import {notification290Transaction} from './release-notification290.mjs';
import {recoveryTransaction} from './release-recovery300301.mjs';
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
 await db.exec(`alter table notification_outbox add column if not exists attempts integer not null default 0,add column if not exists next_attempt_at timestamptz default now(),add column if not exists sent_at timestamptz;
 alter table notification_outbox add constraint recovery_test_outbox_id unique(id);
 alter table device_push_tokens add primary key(id);`);
 if(process.env.BURROW_RECOVERY_RELEASE_GUARD==='1'){
  await db.exec("insert into supabase_migrations.schema_migrations(version) values('20261101000299');");
  await db.exec(recoveryTransaction(300));
 }else await db.exec(src('20261102000300_notification_delivery_recovery'));
 if(process.env.BURROW_NOTIFICATION_REMINDER302==='1'){
  await db.exec("insert into supabase_migrations.schema_migrations(version) values('20261102000301');");
  const expected=await q("select oid::regprocedure::text signature,md5(prosrc) body from pg_proc where oid='prepare_system_notification_batch_v2(text,integer)'::regprocedure");
  await db.exec(recoveryTransaction(302,expected));
 }
});
beforeEach(async()=>{await db.exec('begin');await db.exec("update notification_preferences_policy set activated_at='2000-01-01';update system_notification_policy set activated_at='2000-01-01'");});
afterEach(()=>db.exec('rollback'));after(()=>db?.close());
test('initial authorization enables defaults exactly once, preserving every existing opt-out and reminder time',async()=>{
 const initialized=await rpc('initialize_notification_preferences_v1',[A,randomUUID()]);assert.equal(initialized.revision,1);assert.deepEqual(initialized.preferences,prefs());
 const p=prefs();p.categories.games=false;p.categories.touchNotes=false;p.dailyReminder.hour=9;
 await save(A,p,1);const before=await rpc('notification_preferences_v1',[A]);
 assert.deepEqual(await rpc('initialize_notification_preferences_v1',[A,randomUUID()]),before);
 assert.deepEqual(await rpc('initialize_notification_preferences_v1',[A,randomUUID()]),before);
});
test('initialization leaves wallets, inventory, ledger, economic calendars and existing business writers unchanged',async()=>{
 assert.deepEqual(await protectedRows(),beforeRows);
 assert.deepEqual(await q(`select oid::text,proname,pg_get_functiondef(oid) definition,proacl::text grants from pg_proc where oid::text=any($1) order by oid`,[beforeFunctions.map(r=>r.oid)]),beforeFunctions);
 for(const role of ['anon','authenticated'])assert.equal((await q("select has_table_privilege($1,'notification_push_deliveries','select') allowed",[role]))[0].allowed,false);
 await db.exec('set local role authenticated');await assert.rejects(()=>rpc('initialize_notification_preferences_v1',[A,randomUUID()]),/permission denied/);
});
async function queued(){const id=randomUUID(),device=randomUUID();await q("insert into notification_outbox(id,recipient_user_id,event_key,event_type,status,attempts) values($1,$2,$3,'plushie_touch','sent',1)",[id,A,randomUUID()]);await q('insert into device_push_tokens(id,user_id) values($1,$2)',[device,A]);
 await q("insert into notification_push_deliveries(outbox_id,device_id,ticket_id,status) values($1,$2,'ticket','accepted')",[id,device]);return{id,device};}
const patch=(status,error=null)=>({status,last_error:error,receipt_checks:1,next_receipt_at:null});
test('receipt application is ticket-scoped, idempotent and never races a sender',async()=>{
 const {id,device}=await queued();assert.equal(await rpc('apply_notification_push_receipt_v1',[id,device,'old-ticket',patch('receipt_ok')]),false);
 await q("update notification_outbox set status='sending' where id=$1",[id]);assert.equal(await rpc('apply_notification_push_receipt_v1',[id,device,'ticket',patch('retry','ProviderError')]),false);
 await q("update notification_outbox set status='sent' where id=$1",[id]);assert.equal(await rpc('apply_notification_push_receipt_v1',[id,device,'ticket',patch('receipt_ok')]),true);
 assert.equal(await rpc('apply_notification_push_receipt_v1',[id,device,'ticket',patch('retry','ProviderError')]),false);
 assert.equal((await q('select status from notification_outbox where id=$1',[id]))[0].status,'sent');
});
test('transient receipts requeue within the cap; invalid devices stop and final ineligible queues never revive',async()=>{
 let row=await queued();await rpc('apply_notification_push_receipt_v1',[row.id,row.device,'ticket',patch('retry','ProviderError')]);assert.equal((await q('select status from notification_outbox where id=$1',[row.id]))[0].status,'retry');
 row=await queued();await q('update notification_outbox set attempts=8 where id=$1',[row.id]);await rpc('apply_notification_push_receipt_v1',[row.id,row.device,'ticket',patch('retry','ProviderError')]);assert.equal((await q('select status from notification_outbox where id=$1',[row.id]))[0].status,'sent');
 row=await queued();await rpc('apply_notification_push_receipt_v1',[row.id,row.device,'ticket',patch('failed','DeviceNotRegistered')]);assert.equal((await q('select enabled from device_push_tokens where id=$1',[row.device]))[0].enabled,false);
 row=await queued();await q("update notification_outbox set status='failed' where id=$1",[row.id]);await rpc('apply_notification_push_receipt_v1',[row.id,row.device,'ticket',patch('retry','ProviderError')]);assert.equal((await q('select status from notification_outbox where id=$1',[row.id]))[0].status,'failed');
});
test('all independent preparation batches execute on the real PostgreSQL functions without changing economics',async()=>{
 for(const kind of ['affection','surprises','reminders','gifts','moments','adventure'])assert.equal((await rpc('prepare_system_notification_batch_v2',[kind,2])).kind,kind);
 assert.deepEqual(await protectedRows(),beforeRows);
});
test('reminders keep opt-in, chosen time, no-Adventure eligibility and once-per-local-day deduplication',async()=>{
 const now=(await q('select extract(hour from now())::int h,extract(minute from now())::int m'))[0];
 const p=prefs();p.dailyReminder.hour=now.h;p.dailyReminder.min=now.m;await save(A,p);
 await q('insert into device_push_tokens(id,user_id,enabled,notification_version) values($1,$2,true,3),($3,$4,true,1)',[randomUUID(),A,randomUUID(),B]);
 const prepare=()=>rpc('prepare_system_notification_batch_v2',['reminders',50]);
 await prepare();let rows=(await messages()).filter(r=>r.event_type==='adventure_reminder');assert.equal(rows.length,1);assert.equal(rows[0].recipient_user_id,A);
 await prepare();assert.equal((await messages()).filter(r=>r.event_type==='adventure_reminder').length,1);
 await q("delete from notification_outbox where event_type='adventure_reminder'");p.dailyReminder.enabled=false;await save(A,p,1);
 await prepare();assert.equal((await messages()).filter(r=>r.event_type==='adventure_reminder').length,0);
 assert.deepEqual(await protectedRows(),beforeRows);
});
test('technical cleanup removes only old terminal receipt history, retaining accepted or recent records',async()=>{
 const old=await queued(),accepted=await queued(),recent=await queued();
 await q("update notification_push_deliveries set status='receipt_ok',updated_at=now()-interval '8 days' where outbox_id=$1",[old.id]);
 await q("update notification_push_deliveries set updated_at=now()-interval '8 days' where outbox_id=$1",[accepted.id]);
 await q("update notification_push_deliveries set status='receipt_ok' where outbox_id=$1",[recent.id]);
 await rpc('prepare_system_notification_batch_v2',['affection',1]);
 const rows=await q('select outbox_id from notification_push_deliveries');assert.equal(rows.some(x=>x.outbox_id===old.id),false);assert.equal(rows.some(x=>x.outbox_id===accepted.id),true);assert.equal(rows.some(x=>x.outbox_id===recent.id),true);
});
