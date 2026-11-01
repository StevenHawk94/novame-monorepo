// Explicitly authorized version-only capability registration; no user writes.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
export const oldRelease='c7099eb8e64ca5a97ceb8545e3e00f547741d1d30fea6cdc03e2f8796dd7bfdb',newRelease='820c2e8f360291bab390f9d0ce7100b892eafb3fc75946185f0a7d6b33efc269';
const root=path.resolve(import.meta.dirname,'..'),version='20261030000296',name='app126_shop_capability';
const source=fs.readFileSync(`${root}/supabase/migrations/${version}_${name}.sql`,'utf8'),quote=s=>"'"+s.replaceAll("'","''")+"'",sha=s=>createHash('sha256').update(s).digest('hex');
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace='public'::regnamespace
 union all select jsonb_build_array('function',oid,proacl,prosecdef,proconfig,pg_get_functiondef(oid)) from pg_proc where pronamespace='public'::regnamespace and prokind='f'
 union all select to_jsonb(p) from pg_policies p where schemaname='public'`;
const audit=name=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
do $audit$declare t record;begin
 for t in select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets')) loop
 execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(v::text,E''\\n'' order by v::text),'''')) from(select to_jsonb(x) v from %I.%I x %s)a',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename,
 case when t.schemaname='public' and t.tablename='burrow_shop_release_support' then 'where release<>''${newRelease}''' else '' end);
 end loop;end $audit$;
insert into ${name} select 'schema-security',count(*),md5(coalesce(string_agg(v::text,E'\\n' order by v::text),'')) from(${security})s;`;
export function support296Transaction(){return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin if not exists(select 1 from supabase_migrations.schema_migrations where version='20261030000295') or exists(select 1 from supabase_migrations.schema_migrations where version>='${version}')
 or exists(select 1 from public.burrow_shop_release_support where release='${newRelease}') then raise exception 'Unexpected 296 baseline';end if;end $$;
${audit('support296_before')}
${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
${audit('support296_after')}
do $$begin if exists(select * from support296_before except select * from support296_after) or exists(select * from support296_after except select * from support296_before) then raise exception '296 protected data or permissions changed';end if;end $$;
insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${quote(source)}]);
select jsonb_build_object('migration',296,'sha256','${sha(source)}','release','${newRelease}','registeredProducts',(select count(*) from public.burrow_shop_release_support where release='${newRelease}'),'protectedSets',(select count(*) from support296_before),'protectedDataUnchanged',true,'permissionsUnchanged',true,'functionsUnchanged',true) verified;commit;`;}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-release126.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const release=JSON.parse(fs.readFileSync(root+'/packages/domain/src/generated/shop-catalog-release.json'));assert.equal(release.release,newRelease);assert.deepEqual(release.clients[newRelease],release.clients[oldRelease]);
 const save=(n,v)=>fs.writeFileSync(dir+'/'+n+'.json',JSON.stringify(v,null,2),{mode:0o600});
 const query=sql=>{const file=dir+'/support-query.sql';fs.writeFileSync(file,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;};
 if(mode==='inspect'){
  const rows=query(`begin read only;select jsonb_build_object('latestMigration',(select max(version) from supabase_migrations.schema_migrations),'support',(select jsonb_agg(jsonb_build_array(release,product_id) order by release,product_id) from public.burrow_shop_release_support),'activeRelease',(select value from app_config where key='burrow_shop_active_release')) inspected;commit;`)[0].inspected;
  assert.equal(rows.latestMigration,'20261030000295');assert.equal(rows.support.filter(([r])=>r===newRelease).length,0);
  assert.deepEqual(rows.support.filter(([r])=>r===oldRelease).map(([,id])=>id).sort(),[...release.clients[oldRelease]].sort());
  save('support296-before',{...rows,sha256:sha(source)});console.log(JSON.stringify({readOnly:true,latestMigration:rows.latestMigration,sourceProducts:571,targetProducts:0,activeRelease:rows.activeRelease}));
 }else if(mode==='apply'){
  assert.equal(JSON.parse(fs.readFileSync(dir+'/support296-before.json')).sha256,sha(source));const result=query(support296Transaction()).find(r=>r.verified)?.verified;
  assert.equal(result?.registeredProducts,571);assert.ok(result.protectedDataUnchanged);save('support296-applied',result);console.log(JSON.stringify(result));
 }else if(mode==='verify'){
  const b=JSON.parse(fs.readFileSync(dir+'/support296-before.json'));
  const r=query(`begin read only;select jsonb_build_object('sha256',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex') from supabase_migrations.schema_migrations where version='${version}'),'support',(select jsonb_agg(jsonb_build_array(release,product_id) order by release,product_id) from public.burrow_shop_release_support),'activeRelease',(select value from app_config where key='burrow_shop_active_release')) verified;commit;`)[0].verified;
  assert.equal(r.sha256,sha(source));assert.equal(r.activeRelease,b.activeRelease);assert.deepEqual(r.support.filter(([v])=>v!==newRelease),b.support);
  assert.deepEqual(r.support.filter(([v])=>v===newRelease).map(([,id])=>id).sort(),[...release.clients[newRelease]].sort());
  save('support296-verified',{migration:296,registered:571,previousVersionsUnchanged:true,activeReleaseUnchanged:true,sha256:r.sha256});console.log(JSON.stringify({readOnly:true,migration:296,registered:571,previousVersionsUnchanged:true,activeReleaseUnchanged:true}));
 }else throw Error('Use inspect / apply / verify');
}
