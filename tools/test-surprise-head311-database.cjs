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
 // Use the real published catalog resolver and storage CHECK, not a permissive frame mock.
 await db.exec(`create table content_revisions(id text primary key,status text);insert into content_revisions values('approved-revision','published');
 create table app_config(key text primary key,value text);insert into app_config values('app_major_update_content_revision','approved-revision');
 create table catalog_items(stable_id text primary key,revision_id text,item_type text,category text,title text,description text,price integer,plus_only boolean,tradable boolean,tags text[],asset jsonb,metadata jsonb,is_placeholder boolean,status text,shop_price_version bigint default 0,updated_at timestamptz default now());`);
 const bundled=fs.readFileSync('supabase/migrations/20261022000259_bundled_shop_catalog.sql','utf8');
 await db.exec(bundled.slice(bundled.indexOf('create table public.burrow_shop_catalog_releases'),bundled.indexOf('create function public.publish_burrow_shop_catalog_v1')));
 const prior=JSON.parse(fs.readFileSync('tools/fixtures/surprise-head-before-catalog.json'));
 for(const p of prior.products)await q(`insert into catalog_items(stable_id,revision_id,item_type,category,title,description,price,plus_only,tradable,tags,asset,metadata,is_placeholder,status) values($1,'approved-revision',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,false,$12)`,[p.id,p.type,p.category,p.title,p.description,p.seed.price,p.seed.plusOnly,p.seed.tradable,p.tags,JSON.stringify(p.asset),JSON.stringify(p.metadata),p.status]);
 await q('insert into burrow_shop_release_support select $1,unnest($2::text[])',[require('../catalog/approvals/app131-version-capability-2026-11-04.json').release,require('../packages/domain/src/generated/shop-catalog-release.json').clients[require('../catalog/approvals/app131-version-capability-2026-11-04.json').release]]);
 const offer=pricing.slice(pricing.indexOf('create function public.burrow_service_offer_v1'),pricing.indexOf('-- Fail closed')).replace('create function','create or replace function');await db.exec(offer);
 globalThis.beforeUnrelated=await q("select * from catalog_items where item_type<>'surprise' order by stable_id");
 globalThis.beforeEconomic=await q('select * from wallets order by user_id');
 globalThis.beforeSettings=await q('select * from app_config order by key');
 globalThis.beforeFunctions=await q("select oid::regprocedure::text signature,pg_get_functiondef(oid) definition,proacl::text acl,proconfig from pg_proc where pronamespace='public'::regnamespace order by signature");
 await db.exec(fs.readFileSync('supabase/migrations/20261105000311_surprise_head_collection.sql','utf8'));

});


after(async()=>db?.close());beforeEach(async()=>db.exec('begin'));afterEach(async()=>db.exec('rollback'));
const collection=JSON.parse(fs.readFileSync('catalog/burrow-shop-products.json')).products.filter(p=>p.type==='surprise'&&p.status==='active'&&p.metadata.animationId<32);
const headPay=(p,patch={})=>rpc('pay_burrow_surprise_head_v2',[...args({frame:p.metadata.frameId,price:200,...patch}),p.metadata.animationId]);
test('22 real catalog products pay once, require both media, publish correct animation and recover status',async()=>{
 await db.exec("update wallets set carrot_balance=10000;insert into store_subscription_states(store,environment,credential,user_id,snapshot,observed_at,event_at) values('apple','production','qa-heads','"+A+"',jsonb_build_object('state','active','periodEnd',(now()+interval '1 day')::text),now(),now())");
 for(const [index,p] of collection.entries()){const patch={key:require('node:crypto').randomUUID()},before=await balance();const ticket=await headPay(p,patch);assert.equal(ticket.paid,true,p.title);assert.ok(ticket.photoPath.endsWith('/face.webp'));
 await headPay(p,patch);assert.equal(await balance(),before-200);assert.equal((await rpc('read_burrow_surprises_v1',[B,null,false])).items.some(x=>x.id===ticket.id),false);
 await upload(ticket);await rpc('complete_burrow_surprise_v1',[A,ticket.id]);await rpc('complete_burrow_surprise_v1',[A,ticket.id]);
 assert.equal((await rpc('read_burrow_surprises_v1',[B,null,false])).items.find(x=>x.id===ticket.id).animation_id,p.metadata.animationId);
 for(const [user,direction]of[[A,'sent'],[B,'received']])assert.equal((await rpc('burrow_surprise_history_v1',[user,direction,null,null])).items.find(x=>x.id===ticket.id).frame,p.metadata.frameId);
 const status=await rpc('burrow_surprise_head_status_v2',[A,patch.key,B,VERSION]);assert.equal(status.headVersion,1);assert.equal(await balance(),before-200);
 // The next send must be the newest even though now() is transaction-stable.
 await q("update burrow_surprises set sent_at=now()-$2::integer*interval '1 second' where id=$1",[ticket.id,collection.length-index]);
 }assert.equal((await q('select count(*)::int n from currency_ledger'))[0].n,22);
});
test('mismatched frame/ID, short or long audio, changed price, relationship and economic domain cannot charge',async()=>{
 const p=collection[0];for(const duration of[9999,60001,null])assert.equal((await headPay(p,{duration})).error,'invalid_request');
 assert.equal((await rpc('pay_burrow_surprise_head_v2',[...args({frame:p.metadata.frameId,price:200}),31])).error,'invalid_request');
 assert.equal((await headPay(p,{price:300})).error,'price_changed');assert.equal((await headPay(p,{partner:C})).error,'pair_changed');
 await db.exec("insert into account_economic_domains(user_id,domain) values('"+A+"','sandbox')");await db.exec('savepoint mismatch');await assert.rejects(headPay(p),/economic_domain_mismatch/);await db.exec('rollback to mismatch');assert.equal(await balance(),1000);
});
test('immutable intent and exact price/Plus settings remain authoritative',async()=>{
 const p=collection[0];const first=await headPay(p);assert.equal(first.paid,true);
 assert.equal((await headPay(collection[1])).error,'idempotency_conflict');assert.equal(await balance(),800);
 await q('update catalog_items set price=500,plus_only=true where stable_id=$1',[collection[1].id]);
 assert.equal((await headPay(collection[1],{key:require('node:crypto').randomUUID(),price:500})).error,'plus_required');assert.equal(await balance(),800);
});
test('Free latest-five per direction and shared Plus restoration retain their existing contract',async()=>{
 const p=collection[0];await db.exec('update wallets set carrot_balance=10000');let oldest;
 for(let i=0;i<7;i++){
  const ticket=await headPay(p,{key:require('node:crypto').randomUUID()});
  await upload(ticket);await rpc('complete_burrow_surprise_v1',[A,ticket.id]);
  // Each send shares this test transaction's now(). Give it a distinct time
  // so the first send is oldest independently of random UUID tie-breaks.
  await q("update burrow_surprises set sent_at=now()-$2::integer*interval '1 second' where id=$1",[ticket.id,7-i]);
  if(!oldest)oldest=ticket.id;
 }
 for(const[user,direction]of[[A,'sent'],[B,'received']])assert.equal((await rpc('burrow_surprise_history_v1',[user,direction,null,null])).items.length,5);
 assert.ok((await q('select history_overflow_at from burrow_surprises where id=$1',[oldest]))[0].history_overflow_at);
 await db.exec("insert into store_subscription_states(store,environment,credential,user_id,snapshot,observed_at,event_at) values('apple','production','shared-head-plus','"+B+"',jsonb_build_object('state','active','periodEnd',(now()+interval '1 day')::text),now(),now())");
 assert.equal((await rpc('burrow_surprise_history_v1',[A,'sent',null,null])).items.length,7);
});
test('legacy completion is financially preserved but cannot repopulate new history',async()=>{
 // Emulate an already-paid ticket surviving the approved history reset.
 await q("update catalog_items set status='active',price=300,plus_only=false where stable_id='surprise:santa'");const ticket=await pay();assert.equal(ticket.paid,true);await upload(ticket);await rpc('complete_burrow_surprise_v1',[A,ticket.id]);
 const row=(await q('select * from burrow_surprises where id=$1',[ticket.id]))[0];assert.ok(row.sent_at);assert.ok(row.history_deleted_at);assert.equal(await balance(),700);
 assert.equal((await rpc('burrow_surprise_history_v1',[B,'received',null,null])).items.length,0);
});
test('catalog transition changes only Surprise products; all old functions, settings and wallets remain exact',async()=>{
 assert.deepEqual(await q("select * from catalog_items where item_type<>'surprise' order by stable_id"),globalThis.beforeUnrelated);
 assert.deepEqual(await q('select * from wallets order by user_id'),globalThis.beforeEconomic);assert.deepEqual(await q('select * from app_config order by key'),globalThis.beforeSettings);
 const after=await q("select oid::regprocedure::text signature,pg_get_functiondef(oid) definition,proacl::text acl,proconfig from pg_proc where pronamespace='public'::regnamespace order by signature");for(const before of globalThis.beforeFunctions)assert.deepEqual(after.find(x=>x.signature===before.signature),before);
 const products=await q("select * from catalog_items where item_type='surprise' and status='active'");assert.equal(products.length,22);assert.ok(products.every(p=>p.price===200&&!p.plus_only));
 for(const fn of ['pay_burrow_surprise_head_v2','prepare_burrow_surprise_head_v2'])for(const role of['anon','authenticated'])assert.equal((await q("select has_function_privilege($1,$2,'execute') allowed",[role,fn+'(uuid,uuid,text,uuid,text,integer,text,integer,integer)']))[0].allowed,false);
 assert.deepEqual((await q("select allowed_mime_types from storage.buckets where id='burrow-surprises'"))[0].allowed_mime_types.sort(),['audio/mp4','image/jpeg','image/webp'].sort());
});

test('328 adds only the 21 offers, preserves prior prices and supports payment, delivery and both histories',async()=>{
 const source='37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622';
 const release=require('../packages/domain/src/generated/shop-catalog-release.json');
 await q('insert into burrow_shop_release_support select $1,unnest($2::text[])',[source,release.clients[source]]);
 const source328='9dd1e529c91b7dfab2c15436c47e4f81a0a6b669accd31a422cd28a851deca7b';
 const before=await q('select * from catalog_items order by stable_id');
 await db.exec(fs.readFileSync('supabase/migrations/20261113000328_surprise_love_collection.sql','utf8').replace(/^begin;$/m,'').replace(/^commit;$/m,''));
 const after=await q('select * from catalog_items order by stable_id');
 const newRows=after.filter(p=>p.metadata?.animationId>=32);
 assert.equal(newRows.length,21);
 assert.deepEqual(after.filter(p=>!(p.metadata?.animationId>=32)),before);
 assert.deepEqual((await q('select product_id from burrow_shop_release_support where release=$1 order by product_id collate "C"',[source328])).map(r=>r.product_id),[...release.clients[source328]].sort());
 await db.exec('update wallets set carrot_balance=3000');
 for(const p of newRows){
  assert.equal(p.price,100);assert.equal(p.plus_only,false);
  const key=require('node:crypto').randomUUID();
  const parameters=[...args({key,frame:p.metadata.frameId,price:100}),p.metadata.animationId];
  const before=await balance(),ticket=await rpc('pay_burrow_surprise_head_v2',parameters);
  assert.equal(ticket.paid,true,p.title);
  await rpc('pay_burrow_surprise_head_v2',parameters);
  assert.equal(await balance(),before-100);
  await upload(ticket);
  await rpc('complete_burrow_surprise_v1',[A,ticket.id]);
  assert.equal((await rpc('read_burrow_surprises_v1',[B,null,false])).items.find(x=>x.id===ticket.id)?.animation_id,p.metadata.animationId);
  for(const [user,direction] of [[A,'sent'],[B,'received']])
   assert.equal((await rpc('burrow_surprise_history_v1',[user,direction,null,null])).items.find(x=>x.id===ticket.id)?.frame,p.metadata.frameId);
  await q("update burrow_surprises set sent_at=now()-$2::integer*interval '1 second' where id=$1",[ticket.id,53-p.metadata.animationId]);
 }
});

test('330 keeps all existing rows and capability sets, charges once and delivers all ten new offers into both histories',async()=>{
 const release=require('../packages/domain/src/generated/shop-catalog-release.json');
 const seasonalRelease='aae1f07fed6add8e412959958fb37fef6ebfe57e07754a2a503a6c25338628ec';
 const source328='37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622';
 const previous='9dd1e529c91b7dfab2c15436c47e4f81a0a6b669accd31a422cd28a851deca7b';
 await q('insert into burrow_shop_release_support select $1,unnest($2::text[])',[source328,release.clients[source328]]);
 const apply=name=>db.exec(fs.readFileSync('supabase/migrations/'+name+'.sql','utf8').replace(/^begin;$/m,'').replace(/^commit;$/m,''));
 await apply('20261113000328_surprise_love_collection');
 const before=await q('select * from catalog_items order by stable_id');
 const originalSupport=await q('select * from burrow_shop_release_support order by release,product_id');
 await apply('20261114000330_surprise_seasonal_collection');
 const after=await q('select * from catalog_items order by stable_id');
 assert.deepEqual(after.filter(p=>!(p.metadata?.animationId>=53)),before);
 assert.deepEqual(await q('select * from burrow_shop_release_support where release<>$1 order by release,product_id',[seasonalRelease]),originalSupport);
 const ids=(await q('select product_id from burrow_shop_release_support where release=$1 order by product_id collate "C"',[seasonalRelease])).map(r=>r.product_id);
 assert.deepEqual(ids,[...release.clients[seasonalRelease]].sort()); assert.equal(ids.length,611);assert.equal(release.clients[previous].length,601);
 const added=after.filter(p=>p.metadata?.animationId>=53).sort((a,b)=>a.metadata.animationId-b.metadata.animationId);
 assert.equal(added.length,10);
 for(const role of ['anon','authenticated'])assert.equal((await q("select has_function_privilege($1,'public.prepare_burrow_surprise_head_v2(uuid,uuid,text,uuid,text,integer,text,integer,integer)','execute') allowed",[role]))[0].allowed,false);
 for(const [i,p] of added.entries()){
  assert.equal(p.metadata.animationId,53+i);assert.equal(p.price,100);assert.equal(p.plus_only,false);
  const key=require('node:crypto').randomUUID(),input=args({key,frame:p.metadata.frameId,price:100});
  const before=await balance();
  assert.equal((await rpc('pay_burrow_surprise_head_v2',[...input,52])).error,'invalid_request');
  const ticket=await rpc('pay_burrow_surprise_head_v2',[...input,p.metadata.animationId]);
  assert.equal(ticket.paid,true,p.title);
  await rpc('pay_burrow_surprise_head_v2',[...input,p.metadata.animationId]);
  assert.equal(await balance(),before-100);
  await upload(ticket);await rpc('complete_burrow_surprise_v1',[A,ticket.id]);
  assert.equal((await rpc('read_burrow_surprises_v1',[B,null,false])).items.find(x=>x.id===ticket.id)?.animation_id,p.metadata.animationId);
  for(const [user,direction] of [[A,'sent'],[B,'received']])
   assert.equal((await rpc('burrow_surprise_history_v1',[user,direction,null,null])).items.find(x=>x.id===ticket.id)?.frame,p.metadata.frameId);
  await q("update burrow_surprises set sent_at=now()-$2::integer*interval '1 second' where id=$1",[ticket.id,10-i]);
 }
});

test('migration 359 grants one starter, never bills the introductory Surprise, and guards the anniversary by relationship version',async()=>{
 const old=A, owner='44444444-4444-4444-8444-444444444444', partner='55555555-5555-4555-8555-555555555555';
 const toy='burrow_art_couple_dolls_22', other='burrow_art_couple_dolls_11';
 await db.exec(`
 alter table pairings add column relationship_since date;
 alter table burrow_surprises add constraint burrow_surprises_price_paid_check check(price_paid between 1 and 1000000);
 create table user_inventory(owner_id uuid,item_id text,source text,unique(owner_id,item_id));
 create table room_loadouts(room_type text,owner_id uuid,slot text,item_id text,updated_by uuid,updated_at timestamptz default now());
 create unique index home_slots on room_loadouts(owner_id,slot) where room_type='home';
 create function activate_personal_room_v1(uuid) returns void language sql as $$ select $$;
 create function lock_burrow_inventory(uuid,uuid) returns void language sql as $$ select $$;
 create function burrow_pair_economy_allowed_v1(uuid,uuid) returns boolean language sql as $$select same_economic_domain_v1($1,$2)$$;
 `);
 const sql=fs.readFileSync('supabase/migrations/20261127000359_onboarding_gifts.sql','utf8');
 await db.exec(sql.replace(/^begin;/,'').replace(/commit;\s*$/,''));
 await q('insert into profiles(id) values($1),($2)',[owner,partner]);
 const claim=(id,item)=>rpc('claim_burrow_starter_plushie',[id,item]);
 assert.equal((await claim(old,toy)).error,'ineligible');
 assert.equal((await claim(owner,'other')).error,'invalid_request');
 assert.equal((await claim(owner,toy)).toyId,toy);
 assert.equal((await claim(owner,other)).toyId,toy);
 assert.equal((await q('select item_id from user_inventory where owner_id=$1',[owner])).length,1);
 assert.equal((await q('select item_id from room_loadouts where owner_id=$1',[owner]))[0].item_id,toy);
 const prepare=(patch={})=>rpc('prepare_onboarding_surprise',Object.values({owner,partner,version:VERSION,key:KEY,frame:'head_pov_you_miss_me',duration:12000,digest:'b'.repeat(64),price:null,animation:17,...patch}));
 assert.equal((await prepare()).error,'pair_changed');
 assert.equal((await q('select id from burrow_surprises where sender_id=$1',[owner])).length,0);
 await q('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[owner,partner]);
 assert.equal((await prepare({animation:16})).error,'invalid_request');
 const ticket=await prepare();assert.ok(ticket.id);assert.equal((await prepare()).id,ticket.id);
 assert.equal((await prepare({digest:'c'.repeat(64)})).error,'idempotency_conflict');
 assert.equal((await prepare({key:require('node:crypto').randomUUID()})).error,'already_claimed');
 assert.equal((await rpc('complete_burrow_surprise_v1',[owner,ticket.id])).error,'media_incomplete');
 await upload(ticket);
 assert.equal((await rpc('complete_burrow_surprise_v1',[owner,ticket.id])).spent,0);
 assert.equal((await rpc('complete_burrow_surprise_v1',[owner,ticket.id])).applied,false);
 assert.equal((await q('select 1 from currency_ledger where user_id=$1',[owner])).length,0);
 assert.equal((await rpc('read_burrow_surprises_v1',[partner,null,false])).items.filter(i=>i.id===ticket.id).length,1);
 assert.equal((await rpc('set_burrow_anniversary',[owner,partner,'old','2024-02-29'])).error,'pair_changed');
 assert.equal((await rpc('set_burrow_anniversary',[owner,partner,VERSION,'2024-02-29'])).relationshipSince,'2024-02-29');
 assert.equal((await q("select count(*)::integer n from pairings where relationship_since='2024-02-29'"))[0].n,2);
});
