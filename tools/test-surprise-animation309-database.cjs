const {test,before,after,beforeEach,afterEach}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs');const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333',KEY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',VERSION='a'.repeat(32);let db;let protectedFunctions;
const q=async(s,p=[])=>(await db.query(s,p)).rows;
const rpc=async(n,p=[])=>(await q(`select ${n}(${p.map((_,i)=>'$'+(i+1)).join(',')}) r`,p))[0].r;
const args=(patch={})=>Object.values({user:A,partner:B,version:VERSION,key:KEY,frame:'santa',duration:12000,digest:'b'.repeat(64),price:300,...patch});
const pay=(patch={})=>rpc('pay_burrow_surprise_v1',args(patch));
const balance=async()=>(await q('select carrot_balance from wallets where user_id=$1',[A]))[0].carrot_balance;
const upload=async item=>{await q("insert into storage.objects(bucket_id,name) values('burrow-surprises',$1),('burrow-surprises',$2)",[item.photoPath,item.audioPath]);};
before(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text,created_at timestamptz default now(),unique(bucket_id,name));
 create table profiles(id uuid primary key,timezone_name text default 'UTC');insert into profiles(id) values('${A}'),('${B}'),('${C}');
 create table pairings(user_id uuid primary key,partner_user_id uuid);insert into pairings values('${A}','${B}'),('${B}','${A}');
 create table versions(version text);insert into versions values('${VERSION}');
 create function lock_burrow_pair(uuid) returns uuid language sql as $$select p.partner_user_id from pairings p join pairings q on q.user_id=p.partner_user_id and q.partner_user_id=p.user_id where p.user_id=$1$$;
 create function burrow_pair_version_v1(uuid,uuid) returns text language sql as $$select version from versions$$;
 create table wallets(user_id uuid primary key,carrot_balance integer,version integer default 0,updated_at timestamptz default now());insert into wallets(user_id,carrot_balance) values('${A}',1000),('${B}',1000);
 create table currency_ledger(user_id uuid,requested_delta integer,delta integer,balance_after integer,reason text,reference_type text,reference_id text,idempotency_key text,created_at timestamptz default now(),unique(user_id,idempotency_key));
 create table offer(price integer,denied text);insert into offer values(300,null);
 create function burrow_service_offer_v1(uuid,text,text) returns jsonb language sql as $$select case when denied is null then jsonb_build_object('price',price,'version',0) else jsonb_build_object('error',denied) end from offer$$;`);
 const wallet=fs.readFileSync('supabase/migrations/20260920000139_burrow_coin_purchases.sql','utf8').split('create or replace function public.change_carrot_balance_v1')[1];
 await db.exec('create or replace function public.change_carrot_balance_v1'+wallet.slice(0,wallet.indexOf('end;\n$$;')+9));
 for(const f of ['20261008000204_burrow_surprise_room','20261009000206_burrow_surprise_frames_history','20261017000243_surprise_delivery_recovery']){
  if(f.includes('243'))await db.exec("create schema realtime;create table realtime.notifications(payload jsonb,event text,topic text,private boolean);create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$insert into realtime.notifications values($1,$2,$3,$4)$$;");
  await db.exec(fs.readFileSync('supabase/migrations/'+f+'.sql','utf8'));
 }
 await db.exec('alter table burrow_surprises add column price_paid integer not null default 300;');
 const pricing=fs.readFileSync('supabase/migrations/20261013000227_burrow_service_catalog_permissions.sql','utf8');
 const start=pricing.indexOf('create function public.prepare_burrow_surprise_v2');
 await db.exec(pricing.slice(start,pricing.indexOf('end $$;',start)+7));
 await db.exec(fs.readFileSync('supabase/migrations/20261022000261_surprise_paid_delivery.sql','utf8'));
 // Actual economic-domain resolver and transfer trigger, not a boolean mock.
 await db.exec('create table burrow_coin_transactions(user_id uuid,environment text);create table subscriptions(user_id uuid,store_environment text);');
 const domains=fs.readFileSync('supabase/migrations/20261024000271_economic_domains.sql','utf8');
 await db.exec(domains.slice(domains.indexOf('create table public.account_economic_domains'),domains.indexOf('create function public.lock_economic_account_v1')));
 await db.exec(domains.slice(domains.indexOf('create function public.enforce_economic_transfer_v1'),domains.indexOf('create trigger security_gift_domain')));
 await db.exec('create trigger security_surprise_domain before insert or update of sender_id,recipient_id,paid_at on burrow_surprises for each row execute function enforce_economic_transfer_v1();');
 await db.exec(`create schema auth;create table auth.users(id uuid primary key);insert into auth.users select id from profiles;
 alter table subscriptions add column plan text,add column status text,add column current_period_end timestamptz,add column apple_original_transaction_id text,add column google_purchase_token text;`);
 const store=fs.readFileSync('supabase/migrations/20261024000270_store_subscription_state.sql','utf8');
 await db.exec(store.slice(store.indexOf('create table public.store_subscription_states'),store.indexOf('-- Retain a non-PII')));
 await db.exec(domains.slice(domains.indexOf('create or replace function public.has_own_active_plus'),domains.indexOf('-- Reuse the established pair-seat')));
 await db.exec(fs.readFileSync('supabase/migrations/20261104000307_surprise_history_retention.sql','utf8'));
 protectedFunctions=await q(`select oid::regprocedure::text signature,pg_get_functiondef(oid) definition,proacl::text acl,proconfig from pg_proc where pronamespace='public'::regnamespace and proname in('pay_burrow_surprise_v1','prepare_burrow_surprise_v2','complete_burrow_surprise_v1','cancel_paid_burrow_surprise_v1','collect_surprise_garbage_v1','visible_surprise_history_v1','burrow_has_plus_v1') order by signature`);
 await db.exec(fs.readFileSync('supabase/migrations/20261105000309_surprise_animation_templates.sql','utf8'));

});

after(async()=>db?.close());beforeEach(async()=>db.exec('begin'));afterEach(async()=>db.exec('rollback'));
const animationPay=(id,patch={})=>rpc('pay_burrow_surprise_animation_v1',[...args(patch),id]);
test('all ten IDs survive pay, media commit, receiver inbox, and both history directions without another debit',async()=>{
 await db.exec("update wallets set carrot_balance=10000;insert into store_subscription_states(store,environment,credential,user_id,snapshot,observed_at,event_at) values('apple','production','qa-animations','"+A+"',jsonb_build_object('state','active','periodEnd',(now()+interval '1 day')::text),now(),now())");
 for(let id=0;id<10;id++){
  const key=require('node:crypto').randomUUID(),patch={key,digest:String(id).repeat(64)},before=await balance();
  const ticket=await animationPay(id,patch);assert.equal(ticket.paid,true);assert.equal(await balance(),before-300);
  assert.equal((await q('select animation_id from burrow_surprises where id=$1',[ticket.id]))[0].animation_id,id);
  await animationPay(id,patch);assert.equal(await balance(),before-300);
  await upload(ticket);await rpc('complete_burrow_surprise_v1',[A,ticket.id]);await rpc('complete_burrow_surprise_v1',[A,ticket.id]);
  const read=await rpc('read_burrow_surprises_v1',[B,null,false]);assert.equal(read.items.find(x=>x.id===ticket.id).animation_id,id);
  for(const [user,direction] of [[A,'sent'],[B,'received']]){
   const history=await rpc('burrow_surprise_history_v1',[user,direction,null,null]);assert.equal(history.items.find(x=>x.id===ticket.id).animation_id,id);
  }
  assert.equal(await balance(),before-300);
 }
 assert.equal((await q('select count(*)::int n from currency_ledger'))[0].n,10);
});
test('unknown, negative, null IDs fail before debit; same-key different animation is an immutable conflict',async()=>{
 for(const id of [-1,10,null])assert.equal((await animationPay(id)).error,'invalid_request');
 assert.equal(await balance(),1000);const first=await animationPay(8);assert.equal(first.paid,true);
 assert.equal((await animationPay(7)).error,'idempotency_conflict');assert.equal(await balance(),700);
 await upload(first);await rpc('complete_burrow_surprise_v1',[A,first.id]);assert.equal((await animationPay(7)).error,'idempotency_conflict');
});
test('insufficient balance preserves the original prepared metadata for an identical later retry',async()=>{
 await db.exec('update wallets set carrot_balance=100');assert.equal((await animationPay(6)).error,'insufficient_balance');
 assert.equal((await q('select animation_id from burrow_surprises')).length,0,'existing preflight rejects balance before preparing a ticket');
 await db.exec('update wallets set carrot_balance=1000');assert.equal((await animationPay(6)).paid,true);assert.equal(await balance(),700);
});
test('legacy tickets and paid retry remain Rainstorm, and cannot be reinterpreted as another animation',async()=>{
 const legacy=await pay();assert.equal((await q('select animation_id from burrow_surprises'))[0].animation_id,0);
 assert.equal((await animationPay(1)).error,'idempotency_conflict');await upload(legacy);await rpc('complete_burrow_surprise_v1',[A,legacy.id]);
 assert.equal((await rpc('read_burrow_surprises_v1',[B,null,false])).items[0].animation_id,0);assert.equal(await balance(),700);
});
test('original relationship, price, economic-domain and cancellation rules still decide eligibility',async()=>{
 assert.equal((await animationPay(4,{price:200})).error,'price_changed');assert.equal((await animationPay(4,{partner:C})).error,'pair_changed');
 await db.exec("insert into account_economic_domains(user_id,domain) values('"+A+"','sandbox')");
 await db.exec('savepoint domain');await assert.rejects(animationPay(4),/economic_domain_mismatch/);await db.exec('rollback to domain');assert.equal(await balance(),1000);
 await db.exec('delete from account_economic_domains');const ticket=await animationPay(4);assert.equal(ticket.paid,true);
 await rpc('cancel_paid_burrow_surprise_v1',[A,KEY]);assert.equal(await balance(),1000);assert.equal((await animationPay(4)).error,'draft_expired');
});
test('adding display metadata preserves original financial, retention, Plus function definitions/settings/ACLs',async()=>{
 const after=await q(`select oid::regprocedure::text signature,pg_get_functiondef(oid) definition,proacl::text acl,proconfig from pg_proc where pronamespace='public'::regnamespace and proname in('pay_burrow_surprise_v1','prepare_burrow_surprise_v2','complete_burrow_surprise_v1','cancel_paid_burrow_surprise_v1','collect_surprise_garbage_v1','visible_surprise_history_v1','burrow_has_plus_v1') order by signature`);
 assert.deepEqual(after,protectedFunctions);
 for(const fn of ['pay_burrow_surprise_animation_v1','prepare_burrow_surprise_animation_v1'])for(const role of ['anon','authenticated']){
  assert.equal((await q("select has_function_privilege($1,$2,'execute') allowed",[role,fn+'(uuid,uuid,text,uuid,text,integer,text,integer,integer)']))[0].allowed,false);
 }
});
