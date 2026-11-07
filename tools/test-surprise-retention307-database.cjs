const {test,before,after,beforeEach,afterEach}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333',PV='a'.repeat(32);let db,original;
const sql=f=>fs.readFileSync('supabase/migrations/'+f+'.sql','utf8');
const q=async(s,p=[])=> (await db.query(s,p)).rows;
const rpc=async(n,p=[])=> (await q(`select ${n}(${p.map((_,i)=>'$'+(i+1))}) result`,p))[0].result;
const history=(user=A,direction='received',cursor=null)=>rpc('burrow_surprise_history_v1',[user,direction,cursor?.sentAt??null,cursor?.id??null]);
async function seed(n=8){for(let i=0;i<n;i++)for(const [sender,recipient]of [[A,B],[B,A]])await q(`insert into burrow_surprises(sender_id,recipient_id,pair_version,frame,duration_ms,digest,idempotency_key,photo_path,audio_path,sent_at,paid_at)
 values($1,$2,$3,'santa',12000,repeat('b',64),gen_random_uuid(),gen_random_uuid()||'/face.jpg',gen_random_uuid()||'/voice.m4a',now()-interval '1 day'+$4*interval '1 minute',now()-interval '1 day')`,[sender,recipient,PV,i]);}
async function plus(active=true){await q(`insert into store_subscription_states(store,environment,credential,user_id,snapshot,observed_at,event_at)
 values('apple','production','qa-receipt',$1,jsonb_build_object('state',$2::text,'periodEnd',(now()+interval '1 day')::text),now(),now())
 on conflict(store,environment,credential) do update set snapshot=excluded.snapshot,observed_at=excluded.observed_at,event_at=excluded.event_at`,[A,active?'active':'expired']);}
before(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values('${A}'),('${B}'),('${C}');create table profiles(id uuid primary key);insert into profiles select id from auth.users;
 create table pairings(user_id uuid primary key,partner_user_id uuid);insert into pairings values('${A}','${B}'),('${B}','${A}');
 create table versions(version text);insert into versions values('${PV}');
 create function lock_burrow_pair(uuid) returns uuid language sql as $$select a.partner_user_id from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id where a.user_id=$1$$;
 create function burrow_pair_version_v1(uuid,uuid) returns text language sql as $$select version from versions$$;
 create table subscriptions(user_id uuid,plan text,status text,current_period_end timestamptz,apple_original_transaction_id text,google_purchase_token text,store_environment text);
 create function economic_domain_v1(uuid) returns text language sql as $$select 'production'::text$$;
 create function same_economic_domain_v1(uuid,uuid) returns boolean language sql as $$select true$$;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,created_at timestamptz default now(),unique(bucket_id,name));
 create table wallets(user_id uuid primary key,carrot_balance integer,version integer default 0,updated_at timestamptz default now());insert into wallets(user_id,carrot_balance) values('${A}',1000),('${B}',1000);
 create table currency_ledger(user_id uuid,requested_delta integer,delta integer,balance_after integer,reason text,reference_type text,reference_id text,idempotency_key text,unique(user_id,idempotency_key));`);
 const store=sql('20261024000270_store_subscription_state');await db.exec(store.slice(store.indexOf('create table public.store_subscription_states'),store.indexOf('-- Retain a non-PII')));
 const domains=sql('20261024000271_economic_domains');await db.exec(domains.slice(domains.indexOf('create or replace function public.has_own_active_plus'),domains.indexOf('-- Reuse the established pair-seat')));
 const wallet=sql('20260920000139_burrow_coin_purchases');let fn=wallet.slice(wallet.indexOf('create or replace function public.change_carrot_balance_v1'));await db.exec(fn.slice(0,fn.indexOf('end;\n$$;')+9));
 await db.exec(sql('20261008000204_burrow_surprise_room'));await db.exec(sql('20261009000206_burrow_surprise_frames_history'));
 await db.exec('alter table burrow_surprises add column paid_at timestamptz;');
 original=(await q(`select pg_get_functiondef('complete_burrow_surprise_v1(uuid,uuid)'::regprocedure) source`))[0].source;
 await db.exec(sql('20261104000307_surprise_history_retention'));
});
after(async()=>db?.close());beforeEach(async()=>db.exec('begin'));afterEach(async()=>db.exec('rollback'));
test('Free latest five are independently ranked in each direction and mirrored for the partner',async()=>{
 await seed();const ar=await history(),as=await history(A,'sent'),br=await history(B),bs=await history(B,'sent');
 assert.equal(ar.items.length,5);assert.equal(as.items.length,5);assert.deepEqual(ar.items.map(x=>x.id),bs.items.map(x=>x.id));assert.deepEqual(as.items.map(x=>x.id),br.items.map(x=>x.id));assert.equal(ar.nextCursor,null);assert.equal(ar.historyLimit,5);
 assert.equal((await rpc('read_burrow_surprises_v1',[A,null,false])).items.length,10);
});
test('a manually forged cursor or media ID cannot bypass the Free five; strangers/old relations remain denied',async()=>{
 await seed();const rows=await q('select * from burrow_surprises order by sent_at,id');const old=rows[0];
 assert.equal((await rpc('read_burrow_surprises_v1',[A,old.id,false])).error,'not_found');assert.equal((await rpc('read_burrow_surprises_v1',[A,old.id,true])).error,'not_found');
 const page=await history(A,old.recipient_id===A?'received':'sent',{sentAt:old.sent_at,id:old.id});assert.equal(page.items.length,0);
 assert.equal((await history(C)).items.length,0);await db.exec("update versions set version=repeat('c',32)");assert.equal((await history()).items.length,0);
});
test('actual shared Plus resolver restores all not-deleted records and retains pagination beyond twenty',async()=>{
 await seed(25);await plus();assert.equal((await rpc('burrow_has_plus_v1',[B])),true);
 const first=await history(),second=await history(A,'received',first.nextCursor);assert.equal(first.items.length,20);assert.equal(second.items.length,5);assert.equal(first.historyLimit,null);
 const oldest=(await q('select id from burrow_surprises order by sent_at,id limit 1'))[0].id;assert.ok(!(await rpc('read_burrow_surprises_v1',[A,oldest,false])).error);
 assert.equal((await q('select count(*)::int n from burrow_surprises where history_overflow_at is not null'))[0].n,0);
});
test('overflow begins at displacement, never at send age; latest five always survive',async()=>{
 await seed(6);const rows=await q('select * from burrow_surprises where sender_id=$1 order by sent_at desc,id desc',[A]);
 assert.ok(rows.slice(0,5).every(r=>r.history_overflow_at===null));assert.ok(rows[5].history_overflow_at);assert.ok(new Date(rows[5].history_overflow_at)>new Date(rows[5].sent_at));
 await db.exec("update burrow_surprises set history_overflow_at=now()-interval '31 days';update burrow_surprise_retention_scopes set checked_at=now()-interval '2 hours'");
 await rpc('maintain_surprise_history_v1',[100]);assert.equal((await q('select count(*)::int n from burrow_surprises where history_deleted_at is not null'))[0].n,2);
 assert.equal((await history()).items.length,5);
});
test('thirty-day deadline does not expire early; only content expires, financial receipt fields and wallets survive',async()=>{
 await seed(8);const financial=()=>q('select id,sender_id,recipient_id,digest,idempotency_key,paid_at,sent_at,expired_at from burrow_surprises order by id');const before=await financial(),wallet=await q('select * from wallets order by user_id');
 await db.exec("update burrow_surprises set history_overflow_at=now()-interval '29 days 23 hours' where history_overflow_at is not null");await rpc('maintain_surprise_history_v1',[100]);assert.equal((await q('select count(*)::int n from burrow_surprises where history_deleted_at is not null'))[0].n,0);
 await db.exec("update burrow_surprises set history_overflow_at=now()-interval '30 days' where history_overflow_at is not null");await rpc('maintain_surprise_history_v1',[100]);assert.equal((await q('select count(*)::int n from burrow_surprises where history_deleted_at is not null'))[0].n,6);
 assert.deepEqual(await financial(),before);assert.deepEqual(await q('select * from wallets order by user_id'),wallet);assert.equal((await q('select count(*)::int n from currency_ledger'))[0].n,0);
 assert.equal((await q(`select pg_get_functiondef('complete_burrow_surprise_v1(uuid,uuid)'::regprocedure) source`))[0].source,original);
});
test('Plus within grace cancels the deadline; downgrade starts a fresh grace window',async()=>{
 await seed();await db.exec("update burrow_surprises set history_overflow_at=now()-interval '29 days' where history_overflow_at is not null");await plus();await history();assert.equal((await q('select count(*)::int n from burrow_surprises where history_overflow_at is not null'))[0].n,0);
 await plus(false);await history();const overflow=await q('select history_overflow_at from burrow_surprises where history_overflow_at is not null');assert.equal(overflow.length,6);assert.ok(overflow.every(r=>new Date(r.history_overflow_at)>Date.now()-60000));
});
test('a Plus pulse between cron runs cannot be lost and cause immediate deletion after downgrade',async()=>{
 await seed();await db.exec("update burrow_surprises set history_overflow_at=now()-interval '31 days' where history_overflow_at is not null");await plus();await plus(false);
 assert.equal((await q('select count(*)::int n from burrow_surprise_plus_resets'))[0].n,2);
 await db.exec("update burrow_surprise_retention_scopes set checked_at=now()-interval '2 hours'");await rpc('maintain_surprise_history_v1',[100]);assert.equal((await q('select count(*)::int n from burrow_surprises where history_deleted_at is not null'))[0].n,0);
});
test('expired media joins existing garbage collection; Plus cannot revive permanently deleted content',async()=>{
 await seed();await db.exec("insert into storage.objects(bucket_id,name,created_at) select 'burrow-surprises',photo_path,now()-interval '2 days' from burrow_surprises union all select 'burrow-surprises',audio_path,now()-interval '2 days' from burrow_surprises;update burrow_surprises set history_overflow_at=now()-interval '31 days' where history_overflow_at is not null");
 await rpc('maintain_surprise_history_v1',[100]);const paths=await rpc('collect_surprise_garbage_v1');assert.equal(paths.length,12);
 await plus();assert.equal((await history()).items.length,5);const old=(await q('select id from burrow_surprises where history_deleted_at is not null limit 1'))[0].id;assert.equal((await rpc('read_burrow_surprises_v1',[A,old,false])).error,'not_found');
});
test('retention helpers/tables are private; ordinary users cannot delete, alter eligibility, or read other archives',async()=>{
 for(const name of ['refresh_surprise_retention_v1(uuid,uuid,text,boolean)','visible_surprise_history_v1(uuid,uuid,text)','maintain_surprise_history_v1(integer)'])assert.equal((await q(`select has_function_privilege('authenticated',$1,'execute') allowed`,[name]))[0].allowed,false);
 for(const name of ['burrow_surprise_retention_scopes','burrow_surprise_plus_resets'])assert.equal((await q(`select has_table_privilege('authenticated',$1,'select,insert,update,delete') allowed`,[name]))[0].allowed,false);
});
