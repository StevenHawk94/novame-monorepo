// User authorization: 2026-10-29, deploy notification 290 + corresponding API
// after isolated verification. No user transactions, sends, rewards or App release.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..'),version='20261029000290',name='notification_preferences';
const source=fs.readFileSync(`${root}/supabase/migrations/${version}_${name}.sql`,'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex'),hash=sha(source),quote=s=>"'"+s.replaceAll("'","''")+"'";
const changed=['system_notification_context_v1','adventure_reminder_eligible_v1','prepare_system_notifications_v1'];
export function notification290Transaction(expected=[]){
 const audit=table=>`create temporary table ${table}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin
 for t in select schemaname,tablename from pg_tables where (schemaname='public' and tablename not in('notification_preferences','notification_preference_receipts','notification_preferences_policy')) or(schemaname='auth' and tablename='users') loop
 execute format('insert into ${table} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:notification290-release',0));
 do $$begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261029000289')
 or exists(select 1 from supabase_migrations.schema_migrations where version>='${version}') then raise exception 'Unexpected notification migration baseline';end if;
 ${expected.map(f=>`if not exists(select 1 from pg_proc where oid=${quote(f.signature)}::regprocedure and md5(pg_get_functiondef(oid))=${quote(f.digest)}) then raise exception 'Reviewed notification function changed';end if;`).join('\n')}
 end $$;
 create temporary table notification_release_functions on commit drop as select oid,proname,prosrc,proacl,prosecdef,proconfig,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and prokind='f';
 create temporary table notification_release_security on commit drop as
 select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace='public'::regnamespace and relkind in('r','S','v')
 union all select to_jsonb(p) from pg_policies p where schemaname='public';
 ${audit('notification_release_before')}
 ${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('notification_release_after')}
 do $guard$begin
 if exists(select * from notification_release_before except select * from notification_release_after)
 or exists(select * from notification_release_after except select * from notification_release_before) then raise exception 'Protected notification release data changed';end if;
 if exists(select oid,definition from notification_release_functions where proname not in(${changed.map(quote).join(',')}) except select oid,pg_get_functiondef(oid) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception 'Unrelated function changed';end if;
 if exists(select 1 from notification_release_functions b join pg_proc a using(oid) where b.proname not in(${changed.map(quote).join(',')}) and(a.proacl is distinct from b.proacl or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig)) then raise exception 'Unrelated function security changed';end if;
 if not exists(select 1 from notification_release_functions b join pg_proc a using(oid) where b.proname='system_notification_context_v1' and a.proname='system_notification_context_before_preferences_v1' and a.prosrc=b.prosrc and a.prosecdef=b.prosecdef and a.proconfig=b.proconfig) then raise exception 'Previous Touch/Game/Nudge context delegate changed';end if;
 if exists(select v from notification_release_security except(select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) from pg_class where relnamespace='public'::regnamespace and relkind in('r','S','v') union all select to_jsonb(p) from pg_policies p where schemaname='public')) then raise exception 'Existing table security changed';end if;
 if exists(select 1 from notification_preferences) or exists(select 1 from notification_preference_receipts) then raise exception 'Deployment must not configure user settings';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${quote(source)}]);
 select jsonb_build_object('migration','${version}','protectedSets',(select count(*) from notification_release_before),'protectedDataUnchanged',true,'existingTablePermissionsUnchanged',true,'unrelatedFunctionsUnchanged',true,'previousContextPreserved',true,'userSettingsWritten',0) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-notification290.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(n,v)=>fs.writeFileSync(`${dir}/${n}.json`,JSON.stringify(v,null,2),{mode:0o600});
 function query(sql){const f=dir+'/query.sql';fs.writeFileSync(f,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',f],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;}
 if(mode==='inspect'){
  const result=query(`begin read only;select jsonb_build_object('functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'digest',md5(pg_get_functiondef(oid)),'definition',pg_get_functiondef(oid),'acl',proacl)) from pg_proc where pronamespace='public'::regnamespace and proname in(${changed.map(quote).join(',')})),
   'migrations',(select jsonb_agg(version order by version) from supabase_migrations.schema_migrations where version>='20261028000285'),
   'newTablesAbsent',to_regclass('public.notification_preferences') is null) inspection;commit;`)[0].inspection;
  assert.equal(result.functions.length,3);assert.ok(result.migrations.includes('20261029000289'));assert.ok(!result.migrations.some(v=>v>='20261029000290'));assert.equal(result.newTablesAbsent,true);
  save('before',{...result,sha256:hash});console.log(JSON.stringify({readOnly:true,sha256:hash,migrations:result.migrations,functions:result.functions.map(({signature,digest})=>({signature,digest}))}));
 }else if(mode==='apply'){
  const before=JSON.parse(fs.readFileSync(dir+'/before.json'));assert.equal(before.sha256,hash);
  const result=query(notification290Transaction(before.functions)).find(r=>r.verified)?.verified;assert.ok(result?.protectedDataUnchanged);save('applied',result);console.log(JSON.stringify(result));
 }else if(mode==='verify'){
  const result=query(`begin read only;select jsonb_build_object('recorded',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='${version}'),
   'permissions',(select jsonb_agg(jsonb_build_object('name',proname,'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in('notification_preferences_v1','system_notification_context_v1')),
   'privateTables',(select jsonb_agg(jsonb_build_object('name',relname,'rls',relrowsecurity,'anon',has_table_privilege('anon',oid,'select'),'authenticated',has_table_privilege('authenticated',oid,'select'))) from pg_class where relnamespace='public'::regnamespace and relname in('notification_preferences','notification_preference_receipts','notification_preferences_policy')),
   'wrapperExists',to_regprocedure('public.system_notification_context_before_preferences_v1(uuid,text,jsonb)') is not null) verified;commit;`)[0].verified;
  assert.equal(result.recorded,hash);assert.equal(result.permissions.length,2);for(const p of result.permissions){assert.equal(p.anon,false);assert.equal(p.authenticated,false);assert.equal(p.service,true);}
  assert.equal(result.privateTables.length,3);for(const t of result.privateTables){assert.equal(t.rls,true);assert.equal(t.anon,false);assert.equal(t.authenticated,false);}assert.equal(result.wrapperExists,true);
  save('verified',result);console.log(JSON.stringify(result));
 }else throw Error('Use inspect / apply / verify');
}
