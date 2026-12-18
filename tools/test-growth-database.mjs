import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

test('401–402: schedule, attribution, rolling windows, retention and isolation',async t=>{
 const {PGlite}=await import(pathToFileURL(process.env.BURROW_PGLITE_PATH).href)
 const db=new PGlite()
 t.after(()=>db.close())
 const migration=id=>db.exec(readFileSync('supabase/migrations/'+id+'.sql','utf8'))
 const scalar=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0]
 const report=n=>scalar('select admin_growth_v1($1)',[n])
 const a=randomUUID(),b=randomUUID(),c=randomUUID(),d=randomUUID()
 await db.exec(`
 create role service_role;create role anon;create role authenticated;
 create table burrow_shop_events(slug text,title text,published bool,ends_local timestamp,version int);
 insert into burrow_shop_events values('holiday-2026','Holiday Limited',true,'2026-12-28 12:00',3);
 create table profiles(id uuid primary key,created_at timestamptz default now());
 create table pairings(user_id uuid,partner_user_id uuid,created_at timestamptz default now());
 create table store_credential_bindings(store text,credential text,user_id uuid,created_at timestamptz default now());
 create table store_subscription_states(store text,credential text,user_id uuid,environment text,snapshot jsonb,observed_at timestamptz default now());
 create table burrow_coin_transactions(store text,credential text,user_id uuid,environment text,credited integer);
 create table currency_ledger(user_id uuid,reason text,reference_type text,reference_id text,delta integer,created_at timestamptz default now());
 insert into profiles values('${a}',now()-interval '1 hour'),('${b}',now()-interval '8 days 3 hours'),
 ('${c}',now()-interval '31 days 3 hours'),('${d}',now()-interval '8 days 2 hours');
 insert into pairings values('${a}','${b}'),('${b}','${a}');`)
 for(let i=0;i<2;i++) await migration('20261217000401_holiday_extension')
 assert.equal(await scalar("select version from burrow_shop_events where ends_local='2027-01-04 12:00'"),4)
 await migration('20261218000402_growth_metrics')
 assert.equal((await report(1)).firstOpen,null)
 await db.exec(`
 delete from pairings;
 insert into pairings values('${b}','${c}'),('${c}','${b}'),('${d}','${a}');
 insert into store_credential_bindings values('apple','1','${a}'),('apple','2','${a}'),('apple','3','${b}');
 insert into store_subscription_states select store,credential,user_id,case when credential='3' then 'sandbox' else 'production' end,
 jsonb_build_object('growthPhase','trial','periodEnd',now()-interval '3 hours') from store_credential_bindings;
 insert into burrow_coin_transactions values('apple','1','${a}','production',40),('apple','2','${a}','production',0),('apple','3','${b}','sandbox',90);
 insert into currency_ledger select user_id,'coin_purchase','store_transaction',store||':'||environment||':'||credential,100 from burrow_coin_transactions;`)
 assert.equal((await report(1)).converted,0)
 await db.exec(`update store_subscription_states set snapshot=jsonb_build_object('growthPhase','paid','periodEnd',now()+interval '3 weeks')`)
 const at=hours=>({id:randomUUID(),at:new Date(Date.now()-hours*3600000).toISOString()})
 const submit=(id,batch)=>scalar('select record_growth_opens_v1($1,$2)',[id,JSON.stringify(batch)])
 const batch=[at(194),at(23),at(20),at(1)]
 assert.equal(await submit(b,batch),4)
 assert.equal(await submit(b,batch),0)
 await submit(c,[at(746),at(80),at(32),at(10)])
 await submit(d,[at(193),at(30)])
 const r=await report(1)
 assert.deepEqual([r.newUsers,r.pairs,r.pairedUsers,r.pairedNew],[1,2,3,1])
 assert.deepEqual([r.subscriptions,r.trials,r.converted,r.coinOrders,r.coins,r.coinBuyers],[1,1,1,1,40,1])
 assert.deepEqual([r.repeat7,r.repeat30],[2,2])
 assert.deepEqual(r.retention,{7:{eligible:2,retained:1},30:{eligible:1,retained:1}})
 for(const n of [1,3,7,15,30]){
   const snapshot=await report(n)
   assert.equal(snapshot.series.length,n)
   for(const key of ['newUsers','subscriptions','pairs','coinOrders'])
     assert.equal(snapshot.series.reduce((sum,row)=>sum+row[key],0),snapshot[key])
 }
 await assert.rejects(report(2),/invalid period/)
 await assert.rejects(submit(a,[]),/invalid events/)
 await db.exec("set role authenticated")
 await assert.rejects(report(7),/permission denied/)
 await assert.rejects(submit(a,[at(1)]),/permission denied/)
})

test('403: real-only reporting, mixed pairs, retroactive filtering, no test event ingestion',async t=>{
 const {PGlite}=await import(pathToFileURL(process.env.BURROW_PGLITE_PATH).href)
 const db=new PGlite()
 t.after(()=>db.close())
 const migrate=id=>db.exec(readFileSync('supabase/migrations/'+id+'.sql','utf8'))
 const scalar=async(sql,params=[])=>Object.values((await db.query(sql,params)).rows[0])[0]
 const report=()=>scalar('select admin_growth_v1(1)')
 const [a,b,c,d,e,f,g,h]=Array.from({length:8},()=>randomUUID())
 await db.exec(`
 create role service_role;create role anon;create role authenticated;
 create schema auth;create table auth.users(id uuid primary key,email text);
 create table profiles(id uuid primary key,created_at timestamptz default now(),email text,display_name text,subscription_tier text default 'free');
 create table pairings(user_id uuid,partner_user_id uuid,created_at timestamptz default now());
 create table store_credential_bindings(store text,credential text,user_id uuid,created_at timestamptz default now());
 create table store_subscription_states(store text,credential text,user_id uuid,environment text,snapshot jsonb,observed_at timestamptz default now());
 create table burrow_coin_transactions(store text,credential text,user_id uuid,environment text,credited integer);
 create table currency_ledger(user_id uuid,reason text,reference_type text,reference_id text,delta integer,created_at timestamptz default now());
 create table app_config(key text,value text);
 create table catalog_items(stable_id text primary key,category text,title text,status text,price integer,metadata jsonb,item_type text,revision_id text);
 create table catalog_purchases(item_id text,buyer_id uuid,recipient_id uuid,status text default 'completed',price_snapshot integer default 50,created_at timestamptz default now());
 create table subscriptions(user_id uuid,store_environment text);
 create table account_economic_domains(user_id uuid,domain text);
 create table burrow_sandbox_coin_transactions(user_id uuid);
 create table burrow_coin_sandbox_testers(user_id uuid);
 create table burrow_temporary_test_pair(pair_low uuid,pair_high uuid,enabled bool);
 create table plushie_touch_test_pair(pair_low uuid,pair_high uuid);
 create table marketing_paywall_events(id serial,user_id uuid,variant_id uuid,event_type text);
 insert into profiles(id) values('${a}'),('${b}'),('${c}'),('${d}'),('${e}'),('${f}'),('${g}'),('${h}');
 insert into auth.users values('${a}','a@example.org');
 insert into pairings values('${a}','${b}'),('${b}','${a}');
 insert into catalog_items values('lamp','lamps','Lamp','active',50,'{}','decor','current');
 insert into catalog_purchases(item_id,buyer_id,recipient_id) values
 ('lamp','${a}','${a}'),('lamp','${b}','${a}'),('lamp','${a}','${b}');
 insert into marketing_paywall_events(user_id) select id from profiles;
 insert into store_credential_bindings values('apple','1','${b}');
 insert into burrow_coin_transactions values('apple','1','${b}','production',100);
 insert into currency_ledger values('${b}','coin_purchase','store_transaction','apple:production:1',100);`)
 await migrate('20261019000248_admin_shop_sales')
 await migrate('20261218000402_growth_metrics')
 const send=id=>scalar('select record_growth_opens_v1($1,$2)',[id,JSON.stringify([1,2,3].map(n=>({id:randomUUID(),at:new Date(Date.now()-n*60000).toISOString()})))])
 await send(b)
 await db.exec(`insert into store_subscription_states values('apple','1','${b}','production',jsonb_build_object('growthPhase','trial','periodEnd',now()-interval '2 hours'));
 insert into account_economic_domains values('${b}','sandbox');
 insert into burrow_temporary_test_pair values('${c}','${d}',false);
 insert into subscriptions values('${e}','sandbox');
 insert into burrow_sandbox_coin_transactions values('${f}');
 insert into burrow_coin_sandbox_testers values('${g}');`)
 const original=await report()
 assert.deepEqual([original.newUsers,original.pairs,original.trials,original.coinOrders,original.repeat7],[8,1,1,1,1])
 await migrate('20261218000403_real_user_analytics')
 const r=await report()
 assert.deepEqual([r.newUsers,r.pairs,r.pairedUsers,r.pairedNew,r.trials,r.subscriptions,r.coinOrders,r.repeat7,r.firstOpen],[2,0,0,0,0,0,0,0,null])
 const users=await scalar('select admin_real_users_v1()')
 assert.equal(users.length,2)
 assert.equal(users.find(u=>u.id===a).paired,false)
 assert.equal(users.find(u=>u.id===a).email,'a@example.org')
 assert.equal(await scalar('select count(*)::int from admin_real_paywall_events_v1'),2)
 assert.equal((await scalar('select admin_shop_sales_v1()')).rows[0].purchases,1)
 assert.equal(await send(b),0)
 assert.equal(await send(c),0)
 assert.equal(await send(a),3)
 await db.exec(`delete from pairings;
 insert into pairings values('${a}','${h}'),('${h}','${a}'),('${c}','${d}'),('${d}','${c}');
 insert into store_subscription_states values('apple','2','${c}','production',jsonb_build_object('growthPhase','trial','periodEnd',now()+interval '1 day'));`)
 assert.equal(await scalar('select count(*)::int from growth_pairs'),2)
 assert.equal(await scalar('select count(*)::int from growth_trials'),1)
 assert.equal((await report()).pairedNew,2)
 await db.exec(`insert into plushie_touch_test_pair values('${a}','${h}')`)
 assert.equal((await report()).newUsers,0)
 assert.equal((await report()).repeat30,0)
 assert.equal(await scalar('select count(*)::int from profiles'),8)
 assert.equal(await scalar('select count(*)::int from catalog_purchases'),3)
 await db.exec('set role authenticated')
 await assert.rejects(scalar('select admin_real_users_v1()'),/permission denied/)
 await assert.rejects(scalar('select * from admin_real_profiles_v1'),/permission denied/)
})
