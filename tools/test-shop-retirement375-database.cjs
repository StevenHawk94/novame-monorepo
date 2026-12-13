const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require(process.env.BURROW_PGLITE_MODULE||'@electric-sql/pglite');
const approved=require('../catalog/approvals/retired-art-2026-12-02.json');
const products=require('../catalog/burrow-shop-products.json').products;
const release=require('../packages/domain/src/generated/shop-catalog-release.json');

test('375 restores only retired personal placements, including each owner’s own starter toy',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create table catalog_items(stable_id text primary key,category text,item_type text,status text,metadata jsonb,asset jsonb,updated_at timestamptz);
    create table burrow_shop_release_support(release text,product_id text,primary key(release,product_id));
    create table room_loadouts(owner_id text,room_type text,slot text,item_id text,updated_at timestamptz);
    create table user_inventory(owner_id text,item_id text);create table burrow_onboarding_gifts(owner_id text,toy_id text);`);
  for(const p of products)await db.query('insert into catalog_items values($1,$2,$3,$4,$5,$6,now())',[p.id,p.category,p.type,p.type==='surprise'&&p.id in approved?'active':p.status,p.metadata,p.asset]);
  const previous='760a8940025cf548969fc95a4092fe195e2a731e3a13bab922cbae1dfbbc28d7';
  await db.query('insert into burrow_shop_release_support select $1,jsonb_array_elements_text($2::jsonb)',[previous,JSON.stringify(release.clients[previous])]);
  const oldToy=products.find(p=>p.category==='couple_dolls'&&p.id in approved).id;
  const chosen=products.find(p=>p.category==='couple_dolls'&&p.status==='active').id;
  const bunny='placeholder_couple_dolls_01';
  await db.query("insert into user_inventory values ('A',$1),('A',$2),('B',$2),('C',$3)",[chosen,bunny,oldToy]);
  await db.query("insert into burrow_onboarding_gifts values('A',$1)",[chosen]);
  for(const owner of ['A','B','C'])await db.query("insert into room_loadouts values($1,'home','couple_doll',$2,now())",[owner,oldToy]);
  for(const [cat,slot] of [['windows','window'],['cabinets','cabinet'],['light_strings','light_string']]){
   const id=products.find(p=>p.category===cat&&p.id in approved).id;
   await db.query("insert into room_loadouts values('A','home',$1,$2,now())",[slot,id]);
  }
  await db.exec(fs.readFileSync('supabase/migrations/20261202000375_retire_shop_art.sql','utf8'));
  const {rows}=await db.query('select owner_id,slot,item_id from room_loadouts');
  assert.equal(rows.length,5);
  for(const r of rows){
   const p=products.find(p=>p.id===r.item_id);
   if(r.slot==='couple_doll')assert.equal(r.item_id,r.owner_id==='A'?chosen:bunny);
   else assert.equal(p.metadata.starter,true);
  }
  assert.equal((await db.query('select * from user_inventory')).rows.length,4);
  assert.equal((await db.query("select count(*)::int as n from catalog_items where category='surprises' and status='active'")).rows[0].n,0);
 }finally{await db.close();}
});
