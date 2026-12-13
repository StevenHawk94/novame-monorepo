// Run against disposable PostgreSQL (PGlite); never contacts a deployment.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require(process.env.BURROW_PGLITE_MODULE??'@electric-sql/pglite');
const migration=name=>fs.readFileSync('supabase/migrations/'+name,'utf8');
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003'];

test('335 preserves the old write and returns a private, atomic relationship receipt',async()=>{
 const db=new PGlite(),[a,b,c]=ids;
 try{
  await db.exec(`
   create role anon; create role authenticated; create role service_role;
   create table profiles(id uuid primary key,invite_code text unique,display_name text,avatar_url text,is_default_avatar boolean);
   create table friendships(id uuid default gen_random_uuid() primary key,user_a uuid,user_b uuid,status text,requested_by uuid,
     relationship text,relationship_since date,accepted_at timestamptz,created_at timestamptz,unique(user_a,user_b));
   create table pairings(user_id uuid primary key,partner_user_id uuid,relationship text,relationship_since date);
  `);
  await db.query("insert into profiles values ($1,'AAAAAA','Alex','',true),($2,'BBBBBB',' Sam ','photo',false),($3,'CCCCCC','Chris',null,null)",ids);
  await db.exec(migration('20260920000098_instant_pairing_and_onboarding_profiles.sql'));
  await db.exec(migration('20260920000137_burrow_pair_generation.sql').split('alter function public.burrow_bootstrap_v1')[0]);
  await db.exec(migration('20261025000273_bunny_identity.sql').split('alter function public.set_pairing')[0]+'commit;');
  await db.exec(migration('20261107000317_first_pair_bunny_resolution.sql'));
  const sql=migration('20261116000335_pairing_receipts.sql');
  await db.exec(sql);
  const value=async(q,params=[]) => (await db.query(q,params)).rows[0].result;
  const pair=(actor,partner)=>value("select pair_immediately_with_receipt_v1($1,$2,'Partner',null) result",[actor,partner]);
  const read=(actor,code=null)=>value("select read_pairing_receipt_v1($1,$2) result",[actor,code]);
  for(const role of ['anon','authenticated']){
   for(const fn of ['read_pairing_receipt_v1(uuid,text)','pair_immediately_with_receipt_v1(uuid,uuid,text,date)'])
    assert.equal(await value("select has_function_privilege($1,$2,'EXECUTE') result",[role,fn]),false);
  }
  assert.equal(await read(a),null);
  assert.equal((await pair(a,a)).error,'cannot_pair_self');
  const receipt=await pair(a,b);
  assert.equal(receipt.paired_with,b);
  assert.match(receipt.pairVersion,/^[a-f0-9]{32}$/);
  assert.deepEqual(receipt.partner,{userId:b,displayName:'Sam',avatarUrl:'photo',isDefaultAvatar:false});
  assert.deepEqual(await read(a,'BBBBBB'),{partner:receipt.partner,pairVersion:receipt.pairVersion});
  assert.equal((await read(b)).pairVersion,receipt.pairVersion);
  assert.equal(await read(a,'CCCCCC'),null);
  assert.equal(await read(c,'BBBBBB'),null);
  assert.equal((await pair(a,c)).error,'already_paired');
  assert.equal((await pair(c,b)).error,'target_already_paired');
  assert.deepEqual((await db.query('select variant from bunny_identities order by user_id')).rows,[{variant:'biscuit'},{variant:'pinky'}]);
  await db.query('delete from pairings where user_id=$1',[a]);
  assert.equal(await read(b),null,'a one-way relationship cannot return a receipt');
  await db.query('delete from pairings where user_id=$1',[b]);
  const legacy=await value("select pair_immediately($1,$2,'Partner',null) result",[b,a]);
  assert.deepEqual(legacy,{error:null,paired_with:a});
  assert.notEqual((await read(a)).pairVersion,receipt.pairVersion);
 }finally{await db.close();}
});
