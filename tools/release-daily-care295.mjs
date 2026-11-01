// User-authorized migration 295. Protect existing rows, ACLs and unrelated code.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..'),version='20261030000295',name='daily_room_care';
const source=fs.readFileSync(`${root}/supabase/migrations/${version}_${name}.sql`,'utf8');
const quote=s=>"'"+s.replaceAll("'","''")+"'",hash=(s,alg='sha256')=>createHash(alg).update(s).digest('hex');
const allowed=['room_care_state_v2','complete_room_care_v2'];
const functions=`select oid,proname,proargtypes::text args,proacl,prosecdef,proconfig,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
export function care295Transaction(expected){
 assert.equal(expected?.length,2);assert.deepEqual(new Set(expected.map(f=>f.signature.split('(')[0])),new Set(allowed));
 const audit=table=>`create temporary table ${table}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from care295_tables loop
 execute format('insert into ${table} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:care295-release',0));
 do $$begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261030000294')
 or exists(select 1 from supabase_migrations.schema_migrations where version>='${version}') then raise exception 'Unexpected migration baseline';end if;
 ${expected.map(f=>`if not exists(select 1 from pg_proc where oid=${quote(f.signature)}::regprocedure and md5(prosrc)=${quote(f.body)}) then raise exception 'Reviewed function changed';end if;`).join('\n')}
 end $$;
 create temporary table care295_tables on commit drop as select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets'));
 create temporary table care295_functions on commit drop as ${functions};
 create temporary table care295_security on commit drop as select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in('public'::regnamespace)
 union all select to_jsonb(p) from pg_policies p where schemaname='public';
 ${audit('care295_before')}
 ${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('care295_after')}
 do $guard$begin
 if exists(select * from care295_before except select * from care295_after) or exists(select * from care295_after except select * from care295_before) then raise exception 'Protected rows changed';end if;
 if exists(select * from care295_functions where proname not in(${allowed.map(quote).join(',')}) except ${functions}) then raise exception 'Unrelated function changed';end if;
 if (select count(*) from care295_functions)+1<>(select count(*) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception 'Unexpected function set';end if;
 if exists(select 1 from care295_functions b join pg_proc a using(oid) where a.proacl is distinct from b.proacl or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception 'Existing function security changed';end if;
 if exists(select v from care295_security except(select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) from pg_class where relnamespace='public'::regnamespace union all select to_jsonb(p) from pg_policies p where schemaname='public')) then raise exception 'Existing table security changed';end if;
 if has_function_privilege('anon','room_care_used_daily_v3(uuid,uuid,text,date)','execute') or has_function_privilege('authenticated','room_care_used_daily_v3(uuid,uuid,text,date)','execute') or has_function_privilege('service_role','room_care_used_daily_v3(uuid,uuid,text,date)','execute') then raise exception 'Private helper leaked';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${quote(source)}]);
 select jsonb_build_object('migration',295,'sha256','${hash(source)}','protectedSets',(select count(*) from care295_before),'protectedRowsUnchanged',true,'unrelatedFunctionsUnchanged',true,'existingPermissionsUnchanged',true) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-care295.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(file,v)=>fs.writeFileSync(`${dir}/${file}.json`,JSON.stringify(v,null,2),{mode:0o600});
 function query(sql){const file=dir+'/query.sql';fs.writeFileSync(file,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;}
 if(mode==='inspect'){
  const rows=query(`begin read only;select oid::regprocedure::text signature,md5(prosrc) body,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and proname in(${allowed.map(quote).join(',')});commit;`);
  assert.equal(rows.length,2);assert.ok(rows.find(r=>r.signature.startsWith('complete_room_care_v2(')).definition.includes('economic_date_at_v2(p_user_id)'));
  save('database-before',{digest:hash(source),functions:rows});console.log(JSON.stringify({readOnly:true,reviewedFunctions:rows.map(r=>({signature:r.signature,body:r.body}))}));
 }else if(mode==='apply'){
  const before=JSON.parse(fs.readFileSync(dir+'/database-before.json'));assert.equal(before.digest,hash(source));
  const result=query(care295Transaction(before.functions)).find(r=>r.verified)?.verified;assert.ok(result?.protectedRowsUnchanged);save('database-applied',result);console.log(JSON.stringify(result));
 }else if(mode==='verify'){
  const result=query(`begin read only;select jsonb_build_object('digest',(select md5(statements[1]) from supabase_migrations.schema_migrations where version='${version}'),
   'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'body',md5(prosrc),'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in('room_care_state_v2','complete_room_care_v2','room_care_used_daily_v3'))) verified;commit;`)[0].verified;
  assert.equal(result.digest,hash(source,'md5'));assert.equal(result.functions.length,3);for(const f of result.functions){assert.equal(f.anon,false);assert.equal(f.authenticated,false);assert.equal(f.service,!f.signature.startsWith('room_care_used_daily_v3('));}
  save('database-verified',{...result,verifiedAt:new Date().toISOString()});console.log(JSON.stringify({migration:295,recorded:true,serviceOnlyRpc:true,helperPrivate:true}));
 }else throw Error('Use inspect / apply / verify');
}
