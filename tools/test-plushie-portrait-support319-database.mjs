import assert from 'node:assert/strict';import {test,before,after} from 'node:test';import {pathToFileURL} from 'node:url';import fs from 'node:fs';
import {approval,source,support319Transaction} from './release-plushie-portrait-support319.mjs';
assert.ok(process.env.BURROW_PGLITE_PATH,'Set isolated PGlite runtime');const{PGlite}=await import(pathToFileURL(process.env.BURROW_PGLITE_PATH));
const db=new PGlite(),old=approval.previousRelease,next=approval.release;
const ids=JSON.parse(fs.readFileSync('packages/domain/src/generated/shop-catalog-release.json')).clients[next];const q=async(s,a=[])=>(await db.query(s,a)).rows;
before(async()=>{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations values('20261107000318','fixture',array[]::text[]);
 create table burrow_shop_release_support(release text,product_id text,primary key(release,product_id));alter table burrow_shop_release_support enable row level security;revoke all on burrow_shop_release_support from public,anon,authenticated;grant all on burrow_shop_release_support to service_role;
 create table catalog_items(id text,price integer,plus_only boolean);insert into catalog_items values('keep',777,true);
 create table wallets(id text,balance integer);insert into wallets values('keep',400);
 create table app_config(key text,value text);insert into app_config values('burrow_shop_active_release','${old}');
 create table burrow_temporary_test_pair(pair text,enabled boolean);insert into burrow_temporary_test_pair values('unchanged',false);
 create function support319_fixture() returns text language sql as $$select 'untouched'$$;revoke all on function support319_fixture() from public;
 create schema auth;create table auth.users(id text);insert into auth.users values('keep');
 create schema cron;create table cron.job(id integer,schedule text);insert into cron.job values(1,'*/5 * * * *');
 create schema storage;create table storage.objects(id text);insert into storage.objects values('keep');create table storage.buckets(id text);insert into storage.buckets values('keep');`);
 await q('insert into burrow_shop_release_support select $1,jsonb_array_elements_text($2::jsonb)',[old,JSON.stringify(ids)]);
});after(()=>db.close());
const isolated=async fn=>{await db.exec('begin');try{await fn();}finally{await db.exec('rollback');}};
const body=source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'');
test('exact 319 source appends all 580 IDs and replay cannot duplicate them',()=>isolated(async()=>{
 await db.exec(body);await db.exec(body);
 assert.deepEqual((await q('select product_id from burrow_shop_release_support where release=$1 order by product_id collate "C"',[next])).map(r=>r.product_id),[...ids].sort());
}));
test('wrong source membership is refused',()=>isolated(async()=>{
 await q('update burrow_shop_release_support set product_id=$1 where release=$2 and product_id=$3',['wrong-id',old,ids[0]]);await assert.rejects(db.exec(body),/Unexpected Plushie portrait art source/);
}));
test('unknown target IDs are refused without deleting them',()=>isolated(async()=>{
 await q('insert into burrow_shop_release_support values($1,$2)',[next,'unknown-id']);await assert.rejects(db.exec(body),/Unexpected Plushie portrait art target/);
}));
test('exact production wrapper protects wallet, catalogue, permissions, functions, media, test exceptions and old support',async()=>{
 const acl=await q("select relacl,relrowsecurity from pg_class where oid='burrow_shop_release_support'::regclass"),definition=await q("select pg_get_functiondef('support319_fixture()'::regprocedure) body");
 const out=await db.exec(support319Transaction()),r=out.flatMap(r=>r.rows??[]).find(r=>r.verified)?.verified;
 assert.equal(r.registeredProducts,580);assert.equal(r.protectedSets,10);assert.ok(r.protectedDataUnchanged);assert.ok(r.permissionsUnchanged);assert.ok(r.functionsUnchanged);
 assert.deepEqual(await q("select relacl,relrowsecurity from pg_class where oid='burrow_shop_release_support'::regclass"),acl);assert.deepEqual(await q("select pg_get_functiondef('support319_fixture()'::regprocedure) body"),definition);
 assert.equal((await q('select count(*)::int n from burrow_shop_release_support where release=$1',[old]))[0].n,580);assert.equal((await q("select value from app_config where key='burrow_shop_active_release'"))[0].value,old);
 assert.equal((await q("select count(*)::int n from supabase_migrations.schema_migrations where version='20261108000319'"))[0].n,1);
});
test('production wrapper refuses repeat application',async()=>{await assert.rejects(db.exec(support319Transaction()),/Unexpected 319 baseline/);await db.exec('rollback');});
