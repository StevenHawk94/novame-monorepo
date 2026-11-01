import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {personalRoomTestDb} from './personal-room-test-db.mjs';
import {frame298Transaction} from './release-current-frame298.mjs';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
const old='44444444-4444-4444-8444-444444444444',current='55555555-5555-4555-8555-555555555555';
const candidate='supabase/migrations/20261031000298_current_personal_frame_visibility.sql';
let h,db,q,rpc,beforeRows,beforeData,beforeFunctions,expected;
async function protectedData(){
 const tables=await q("select tablename from pg_tables where schemaname='public' order by tablename");
 const result={};for(const {tablename}of tables){assert.match(tablename,/^[a-z0-9_]+$/);result[tablename]=await q(`select to_jsonb(t) row from public.${tablename} t order by to_jsonb(t)::text`);}return result;
}
const protectedFunctions=()=>q("select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' and p.proname not in ('current_burrow_frame_photo_v1','read_room_photo_v1','burrow_bootstrap_v2') order by 1");
before(async()=>{
 h=await personalRoomTestDb();({db,query:q,rpc}=h);await h.migrate();
 await db.exec(fs.readFileSync('supabase/migrations/20261027000281_personal_plushie_photo_visibility.sql','utf8'));
 await q("insert into app_config(key,value) values('app_major_update_enabled','true') on conflict(key) do update set value='true'");
 await q('insert into profiles(id) values($1),($2),($3)',[A,B,C]);
 await q('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[A,B]);
 await q("insert into room_photos(id,pair_low,pair_high,owner_id,kind,private_path,updated_by,updated_at) values($1,$2,$2,$2,'frame','qa/solo.jpg',$2,'2026-10-01T00:00:00Z')",[old,A]);
 beforeRows=await q('select * from room_photos order by id');
 beforeData=await protectedData();beforeFunctions=await protectedFunctions();
 await db.exec(`create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
 insert into supabase_migrations.schema_migrations values('20261031000297','fixture',array[]::text[]);
 create schema storage;create table storage.objects(id text);insert into storage.objects values('protected-object');
 create table storage.buckets(id text);insert into storage.buckets values('protected-bucket');
 create schema cron;create table cron.job(id integer,schedule text);insert into cron.job values(1,'*/5 * * * *');`);
 expected=await q("select oid::regprocedure::text signature,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and proname in('read_room_photo_v1','burrow_bootstrap_v2')");
 await assert.rejects(db.exec(frame298Transaction(expected.map(f=>({...f,body:'0'.repeat(32)})))),/Reviewed frame function changed/);
 await db.exec('rollback');
 assert.equal((await q("select to_regprocedure('current_burrow_frame_photo_v1(uuid)') helper"))[0].helper,null);
 const result=(await db.exec(frame298Transaction(expected))).flatMap(x=>x.rows??[]).find(r=>r.verified)?.verified;
 assert.ok(result?.protectedRowsUnchanged);assert.ok(result.existingPermissionsUnchanged);assert.ok(result.unrelatedFunctionsUnchanged);
});
test('exact guarded release records its source and refuses a second application',async()=>{
 const [r]=await q("select statements[1] source from supabase_migrations.schema_migrations where version='20261031000298'");
 assert.equal(r.source,fs.readFileSync(candidate,'utf8'));
 await db.exec('rollback');
 await assert.rejects(db.exec(frame298Transaction(expected)),/Unexpected 298 baseline/);
});
after(()=>db?.close());beforeEach(()=>db.exec('begin'));afterEach(()=>db.exec('rollback'));
const frames=async user=>(await rpc('burrow_bootstrap_v2',[user])).roomPhotos.filter(p=>p.ownerId===A&&p.kind==='frame');
test('current mutual partner sees the same pre-pair Solo frame as the owner',async()=>{
 for(const user of [A,B]){assert.deepEqual((await frames(user)).map(p=>p.id),[old]);assert.equal((await rpc('read_room_photo_v1',[user,old])).path,'qa/solo.jpg');}
});
test('one newest eligible frame per owner, not unordered Solo plus paired rows',async()=>{
 await q("insert into room_photos(id,pair_low,pair_high,owner_id,kind,private_path,updated_by,updated_at) values($1,$2,$3,$2,'frame','qa/current.jpg',$2,'2026-10-31T00:00:00Z')",[current,A,B]);
 for(const user of [A,B])assert.deepEqual((await frames(user)).map(p=>p.id),[current]);
 assert.equal((await rpc('read_room_photo_v1',[B,old])).error,'not_found','older current-room ID is not a partner history API');
});
test('third parties, former and one-way partners cannot read the owner frame',async()=>{
 assert.equal((await rpc('read_room_photo_v1',[C,old])).error,'not_found');
 await q('delete from pairings');await q('insert into pairings(user_id,partner_user_id) values($1,$2)',[B,A]);
 assert.equal((await rpc('read_room_photo_v1',[B,old])).error,'not_found');
 await q('delete from pairings');await q('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[A,C]);
 assert.equal((await rpc('read_room_photo_v1',[B,old])).error,'not_found');
 assert.equal((await rpc('read_room_photo_v1',[C,old])).path,'qa/solo.jpg');
});
test('previous-relationship frame history is not restored as a current room',async()=>{
 await q("insert into room_photos(id,pair_low,pair_high,owner_id,kind,private_path,updated_by,updated_at) values($1,$2,$3,$2,'frame','qa/old-pair.jpg',$2,'2026-10-31T00:00:00Z')",[current,A,C]);
 assert.deepEqual((await frames(B)).map(p=>p.id),[old]);assert.equal((await rpc('read_room_photo_v1',[B,current])).error,'not_found');
});
test('migration never rewrites photo identities, files or upload/financial records',async()=>{
 assert.deepEqual(await q('select * from room_photos order by id'),beforeRows);
 assert.deepEqual(await protectedData(),beforeData,'all existing public table rows remain byte-equivalent as JSON');
 assert.deepEqual(await protectedFunctions(),beforeFunctions,'unrelated RPC definitions and grants remain unchanged');
 for(const name of ['current_burrow_frame_photo_v1(uuid)','burrow_bootstrap_v2(uuid)','read_room_photo_v1(uuid,uuid)']){
  const [p]=await q("select has_function_privilege('anon',$1,'execute') a,has_function_privilege('authenticated',$1,'execute') b,has_function_privilege('service_role',$1,'execute') s from pg_proc where oid=$1::regprocedure",['public.'+name]);assert.equal(p.a,false);assert.equal(p.b,false);assert.equal(p.s,true);
 }
});
