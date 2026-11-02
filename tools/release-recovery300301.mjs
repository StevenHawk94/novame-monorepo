// User explicitly authorized 300/301 and corresponding deployment on 2026-11-02.
// The same turn separately authorized 302 after production reminder diagnostics.
// No business RPC calls, preference initialization, pushes or user-data rewrites.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..');
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const sha=s=>createHash('sha256').update(s).digest('hex');
const specs={
 300:{version:'20261102000300',previous:'20261101000299',name:'notification_delivery_recovery',changed:[],added:['apply_notification_push_receipt_v1','initialize_notification_preferences_v1','prepare_system_notification_batch_v2']},
 301:{version:'20261102000301',previous:'20261102000300',name:'memories_entry_preparation',changed:['couple_journal_attention_v2'],added:['couple_journal_entry_v3']},
 302:{version:'20261102000302',previous:'20261102000301',name:'notification_reminder_scan',changed:['prepare_system_notification_batch_v2'],added:[]},
};
export const recoverySource=n=>{const s=specs[n];assert.ok(s);return fs.readFileSync(`${root}/supabase/migrations/${s.version}_${s.name}.sql`,'utf8');};
const functions=`select oid,proname,proargtypes::text args,proacl,proowner,prosecdef,proconfig,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in('public'::regnamespace,'auth'::regnamespace)
 union all select to_jsonb(p) from pg_policies p where schemaname in('public','auth')`;
export function recoveryTransaction(n,expected=[]){
 const s=specs[n],source=recoverySource(n),allowed=s.changed.length?s.changed.map(quote).join(','):"''";
 const audit=name=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from recovery_tables loop
 execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:recovery300301-release',0));
 do $$begin
 if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${s.previous}' then raise exception 'Unexpected ${n} baseline';end if;
 ${s.added.map(f=>`if exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname='${f}') then raise exception 'Recovery function already exists';end if;`).join('\n')}
 ${n===300?"if to_regclass('public.notification_push_deliveries') is not null then raise exception 'Delivery table already exists';end if;":''}
 ${expected.map(f=>`if not exists(select 1 from pg_proc where oid=${quote(f.signature)}::regprocedure and md5(prosrc)=${quote(f.body)}) then raise exception 'Reviewed recovery dependency changed';end if;`).join('\n')}
 end $$;
 create temporary table recovery_tables on commit drop as select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets'));
 create temporary table recovery_functions on commit drop as ${functions};
 create temporary table recovery_security on commit drop as ${security};
 ${audit('recovery_before')}
 ${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('recovery_after')}
 do $guard$begin
 if exists(select * from recovery_before except select * from recovery_after) or exists(select * from recovery_after except select * from recovery_before) then raise exception '${n} protected rows changed';end if;
 if exists(select * from recovery_functions where proname not in(${allowed}) except ${functions}) then raise exception '${n} unrelated function changed';end if;
 if (select count(*) from recovery_functions)+${s.added.length}<>(select count(*) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception '${n} unexpected function set';end if;
 if exists(select 1 from recovery_functions b left join pg_proc a using(oid) where a.oid is null or a.proacl is distinct from b.proacl or a.proowner is distinct from b.proowner or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception '${n} existing function security changed';end if;
 if exists(select v from recovery_security except (${security})) then raise exception '${n} existing table security changed';end if;
 if exists((${security}) except select v from recovery_security ${n===300?"except select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) from pg_class where relnamespace='public'::regnamespace and relname in('notification_push_deliveries','notification_push_deliveries_pkey','notification_receipts_due_300','notification_delivery_history_300','notification_pending_due_300','affection_notification_repair_300','affection_notification_first_300','surprise_notification_repair_300','gift_notification_repair_300','moment_notification_repair_300','adventure_notification_due_300')":''}) then raise exception '${n} unexpected table security';end if;
 ${s.added.map(f=>`if exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname='${f}' and(has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute') or not has_function_privilege('service_role',oid,'execute'))) then raise exception '${n} service-only permission invalid';end if;`).join('\n')}
 ${n===300?"if exists(select 1 from notification_push_deliveries) or not (select relrowsecurity from pg_class where oid='notification_push_deliveries'::regclass) or has_table_privilege('anon','notification_push_deliveries','select') or has_table_privilege('authenticated','notification_push_deliveries','select') then raise exception 'Delivery table isolation invalid';end if;":''}
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('${s.version}','${s.name}',array[${quote(source)}]);
 select jsonb_build_object('migration',${n},'sha256','${sha(source)}','protectedSets',(select count(*) from recovery_before),'protectedRowsUnchanged',true,'existingPermissionsUnchanged',true,'unrelatedFunctionsUnchanged',true,
 'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'body',md5(prosrc))) from pg_proc where pronamespace='public'::regnamespace and proname in(${[...s.changed,...s.added].map(quote).join(',')}))) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir,stage]=process.argv.slice(2),n=Number(stage),s=specs[n];
 assert.ok(s);assert.ok(dir?.startsWith('/private/tmp/burrow-recovery-release.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(name,v)=>fs.writeFileSync(`${dir}/${n}-${name}.json`,JSON.stringify(v,null,2),{mode:0o600});
 const read=name=>JSON.parse(fs.readFileSync(`${dir}/${n}-${name}.json`));
 const query=sql=>{const file=dir+'/query.sql';fs.writeFileSync(file,sql,{mode:0o600});const r=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(r)?r:r.rows;};
 const names=[...s.changed,...s.added,'notification_preferences_v1','prepare_system_notifications_v1','system_notification_context_v1'];
 if(mode==='inspect'){
  const migrations=query('begin read only;select version,name from supabase_migrations.schema_migrations order by version;commit;');
  assert.equal(migrations.at(-1).version,s.previous);
  const missing=fs.readdirSync(root+'/supabase/migrations').filter(f=>/^\d+_.*\.sql$/.test(f)&&f>='20260920000099'&&!migrations.some(m=>f.startsWith(m.version+'_'))).sort();
  assert.deepEqual(missing,Object.values(specs).filter(x=>x.version>=s.version).map(x=>`${x.version}_${x.name}.sql`));
  const rows=query(`begin read only;select oid::regprocedure::text signature,md5(prosrc) body,pg_get_functiondef(oid) definition,proacl::text acl from pg_proc where pronamespace='public'::regnamespace and proname in(${names.map(quote).join(',')});commit;`);
  assert.ok(s.changed.every(f=>rows.some(r=>r.signature.startsWith(f+'('))));
  save('before',{sha256:sha(recoverySource(n)),migrations,functions:rows});
  console.log(JSON.stringify({migration:n,readOnly:true,latestMigration:s.previous,pending:missing,savedFunctionDefinitions:rows.length}));
 }else if(mode==='apply'){
  const before=read('before');assert.equal(before.sha256,sha(recoverySource(n)));
  const r=query(recoveryTransaction(n,before.functions)).find(r=>r.verified)?.verified;assert.ok(r?.protectedRowsUnchanged);save('applied',r);console.log(JSON.stringify(r));
 }else if(mode==='verify'){
  const a=read('applied'),r=query(`begin read only;select jsonb_build_object('sha256',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='${s.version}'),'latestMigration',(select max(version) from supabase_migrations.schema_migrations),'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'body',md5(prosrc),'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in(${[...s.changed,...s.added].map(quote).join(',')}))) verified;commit;`)[0].verified;
  assert.equal(r.sha256,sha(recoverySource(n)));assert.equal(r.latestMigration,s.version);assert.equal(r.functions.length,s.added.length+s.changed.length);
  for(const f of r.functions){assert.equal(f.body,a.functions.find(x=>x.signature===f.signature)?.body);assert.equal(f.anon,false);assert.equal(f.authenticated,false);assert.equal(f.service,true);}
  save('verified',{...r,verifiedAt:new Date().toISOString()});console.log(JSON.stringify({migration:n,recorded:true,sourceAndFunctionsVerified:true,serviceOnly:true}));
 }else throw Error('Use inspect/apply/verify DIR 300|301|302');
}
