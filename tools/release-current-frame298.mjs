// Explicitly authorized 298 release. No user reads, writes or photo downloads.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..'),version='20261031000298',name='current_personal_frame_visibility';
export const source=fs.readFileSync(`${root}/supabase/migrations/${version}_${name}.sql`,'utf8');
const quote=s=>"'"+s.replaceAll("'","''")+"'",hash=s=>createHash('sha256').update(s).digest('hex');
const allowed=['read_room_photo_v1','burrow_bootstrap_v2'];
const helper='current_burrow_frame_photo_v1';
const functions=`select oid,proname,proargtypes::text args,proacl,proowner,prosecdef,proconfig,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in('public'::regnamespace,'auth'::regnamespace,'storage'::regnamespace)
 union all select to_jsonb(p) from pg_policies p where schemaname in('public','auth','storage')`;
export function frame298Transaction(expected){
 assert.equal(expected?.length,2);assert.deepEqual(new Set(expected.map(f=>f.signature.split('(')[0])),new Set(allowed));
 const audit=table=>`create temporary table ${table}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from frame298_tables loop
 execute format('insert into ${table} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:frame298-release',0));
 do $$begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261031000297')
 or exists(select 1 from supabase_migrations.schema_migrations where version>='${version}')
 or to_regprocedure('public.${helper}(uuid)') is not null then raise exception 'Unexpected 298 baseline';end if;
 ${expected.map(f=>`if not exists(select 1 from pg_proc where oid=${quote(f.signature)}::regprocedure and md5(prosrc)=${quote(f.body)}) then raise exception 'Reviewed frame function changed';end if;`).join('\n')}
 end $$;
 create temporary table frame298_tables on commit drop as select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets'));
 create temporary table frame298_functions on commit drop as ${functions};
 create temporary table frame298_security on commit drop as ${security};
 ${audit('frame298_before')}
 ${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('frame298_after')}
 do $guard$begin
 if exists(select * from frame298_before except select * from frame298_after) or exists(select * from frame298_after except select * from frame298_before) then raise exception '298 protected rows changed';end if;
 if exists(select * from frame298_functions where proname not in(${allowed.map(quote).join(',')}) except ${functions}) then raise exception '298 unrelated function changed';end if;
 if (select count(*) from frame298_functions)+1<>(select count(*) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception '298 unexpected function set';end if;
 if exists(select 1 from frame298_functions b left join pg_proc a using(oid) where a.oid is null or a.proacl is distinct from b.proacl or a.proowner is distinct from b.proowner or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception '298 existing function security changed';end if;
 if exists(select v from frame298_security except (${security})) or exists((${security}) except select v from frame298_security) then raise exception '298 table security changed';end if;
 if has_function_privilege('anon','${helper}(uuid)','execute') or has_function_privilege('authenticated','${helper}(uuid)','execute') or not has_function_privilege('service_role','${helper}(uuid)','execute') then raise exception '298 helper permissions invalid';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${quote(source)}]);
 select jsonb_build_object('migration',298,'sha256','${hash(source)}','protectedSets',(select count(*) from frame298_before),'protectedRowsUnchanged',true,'unrelatedFunctionsUnchanged',true,'existingPermissionsUnchanged',true,
 'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'body',md5(prosrc))) from pg_proc where pronamespace='public'::regnamespace and proname in('${helper}',${allowed.map(quote).join(',')}))) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,givenDir]=process.argv.slice(2),dir=givenDir??fs.mkdtempSync('/private/tmp/burrow-release298.');
 assert.ok(dir.startsWith('/private/tmp/burrow-release298.'));assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(n,v)=>fs.writeFileSync(`${dir}/${n}.json`,JSON.stringify(v,null,2),{mode:0o600}),read=n=>JSON.parse(fs.readFileSync(`${dir}/${n}.json`));
 const query=sql=>{const file=dir+'/query.sql';fs.writeFileSync(file,sql,{mode:0o600});const r=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(r)?r:r.rows;};
 if(mode==='inspect'){
  const migrations=query('begin read only;select version,name from supabase_migrations.schema_migrations order by version;commit;');
  const local=fs.readdirSync(root+'/supabase/migrations').filter(f=>/^\d+_.+\.sql$/.test(f)),seen=new Set(migrations.map(r=>r.version));
  // Legacy NovaMe bootstrap scripts predate the current recorded Burrow chain;
  // never reapply retired table/seed/writer scripts merely to fill its ledger.
  const missing=local.filter(f=>!seen.has(f.split('_')[0])).sort();
  const legacyUnrecorded=missing.filter(f=>f.split('_')[0]<'20260920000099');
  const pending=missing.filter(f=>f.split('_')[0]>='20260920000099');
  assert.deepEqual(pending,[`${version}_${name}.sql`],'Unreviewed current Burrow migration gap');
  const rows=query(`begin read only;select oid::regprocedure::text signature,md5(prosrc) body,pg_get_functiondef(oid) definition,proacl::text acl,proowner from pg_proc where pronamespace='public'::regnamespace and proname in(${allowed.map(quote).join(',')});commit;`);
  assert.equal(rows.length,2);save('database-before',{digest:hash(source),functions:rows,migrations,pending,legacyUnrecorded});
  console.log(JSON.stringify({dir,readOnly:true,latestMigration:migrations.at(-1)?.version,pending,legacyUnrecordedNotReplayed:legacyUnrecorded.length,reviewedFunctions:rows.map(({signature,body})=>({signature,body}))}));
 }else if(mode==='apply'){
  const b=read('database-before');assert.equal(b.digest,hash(source));
  const r=query(frame298Transaction(b.functions)).find(r=>r.verified)?.verified;assert.ok(r?.protectedRowsUnchanged);save('database-applied',r);console.log(JSON.stringify(r));
 }else if(mode==='verify'){
  const r=query(`begin read only;select jsonb_build_object('digest',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='${version}'),
 'latestMigration',(select max(version) from supabase_migrations.schema_migrations),
 'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'body',md5(prosrc),'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in('${helper}',${allowed.map(quote).join(',')}))) verified;commit;`)[0].verified;
  assert.equal(r.digest,hash(source));assert.equal(r.latestMigration,version);assert.equal(r.functions.length,3);for(const f of r.functions){assert.equal(f.anon,false);assert.equal(f.authenticated,false);assert.equal(f.service,true);assert.equal(f.body,read('database-applied').functions.find(x=>x.signature===f.signature)?.body);}
  save('database-verified',{...r,verifiedAt:new Date().toISOString()});console.log(JSON.stringify({migration:298,recorded:true,sourceAndFunctionsVerified:true,serviceOnly:true}));
 }else throw Error('Use inspect/apply/verify');
}
