// User explicitly authorized migration 307 and its cleanup API on 2026-11-04.
// Never run a business RPC, initialize deadlines, delete media, or alter money here.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..');
export const version='20261104000307',previous='20261103000306',name='surprise_history_retention';
export const source=fs.readFileSync(`${root}/supabase/migrations/${version}_${name}.sql`,'utf8');
export const digest=createHash('sha256').update(source).digest('hex');
assert.equal(digest,'487b8a7fb39c7054be857f06277328cfb0d6e3da448a8031b8b7a7618fad2efd','Unreviewed 307 source');
const quote=s=>"'"+s.replaceAll("'","''")+"'";
export const changed=['burrow_surprise_history_v1','read_burrow_surprises_v1','collect_surprise_garbage_v1'];
export const added=['refresh_surprise_retention_v1','visible_surprise_history_v1','note_surprise_history_sent_v1','note_surprise_history_plus_v1','maintain_surprise_history_v1'];
const newRelations=['burrow_surprise_history_cleanup','burrow_surprise_retention_scopes','burrow_surprise_retention_scopes_pkey','burrow_surprise_plus_resets','burrow_surprise_plus_resets_pkey','surprise_retention_scope_due'];
const functions=`select oid,proname,proargtypes::text args,proacl,proowner,prosecdef,proconfig,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in('public'::regnamespace,'auth'::regnamespace,'storage'::regnamespace)
 union all select to_jsonb(p) from pg_policies p where schemaname in('public','auth','storage')`;
const functionDetails=`select oid::regprocedure::text signature,proname name,md5(prosrc) body,pg_get_functiondef(oid) definition,proacl::text acl,proowner,prosecdef,proconfig from pg_proc where pronamespace='public'::regnamespace and prokind='f' order by oid`;
export function retention307Transaction(expected=[]){
 const audit=table=>`create temporary table ${table}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from retention307_tables loop
 execute format('insert into ${table} select %L,count(*),md5(coalesce(string_agg(v::text,E''\\n'' order by v::text),'''')) from (select %s v from %I.%I x) rows',t.schemaname||'.'||t.tablename,
 case when t.schemaname='public' and t.tablename='burrow_surprises' then 'to_jsonb(x)-''history_overflow_at''-''history_deleted_at''' else 'to_jsonb(x)' end,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:surprise307-release',0));
 do $$begin
 if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${previous}' then raise exception 'Unexpected 307 baseline';end if;
 if to_regclass('burrow_surprise_retention_scopes') is not null or to_regclass('burrow_surprise_plus_resets') is not null then raise exception '307 already partly present';end if;
 if exists(select 1 from pg_attribute where attrelid='burrow_surprises'::regclass and attname in('history_overflow_at','history_deleted_at') and not attisdropped) then raise exception '307 columns already present';end if;
 if exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in(${added.map(quote).join(',')})) then raise exception '307 new function already exists';end if;
 ${expected.map(f=>`if not exists(select 1 from pg_proc where oid=${quote(f.signature)}::regprocedure and md5(prosrc)=${quote(f.body)}) then raise exception 'Reviewed 307 dependency changed';end if;`).join('\n')}
 end $$;
 create temporary table retention307_tables on commit drop as select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets'));
 create temporary table retention307_functions on commit drop as ${functions};
 create temporary table retention307_security on commit drop as ${security};
 ${audit('retention307_before')}
 ${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('retention307_after')}
 do $guard$begin
 if exists(select * from retention307_before except select * from retention307_after) or exists(select * from retention307_after except select * from retention307_before) then raise exception '307 protected rows changed';end if;
 if exists(select 1 from burrow_surprises where history_overflow_at is not null or history_deleted_at is not null) then raise exception '307 changed existing history';end if;
 if exists(select 1 from burrow_surprise_plus_resets) then raise exception '307 initialized Plus state';end if;
 if exists(select pair_low,pair_high,pair_version from burrow_surprise_retention_scopes except select distinct least(sender_id,recipient_id),greatest(sender_id,recipient_id),pair_version from burrow_surprises where sent_at is not null)
 or exists(select distinct least(sender_id,recipient_id),greatest(sender_id,recipient_id),pair_version from burrow_surprises where sent_at is not null except select pair_low,pair_high,pair_version from burrow_surprise_retention_scopes)
 or exists(select 1 from burrow_surprise_retention_scopes where checked_at<>'-infinity'::timestamptz or was_plus is not null) then raise exception '307 unexpected scheduling metadata';end if;
 if exists(select * from retention307_functions where proname not in(${changed.map(quote).join(',')}) except ${functions}) then raise exception '307 unrelated function changed';end if;
 if (select count(*) from retention307_functions)+${added.length}<>(select count(*) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception '307 unexpected function set';end if;
 if exists(select 1 from retention307_functions b left join pg_proc a using(oid) where a.oid is null or a.proacl is distinct from b.proacl or a.proowner is distinct from b.proowner or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception '307 existing function security changed';end if;
 if exists(select v from retention307_security except (${security})) then raise exception '307 existing table security changed';end if;
 if exists((${security}) except select v from retention307_security except select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) from pg_class where relnamespace='public'::regnamespace and relname in(${newRelations.map(quote).join(',')})) then raise exception '307 unexpected table security';end if;
 if (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in(${added.map(quote).join(',')}))<>${added.length}
 or exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in(${added.map(quote).join(',')}) and(has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute'))) then raise exception '307 private helpers exposed';end if;
 if exists(select 1 from pg_class where oid in('burrow_surprise_retention_scopes'::regclass,'burrow_surprise_plus_resets'::regclass) and(not relrowsecurity or has_table_privilege('anon',oid,'select,insert,update,delete') or has_table_privilege('authenticated',oid,'select,insert,update,delete'))) then raise exception '307 private tables exposed';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${quote(source)}]);
 select jsonb_build_object('migration',307,'sha256','${digest}','protectedSets',(select count(*) from retention307_before),'protectedDataUnchanged',true,'existingPermissionsUnchanged',true,'unrelatedFunctionsUnchanged',true,'historicalMediaUntouched',true,'scheduledScopes',(select count(*) from burrow_surprise_retention_scopes),
 'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'body',md5(prosrc))) from pg_proc where pronamespace='public'::regnamespace and proname in(${[...changed,...added].map(quote).join(',')}))) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-surprise307-release.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(n,v)=>fs.writeFileSync(`${dir}/${n}.json`,JSON.stringify(v,null,2),{mode:0o600}),read=n=>JSON.parse(fs.readFileSync(`${dir}/${n}.json`));
 const query=sql=>{const file=dir+'/query.sql';fs.writeFileSync(file,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:24*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;};
 if(mode==='inspect'){
  const migrations=query('begin read only;select version,name from supabase_migrations.schema_migrations order by version;commit;');
  assert.equal(migrations.at(-1).version,previous,'Inspect baseline before any write');
  const definitions=query(`begin read only;${functionDetails};commit;`);
  assert.ok(changed.every(n=>definitions.some(f=>f.name===n)));assert.ok(added.every(n=>!definitions.some(f=>f.name===n)));
  const stats=query(`begin read only;select jsonb_build_object('messages',(select count(*) from burrow_surprises),'sent',(select count(*) from burrow_surprises where sent_at is not null),'selfMessages',(select count(*) from burrow_surprises where sender_id=recipient_id),'missingProfiles',(select count(*) from burrow_surprises s where not exists(select 1 from profiles p where p.id=s.sender_id) or not exists(select 1 from profiles p where p.id=s.recipient_id))) stats;commit;`)[0].stats;
  assert.equal(stats.selfMessages,0);assert.equal(stats.missingProfiles,0);
  save('database-before',{digest,migrations,functions:definitions,stats});console.log(JSON.stringify({readOnly:true,latestMigration:previous,sourceHash:digest,savedFunctionDefinitions:definitions.length,stats}));
 }else if(mode==='apply'){
  const before=read('database-before');assert.equal(before.digest,digest);
  const r=query(retention307Transaction(before.functions)).find(x=>x.verified)?.verified;assert.ok(r?.protectedDataUnchanged);save('database-applied',r);console.log(JSON.stringify(r));
 }else if(mode==='verify'){
  const a=read('database-applied'),b=read('database-before');
  const r=query(`begin read only;select jsonb_build_object('sha256',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='${version}'),'latestMigration',(select max(version) from supabase_migrations.schema_migrations),'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'name',proname,'body',md5(prosrc),'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in(${[...changed,...added].map(quote).join(',')}))) verified;commit;`)[0].verified;
  assert.equal(r.sha256,digest);assert.equal(r.latestMigration,version);assert.equal(r.functions.length,changed.length+added.length);
  for(const f of r.functions){assert.equal(f.body,a.functions.find(x=>x.signature===f.signature)?.body);assert.equal(f.anon,false);assert.equal(f.authenticated,false);if(!f.name.startsWith('note_'))assert.equal(f.service,true);}
  const definitions=query(`begin read only;${functionDetails};commit;`);for(const f of b.functions.filter(f=>!changed.includes(f.name)))assert.equal(definitions.find(x=>x.signature===f.signature)?.body,f.body);
  save('database-verified',{...r,verifiedAt:new Date().toISOString()});console.log(JSON.stringify({migration:307,recorded:true,independentSourceAndFunctionCheck:true,serviceIsolation:true,unrelatedFunctionsUnchanged:true}));
 }else throw Error('Use inspect/apply/verify DIR');
}
