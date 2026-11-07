// User explicitly reauthorized the original scope for a fresh 7-day window, BWYHYJ/VPRWNG only.
import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..'),version='20261105000310';
export const test310Source=fs.readFileSync(root+'/supabase/migrations/'+version+'_replace_temporary_test_pair.sql','utf8');
export const test310Pair=['3cdcf395-007a-458e-a42c-0159f42722a5','3eaecb50-42c5-41cd-a687-7cf103fb4cfb'];
export const test310Old=['72e948f4-fb1e-4fb5-a57e-072df6bcfac0','7e46b974-e2d1-4066-89b8-1657591efa0d'];
export const test310Hours=168;
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const functions=`select oid,proname,proacl,prosecdef,proconfig,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const security=`select v from (select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace='public'::regnamespace and relkind in('r','S','v') union all select to_jsonb(p) from pg_policies p where schemaname='public') s`;
export function test310Transaction({pairVersion,constraints,config}){
 assert.match(pairVersion,/^[a-f0-9]{32}$/);assert.ok(constraints?.length>=8);
 const audit=name=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from test310_tables loop
 execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:test310-release',0));
 do $$begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261105000309')
 or (select max(version) from supabase_migrations.schema_migrations)<>'20261105000309' then raise exception 'Unexpected migration baseline';end if;
 ${config?`if exists((select * from burrow_temporary_test_pair except select * from jsonb_populate_recordset(null::burrow_temporary_test_pair,${quote(JSON.stringify(config))}::jsonb)) union all(select * from jsonb_populate_recordset(null::burrow_temporary_test_pair,${quote(JSON.stringify(config))}::jsonb) except select * from burrow_temporary_test_pair)) then raise exception 'Reviewed test configuration changed';end if;`:''}
 if burrow_pair_version_v1('${test310Pair[0]}','${test310Pair[1]}') is distinct from ${quote(pairVersion)} then raise exception 'Reviewed pair version changed';end if;
 ${constraints.map(c=>`if not exists(select 1 from pg_constraint where conrelid=${quote(c.table)}::regclass and conname=${quote(c.name)} and pg_get_constraintdef(oid)=${quote(c.definition)}) then raise exception 'Reviewed permission constraint changed';end if;`).join('\n')}
 end $$;
 create temporary table test310_tables on commit drop as select schemaname,tablename from pg_tables
 where (schemaname='public' and tablename<>'burrow_temporary_test_pair') or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets'));
 create temporary table test310_functions on commit drop as ${functions};
 create temporary table test310_security on commit drop as ${security};
 create temporary table test310_config on commit drop as select * from burrow_temporary_test_pair;
 ${audit('test310_before')}
 ${test310Source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('test310_after')}
 do $guard$begin
 if exists(select * from test310_before except select * from test310_after) or exists(select * from test310_after except select * from test310_before) then raise exception 'Protected rows changed';end if;
 if exists((select * from test310_functions except ${functions}) union all(${functions} except select * from test310_functions)) then raise exception 'Function changed';end if;
 if exists((select * from test310_security except ${security}) union all(${security} except select * from test310_security)) then raise exception 'Existing permissions changed';end if;
 if (select count(*) from burrow_temporary_test_pair)<>5
 or exists(select to_jsonb(t)-'enabled' from test310_config t except select to_jsonb(t)-'enabled' from burrow_temporary_test_pair t where pair_low<>'3cdcf395-007a-458e-a42c-0159f42722a5')
 or exists(select 1 from burrow_temporary_test_pair where pair_low<>'3cdcf395-007a-458e-a42c-0159f42722a5' and enabled)
 or not exists(select 1 from burrow_temporary_test_pair where pair_low='3cdcf395-007a-458e-a42c-0159f42722a5' and pair_high='3eaecb50-42c5-41cd-a687-7cf103fb4cfb' and enabled and pair_version=${quote(pairVersion)} and enabled_at=statement_timestamp() and expires_at=enabled_at+interval '168 hours')
 then raise exception 'Unexpected permission rows';end if;
 if not burrow_test_pair_allowed_v1('${test310Pair[0]}','${test310Pair[1]}') or not burrow_test_pair_allowed_v1('${test310Pair[1]}','${test310Pair[0]}')
 or burrow_test_pair_allowed_v1('${test310Old[0]}','${test310Old[1]}') then raise exception 'Permission boundary failed';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('20261105000310','replace_temporary_test_pair',array[${quote(test310Source)}]);
 select jsonb_build_object('migration',310,'sha256',${quote(createHash('sha256').update(test310Source).digest('hex'))},'protectedSets',(select count(*) from test310_before),'protectedDataUnchanged',true,'allFunctionsUnchanged',true,'allPermissionsUnchanged',true,'oldPairDisabled',true,'newPairAllowedBothDirections',true,'expiresAt',(select expires_at from burrow_temporary_test_pair where pair_low='${test310Pair[0]}')) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-testpair310'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(name,v)=>fs.writeFileSync(`${dir}/${name}.json`,JSON.stringify(v,null,2),{mode:0o600});
 const read=name=>JSON.parse(fs.readFileSync(`${dir}/${name}.json`));
 const digest=createHash('sha256').update(test310Source).digest('hex');
 const query=sql=>{const file=dir+'/query.sql';fs.writeFileSync(file,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;};
 const accounts=()=>query(`begin read only;select p.id,p.invite_code,economic_domain_v1(p.id) domain,has_own_active_plus(p.id) own_plus,burrow_has_plus_v1(p.id) effective_plus,a.partner_user_id,burrow_pair_version_v1(p.id,a.partner_user_id) pair_version,exists(select 1 from pairings b where b.user_id=a.partner_user_id and b.partner_user_id=p.id) mutual from profiles p left join pairings a on a.user_id=p.id where p.id in(${test310Pair.map(quote).join(',')}) order by p.id;commit;`);
 if(mode==='inspect'){
  const rows=accounts();assert.deepEqual(rows.map(r=>r.invite_code),['VPRWNG','BWYHYJ']);assert.ok(rows.every(r=>r.mutual));assert.equal(rows[0].partner_user_id,rows[1].id);assert.equal(rows[1].partner_user_id,rows[0].id);assert.equal(rows[0].pair_version,rows[1].pair_version);
  const constraints=query("begin read only;select conrelid::regclass::text \"table\",conname name,pg_get_constraintdef(oid) definition from pg_constraint where conrelid in('burrow_temporary_test_pair'::regclass,'burrow_test_transfer_admissions'::regclass) order by conrelid,conname;commit;");
  const config=query('begin read only;select * from burrow_temporary_test_pair order by pair_low;commit;');
  const functions=query("begin read only;select oid::regprocedure::text signature,pg_get_functiondef(oid) definition,proacl::text acl from pg_proc where pronamespace='public'::regnamespace and proname in('burrow_test_pair_allowed_v1','burrow_pair_economy_allowed_v1','enforce_economic_transfer_v1');commit;");
  save('database-before',{rows,constraints,config,functions,digest});console.log(JSON.stringify({readOnly:true,codes:rows.map(r=>r.invite_code),mutual:true,hours:test310Hours}));
 }else if(mode==='apply'){
  const b=read('database-before'),qa=read('isolated-passed');assert.equal(qa.digest,digest);assert.equal(qa.passed,true);assert.equal(b.digest,digest);assert.deepEqual(accounts().map(({own_plus,effective_plus,...r})=>r),b.rows.map(({own_plus,effective_plus,...r})=>r));
  const r=query(test310Transaction({pairVersion:b.rows[0].pair_version,constraints:b.constraints,config:b.config})).find(r=>r.verified)?.verified;assert.ok(r?.protectedDataUnchanged);save('database-applied',r);console.log(JSON.stringify(r));
 }else if(mode==='verify'){
  const b=read('database-before'),rows=accounts();assert.deepEqual(rows.map(({effective_plus,...r})=>r),b.rows.map(({effective_plus,...r})=>r));
  const result=query(`begin read only;select jsonb_build_object('sha256',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='${version}'),'latestMigration',(select max(version) from supabase_migrations.schema_migrations),
   'config',(select jsonb_agg(to_jsonb(t) order by pair_low) from burrow_temporary_test_pair t),
   'allowed',burrow_test_pair_allowed_v1('${test310Pair[0]}','${test310Pair[1]}'),'reverseAllowed',burrow_test_pair_allowed_v1('${test310Pair[1]}','${test310Pair[0]}'),
   'oldAllowed',burrow_test_pair_allowed_v1('${test310Old[0]}','${test310Old[1]}'),
   'tables',(select jsonb_agg(jsonb_build_object('name',relname,'rls',relrowsecurity,'anon',has_table_privilege('anon',oid,'select,insert,update,delete'),'authenticated',has_table_privilege('authenticated',oid,'select,insert,update,delete'),'serviceWrite',has_table_privilege('service_role',oid,'insert,update,delete'))) from pg_class where oid in('burrow_temporary_test_pair'::regclass,'burrow_test_transfer_admissions'::regclass)),
   'rpc',(select jsonb_agg(jsonb_build_object('name',proname,'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in('burrow_test_pair_allowed_v1','burrow_pair_economy_allowed_v1'))) verified;commit;`)[0].verified;
  assert.equal(result.sha256,digest);assert.equal(result.latestMigration,version);assert.equal(result.allowed,true);assert.equal(result.reverseAllowed,true);assert.equal(result.oldAllowed,false);assert.equal(result.config.length,5);
  const current=result.config.find(t=>t.pair_low===test310Pair[0]);assert.equal(current.enabled,true);assert.equal(Date.parse(current.expires_at)-Date.parse(current.enabled_at),test310Hours*3600_000);assert.ok(result.config.filter(t=>t!==current).every(t=>!t.enabled));
  for(const t of result.tables){assert.equal(t.rls,true);assert.equal(t.anon,false);assert.equal(t.authenticated,false);assert.equal(t.serviceWrite,false);}
  for(const f of result.rpc){assert.equal(f.anon,false);assert.equal(f.authenticated,false);assert.equal(f.service,true);}
  save('database-verified',{...result,rows,verifiedAt:new Date().toISOString()});console.log(JSON.stringify({migration:310,codes:rows.map(r=>r.invite_code),allowedBothDirections:true,oldPairDisabled:true,newWindowHours:test310Hours,ownPlusUnchanged:rows.map(r=>r.own_plus)}));
 }else throw Error('Use inspect/apply/verify');
}
