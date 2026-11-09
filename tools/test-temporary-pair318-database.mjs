// Real isolated SQL: unchanged permission functions/trigger and exact release
// transaction; no connection to production and no real account mutations.
import fs from 'node:fs';import {pathToFileURL} from 'node:url';import {randomUUID} from 'node:crypto';
import {before,after,beforeEach,afterEach,test} from 'node:test';import assert from 'node:assert/strict';
import {test318Transaction,test318Pair,test318Old,test318Expiry} from './release-test-pair318.mjs';
const E='234bb88e-642d-48c7-a7b1-203c99ce874f',F='7422bd97-dfb1-4262-a880-070174e80110';
const [A,B]=test318Pair,X=test318Old[0],Y=test318Old[1],U='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28',V='e6edb360-3cce-4d4f-acab-48c2bd614b63',P='08bf6e16-663e-465a-9641-1327a37cacb9',Q='36b75655-a89b-45dd-b232-a35db4efe502',O='4d95e1b8-09e9-4904-aaaa-5e564dabb603',K='72e948f4-fb1e-4fb5-a57e-072df6bcfac0',L='7e46b974-e2d1-4066-89b8-1657591efa0d',J='3cdcf395-007a-458e-a42c-0159f42722a5',M='3eaecb50-42c5-41cd-a687-7cf103fb4cfb',C='ffffffff-ffff-4fff-8fff-ffffffffffff',oldGift=randomUUID();
const src=n=>fs.readFileSync(`supabase/migrations/${n}.sql`,'utf8');
function definition(sql,name){const start=new RegExp('create(?: or replace)? function public\\.'+name+'\\s*\\(','i').exec(sql);assert.ok(start,name);
 const tail=sql.slice(start.index),d=/\bas\s+(\$[\w]*\$)/i.exec(tail),end=tail.indexOf(d[1],d.index+d[0].length);return tail.slice(0,end+d[1].length)+';';}
let db,q,rpc,transaction,beforeConfig;
const constraintRows=()=>q(`select conrelid::regclass::text "table",conname name,pg_get_constraintdef(oid) definition from pg_constraint where conrelid in('burrow_temporary_test_pair'::regclass,'burrow_test_transfer_admissions'::regclass) order by conrelid,conname`);
before(async()=>{
 const {PGlite}=await import(pathToFileURL(process.env.BURROW_PGLITE_PATH).href);db=new PGlite();
 q=async(sql,args=[])=> (await db.query(sql,args)).rows;
 rpc=async(name,args)=>(await q(`select ${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) value`,args))[0].value;
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,invite_code text,subscription_tier text default 'free');
 create table pairings(user_id uuid primary key references profiles,partner_user_id uuid references profiles);
 create table wallets(user_id uuid primary key references profiles,balance int);
 create table burrow_coin_transactions(user_id uuid,environment text);
 create table subscriptions(user_id uuid,plan text,status text,current_period_end timestamptz,apple_original_transaction_id text,google_purchase_token text,store_environment text);
 create table store_subscription_states(user_id uuid,environment text,snapshot jsonb);
 create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
 insert into supabase_migrations.schema_migrations(version) values('20261107000317');
 create table gifts(id uuid primary key,sender_id uuid,recipient_id uuid,status text,claimed_at timestamptz,body text);
 `);
 for(const[id,code] of [[A,'W2UZ8F'],[B,'WQA4NV'],[X,'DN7442'],[Y,'UPXAM3'],[E,'T6SVJK'],[F,'WNX5N6'],[J,'VPRWNG'],[M,'BWYHYJ'],[K,'RC82ZF'],[L,'4FX5MV'],[U,'GXT8NM'],[V,'8X8JPV'],[P,'YZEN9D'],[Q,'88US9W'],[O,'24FAGF'],[C,'OTHER1']]){await q('insert into profiles(id,invite_code) values($1,$2)',[id,code]);await q('insert into wallets values($1,1000)',[id]);}
 const generation=src('20260920000137_burrow_pair_generation');await db.exec(generation.slice(0,generation.indexOf('alter function public.burrow_bootstrap_v1')));
 await q('insert into pairings values($1,$2),($2,$1),($3,$4),($4,$3),($5,$6),($6,$5),($7,$8),($8,$7)',[A,B,P,Q,X,Y,U,V]);
 const economy=src('20261024000271_economic_domains');await db.exec(economy.slice(economy.indexOf('create table'),economy.indexOf('create function public.lock_economic_account_v1')));
 await db.exec(definition(economy,'has_own_active_plus'));
 const temp=src('20261028000285_temporary_paired_testing');
 await db.exec(temp.slice(temp.indexOf('create table public.burrow_temporary_test_pair'),temp.indexOf('insert into public.burrow_temporary_test_pair')));
 // Seed the exact seven historical configurations without replaying time-limited old releases.
 const previous=src('20261107000316_replace_temporary_test_pair');
 const check=(table,name)=>{const start=previous.indexOf('alter table public.'+table+' add constraint '+name);assert.ok(start>=0);return previous.slice(start,previous.indexOf(';',start)+1);};
 await db.exec('alter table burrow_temporary_test_pair drop constraint burrow_temporary_test_pair_check;'+check('burrow_temporary_test_pair','burrow_temporary_test_pair_check'));
 for(const[low,high,date,enabled]of [[Q,O,'2026-10-28 16:29:48.916233Z',false],[P,Q,'2026-10-30 12:55:52Z',false],[U,V,'2026-11-02 10:11:40Z',false],[K,L,'2026-11-04 04:30:16Z',false],[J,M,'2026-11-05 15:01:59.318797Z',false],[E,F,'2026-11-06 15:00:00Z',false],[X,Y,'2026-11-07 10:00:00Z',true]])
  await q('insert into burrow_temporary_test_pair values($1,$2,$3,$4,$5,$6)',[low,high,'a'.repeat(32),enabled,date,(low===X||low===J||low===E)?test318Expiry:'2026-11-04 16:29:48.916233Z']);
 await db.exec(definition(temp,'burrow_test_pair_allowed_v1'));await db.exec(definition(temp,'burrow_pair_economy_allowed_v1'));
 await db.exec(definition(economy,'burrow_has_plus_v1').replace('same_economic_domain_v1(','burrow_pair_economy_allowed_v1('));
 await db.exec(temp.slice(temp.indexOf('create table public.burrow_test_transfer_admissions'),temp.indexOf('create or replace function public.enforce_economic_transfer_v1')));
 await db.exec('alter table burrow_test_transfer_admissions drop constraint burrow_test_transfer_admissions_check;'+check('burrow_test_transfer_admissions','burrow_test_transfer_admissions_check'));
 await db.exec(definition(temp,'enforce_economic_transfer_v1'));
 await q("insert into gifts values($1,$2,$3,'pending',null,'historic')",[oldGift,O,Q]);
 await db.exec(`create trigger admission before insert or update on gifts for each row execute function enforce_economic_transfer_v1();
 revoke all on function burrow_test_pair_allowed_v1(uuid,uuid),burrow_pair_economy_allowed_v1(uuid,uuid) from public,anon,authenticated;
 grant execute on function burrow_test_pair_allowed_v1(uuid,uuid),burrow_pair_economy_allowed_v1(uuid,uuid) to service_role;`);
 await q('insert into account_economic_domains(user_id,domain) values($1,$2),($3,$4)',[B,'sandbox',O,'sandbox']);
 await q(`insert into burrow_test_transfer_admissions values('gifts',$1,$2,$3,'598d48d14cda41f9d15e119f9fb62a15',now())`,[oldGift,O,Q]);

 beforeConfig=await q('select * from burrow_temporary_test_pair order by pair_low');
 transaction=test318Transaction({pairVersion:await rpc('burrow_pair_version_v1',[A,B]),constraints:await constraintRows(),config:(await q('select to_jsonb(t) value from burrow_temporary_test_pair t order by pair_low')).map(r=>r.value)});
});
after(()=>db?.close());beforeEach(()=>db.exec('begin'));afterEach(()=>db.exec('rollback'));
// The release generator owns its transaction. Keep it separate from per-test
// savepoints; each fixture starts unchanged because every test rolls back.
async function apply(){await db.exec(transaction.replace(/^begin isolation level repeatable read;/,'').replace(/commit;\s*$/,''));}
test('exact transaction changes only old enabled flag/new row and two UUID checks; no Plus or protected data is invented',async()=>{
 const results=await db.exec(transaction.replace(/^begin isolation level repeatable read;/,'').replace(/commit;\s*$/,''));
 const verified=results.flatMap(r=>r.rows??[]).find(r=>r.verified)?.verified;assert.ok(verified?.protectedDataUnchanged);assert.ok(verified.allFunctionsUnchanged);assert.ok(verified.allPermissionsUnchanged);
 const rows=await q('select * from burrow_temporary_test_pair order by pair_low');assert.equal(rows.length,8);
 assert.deepEqual(rows.filter(r=>r.pair_low!==A),beforeConfig.map(r=>({...r,enabled:false})));const current=rows.find(r=>r.pair_low===A);assert.equal(new Date(current.expires_at).toISOString(),new Date(test318Expiry).toISOString());
 assert.equal(await rpc('burrow_test_pair_allowed_v1',[A,B]),true);assert.equal(await rpc('burrow_test_pair_allowed_v1',[B,A]),true);
 assert.equal(await rpc('burrow_test_pair_allowed_v1',[X,Y]),false);assert.equal(await rpc('same_economic_domain_v1',[A,B]),false);
 assert.equal(await rpc('burrow_has_plus_v1',[A]),false);assert.equal(await rpc('burrow_has_plus_v1',[B]),false);
});
test('new pair can share only an actual active entitlement; a cached Plus label alone grants nothing',async()=>{
 await apply();await q("update profiles set subscription_tier='plus'");assert.equal(await rpc('burrow_has_plus_v1',[B]),false);
 await q("insert into store_subscription_states values($1,'sandbox',jsonb_build_object('state','active','periodEnd',(now()+interval '1 day')::text))",[B]);
 assert.equal(await rpc('burrow_has_plus_v1',[A]),true);assert.equal(await rpc('burrow_has_plus_v1',[O]),false);
 await q("update store_subscription_states set snapshot=snapshot||'{\"state\":\"revoked\"}'");assert.equal(await rpc('burrow_has_plus_v1',[B]),false);
});
for(const reason of ['disabled','expired','repaired','one-way','third-party'])test(`permission stops for ${reason}, without changing real economic domains`,async()=>{
 await apply();
 if(reason==='disabled')await q('update burrow_temporary_test_pair set enabled=false where pair_low=$1',[A]);
 if(reason==='expired')await q("update burrow_temporary_test_pair set enabled_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where pair_low=$1",[A]);
 if(reason==='repaired')await q('update burrow_pair_versions set version=gen_random_uuid() where user_id=$1',[A]);
 if(reason==='one-way')await q('delete from pairings where user_id=$1',[B]);
 const partner=reason==='third-party'?C:B;assert.equal(await rpc('burrow_test_pair_allowed_v1',[A,partner]),false);
 assert.equal(await rpc('economic_domain_v1',[A]),'production');assert.equal(await rpc('economic_domain_v1',[B]),'sandbox');
});
test('unchanged transfer trigger records new pair admission but denies foreign recipients and permits old immutable receipt completion',async()=>{
 await apply();const gift=randomUUID();await q("insert into gifts values($1,$2,$3,'pending',null,'unchanged')",[gift,A,B]);
 assert.equal((await q('select * from burrow_test_transfer_admissions where row_id=$1',[gift])).length,1);
 await q('update burrow_temporary_test_pair set enabled=false where pair_low=$1',[A]);
 await q("update gifts set status='claimed',claimed_at=now() where id=$1",[gift]);
 await q("update gifts set status='claimed',claimed_at=now() where id=$1",[oldGift]);
 assert.equal((await q('select body from gifts where id=$1',[oldGift]))[0].body,'historic');
 await db.exec('savepoint denied');await assert.rejects(q("insert into gifts values($1,$2,$3,'pending',null,'forbidden')",[randomUUID(),B,C]),/economic_domain_mismatch/);await db.exec('rollback to savepoint denied');
 await db.exec('savepoint changed');await assert.rejects(q('update gifts set body=$1 where id=$2',['changed',gift]),/economic_domain_mismatch/);await db.exec('rollback to savepoint changed');
 assert.equal((await q('select count(*)::int n from burrow_test_transfer_admissions'))[0].n,2,'old admission retained');
});
test('hard constraints prohibit re-enabling old pair, extending the new seven-day absolute expiry and whitelisting a third account',async()=>{
 await apply();for(const sql of ["update burrow_temporary_test_pair set enabled=true where pair_low='"+X+"'",
  "update burrow_temporary_test_pair set expires_at=expires_at+interval '1 second' where pair_low='"+A+"'",
  "insert into burrow_temporary_test_pair(pair_low,pair_high,pair_version) values('"+C+"','"+P+"','"+'a'.repeat(32)+"')"]){
  await db.exec('savepoint denied');await assert.rejects(db.exec(sql),/check constraint/);await db.exec('rollback to savepoint denied');
 }
 for(const table of ['burrow_temporary_test_pair','burrow_test_transfer_admissions'])for(const role of ['anon','authenticated','service_role'])for(const privilege of ['INSERT','UPDATE','DELETE'])
  assert.equal((await q('select has_table_privilege($1,$2,$3) allowed',[role,table,privilege]))[0].allowed,false);
});
test('replacement preserves the original absolute deadline and cannot renew by shifting both timestamps',async()=>{
 await apply();const current=(await q('select * from burrow_temporary_test_pair where pair_low=$1',[A]))[0];
 assert.equal(new Date(current.expires_at).toISOString(),new Date(test318Expiry).toISOString());assert.ok(Date.parse(current.expires_at)>Date.now());assert.ok(Date.parse(current.expires_at)-Date.parse(current.enabled_at)<7*24*3600_000);
 await db.exec('savepoint denied');await assert.rejects(q("update burrow_temporary_test_pair set enabled_at=enabled_at+interval '1 hour',expires_at=expires_at+interval '1 hour' where pair_low=$1",[A]),/check constraint/);await db.exec('rollback to savepoint denied');
});
test('reviewed relationship/constraint guards reject stale deployment before any permission change',async()=>{
 const stale=test318Transaction({pairVersion:'a'.repeat(32),constraints:await constraintRows()});
 await db.exec('savepoint guard');await assert.rejects(db.exec(stale.replace(/^begin isolation level repeatable read;/,'').replace(/commit;\s*$/,'')),/Reviewed pair version changed/);await db.exec('rollback to savepoint guard');
 assert.deepEqual(await q('select * from burrow_temporary_test_pair order by pair_low'),beforeConfig);
});
test('transaction rolls back if an unrelated wallet mutation is injected into the candidate',async()=>{
 await db.exec('savepoint guard');const bad=transaction.replace('create temporary table test318_after','update wallets set balance=1;create temporary table test318_after');
 await assert.rejects(db.exec(bad.replace(/^begin isolation level repeatable read;/,'').replace(/commit;\s*$/,'')),/Protected rows changed/);await db.exec('rollback to savepoint guard');
 assert.equal((await q('select min(balance) n from wallets'))[0].n,1000);assert.deepEqual(await q('select * from burrow_temporary_test_pair order by pair_low'),beforeConfig);
});
for(const [label,mutation,reason]of [
 ['table permissions','grant select on wallets to anon;','Existing permissions changed'],
 ['function settings',"alter function has_own_active_plus(uuid) set statement_timeout='1s';",'Function changed'],
])test('transaction rejects unauthorized '+label+' before committing the new permission',async()=>{
 await db.exec('savepoint guard');
 const bad=transaction.replace('create temporary table test318_after',mutation+'create temporary table test318_after');
 await assert.rejects(db.exec(bad.replace(/^begin isolation level repeatable read;/,'').replace(/commit;\s*$/,'')),new RegExp(reason));
 await db.exec('rollback to savepoint guard');
 assert.deepEqual(await q('select * from burrow_temporary_test_pair order by pair_low'),beforeConfig);
});
