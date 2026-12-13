const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require(process.env.BURROW_PGLITE_MODULE??'@electric-sql/pglite');

test('migration 338 isolates queue claims, protects old lease completion and preserves the renewal deadline',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role anon;
   create role authenticated;
   create role service_role;
   create schema auth;
   create function auth.role() returns text language sql as $$select current_setting('request.jwt.claim.role',true)$$;
   create table public.subscriptions(user_id uuid,store_environment text,apple_original_transaction_id text,
    apple_transaction_id text,google_purchase_token text);
   create table public.store_subscription_states(
    store text,environment text,credential text,user_id uuid,snapshot jsonb,
    observed_at timestamptz,event_at timestamptz,next_check_at timestamptz,lease_id uuid,lease_until timestamptz,
    primary key(store,environment,credential)
   );
  `);
  const legacy=readFileSync('supabase/migrations/20261024000270_store_subscription_state.sql','utf8');
  await db.exec(legacy.slice(legacy.indexOf('create function public.claim_subscription_checks_v1'),
   legacy.indexOf('-- Old API deployments')));
  await db.exec(readFileSync('supabase/migrations/20261119000338_subscription_recovery_lanes.sql','utf8'));
  const query=async(sql,args=[]) => (await db.query(sql,args)).rows;
  assert.equal((await query("select has_function_privilege('anon','claim_subscription_checks_v2(text,int)','EXECUTE') as allowed"))[0].allowed,false);
  assert.equal((await query("select has_function_privilege('authenticated','complete_subscription_check_v2(text,text,text,uuid,timestamptz,bool)','EXECUTE') as allowed"))[0].allowed,false);
  await assert.rejects(query("select * from public.claim_subscription_checks_v2('production',1)"),{code:'42501'});
  await query("select set_config('request.jwt.claim.role','service_role',false)");
  await assert.rejects(query("select * from public.claim_subscription_checks_v2('x',1)"),{code:'22023'});
  const user='11111111-1111-4111-8111-111111111111';
  await db.query(`insert into public.subscriptions values
   ($1,'production','100','101',null),($1,'sandbox','200','201',null),($1,'sandbox','202','203',null)`,[user]);
  const claim=env=>query("select environment,credential,lease_id,observed_at::text from public.claim_subscription_checks_v2($1,1)",[env]);
  const [sandbox]=await claim('sandbox');
  const [prod]=await claim('production');
  assert.equal(prod.credential,'100');
  assert.equal(sandbox.environment,'sandbox');
  assert.equal((await claim('sandbox'))[0].environment,'sandbox');
  assert.equal((await claim('sandbox')).length,0,'leased jobs cannot be reclaimed');
  const complete=(lease,result)=>query("select public.complete_subscription_check_v2('apple','production','100',$1,$2,$3)",[lease,prod.observed_at,result]);
  await complete('22222222-2222-4222-8222-222222222222',false);
  assert.equal((await query("select lease_id from public.store_subscription_states where credential='100'"))[0].lease_id,prod.lease_id);
  await query("update public.store_subscription_states set observed_at=now(), next_check_at=now()+interval '7 minutes' where credential='100'");
  await complete(prod.lease_id,false);
  const [saved]=await query("select lease_id, next_check_at between now()+interval '6 minutes' and now()+interval '8 minutes' as deadline_preserved from public.store_subscription_states where credential='100'");
  assert.equal(saved.lease_id,null);
  assert.equal(saved.deadline_preserved,true,'a failed old check cannot replace a newer webhook deadline');
  assert.equal((await query("select has_function_privilege('service_role','claim_subscription_checks_v1(integer)','EXECUTE') as allowed"))[0].allowed,true);
 }finally{await db.close();}
});
