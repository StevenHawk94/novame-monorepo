// Restricted release: first-pair bunny assignment, no room/economic mutations.
import fs from 'node:fs';import assert from 'node:assert/strict';import{createHash}from'node:crypto';import{execFileSync}from'node:child_process';
const dir='/private/tmp/burrow-bunny317-release',version='20261107000317';fs.mkdirSync(dir,{recursive:true});
const source=fs.readFileSync('supabase/migrations/'+version+'_first_pair_bunny_resolution.sql','utf8');
const digest=createHash('sha256').update(source).digest('hex'),q=s=>"'"+s.replaceAll("'","''")+"'";
const functions=`select oid,proname,proacl,proowner,prosecdef,proconfig,case when proname='assign_pair_bunnies_v1' then '' else pg_get_functiondef(oid) end definition from pg_proc where pronamespace='public'::regnamespace and prokind='f'`;
const security=`select v from (select jsonb_build_array('relation',oid,relowner,relacl,relrowsecurity,relforcerowsecurity) v from pg_class where relnamespace in(select oid from pg_namespace where nspname in('public','auth','storage')) and relkind in('r','S','v') union all select to_jsonb(p) from pg_policies p where schemaname in('public','auth','storage')) s`;
const audit=name=>`create temporary table ${name}(name text,n bigint,digest text) on commit drop;do $audit$declare t record;begin for t in select * from protected_tables loop execute format('insert into ${name} select %L,count(*),md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' order by to_jsonb(x)::text),'''')) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);end loop;end $audit$;`;
const sql=`begin isolation level repeatable read;set local lock_timeout='5s';set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow:release317',0));
do $$begin if (select max(version) from supabase_migrations.schema_migrations)<>'20261107000316' then raise exception 'Unexpected baseline';end if;end $$;
create temporary table protected_tables on commit drop as select schemaname,tablename from pg_tables where(schemaname='public' and tablename<>'bunny_identities')or(schemaname='auth' and tablename='users')or(schemaname='cron' and tablename='job')or(schemaname='storage' and tablename in('objects','buckets'));
create temporary table functions_before on commit drop as ${functions};create temporary table security_before on commit drop as ${security};
create temporary table bunnies_before on commit drop as select * from bunny_identities;
${audit('rows_before')}
${source.replace(/^begin;\s*$/m,'').replace(/^commit;\s*$/m,'')}
${audit('rows_after')}
do $$declare actor uuid;passive uuid;begin
 if exists((select * from rows_before except select * from rows_after)union all(select * from rows_after except select * from rows_before))then raise exception 'Protected rows changed';end if;
 if exists((select * from functions_before except ${functions})union all(${functions} except select * from functions_before))then raise exception 'Unrelated function or function permissions changed';end if;
 if exists((select * from security_before except ${security})union all(${security} except select * from security_before))then raise exception 'Permissions changed';end if;
 if(select count(*)from bunny_identities)<>(select count(*)from bunnies_before)then raise exception 'Unexpected identity count';end if;
 if exists(select 1 from bunny_identities b where pair_resolved is distinct from(exists(select 1 from friendships f where b.user_id in(f.user_a,f.user_b)and f.accepted_at is not null)or exists(select 1 from pairings p where p.user_id=b.user_id)))then raise exception 'Backfill mismatch';end if;
 if exists(select 1 from bunny_identities b join bunnies_before a using(user_id)where b.user_id not in('12e29ce8-a4fa-4677-9e29-b2b2215b813d','93740b0b-e736-4276-8302-904f662379ac')and to_jsonb(b)-'pair_resolved'<>to_jsonb(a))then raise exception 'Unrelated bunny changed';end if;
 select requested_by,case when requested_by=user_a then user_b else user_a end into actor,passive from friendships where user_a='12e29ce8-a4fa-4677-9e29-b2b2215b813d' and user_b='93740b0b-e736-4276-8302-904f662379ac' and status='accepted';
 if actor is null or burrow_pair_version_v1(actor,passive)<>'61d87d602ee9ee47ad55953b21178cce' then raise exception 'Test relationship changed';end if;
 if(select variant from bunny_identities where user_id=actor)is distinct from(select variant from bunnies_before where user_id=actor)then raise exception 'Actor colour changed';end if;
 if(select variant from bunny_identities where user_id=actor)=(select variant from bunny_identities where user_id=passive)then raise exception 'Passive colour unresolved';end if;
 if exists(select 1 from bunny_identities b join bunnies_before a using(user_id)where b.user_id in(actor,passive)and to_jsonb(b)-array['variant','revision','updated_at','pair_resolved']<>to_jsonb(a)-array['variant','revision','updated_at'])then raise exception 'Unexpected bunny attributes';end if;
end $$;
insert into supabase_migrations.schema_migrations(version,name,statements)values('${version}','first_pair_bunny_resolution',array[${q(source)}]);
select jsonb_build_object('migration',317,'sha256',${q(digest)},'protectedSets',(select count(*)from rows_before),'protectedRowsUnchanged',true,'permissionsUnchanged',true,'otherFunctionsUnchanged',true,'actorPreserved',true,'passiveResolved',true,'bunnies',(select jsonb_agg(to_jsonb(b))from bunny_identities b where user_id in('12e29ce8-a4fa-4677-9e29-b2b2215b813d','93740b0b-e736-4276-8302-904f662379ac')))verified;
COMMIT_END`;
const mode=process.argv[2];assert.ok(['rehearse','apply','verify'].includes(mode));
assert.equal(fs.readFileSync('supabase/.temp/project-ref','utf8').trim(),'qleeohkhbrdvznbwgqad');
if(mode==='apply'){const passed=JSON.parse(fs.readFileSync(dir+'/rehearse.json'));assert.equal(passed.sha256,digest);assert.equal(passed.protectedRowsUnchanged,true);}
const query=mode==='verify'?`begin read only;select jsonb_build_object('migration',317,'sha256',(select encode(sha256(convert_to(statements[1],'UTF8')),'hex')from supabase_migrations.schema_migrations where version='${version}'),'latest',(select max(version)from supabase_migrations.schema_migrations),'bunnies',(select jsonb_agg(to_jsonb(b))from bunny_identities b where user_id in('12e29ce8-a4fa-4677-9e29-b2b2215b813d','93740b0b-e736-4276-8302-904f662379ac')))verified;commit;`:sql.replace('COMMIT_END',mode==='apply'?'commit;':'rollback;');
const file=dir+'/query.sql';fs.writeFileSync(file,query,{mode:0o600});
const out=JSON.parse(execFileSync('/opt/homebrew/bin/supabase',['db','query','--linked','--output','json','--file',file],{encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));
const result=(Array.isArray(out)?out:out.rows).find(r=>r.verified)?.verified;assert.equal(result?.sha256,digest);if(mode==='verify')assert.equal(result.latest,version);
fs.writeFileSync(dir+'/'+mode+'.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({mode,...result,bunnies:result.bunnies.map(b=>({variant:b.variant,revision:b.revision,pair_resolved:b.pair_resolved}))}));
