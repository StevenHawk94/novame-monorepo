// Candidate Touch Note v5 release. Separate production authorization required. No business transactions.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const root=path.resolve(import.meta.dirname,'..');
export const version='20261107000314',previous='20261106000313',name='touch_note_v5';
export const source=fs.readFileSync(path.join(root,'supabase/migrations',version+'_'+name+'.sql'),'utf8');
export const digest=createHash('sha256').update(source).digest('hex');
export const changed=['valid_plushie_touch_clip_v1','plushie_touch_state_v4','read_plushie_touch_v4'];
export const added=['valid_plushie_touch_clip_v5','plushie_touch_state_v5','read_plushie_touch_v5'];
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const list=names=>names.map(quote).join(',');
const functions=`select oid,proname,pg_get_functiondef(oid) definition,proacl,proowner,prosecdef,proconfig from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const details=`select oid::regprocedure::text signature,proname name,md5(pg_get_functiondef(oid)) digest,pg_get_functiondef(oid) definition,proacl::text acl,proowner,prosecdef,proconfig from pg_proc where pronamespace='public'::regnamespace and prokind='f' order by oid`;
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in('public'::regnamespace,'auth'::regnamespace,'storage'::regnamespace)
 union all select to_jsonb(p) from pg_policies p where schemaname in('public','auth','storage')`;
const audit=table=>`create temporary table ${table}(name text primary key,n bigint,digest text) on commit drop;
do $audit$declare t record;begin
 for t in select * from touch314_tables loop
 execute format('insert into ${table} select %L,count(*),md5(coalesce(string_agg(v::text,E''\\n'' order by v::text),'''')) from(select to_jsonb(x) v from %I.%I x) rows',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;
end $audit$;`;
export function touch314Transaction(expected=[]){
 return `begin isolation level repeatable read;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow:touch314-release',0));
do $preflight$begin
 if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${previous}' then raise exception 'Unexpected314 baseline';end if;
 if exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in(${list(added)})) then raise exception '314 functions already present';end if;
 ${expected.map(f=>`if md5(pg_get_functiondef(${quote(f.signature)}::regprocedure)) is distinct from ${quote(f.digest)} then raise exception 'Reviewed314 dependency changed';end if;`).join('\n')}
end $preflight$;
create temporary table touch314_tables on commit drop as select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='storage' and tablename in('objects','buckets')) or(schemaname='cron' and tablename='job');
create temporary table touch314_functions on commit drop as ${functions};
create temporary table touch314_security on commit drop as ${security};
${audit('touch314_before')}
${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
${audit('touch314_after')}
do $guard$begin
 if exists((select * from touch314_before except select * from touch314_after) union all(select * from touch314_after except select * from touch314_before)) then raise exception '314 protected rows changed';end if;
 if exists(select * from touch314_functions where proname not in(${list(changed)}) except ${functions}) then raise exception '314 unrelated function changed';end if;
 if (select count(*) from touch314_functions)+${added.length}<>(select count(*) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception '314 unexpected function set';end if;
 if exists(select 1 from touch314_functions b left join pg_proc a using(oid) where a.oid is null or a.proacl is distinct from b.proacl or a.proowner is distinct from b.proowner or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception '314 existing function settings or permissions changed';end if;
 if exists((select v from touch314_security except (${security})) union all((${security}) except select v from touch314_security)) then raise exception '314 table security changed';end if;
 if (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in(${list(added)}))<>${added.length}
 or exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in(${list(added)}) and (has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute')
 or case when proname='valid_plushie_touch_clip_v5' then has_function_privilege('service_role',oid,'execute') else not has_function_privilege('service_role',oid,'execute') end)) then raise exception '314 private function boundary changed';end if;
end $guard$;
insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${quote(source)}]);
select jsonb_build_object('migration',314,'sha256','${digest}','protectedSets',(select count(*) from touch314_before),'protectedDataUnchanged',true,'existingFunctionSettingsAndPermissionsUnchanged',true,'unrelatedFunctionsUnchanged',true,
 'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'digest',md5(pg_get_functiondef(oid)))) from pg_proc where pronamespace='public'::regnamespace and proname in(${list([...changed,...added])}))) verified;
commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const [mode,dir]=process.argv.slice(2);
 assert.ok(dir?.startsWith('/private/tmp/burrow-touch314-release.'));
 assert.equal(fs.readFileSync(path.join(root,'supabase/.temp/project-ref'),'utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(file,value)=>fs.writeFileSync(path.join(dir,file+'.json'),JSON.stringify(value,null,2),{mode:0o600});
 const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file+'.json'),'utf8'));
 const query=sql=>{
  const file=path.join(dir,'query.sql');fs.writeFileSync(file,sql,{mode:0o600});
  const output=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']}));
  return Array.isArray(output)?output:output.rows;
 };
 if(mode==='inspect'){
  const migrations=query('begin read only;select version,name from supabase_migrations.schema_migrations order by version;commit;');
  assert.equal(migrations.at(-1).version,previous);
  const definitions=query('begin read only;'+details+';commit;');
  assert.ok(changed.every(n=>definitions.some(f=>f.name===n)));
  assert.ok(added.every(n=>!definitions.some(f=>f.name===n)));
  save('database-before',{digest,migrations,functions:definitions});
  console.log(JSON.stringify({readOnly:true,latestMigration:previous,sourceHash:digest,savedFunctions:definitions.length}));
 }else if(mode==='apply'){
  const before=read('database-before');assert.equal(before.digest,digest);
  const sql=touch314Transaction(before.functions);
  fs.writeFileSync(path.join(dir,'apply314.sql'),sql,{mode:0o600});
  const result=query(sql).find(row=>row.verified)?.verified;
  assert.ok(result?.protectedDataUnchanged);
  save('database-applied',result);console.log(JSON.stringify(result));
 }else if(mode==='verify'){
  const before=read('database-before'),applied=read('database-applied');
  assert.equal(before.digest,digest);assert.equal(applied.sha256,digest);
  const registered=query(`begin read only;select version,encode(sha256(convert_to(statements[1],'UTF8')),'hex') digest from supabase_migrations.schema_migrations order by version desc limit 1;commit;`)[0];
  assert.equal(registered.version,version);assert.equal(registered.digest,digest);
  const definitions=query('begin read only;'+details+';commit;');
  assert.equal(definitions.length,before.functions.length+3);
  for(const prior of before.functions){
   const next=definitions.find(f=>f.signature===prior.signature);assert.ok(next,prior.signature);
   for(const field of ['acl','proowner','prosecdef','proconfig'])assert.deepEqual(next[field],prior[field],prior.signature+' '+field);
   if(!changed.includes(prior.name))assert.equal(next.digest,prior.digest,prior.signature);
  }
  for(const f of applied.functions)assert.equal(definitions.find(n=>n.signature===f.signature)?.digest,f.digest);
  const permissions=query(`begin read only;select proname name,has_function_privilege('anon',oid,'execute') anon,has_function_privilege('authenticated',oid,'execute') authenticated,has_function_privilege('service_role',oid,'execute') service from pg_proc where pronamespace='public'::regnamespace and proname in(${list(added)});commit;`);
  assert.equal(permissions.length,3);
  for(const f of permissions){assert.equal(f.anon,false);assert.equal(f.authenticated,false);assert.equal(f.service,f.name!=='valid_plushie_touch_clip_v5');}
  const result={migration:314,sourceHash:digest,independentReadOnlyVerification:true,registered,permissions,protectedSets:applied.protectedSets,
   unrelatedFunctionsUnchanged:true,existingFunctionSettingsAndPermissionsUnchanged:true,verifiedAt:new Date().toISOString()};
  save('database-verified',result);console.log(JSON.stringify(result));
 }else throw Error('Use inspect / apply / verify DIR');
}
