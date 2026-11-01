import fs from 'node:fs';import assert from 'node:assert/strict';import {test,before,after} from 'node:test';import {pathToFileURL} from 'node:url';
import {support296Transaction,oldRelease,newRelease} from './release-app126-support296.mjs';
assert.ok(process.env.BURROW_PGLITE_PATH,'Set isolated PGlite runtime');const{PGlite}=await import(pathToFileURL(process.env.BURROW_PGLITE_PATH));
const db=new PGlite(),source=fs.readFileSync('supabase/migrations/20261030000296_app126_shop_capability.sql','utf8');
const ids=JSON.parse(fs.readFileSync('packages/domain/src/generated/shop-catalog-release.json')).clients[newRelease];const q=async(s,a=[])=>(await db.query(s,a)).rows;
before(async()=>{await db.exec(`create role anon;create role authenticated;create role service_role;
create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations values('20261030000295','fixture',array[]::text[]);
create table public.burrow_shop_release_support(release text,product_id text,primary key(release,product_id));alter table public.burrow_shop_release_support enable row level security;revoke all on public.burrow_shop_release_support from public,anon,authenticated;grant all on public.burrow_shop_release_support to service_role;
create table public.catalog_items(id text,price integer,plus_only boolean);insert into public.catalog_items values('keep',777,true);
create table public.wallets(id text,balance integer);insert into public.wallets values('keep',400);
create table public.app_config(key text,value text);insert into public.app_config values('burrow_shop_active_release','${oldRelease}');
create function public.support296_fixture() returns text language sql as $$select 'untouched'$$;revoke all on function public.support296_fixture() from public;
create schema auth;create table auth.users(id text);insert into auth.users values('keep');
create schema cron;create table cron.job(id integer,schedule text);insert into cron.job values(1,'*/5 * * * *');
create schema storage;create table storage.objects(id text);insert into storage.objects values('keep');create table storage.buckets(id text);insert into storage.buckets values('keep');`);
 await q('insert into public.burrow_shop_release_support select $1,jsonb_array_elements_text($2::jsonb)',[oldRelease,JSON.stringify(ids)]);
});after(()=>db.close());
const isolated=async fn=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}};
test('source migration registers exactly the same 571 identities and standalone replay is idempotent',()=>isolated(async()=>{
 await db.exec(source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,''));
 assert.deepEqual((await q('select product_id from burrow_shop_release_support where release=$1 order by product_id collate "C"',[newRelease])).map(r=>r.product_id),[...ids].sort());
 await db.exec(source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,''));assert.equal((await q('select count(*)::int n from burrow_shop_release_support where release=$1',[newRelease]))[0].n,571);
}));
test('wrong source membership rolls back without any target entries',()=>isolated(async()=>{
 await q('update burrow_shop_release_support set product_id=$1 where release=$2 and product_id=$3',['wrong-id',oldRelease,ids[0]]);
 await assert.rejects(db.exec(source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')),/Unexpected App 1.0.26 source/);
}));
test('unknown target extras are rejected, never deleted or silently accepted',()=>isolated(async()=>{
 await q('insert into burrow_shop_release_support values($1,$2)',[newRelease,'unknown-id']);
 await assert.rejects(db.exec(source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')),/Unexpected App 1.0.26 target/);
}));
test('the exact protected production wrapper preserves rows, privileges, functions, active release and old support',async()=>{
 const acl=await q("select relacl,relrowsecurity from pg_class where oid='burrow_shop_release_support'::regclass"),definition=await q("select pg_get_functiondef('support296_fixture()'::regprocedure) body");
 const out=await db.exec(support296Transaction()),report=out.flatMap(r=>r.rows??[]).find(r=>r.verified)?.verified;
 assert.equal(report.registeredProducts,571);assert.equal(report.protectedSets,9);assert.equal(report.protectedDataUnchanged,true);
 assert.deepEqual(await q("select relacl,relrowsecurity from pg_class where oid='burrow_shop_release_support'::regclass"),acl);assert.deepEqual(await q("select pg_get_functiondef('support296_fixture()'::regprocedure) body"),definition);
 assert.equal((await q("select value from app_config where key='burrow_shop_active_release'"))[0].value,oldRelease);
 assert.equal((await q("select count(*)::int n from supabase_migrations.schema_migrations where version='20261030000296'"))[0].n,1);
});
test('the production wrapper refuses a second ledger application instead of replaying other migrations',async()=>{
 await assert.rejects(db.exec(support296Transaction()),/Unexpected 296 baseline/);await db.exec('rollback');
});
