// Only the explicitly approved replacement. No API/App deployment or user writes.
import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import path from 'node:path';import {pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const file=new URL('../supabase/migrations/20261030000294_replace_temporary_test_pair.sql',import.meta.url);
export const test294Source=fs.readFileSync(file,'utf8');
export const test294Pair=['08bf6e16-663e-465a-9641-1327a37cacb9','36b75655-a89b-45dd-b232-a35db4efe502'];
export const test294Old=['36b75655-a89b-45dd-b232-a35db4efe502','4d95e1b8-09e9-4904-aaaa-5e564dabb603'];
export const test294Expiry='2026-11-04T16:29:48.916233Z';
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const functions=`select oid,proname,proacl,prosecdef,proconfig,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const security=`select v from (select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace='public'::regnamespace and relkind in('r','S','v') union all select to_jsonb(p) from pg_policies p where schemaname='public') s`;
export function test294Transaction({pairVersion,constraints}){
 assert.match(pairVersion,/^[a-f0-9]{32}$/);assert.ok(constraints?.length>=8);
 const audit=name=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from test294_tables loop
 execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:test294-release',0));
 do $$begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261030000293')
 or exists(select 1 from supabase_migrations.schema_migrations where version>='20261030000294') then raise exception 'Unexpected migration baseline';end if;
 if burrow_pair_version_v1('${test294Pair[0]}','${test294Pair[1]}') is distinct from ${quote(pairVersion)} then raise exception 'Reviewed pair version changed';end if;
 ${constraints.map(c=>`if not exists(select 1 from pg_constraint where conrelid=${quote(c.table)}::regclass and conname=${quote(c.name)} and pg_get_constraintdef(oid)=${quote(c.definition)}) then raise exception 'Reviewed permission constraint changed';end if;`).join('\n')}
 end $$;
 create temporary table test294_tables on commit drop as select schemaname,tablename from pg_tables
 where (schemaname='public' and tablename<>'burrow_temporary_test_pair') or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job');
 create temporary table test294_functions on commit drop as ${functions};
 create temporary table test294_security on commit drop as ${security};
 create temporary table test294_config on commit drop as select * from burrow_temporary_test_pair;
 ${audit('test294_before')}
 ${test294Source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('test294_after')}
 do $guard$begin
 if exists(select * from test294_before except select * from test294_after) or exists(select * from test294_after except select * from test294_before) then raise exception 'Protected rows changed';end if;
 if exists((select * from test294_functions except ${functions}) union all(${functions} except select * from test294_functions)) then raise exception 'Function changed';end if;
 if exists((select * from test294_security except ${security}) union all(${security} except select * from test294_security)) then raise exception 'Existing permissions changed';end if;
 if (select count(*) from burrow_temporary_test_pair)<>2
 or exists(select to_jsonb(t)-'enabled' from test294_config t except select to_jsonb(t)-'enabled' from burrow_temporary_test_pair t where pair_low='${test294Old[0]}' and pair_high='${test294Old[1]}')
 or exists(select 1 from burrow_temporary_test_pair where pair_low='${test294Old[0]}' and enabled)
 or not exists(select 1 from burrow_temporary_test_pair where pair_low='${test294Pair[0]}' and pair_high='${test294Pair[1]}' and enabled and pair_version=${quote(pairVersion)} and enabled_at=statement_timestamp() and expires_at=${quote(test294Expiry)}::timestamptz)
 then raise exception 'Unexpected permission rows';end if;
 if not burrow_test_pair_allowed_v1('${test294Pair[0]}','${test294Pair[1]}') or not burrow_test_pair_allowed_v1('${test294Pair[1]}','${test294Pair[0]}')
 or burrow_test_pair_allowed_v1('${test294Old[0]}','${test294Old[1]}') then raise exception 'Permission boundary failed';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('20261030000294','replace_temporary_test_pair',array[${quote(test294Source)}]);
 select jsonb_build_object('migration',294,'sha256',${quote(createHash('sha256').update(test294Source).digest('hex'))},'protectedSets',(select count(*) from test294_before),'protectedDataUnchanged',true,'allFunctionsUnchanged',true,'allPermissionsUnchanged',true,'oldPairDisabled',true,'newPairAllowedBothDirections',true,'expiresAt',(select expires_at from burrow_temporary_test_pair where pair_low='${test294Pair[0]}')) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const root=path.resolve(import.meta.dirname,'..'),[mode,dir]=process.argv.slice(2),version='20261030000294';
 assert.ok(dir?.startsWith('/private/tmp/burrow-test294.'));assert.ok(fs.statSync(dir).isDirectory());
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const digest=createHash('sha256').update(test294Source).digest('hex');
 const save=(name,value)=>fs.writeFileSync(`${dir}/${name}.json`,JSON.stringify(value,null,2),{mode:0o600});
 function query(sql){const file=dir+'/release-query.sql';fs.writeFileSync(file,sql,{mode:0o600});
  const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;}
 const accounts=()=>query(`begin read only;select p.id,p.invite_code,economic_domain_v1(p.id) domain,has_own_active_plus(p.id) own_plus,burrow_has_plus_v1(p.id) effective_plus,
 a.partner_user_id,burrow_pair_version_v1(p.id,a.partner_user_id) pair_version,
 exists(select 1 from pairings b where b.user_id=a.partner_user_id and b.partner_user_id=p.id) mutual
 from profiles p left join pairings a on a.user_id=p.id where p.id in('${test294Pair[0]}','${test294Pair[1]}') order by p.id;commit;`);
 if(mode==='inspect'){
  const rows=accounts();assert.deepEqual(rows.map(r=>r.invite_code),['YZEN9D','88US9W']);assert.ok(rows.every(r=>r.mutual));
  assert.equal(rows[0].partner_user_id,rows[1].id);assert.equal(rows[1].partner_user_id,rows[0].id);
  assert.equal(rows[0].pair_version,'2ae2af2d8d6698a2c950e0d09aaba300');assert.equal(rows[0].pair_version,rows[1].pair_version);
  const constraints=query(`begin read only;select conrelid::regclass::text "table",conname name,pg_get_constraintdef(oid) definition from pg_constraint where conrelid in('burrow_temporary_test_pair'::regclass,'burrow_test_transfer_admissions'::regclass) order by conrelid,conname;commit;`);
  assert.equal(constraints.length,11);save('database-before',{digest,rows,constraints});console.log(JSON.stringify({readOnly:true,accounts:rows.map(r=>({code:r.invite_code,domain:r.domain,ownPlus:r.own_plus})),reviewedConstraints:constraints.length}));
 }else if(mode==='apply'){
  const before=JSON.parse(fs.readFileSync(dir+'/database-before.json'));assert.equal(before.digest,digest);assert.deepEqual(accounts(),before.rows);
  const result=query(test294Transaction({pairVersion:before.rows[0].pair_version,constraints:before.constraints})).find(r=>r.verified)?.verified;
  assert.ok(result?.protectedDataUnchanged);save('database-applied',result);console.log(JSON.stringify(result));
 }else if(mode==='verify'){
  const before=JSON.parse(fs.readFileSync(dir+'/database-before.json')),rows=accounts();assert.deepEqual(rows.map(({effective_plus,...r})=>r),before.rows.map(({effective_plus,...r})=>r));
  const result=query(`begin read only;select jsonb_build_object('digest',(select md5(statements[1]) from supabase_migrations.schema_migrations where version='${version}'),
  'config',(select jsonb_agg(to_jsonb(t) order by pair_low) from burrow_temporary_test_pair t),
  'realSameDomain',same_economic_domain_v1('${test294Pair[0]}','${test294Pair[1]}'),
  'allowed',burrow_test_pair_allowed_v1('${test294Pair[0]}','${test294Pair[1]}'),
  'reverseAllowed',burrow_test_pair_allowed_v1('${test294Pair[1]}','${test294Pair[0]}'),
  'oldAllowed',burrow_test_pair_allowed_v1('${test294Old[0]}','${test294Old[1]}'),
  'tables',(select jsonb_agg(jsonb_build_object('name',relname,'rls',relrowsecurity,'anon',has_table_privilege('anon',oid,'select,insert,update,delete'),'authenticated',has_table_privilege('authenticated',oid,'select,insert,update,delete'),'serviceWrite',has_table_privilege('service_role',oid,'insert,update,delete'))) from pg_class where oid in('burrow_temporary_test_pair'::regclass,'burrow_test_transfer_admissions'::regclass)),
  'rpc',(select jsonb_agg(jsonb_build_object('name',proname,'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in('burrow_test_pair_allowed_v1','burrow_pair_economy_allowed_v1'))) verified;commit;`)[0].verified;
  assert.equal(result.digest,createHash('md5').update(test294Source).digest('hex'));assert.equal(result.allowed,true);assert.equal(result.reverseAllowed,true);assert.equal(result.oldAllowed,false);assert.equal(result.realSameDomain,false);
  assert.equal(result.config.length,2);assert.equal(result.config[0].enabled,true);assert.equal(result.config[1].enabled,false);assert.equal(new Date(result.config[0].expires_at).toISOString(),new Date(test294Expiry).toISOString());
  for(const t of result.tables){assert.ok(t.rls);assert.equal(t.anon,false);assert.equal(t.authenticated,false);assert.equal(t.serviceWrite,false);}
  for(const r of result.rpc){assert.equal(r.anon,false);assert.equal(r.authenticated,false);assert.equal(r.service,true);}
  save('database-verified',{...result,rows,verifiedAt:new Date().toISOString()});console.log(JSON.stringify({migration:294,accounts:rows.map(r=>({code:r.invite_code,domain:r.domain,ownPlus:r.own_plus,effectivePlus:r.effective_plus})),allowedBothDirections:true,oldPairDisabled:true,expiresAt:result.config[0].expires_at,permissionsVerified:true}));
 }else throw Error('Use inspect / apply / verify');
}
