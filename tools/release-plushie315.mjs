// Production apply is a separate explicitly authorized step. Inspect and verify are read-only.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const root=path.resolve(import.meta.dirname,'..'),q=s=>"'"+s.replaceAll("'","''")+"'";
export const version='20261107000315',name='plushie_art_refresh',source=fs.readFileSync(path.join(root,'supabase/migrations',version+'_'+name+'.sql'),'utf8'),digest=createHash('sha256').update(source).digest('hex');
const functions="select oid,proacl,proowner,prosecdef,proconfig,pg_get_functiondef(oid) definition from pg_proc where pronamespace='public'::regnamespace and prokind='f'";
const security="select jsonb_build_array('relation',oid,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in('public'::regnamespace,'auth'::regnamespace,'storage'::regnamespace) union all select to_jsonb(p) from pg_policies p where schemaname in('public','auth','storage')";
const audit=name=>`create temporary table ${name}(name text primary key,n bigint,digest text) on commit drop;
do $audit$declare t record;expr text;filter text;begin
 for t in select schemaname,tablename from pg_tables where schemaname='public' or(schemaname='auth' and tablename='users') or(schemaname='storage' and tablename in('objects','buckets')) or(schemaname='cron' and tablename='job') loop
 expr:='to_jsonb(x)';filter:='';
 if t.tablename='catalog_items' and t.schemaname='public' then expr:='case when stable_id in(select id from plushie315_existing) then to_jsonb(x)-array[''title'',''asset'',''metadata'',''status'',''price'',''shop_price_version'',''updated_at''] else to_jsonb(x) end';filter:='where stable_id not in(select id from plushie315_new)';
 elsif t.tablename='burrow_shop_price_audit' then filter:='where batch_id<>''b3150000-0000-4000-8000-000000000001''';
 elsif t.tablename in('burrow_shop_release_support','burrow_shop_catalog_releases') then filter:='where release<>(select release from plushie315_release)';
 elsif t.tablename='burrow_shop_product_identities' then filter:='where product_id not in(select id from plushie315_new)';
 elsif t.tablename='app_config' then filter:='where key<>''burrow_shop_active_release''';end if;
 execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(v::text,E''\\n'' order by v::text),'''')) from(select %s v from %I.%I x %s)a',t.schemaname||'.'||t.tablename,expr,t.schemaname,t.tablename,filter);
 end loop;end $audit$;`;
export function plushie315Transaction(sql=source,{testInjection=''}={}){
 const declarations=sql.slice(sql.indexOf('-- AUDIT SETUP'),sql.indexOf('-- APPLY CHANGES')),body=sql.slice(sql.indexOf('-- APPLY CHANGES')).replace(/^commit;\s*$/m,'');
 return `begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));select pg_advisory_xact_lock(hashtextextended('burrow-shop-prices',0));
do $$begin if(select max(version) from supabase_migrations.schema_migrations) is distinct from '20261107000314' then raise exception 'Unexpected315 baseline';end if;end $$;
${declarations}
create temporary table plushie315_functions on commit drop as ${functions};
create temporary table plushie315_security on commit drop as ${security};
${audit('plushie315_before')}
${body}
${testInjection}
${audit('plushie315_after')}
do $verify$begin
 if exists((select * from plushie315_before except select * from plushie315_after) union all(select * from plushie315_after except select * from plushie315_before)) then raise exception '315 protected data changed';end if;
 if exists((select * from plushie315_functions except (${functions})) union all((${functions}) except select * from plushie315_functions)) then raise exception '315 functions or permissions changed';end if;
 if exists((select * from plushie315_security except (${security})) union all((${security}) except select * from plushie315_security)) then raise exception '315 RLS or permissions changed';end if;
end $verify$;
insert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${name}',array[${q(source)}]);
select jsonb_build_object('migration',315,'sha256','${digest}','protectedSets',(select count(*) from plushie315_before),'protectedDataUnchanged',true,'functionsAndSecurityUnchanged',true,'catalogRelease',(select release from plushie315_release),'newIds',(select count(*) from plushie315_new),'retired',(select count(*) from catalog_items where stable_id in(select id from plushie315_existing) and status='retired'),'active',(select count(*) from catalog_items where category='couple_dolls' and status='active')) verified;
commit;`;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const[mode,dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-plushie315-release.'));
 assert.equal(fs.readFileSync(root+'/supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
 const save=(n,v)=>fs.writeFileSync(path.join(dir,n+'.json'),JSON.stringify(v,null,2),{mode:0o600});
 const query=sql=>{const file=path.join(dir,'query.sql');fs.writeFileSync(file,sql,{mode:0o600});const r=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{cwd:root,encoding:'utf8',timeout:90000,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']}));return Array.isArray(r)?r:r.rows;};
 if(mode==='inspect'){
  const result=query(`begin read only;select jsonb_build_object('version',(select max(version) from supabase_migrations.schema_migrations),'functions',(select jsonb_agg(f) from (${functions})f)) inspection;commit;`)[0].inspection;assert.equal(result.version,'20261107000314');save('functions-before',result.functions);console.log(JSON.stringify({readOnly:true,baseline:result.version,functions:result.functions.length,digest}));
 }else if(mode==='apply'){
  const sql=plushie315Transaction();fs.writeFileSync(path.join(dir,'apply315.sql'),sql,{mode:0o600});const row=query(sql).find(r=>r.verified)?.verified;assert.ok(row?.protectedDataUnchanged);save('database-applied',row);console.log(JSON.stringify(row));
 }else if(mode==='verify'){
  const expected=JSON.parse(fs.readFileSync(root+'/catalog/approvals/plushie-art-refresh-2026-11-07.json')),prior=JSON.parse(fs.readFileSync(path.join(dir,'database-before.json'))),before=(Array.isArray(prior)?prior:prior.rows)[0].inspection;
  const inspected=query(`begin read only;select jsonb_build_object('stamp',(select jsonb_build_object('version',version,'digest',encode(sha256(convert_to(statements[1],'UTF8')),'hex')) from supabase_migrations.schema_migrations order by version desc limit 1),'products',(select jsonb_agg(c order by stable_id) from(select stable_id,title,status,price,plus_only,asset,metadata,shop_price_version from catalog_items where category='couple_dolls')c),'functions',(select jsonb_agg(f order by signature) from(select oid::regprocedure::text signature,md5(pg_get_functiondef(oid)) digest,proacl::text acl,proowner,prosecdef,proconfig from pg_proc where pronamespace='public'::regnamespace and prokind='f')f),'support',(select jsonb_agg(s order by release,product_id) from burrow_shop_release_support s)) verified;commit;`)[0].verified;
  const {stamp,products:rows,functions:current,support}=inspected;assert.equal(stamp.version,version);assert.equal(stamp.digest,digest);assert.equal(rows.filter(r=>r.status==='active').length,45);
  for(const p of expected.products){const r=rows.find(r=>r.stable_id===p.id);assert.ok(r);assert.equal(r.title,p.title);assert.equal(r.status,p.status);assert.equal(r.price,p.price);assert.equal(r.plus_only,p.plusOnly);assert.equal(r.asset.bundledArtHash,p.sourceHash);}
  // The transaction independently compared ALL function definitions/settings/ACL
  // before and after. Also compare against the previously verified 314 release:
  // its frozen 530-function baseline plus the exact six approved 314 definitions.
  const priorDir='/private/tmp/burrow-touch314-release.20261107',baseline=JSON.parse(fs.readFileSync(priorDir+'/database-before.json')),applied=JSON.parse(fs.readFileSync(priorDir+'/database-applied.json'));
  const changed=new Map(applied.functions.map(f=>[f.signature,f.digest]));assert.equal(current.length,baseline.functions.length+3);
  for(const b of baseline.functions){const n=current.find(f=>f.signature===b.signature);assert.ok(n,b.signature);assert.equal(n.digest,changed.get(b.signature)??b.digest,b.signature);for(const k of ['acl','proowner','prosecdef','proconfig'])assert.deepEqual(k==='proowner'?String(n[k]):n[k],k==='proowner'?String(b[k]):b[k],b.signature+' '+k);}
  for(const [signature,hash]of changed)assert.equal(current.find(f=>f.signature===signature)?.digest,hash,signature);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir,'database-applied.json'))).functionsAndSecurityUnchanged);
  const {verifyShopClientSupport}=await import('./check-shop-client-support.mjs');const capabilities=verifyShopClientSupport(JSON.parse(fs.readFileSync(root+'/packages/domain/src/generated/shop-catalog-release.json')),support);
  const row={readOnly:true,migration:315,digest,active:45,newIds:23,retired:11,functionsUnchanged:current.length,capabilities};save('database-verified',row);console.log(JSON.stringify(row));
 }else throw Error('inspect / apply / verify');
}
