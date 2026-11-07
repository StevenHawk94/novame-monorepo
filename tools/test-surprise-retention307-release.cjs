const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
async function fixture(){
 const file=path.resolve('tools/test-surprise-retention307-database.cjs'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));
 let code=fs.readFileSync(file,'utf8').split('after(async()=>db?.close())')[0];
 code=code.replace("const {test,before,after,beforeEach,afterEach}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');","let setup;const before=fn=>{setup=fn;};const assert=require('node:assert/strict'),fs=require('node:fs');");
 code=code.replace("await db.exec(sql('20261104000307_surprise_history_retention'));",'');
 m._compile(code+'\nmodule.exports={setup,getDB:()=>db,seed};',file);await m.exports.setup();const db=m.exports.getDB();await m.exports.seed();
 await db.exec("create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations values('20261103000306','fixture',array[]::text[]);create schema cron;create table cron.job(id integer,schedule text);insert into cron.job values(1,'25 * * * *');");
 return db;
}
test('exact 307 production wrapper preserves every old column/row, existing permissions and immutable settlement',async()=>{
 const db=await fixture();try{
  const {retention307Transaction,digest}=await import('./release-surprise-retention307.mjs');
  const before=(await db.query("select oid::regprocedure::text signature,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and prokind='f'")).rows;
  const out=await db.exec(retention307Transaction(before)),result=out.flatMap(x=>x.rows??[]).find(x=>x.verified)?.verified;
  assert.equal(result.sha256,digest);assert.ok(result.protectedDataUnchanged);assert.ok(result.existingPermissionsUnchanged);assert.ok(result.unrelatedFunctionsUnchanged);assert.ok(result.historicalMediaUntouched);assert.equal(result.scheduledScopes,1);
  assert.equal((await db.query('select count(*)::int n from burrow_surprises where history_overflow_at is not null or history_deleted_at is not null')).rows[0].n,0);
  await assert.rejects(db.exec(retention307Transaction()),/Unexpected 307 baseline/);await db.exec('rollback');
 }finally{await db.close();}
});
for(const [mutation,expected]of [["update wallets set carrot_balance=carrot_balance+1;",/protected rows changed/],["grant select on wallets to authenticated;",/existing table security changed/]])test('production wrapper rolls back an unapproved mutation: '+mutation,async()=>{
 const db=await fixture();try{
  const {retention307Transaction}=await import('./release-surprise-retention307.mjs');
  const injected=retention307Transaction().replace("notify pgrst,'reload schema';",mutation+"notify pgrst,'reload schema';");
  await assert.rejects(db.exec(injected),expected);await db.exec('rollback');
  assert.equal((await db.query("select count(*)::int n from information_schema.columns where table_name='burrow_surprises' and column_name='history_overflow_at'")).rows[0].n,0);
  assert.equal((await db.query('select sum(carrot_balance)::int n from wallets')).rows[0].n,2000);
 }finally{await db.close();}
});
test('production wrapper rejects a dependency that changed after read-only review',async()=>{
 const db=await fixture();try{
  const {retention307Transaction}=await import('./release-surprise-retention307.mjs');
  await assert.rejects(db.exec(retention307Transaction([{signature:'burrow_surprise_history_v1(uuid,text,timestamptz,uuid)',body:'wrong'}])),/Reviewed 307 dependency changed/);await db.exec('rollback');
 }finally{await db.close();}
});
