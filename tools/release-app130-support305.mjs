// Explicitly approved version-only support registration; never publish catalog.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..'),version='20261103000305';
export const approval=JSON.parse(fs.readFileSync(root+'/catalog/approvals/app130-version-capability-2026-11-03.json'));
export const source=fs.readFileSync(root+'/supabase/migrations/'+version+'_app130_shop_capability.sql','utf8');
const quote=s=>"'"+s.replaceAll("'","''")+"'",sha=s=>createHash('sha256').update(s).digest('hex');
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace='public'::regnamespace
 union all select jsonb_build_array('function',oid,proacl,prosecdef,proconfig,pg_get_functiondef(oid)) from pg_proc where pronamespace='public'::regnamespace and prokind='f'
 union all select to_jsonb(p) from pg_policies p where schemaname='public'`;
const audit=name=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
do $audit$declare t record;begin
 for t in select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') or(schemaname='storage' and tablename in('objects','buckets')) loop
 execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(v::text,E''\\n'' order by v::text),'''')) from(select to_jsonb(x) v from %I.%I x %s)a',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename,
 case when t.schemaname='public' and t.tablename='burrow_shop_release_support' then 'where release<>''${approval.release}''' else '' end);
 end loop;end $audit$;
insert into ${name} select 'schema-security',count(*),md5(coalesce(string_agg(v::text,E'\\n' order by v::text),'')) from(${security})s;`;
export function support305Transaction(){return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin if not exists(select 1 from supabase_migrations.schema_migrations where version='20261102000304') or exists(select 1 from supabase_migrations.schema_migrations where version>='${version}')
 or exists(select 1 from burrow_shop_release_support where release='${approval.release}') then raise exception 'Unexpected 305 baseline';end if;end $$;
${audit('support305_before')}
${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
${audit('support305_after')}
do $$begin if exists(select * from support305_before except select * from support305_after) or exists(select * from support305_after except select * from support305_before) then raise exception '305 protected data or permissions changed';end if;end $$;
insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','app130_shop_capability',array[${quote(source)}]);
select jsonb_build_object('migration',305,'sha256','${sha(source)}','release','${approval.release}','registeredProducts',(select count(*) from burrow_shop_release_support where release='${approval.release}'),'protectedSets',(select count(*) from support305_before),'protectedDataUnchanged',true,'permissionsUnchanged',true,'functionsUnchanged',true) verified;commit;`;}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-release130.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const release=JSON.parse(fs.readFileSync(root+'/packages/domain/src/generated/shop-catalog-release.json'));assert.equal(release.release,approval.release);assert.deepEqual(release.clients[approval.release],release.clients[approval.previousRelease]);
 assert.equal(sha(fs.readFileSync(root+'/catalog/burrow-shop-products.json')),approval.manifestSha256);assert.equal(sha(JSON.stringify(release.products)),approval.productIndexSha256);
 const save=(n,v)=>fs.writeFileSync(dir+'/'+n+'.json',JSON.stringify(v,null,2),{mode:0o600});
 const query=sql=>{const file=dir+'/support305-query.sql';fs.writeFileSync(file,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;};
 const inspect=()=>query(`begin read only;select jsonb_build_object('latestMigration',(select max(version) from supabase_migrations.schema_migrations),'support',(select jsonb_agg(jsonb_build_array(release,product_id) order by release,product_id) from burrow_shop_release_support),'activeRelease',(select value from app_config where key='burrow_shop_active_release')) inspected;commit;`)[0].inspected;
 if(mode==='inspect'){
  const r=inspect();assert.equal(r.latestMigration,'20261102000304');assert.equal(r.support.filter(([v])=>v===approval.release).length,0);assert.deepEqual(r.support.filter(([v])=>v===approval.previousRelease).map(([,id])=>id).sort(),[...release.clients[approval.release]].sort());
  save('support305-before',{...r,sha256:sha(source)});console.log(JSON.stringify({readOnly:true,latestMigration:r.latestMigration,sourceProducts:571,targetProducts:0}));
 }else if(mode==='apply'){
  assert.equal(approval.productionAuthorized,true,'Production capability migration needs explicit authorization');
  const b=JSON.parse(fs.readFileSync(dir+'/support305-before.json'));assert.equal(b.sha256,sha(source));assert.deepEqual(inspect(),{latestMigration:b.latestMigration,support:b.support,activeRelease:b.activeRelease});
  const r=query(support305Transaction()).find(r=>r.verified)?.verified;assert.equal(r?.registeredProducts,571);assert.ok(r.protectedDataUnchanged);save('support305-applied',r);console.log(JSON.stringify(r));
 }else if(mode==='verify'){
  const b=JSON.parse(fs.readFileSync(dir+'/support305-before.json')),r=inspect();assert.equal(r.latestMigration,version);assert.equal(r.activeRelease,b.activeRelease);assert.deepEqual(r.support.filter(([v])=>v!==approval.release),b.support);assert.deepEqual(r.support.filter(([v])=>v===approval.release).map(([,id])=>id).sort(),[...release.clients[approval.release]].sort());
  const receipt=query(`begin read only;select encode(sha256(convert_to(statements[1],'UTF8')),'hex') digest from supabase_migrations.schema_migrations where version='${version}';commit;`)[0];assert.equal(receipt.digest,sha(source));
  save('support305-verified',{migration:305,registered:571,previousVersionsUnchanged:true,activeReleaseUnchanged:true,sha256:sha(source)});console.log(JSON.stringify({readOnly:true,migration:305,registered:571,previousVersionsUnchanged:true,activeReleaseUnchanged:true}));
 }else throw Error('Use inspect / apply / verify');
}
