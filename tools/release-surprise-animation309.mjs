// Explicit user authorization: migration309 and corresponding API, 2026-11-05.
// No real business RPC, wallet operation, retention maintenance or media deletion.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..');
export const version='20261105000309',previous='20261104000308',name='surprise_animation_templates';
export const source=fs.readFileSync(`${root}/supabase/migrations/${version}_${name}.sql`,'utf8');
export const digest=createHash('sha256').update(source).digest('hex');
assert.equal(digest,'be45e5d0ee5a3a2c52237a451657ffd7f169216017112e82eea60d21f8a5c519','Unreviewed309 source');
export const changed=['burrow_surprise_history_v1','read_burrow_surprises_v1'];
export const added=['prepare_burrow_surprise_animation_v1','pay_burrow_surprise_animation_v1'];
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const names=rows=>rows.map(quote).join(',');
const functions=`select oid,proname,proargtypes::text args,proacl,proowner,prosecdef,proconfig,md5(prosrc) body from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in('public'::regnamespace,'auth'::regnamespace,'storage'::regnamespace)
 union all select to_jsonb(p) from pg_policies p where schemaname in('public','auth','storage')`;
const details=`select oid::regprocedure::text signature,proname name,md5(prosrc) body,pg_get_functiondef(oid) definition,proacl::text acl,proowner,prosecdef,proconfig from pg_proc where pronamespace='public'::regnamespace and prokind='f' order by oid`;
export function animation309Transaction(expected=[]){
 const audit=table=>`create temporary table ${table}(name text primary key,n bigint,digest text) on commit drop;
 do $audit$declare t record;begin for t in select * from animation309_tables loop
 execute format('insert into ${table} select %L,count(*),md5(coalesce(string_agg(v::text,E''\\n'' order by v::text),'''')) from (select %s v from %I.%I x) rows',t.schemaname||'.'||t.tablename,
 case when t.schemaname='public' and t.tablename='burrow_surprises' then 'to_jsonb(x)-''animation_id''' else 'to_jsonb(x)' end,t.schemaname,t.tablename);
 end loop;end $audit$;`;
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
 select pg_advisory_xact_lock(hashtextextended('burrow:surprise309-release',0));
 do $$begin
 if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${previous}' then raise exception 'Unexpected309 baseline';end if;
 if exists(select 1 from pg_attribute where attrelid='burrow_surprises'::regclass and attname='animation_id' and not attisdropped) then raise exception '309 column already present';end if;
 if exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in(${names(added)})) then raise exception '309 new function already exists';end if;
 ${expected.map(f=>`if not exists(select 1 from pg_proc where oid=${quote(f.signature)}::regprocedure and md5(prosrc)=${quote(f.body)}) then raise exception 'Reviewed309 dependency changed';end if;`).join('\n')}
 end $$;
 create temporary table animation309_tables on commit drop as select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets'));
 create temporary table animation309_functions on commit drop as ${functions};
 create temporary table animation309_security on commit drop as ${security};
 ${audit('animation309_before')}
 ${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
 ${audit('animation309_after')}
 do $guard$begin
 if exists(select * from animation309_before except select * from animation309_after) or exists(select * from animation309_after except select * from animation309_before) then raise exception '309 protected rows changed';end if;
 if exists(select 1 from burrow_surprises where animation_id<>0 or animation_id is null) then raise exception '309 rewrote old animation identities';end if;
 if exists(select * from animation309_functions where proname not in(${names(changed)}) except ${functions}) then raise exception '309 unrelated function changed';end if;
 if (select count(*) from animation309_functions)+${added.length}<>(select count(*) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception '309 unexpected function set';end if;
 if exists(select 1 from animation309_functions b left join pg_proc a using(oid) where a.oid is null or a.proacl is distinct from b.proacl or a.proowner is distinct from b.proowner or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception '309 existing function security changed';end if;
 if exists(select v from animation309_security except (${security})) or exists((${security}) except select v from animation309_security) then raise exception '309 existing table security changed';end if;
 if (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in(${names(added)}))<>${added.length}
 or exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname in(${names(added)}) and(has_function_privilege('anon',oid,'execute') or has_function_privilege('authenticated',oid,'execute') or not has_function_privilege('service_role',oid,'execute'))) then raise exception '309 private helpers exposed';end if;
 end $guard$;
 insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${quote(source)}]);
 select jsonb_build_object('migration',309,'sha256','${digest}','protectedSets',(select count(*) from animation309_before),'protectedDataUnchanged',true,'existingPermissionsUnchanged',true,'unrelatedFunctionsUnchanged',true,'historicalAnimationZero',true,
 'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'body',md5(prosrc))) from pg_proc where pronamespace='public'::regnamespace and proname in(${names([...changed,...added])}))) verified;
 commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-surprise309-release.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(n,v)=>fs.writeFileSync(`${dir}/${n}.json`,JSON.stringify(v,null,2),{mode:0o600}),read=n=>JSON.parse(fs.readFileSync(`${dir}/${n}.json`));
 const query=sql=>{const file=dir+'/query.sql';fs.writeFileSync(file,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:24*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;};
 if(mode==='inspect'){
  const migrations=query('begin read only;select version,name from supabase_migrations.schema_migrations order by version;commit;');assert.equal(migrations.at(-1).version,previous);
  const definitions=query(`begin read only;${details};commit;`);assert.ok(changed.every(n=>definitions.some(f=>f.name===n)));assert.ok(added.every(n=>!definitions.some(f=>f.name===n)));
  save('database-before',{digest,migrations,functions:definitions});console.log(JSON.stringify({readOnly:true,latestMigration:previous,sourceHash:digest,savedFunctionDefinitions:definitions.length}));
 }else if(mode==='apply'){
  const before=read('database-before');assert.equal(before.digest,digest);
  const r=query(animation309Transaction(before.functions)).find(x=>x.verified)?.verified;assert.ok(r?.protectedDataUnchanged);save('database-applied',r);console.log(JSON.stringify(r));
 }else if(mode==='verify'){
  const a=read('database-applied'),b=read('database-before');
  const r=query(`begin read only;select jsonb_build_object('sha256',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='${version}'),'latestMigration',(select max(version) from supabase_migrations.schema_migrations),'column',(select jsonb_build_object('type',format_type(a.atttypid,a.atttypmod),'notNull',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) from pg_attribute a join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid='burrow_surprises'::regclass and a.attname='animation_id' and not a.attisdropped),'constraint',(select pg_get_constraintdef(oid) from pg_constraint where conrelid='burrow_surprises'::regclass and conname='burrow_surprise_animation_id_check' and convalidated),'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'name',proname,'body',md5(prosrc),'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in(${names([...changed,...added])}))) verified;commit;`)[0].verified;
  assert.equal(r.sha256,digest);assert.equal(r.latestMigration,version);assert.equal(r.functions.length,4);assert.equal(r.column.type,'smallint');assert.equal(r.column.notNull,true);assert.equal(r.column.default,'0');assert.match(r.constraint,/animation_id >= 0/);assert.match(r.constraint,/animation_id <= 9/);
  for(const f of r.functions){assert.equal(f.body,a.functions.find(x=>x.signature===f.signature)?.body);assert.equal(f.anon,false);assert.equal(f.authenticated,false);assert.equal(f.service,true);}
  const definitions=query(`begin read only;${details};commit;`);for(const f of b.functions){const next=definitions.find(x=>x.signature===f.signature);assert.ok(next);for(const k of ['acl','proowner','prosecdef','proconfig'])assert.deepEqual(next[k],f[k]);if(!changed.includes(f.name))assert.equal(next.body,f.body);}
  save('database-verified',{...r,verifiedAt:new Date().toISOString()});console.log(JSON.stringify({migration:309,recorded:true,independentSourceAndFunctionCheck:true,serviceIsolation:true,unrelatedFunctionsUnchanged:true}));
 }else throw Error('Use inspect/apply/verify DIR');
}
