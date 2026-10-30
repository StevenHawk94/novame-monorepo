// Guarded SQL generator; explicit CLI modes added after user authorization to
// release pending migration 291/API AFTER the core-entry performance checks.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const source=fs.readFileSync(new URL('../supabase/migrations/20261029000291_device_economic_calendar.sql',import.meta.url),'utf8');
const reviewed=JSON.parse(fs.readFileSync(new URL('./fixtures/economic-calendar291-reviewed-functions.json',import.meta.url))).rows;
export const calendar291Consumers=[...new Set([...reviewed.map(r=>r.signature.split('(')[0]),'room_care_state_v2'])];
const quote=s=>"'"+s.replaceAll("'","''")+"'";
export function calendar291Transaction(expected){
 assert.equal(expected?.length,calendar291Consumers.length,'All reviewed consumer signatures/digests required');
 assert.deepEqual(new Set(expected.map(r=>r.signature.split('(')[0])),new Set(calendar291Consumers));
 const audit=name=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from calendar291_tables loop
 execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:calendar291-release',0));
 do $$begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261029000290')
 or exists(select 1 from supabase_migrations.schema_migrations where version>='20261029000291') then raise exception 'Unexpected calendar migration baseline';end if;
 ${expected.map(f=>`if not exists(select 1 from pg_proc where oid=${quote(f.signature)}::regprocedure and md5(pg_get_functiondef(oid))=${quote(f.digest)}) then raise exception 'Reviewed calendar consumer changed';end if;`).join('\n')}
 end $$;
 create temporary table calendar291_tables on commit drop as select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job');
 create temporary table calendar291_functions on commit drop as select oid,proname,proacl,prosecdef,proconfig,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and prokind='f';
 create temporary table calendar291_security on commit drop as select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace='public'::regnamespace and relkind in('r','S','v')
 union all select to_jsonb(p) from pg_policies p where schemaname='public';
 ${audit('calendar291_before')}
 ${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('calendar291_after')}
 do $guard$begin
 if exists(select * from calendar291_before except select * from calendar291_after)
 or exists(select * from calendar291_after except select * from calendar291_before) then raise exception 'Protected calendar data changed';end if;
 if exists(select oid,definition from calendar291_functions where proname not in(${calendar291Consumers.map(quote).join(',')}) except select oid,pg_get_functiondef(oid) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception 'Unrelated calendar function changed';end if;
 if exists(select 1 from calendar291_functions b join pg_proc a using(oid) where a.proacl is distinct from b.proacl or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception 'Existing calendar function security changed';end if;
 if exists(select v from calendar291_security except(select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) from pg_class where relnamespace='public'::regnamespace and relkind in('r','S','v') union all select to_jsonb(p) from pg_policies p where schemaname='public')) then raise exception 'Existing calendar table security changed';end if;
 if exists(select 1 from account_economic_calendar_changes where changed_at<>'-infinity'::timestamptz or hold_until is not null) then raise exception 'Deployment cannot change phone zones';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('20261029000291','device_economic_calendar',array[${quote(source)}]);
 select jsonb_build_object('migration','20261029000291','protectedSets',(select count(*) from calendar291_before),'protectedDataUnchanged',true,'existingPermissionsUnchanged',true,'unrelatedFunctionsUnchanged',true,'deploymentZoneChanges',0) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const [mode,dir]=process.argv.slice(2),root=path.resolve(import.meta.dirname,'..');
 assert.ok(dir?.startsWith('/private/tmp/burrow-calendar291.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const hash=createHash('sha256').update(source).digest('hex');
 assert.equal(hash,'8a378fa39e498fc0b59a9feb226871f1ff9349ca338a50799429128f84499324');
 const save=(name,value)=>fs.writeFileSync(`${dir}/${name}.json`,JSON.stringify(value,null,2),{mode:0o600});
 const query=sql=>{const file=dir+'/query.sql';fs.writeFileSync(file,sql,{mode:0o600});
  const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;};
 if(mode==='inspect'){
  const result=query(`begin read only;select jsonb_build_object('migrations',(select jsonb_agg(version order by version) from supabase_migrations.schema_migrations where version>='20261028000285'),
   'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'digest',md5(pg_get_functiondef(oid)),'definition',pg_get_functiondef(oid))) from pg_proc where pronamespace='public'::regnamespace and proname in(${calendar291Consumers.map(quote).join(',')}))) inspection;commit;`)[0].inspection;
  assert.ok(result.migrations.includes('20261029000290'));assert.ok(!result.migrations.some(v=>v>='20261029000291'));
  assert.equal(result.functions.length,calendar291Consumers.length);save('before',{...result,sha256:hash});
  console.log(JSON.stringify({readOnly:true,sha256:hash,migrations:result.migrations,reviewedConsumerCount:result.functions.length}));
 }else if(mode==='apply'){
  const before=JSON.parse(fs.readFileSync(dir+'/before.json'));assert.equal(before.sha256,hash);
  const result=query(calendar291Transaction(before.functions)).find(r=>r.verified)?.verified;
  assert.equal(result?.protectedDataUnchanged,true);save('applied',result);console.log(JSON.stringify(result));
 }else if(mode==='verify'){
  const names=['economic_date_at_v2','economic_calendar_state_v2','economic_day_floor_v2','sync_device_economic_calendar_v2'];
  const result=query(`begin read only;select jsonb_build_object('recorded',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='20261029000291'),
   'permissions',(select jsonb_agg(jsonb_build_object('name',proname,'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in(${names.map(quote).join(',')})),
   'tables',(select jsonb_agg(jsonb_build_object('name',relname,'rls',relrowsecurity,'anon',has_table_privilege('anon',oid,'select'),'authenticated',has_table_privilege('authenticated',oid,'select'),'serviceWrite',has_table_privilege('service_role',oid,'insert,update,delete'))) from pg_class where relnamespace='public'::regnamespace and relname in('account_economic_calendar_changes','love_note_economic_usage')))
   verified;commit;`)[0].verified;
  assert.equal(result.recorded,hash);assert.equal(result.permissions.length,names.length);
  for(const p of result.permissions){assert.equal(p.anon,false);assert.equal(p.authenticated,false);assert.equal(p.service,true);}
  assert.equal(result.tables.length,2);for(const t of result.tables){assert.equal(t.rls,true);assert.equal(t.anon,false);assert.equal(t.authenticated,false);assert.equal(t.serviceWrite,false);}
  save('verified',result);console.log(JSON.stringify(result));
 }else throw Error('Use inspect / apply / verify');
}
