const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
async function fixture(){
 const file=path.resolve('tools/test-surprise-animation309-database.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));
 let code=fs.readFileSync(file,'utf8').split('after(async()=>db?.close())')[0];
 code=code.replace("const {test,before,after,beforeEach,afterEach}=require('node:test'),assert=require('node:assert/strict');","let setup;const before=fn=>{setup=fn;};const assert=require('node:assert/strict');");
 code=code.replace("await db.exec(fs.readFileSync('supabase/migrations/20261105000309_surprise_animation_templates.sql','utf8'));",'');
 m._compile(code+'\nmodule.exports={setup,getDB:()=>db,pay};',file);await m.exports.setup();const db=m.exports.getDB();await m.exports.pay();
 await db.exec("alter function public.burrow_surprise_history_v1(uuid,text,timestamptz,uuid) set search_path=public;alter function public.read_burrow_surprises_v1(uuid,uuid,boolean) set search_path=public;alter function public.read_burrow_surprises_v1(uuid,uuid,boolean) set statement_timeout='7s';create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations values('20261104000308','fixture',array[]::text[]);create schema cron;create table cron.job(id integer,schedule text);insert into cron.job values(1,'25 * * * *');");
 return db;
}
test('exact309 guarded transaction preserves old rows, security and reader settings, and registers exact source',async()=>{
 const db=await fixture();try{
  const {animation309Transaction,digest}=await import('./release-surprise-animation309.mjs');
  const before=(await db.query("select oid::regprocedure::text signature,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and prokind='f'")).rows;
  const result=(await db.exec(animation309Transaction(before))).flatMap(x=>x.rows??[]).find(x=>x.verified)?.verified;
  assert.equal(result.sha256,digest);for(const k of ['protectedDataUnchanged','existingPermissionsUnchanged','unrelatedFunctionsUnchanged','historicalAnimationZero'])assert.equal(result[k],true);
  const f=(await db.query("select proconfig from pg_proc where oid='read_burrow_surprises_v1(uuid,uuid,boolean)'::regprocedure")).rows[0];assert.deepEqual(f.proconfig,['search_path=public','statement_timeout=7s']);
  assert.equal((await db.query('select animation_id from burrow_surprises')).rows[0].animation_id,0);
  await assert.rejects(db.exec(animation309Transaction()),/Unexpected309 baseline/);await db.exec('rollback');
 }finally{await db.close();}
});
for(const [mutation,reason]of [
 ["update wallets set carrot_balance=carrot_balance+1;",/protected rows changed/],
 ["grant select on wallets to authenticated;",/existing table security changed/],
 ["alter function read_burrow_surprises_v1(uuid,uuid,boolean) set search_path=public,pg_temp;",/existing function security changed/],
 ["grant execute on function pay_burrow_surprise_animation_v1(uuid,uuid,text,uuid,text,integer,text,integer,integer) to authenticated;",/private helpers exposed/],
])test('309 production guard rolls back unapproved mutation: '+mutation,async()=>{
 const db=await fixture();try{const {animation309Transaction}=await import('./release-surprise-animation309.mjs');
  await assert.rejects(db.exec(animation309Transaction().replace("notify pgrst,'reload schema';",mutation+"notify pgrst,'reload schema';")),reason);await db.exec('rollback');
  assert.equal((await db.query("select count(*)::int n from information_schema.columns where table_name='burrow_surprises' and column_name='animation_id'")).rows[0].n,0);
  assert.equal((await db.query('select sum(carrot_balance)::int n from wallets')).rows[0].n,1700);
 }finally{await db.close();}
});
test('309 guard rejects dependency drift before changing schema',async()=>{
 const db=await fixture();try{const {animation309Transaction}=await import('./release-surprise-animation309.mjs');await assert.rejects(db.exec(animation309Transaction([{signature:'read_burrow_surprises_v1(uuid,uuid,boolean)',body:'wrong'}])),/Reviewed309 dependency changed/);await db.exec('rollback');}finally{await db.close();}
});
