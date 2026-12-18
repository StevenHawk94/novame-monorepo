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
