// Explicitly authorized 2026-10-30. Read-only preflight, protected transactions,
// and post-release checks are separate modes; never performs user purchases.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..'),quote=s=>"'"+s.replaceAll("'","''")+"'";
const source=v=>fs.readFileSync(root+'/supabase/migrations/'+(v===292?'20261029000292_touch_note_v3.sql':'20261030000293_shop_art_refresh.sql'),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex');
export const touch292Functions=['valid_plushie_touch_clip_v1','prune_plushie_touch_v1','cleanup_plushie_touch_v1','plushie_touch_state_v2','read_plushie_touch_v2'];
const security=`select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace='public'::regnamespace and relkind in('r','S','v') union all select to_jsonb(p) from pg_policies p where schemaname='public'`;
const audit=(name,shop=false)=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
do $audit$declare t record;expr text;filter text;begin
for t in select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='cron' and tablename='job') loop
expr:='to_jsonb(x)';filter:='';
${shop?`if t.tablename='catalog_items' then
 expr:='case when stable_id in(select id from shop293_existing) then to_jsonb(x)-array[''asset'',''status'',''price'',''plus_only'',''shop_price_version'',''updated_at''] else to_jsonb(x) end';
 filter:='where stable_id not in(select id from shop293_new)';
elsif t.tablename='burrow_shop_price_audit' then filter:='where batch_id<>''b2930000-0000-4000-8000-000000000001''';
elsif t.tablename='burrow_shop_release_support' then filter:='where release<>(select release from shop293_release)';
elsif t.tablename='burrow_shop_catalog_releases' then filter:='where release<>(select release from shop293_release)';
elsif t.tablename='burrow_shop_product_identities' then filter:='where product_id not in(select id from shop293_new)';
elsif t.tablename='app_config' then filter:='where key<>''burrow_shop_active_release''';end if;`:''}
execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(v::text,E''\\n'' order by v::text),'''')) from(select %s v from %I.%I x %s)a',t.schemaname||'.'||t.tablename,expr,t.schemaname,t.tablename,filter);
end loop;end $audit$;`;
export function touch292Transaction(expected){
 assert.equal(expected.length,touch292Functions.length);assert.deepEqual(new Set(expected.map(f=>f.signature.split('(')[0])),new Set(touch292Functions));
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow:touch292-release',0));
do $$begin if not exists(select 1 from supabase_migrations.schema_migrations where version='20261029000291') or exists(select 1 from supabase_migrations.schema_migrations where version>='20261029000292') then raise exception 'Unexpected 292 baseline';end if;
${expected.map(f=>`if md5(pg_get_functiondef(${quote(f.signature)}::regprocedure))<>${quote(f.digest)} then raise exception 'Touch source changed';end if;`).join('\n')}end $$;
create temporary table touch292_functions on commit drop as select oid,proname,proacl,prosecdef,proconfig,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and prokind='f';
create temporary table touch292_security on commit drop as ${security};
${audit('touch292_before')}
${source(292).replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
${audit('touch292_after')}
do $$begin
if exists(select * from touch292_before except select * from touch292_after) or exists(select * from touch292_after except select * from touch292_before) then raise exception 'Touch protected rows changed';end if;
if exists(select oid,definition from touch292_functions where proname not in(${touch292Functions.map(quote).join(',')}) except select oid,pg_get_functiondef(oid) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception 'Touch unrelated function changed';end if;
if exists(select 1 from touch292_functions b join pg_proc a using(oid) where a.proacl is distinct from b.proacl or a.prosecdef is distinct from b.prosecdef or a.proconfig is distinct from b.proconfig) then raise exception 'Touch existing function security changed';end if;
if exists(select v from touch292_security except (${security})) then raise exception 'Touch table security changed';end if;
end $$;
insert into supabase_migrations.schema_migrations(version,name,statements) values('20261029000292','touch_note_v3',array[${quote(source(292))}]);
select jsonb_build_object('migration',292,'sha256','${sha(source(292))}','protectedSets',(select count(*) from touch292_before),'protectedDataUnchanged',true,'existingPermissionsUnchanged',true,'unrelatedFunctionsUnchanged',true) verified;commit;`;
}
export function shop293Transaction(sql=source(293)){
 const declarations=sql.slice(sql.indexOf('-- AUDIT SETUP'),sql.indexOf('-- APPLY CHANGES'));
 const body=sql.slice(sql.indexOf('-- APPLY CHANGES')).replace(/^commit;\s*$/m,'');
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));select pg_advisory_xact_lock(hashtextextended('burrow-shop-prices',0));
do $$begin if not exists(select 1 from supabase_migrations.schema_migrations where version='20261029000292') or exists(select 1 from supabase_migrations.schema_migrations where version>='20261030000293') then raise exception 'Unexpected 293 baseline';end if;end $$;
${declarations}
create temporary table shop293_security on commit drop as ${security};
create temporary table shop293_functions on commit drop as select oid,proacl,prosecdef,proconfig,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and prokind='f';
${audit('shop293_before',true)}
${body}
${audit('shop293_after',true)}
do $$begin
if exists(select * from shop293_before except select * from shop293_after) or exists(select * from shop293_after except select * from shop293_before) then raise exception 'Shop protected data changed';end if;
if exists(select * from shop293_functions except select oid,proacl,prosecdef,proconfig,pg_get_functiondef(oid) from pg_proc where pronamespace='public'::regnamespace and prokind='f') then raise exception 'Shop function/security changed';end if;
if exists(select v from shop293_security except (${security})) then raise exception 'Shop table security changed';end if;end $$;
insert into supabase_migrations.schema_migrations(version,name,statements) values('20261030000293','shop_art_refresh',array[${quote(sql)}]);
select jsonb_build_object('migration',293,'sha256','${sha(sql)}','protectedSets',(select count(*) from shop293_before),'protectedDataUnchanged',true,'permissionsUnchanged',true,'release',(select release from shop293_release)) verified;commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-shop293.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(n,x)=>fs.writeFileSync(dir+'/'+n+'.json',JSON.stringify(x,null,2),{mode:0o600});
 const query=sql=>{const f=dir+'/query.sql';fs.writeFileSync(f,sql,{mode:0o600});const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',f],{cwd:root,timeout:90000,maxBuffer:32*1024*1024,encoding:'utf8',stdio:['ignore','pipe','pipe']}));return Array.isArray(out)?out:out.rows;};
 if(mode==='inspect'){
  const x=query(`begin read only;select jsonb_build_object('migrations',(select jsonb_agg(version order by version) from supabase_migrations.schema_migrations where version>='20261028000285'),
  'functions',(select jsonb_agg(jsonb_build_object('signature',oid::regprocedure::text,'digest',md5(pg_get_functiondef(oid)),'definition',pg_get_functiondef(oid))) from pg_proc where pronamespace='public'::regnamespace and proname in(${touch292Functions.map(quote).join(',')})),
  'products',(select jsonb_agg(jsonb_build_object('id',c.stable_id,'digest',md5(to_jsonb(c)::text),'row',to_jsonb(c)) order by c.stable_id) from catalog_items c where category in('cabinets','light_strings','couple_dolls')),
  'activeRelease',(select value from app_config where key='burrow_shop_active_release')) inspection;commit;`)[0].inspection;
  assert.ok(x.migrations.includes('20261029000291'));assert.ok(!x.migrations.some(v=>v>='20261029000292'));assert.equal(x.functions.length,5);save('before',x);
  console.log(JSON.stringify({readOnly:true,migrations:x.migrations,reviewedFunctions:x.functions.length,catalogRows:x.products.length,activeRelease:x.activeRelease}));
 }else if(mode==='apply292'){
  const x=JSON.parse(fs.readFileSync(dir+'/before.json'));const result=query(touch292Transaction(x.functions)).find(r=>r.verified)?.verified;assert.ok(result?.protectedDataUnchanged);save('applied292',result);console.log(JSON.stringify(result));
 }else if(mode==='apply293'){
  const result=query(shop293Transaction()).find(r=>r.verified)?.verified;assert.ok(result?.protectedDataUnchanged);save('applied293',result);console.log(JSON.stringify(result));
 }else if(mode==='verify'){
  const release=JSON.parse(fs.readFileSync(root+'/catalog/generated/shop-catalog-release.json'));
  const x=query(`begin read only;select jsonb_build_object('migrations',(select jsonb_object_agg(version,encode(sha256(convert_to(statements[1],'UTF8')),'hex')) from supabase_migrations.schema_migrations where version in('20261029000292','20261030000293')),
   'permissions',(select jsonb_agg(jsonb_build_object('name',proname,'anon',has_function_privilege('anon',oid,'execute'),'authenticated',has_function_privilege('authenticated',oid,'execute'),'service',has_function_privilege('service_role',oid,'execute'))) from pg_proc where pronamespace='public'::regnamespace and proname in('valid_plushie_touch_clip_v3','plushie_touch_state_v3','read_plushie_touch_v3')),
   'activeRelease',(select value from app_config where key='burrow_shop_active_release'),
   'products',(select jsonb_agg(jsonb_build_object('id',stable_id,'price',price,'plus',plus_only,'starter',metadata->'starter','category',category)) from catalog_items where status='active' and category in('cabinets','light_strings')),
   'supported',(select count(*) from burrow_shop_release_support where release=${quote(release.release)})) verified;commit;`)[0].verified;
  assert.equal(x.migrations['20261029000292'],sha(source(292)));assert.equal(x.migrations['20261030000293'],sha(source(293)));assert.equal(x.activeRelease,release.release);assert.equal(x.supported,release.clients[release.release].length);
  assert.equal(x.permissions.length,3);for(const p of x.permissions){assert.equal(p.anon,false);assert.equal(p.authenticated,false);if(p.name!=='valid_plushie_touch_clip_v3')assert.equal(p.service,true);}
  assert.equal(x.products.length,84);for(const p of x.products){assert.equal(p.price,p.starter?0:200);assert.equal(p.plus,false);}
  save('verified',x);console.log(JSON.stringify({readOnly:true,migrations:[292,293],release:x.activeRelease,products:x.products.length,supported:x.supported,privateReaders:true}));
 }else throw Error('Use inspect / apply292 / apply293 / verify');
}
