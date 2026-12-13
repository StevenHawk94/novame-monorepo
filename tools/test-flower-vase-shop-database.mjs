import assert from 'node:assert/strict';
import fs from 'node:fs';
import {personalRoomTestDb} from './personal-room-test-db.mjs';

const {db, query, rpc, release, migrate} = await personalRoomTestDb();
const catalog = JSON.parse(fs.readFileSync('catalog/generated/shop-catalog-release.json'));
const capability = JSON.parse(fs.readFileSync('packages/domain/src/generated/shop-catalog-release.json'));
const vaseOffers = catalog.products.filter(product => product.category === 'flower_vases');
const defaultVase = vaseOffers.find(product => product.metadata.artOrdinal === 1);
const otherVase = vaseOffers.find(product => product.metadata.artOrdinal === 2);
const flower = catalog.products.find(product => product.category === 'vases' && product.status === 'active' &&
  product.seed.price > 0 && !product.seed.plusOnly && !product.metadata.starter);
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const legacyPlayer = '33333333-3333-4333-8333-333333333333';
const migration = name => fs.readFileSync(`supabase/migrations/${name}.sql`, 'utf8');
const room = owner => query("select slot,item_id from room_loadouts where room_type='home' and owner_id=$1 order by slot",[owner]);
const wallet = async owner => (await query('select carrot_balance from wallets where user_id=$1',[owner]))[0].carrot_balance;
const buy = async (owner, changes, total, key, client = capability.release) => {
  const quotes = await query('select stable_id,price from catalog_items where stable_id=any($1::text[])',[Object.values(changes)]);
  return rpc('purchase_personal_room_changes_v1', [
    owner, changes, Object.fromEntries(quotes.map(row => [row.stable_id,row.price])), total, key, client,
  ]);
};

const treasure = async id => (await query('select snapshot from adventure_encounter_plans where adventure_id=$1',[id]))[0].snapshot;
let journeyNumber = 0;
async function reserveChest(owner,client,expectedItem) {
  const {id} = (await query(`insert into adventures(user_id,partner_id,local_date,status,started_at,ends_at,duration_seconds,content_revision,idempotency_key)
    values($1,$1,current_date-$2::int,'in_progress',now()-interval '1 hour',now()-interval '1 second',3600,
      (select value from app_config where key='app_major_update_content_revision'),'treasure-test-'||$2::text) returning id`,[owner,++journeyNumber]))[0];
  await query(`insert into adventure_encounter_plans(user_id,adventure_id,status,snapshot)
    values($1,$2,'bound',jsonb_build_object('encounterV2',true,'treasureVersion',4,'catalogRelease',$3::text))`,[owner,id,client]);
  for (let draw = 0; draw < (expectedItem ? 40 : 1); draw++) {
    assert.equal((await rpc('prepare_adventure_encounters_v2',[owner])).error,null);
    const snapshot = await treasure(id);
    if (!expectedItem || snapshot.treasureSnapshot?.stable_id === expectedItem) return {id,snapshot};
    assert.equal(snapshot.treasureSnapshot,null,'only the permitted artwork or a coin ticket may be drawn');
    await query(`update adventure_encounter_plans
      set snapshot=snapshot-'treasureReserved'-'treasureSnapshot'-'treasureCoins' where adventure_id=$1`,[id]);
  }
  assert.fail('the expected botanical reward never entered the draw');
}

try {
  await query("insert into app_config(key,value) values('app_major_update_enabled','true') on conflict(key) do update set value='true'");
  await query('insert into profiles(id) values($1),($2)',[a,b]);
  await query('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[a,b]);
  await query('insert into wallets(user_id,carrot_balance) values($1,2500),($2,2500) on conflict(user_id) do update set carrot_balance=excluded.carrot_balance',[a,b]);
  await migrate();
  await rpc('activate_personal_room_v1',[a]);
  assert.ok((await rpc('burrow_bootstrap_v2',[a])).catalog.every(row => row.category!=='flower_vases'));
  const flowerPrice = (await query('select price from catalog_items where stable_id=$1',[flower.id]))[0].price;
  assert.equal((await buy(a,{vase:flower.id},flowerPrice,'original-flower',release.release)).error,null);
  const originalRoom = await room(a);
  const originalWallet = await wallet(a);
  const originalRows = await query("select * from catalog_items where category <> 'flower_vases' order by stable_id");
  const originalConfig = await query('select * from app_config order by key');
  const originalSupport = await query('select * from burrow_shop_release_support order by release,product_id');
  const originalInventory = await query('select * from user_inventory order by owner_id,item_id');
  const originalAdventure = await query('select * from adventure_encounter_plans');

  await db.exec(migration('20261019000248_admin_shop_sales'));
  await db.exec(migration('20261012000224_burrow_shop_plus_toggle'));
  await db.exec(migration('20261013000227_burrow_service_catalog_permissions'));
  await db.exec(migration('20261015000238_burrow_free_games'));
  await db.exec(migration('20261123000345_flower_vase_shop_contract'));
  await db.exec(migration('20261123000346_flower_vase_shop_catalog'));
  const staged = await query("select stable_id,status,price,plus_only,metadata from catalog_items where category='flower_vases'");
  assert.equal(staged.length,15);
  assert.ok(staged.every(row => row.status==='draft' && row.price===100 && !row.plus_only &&
    row.metadata.slot==='flower_vase' && row.metadata.starter===false));
  assert.equal((await buy(a,{flower_vase:defaultVase.id},100,'draft')).error,'invalid_loadout');
  assert.ok((await rpc('burrow_bootstrap_v2',[a])).catalog.every(row => row.category!=='flower_vases'));

  await db.exec(migration('20261123000347_activate_flower_vase_shop'));
  assert.deepEqual(await query("select * from catalog_items where category <> 'flower_vases' order by stable_id"),originalRows);
  assert.deepEqual(await query('select * from app_config order by key'),originalConfig);
  assert.deepEqual(await query('select * from adventure_encounter_plans'),originalAdventure);
  assert.deepEqual(await query('select * from burrow_shop_release_support where release<>$1 order by release,product_id',[capability.release]),originalSupport);
  assert.deepEqual((await query('select product_id from burrow_shop_release_support where release=$1',[capability.release]))
    .map(row => row.product_id).sort(),[...capability.clients[capability.release]].sort());
  assert.deepEqual(await room(a),originalRoom);
  assert.deepEqual(await query('select * from user_inventory order by owner_id,item_id'),originalInventory);
  assert.equal(await wallet(a),originalWallet);

  assert.equal((await buy(a,{flower_vase:defaultVase.id},100,'legacy-vase',release.release)).error,'client_upgrade_required');
  assert.equal((await buy(a,{vase:defaultVase.id},100,'wrong-slot')).error,'invalid_loadout');
  const purchase = await buy(a,{flower_vase:defaultVase.id},100,'paid-default');
  assert.equal(purchase.total,100);
  assert.equal(purchase.ownerId,a);
  assert.equal((await buy(a,{flower_vase:defaultVase.id},100,'paid-default')).applied,false);
  assert.equal(await wallet(a),originalWallet-100);
  assert.ok((await room(a)).some(row => row.slot==='vase' && row.item_id===flower.id));
  assert.ok((await room(a)).some(row => row.slot==='flower_vase' && row.item_id===defaultVase.id));
  assert.deepEqual(await room(b),[]);
  assert.equal((await buy(b,{flower_vase:otherVase.id},100,'partner-vase')).total,100);
  assert.equal((await buy(a,{flower_vase:otherVase.id},100,'same-as-partner')).total,100);
  assert.equal((await buy(a,{flower_vase:defaultVase.id},0,'re-equip-default')).total,0);
  assert.ok((await room(b)).some(row => row.slot==='flower_vase' && row.item_id===otherVase.id));
  assert.equal(await wallet(b),2400);
  const report = await rpc('admin_shop_sales_v1',[null,new Date(Date.now()+1000).toISOString(),'all']);
  assert.equal(report.rows.find(row => row.item_id===defaultVase.id).purchases,1);
  assert.equal(report.rows.find(row => row.item_id===otherVase.id).coins_spent,200);
  const edit = await rpc('set_burrow_shop_prices_v1',[a,'admin@example.test',[{id:otherVase.id,price:110,version:0}],'isolated Admin test']);
  assert.equal(edit.error,null);
  assert.equal(edit.updated[0].price,110);
  assert.ok(!(await query("select has_function_privilege('authenticated','public.purchase_personal_room_changes_v1(uuid,jsonb,jsonb,integer,text,text)','execute') allowed"))[0].allowed);
  const invalidPublication = structuredClone(catalog);
  invalidPublication.products.find(row => row.id===defaultVase.id).metadata.starter=true;
  await assert.rejects(()=>rpc('publish_burrow_shop_catalog_v1',[invalidPublication]),/Invalid flower vase default or ownership policy/);
  const historicalPublication = structuredClone(catalog);
  // Migration 348 predates the grant of the free starter vase in 376.
  const historicalDefault=historicalPublication.products.find(row=>row.id===defaultVase.id);
  historicalDefault.metadata.starter=false;
  historicalDefault.seed={price:100,plusOnly:false,tradable:true};
  // Catalog 348 still had live kettles, including its dresser starter.
  for(const p of historicalPublication.products) if(p.id.startsWith('burrow_kettle_')) p.status='active';
  historicalPublication.release = '1'.repeat(64);
  historicalPublication.clients[historicalPublication.release] = catalog.clients[catalog.release];
  historicalPublication.treasureCategories = catalog.treasureCategories.map(category => category==='flower_vases' ? 'vases' : category);
  assert.equal((await rpc('publish_burrow_shop_catalog_v1',[historicalPublication])).applied,true);

  await query(`insert into profiles(id) values($1)`,[legacyPlayer]);
  await db.exec(`update app_config set value='true' where key='adventure_friends_v2_enabled'; select setseed(0.348);`);
  await query(`insert into user_inventory(owner_id,item_id,source) select p.id, c.stable_id, 'adventure'
    from profiles p cross join catalog_items c where p.id in ($1,$2) and 'adventure_v2_gift'=any(c.tags)
    on conflict do nothing`,[b,legacyPlayer]);
  await query(`update catalog_items set plus_only=stable_id<>all($1::text[]) where item_type='decor'`,[[flower.id,defaultVase.id]]);
  const frozenFlower = await reserveChest(b,capability.release,flower.id);
  const rows = await query('select * from catalog_items order by stable_id');
  const reservations = await query('select * from adventure_encounter_plans order by id');
  const support = await query('select * from burrow_shop_release_support order by release,product_id');
  const functions = `select proname,proacl::text as acl,pg_get_functiondef(oid) as definition from pg_proc
    where pronamespace='public'::regnamespace and proname in ('adventure_command_v2','prepare_adventure_friend_gifts_v2','change_carrot_balance_v1') order by proname,oid`;
  const protectedFunctions = await query(functions);
  await db.exec(migration('20261123000348_adventure_vase_treasure'));
  assert.deepEqual(await query('select * from catalog_items order by stable_id'),rows);
  assert.deepEqual(await query('select * from adventure_encounter_plans order by id'),reservations);
  assert.deepEqual(await query('select * from burrow_shop_release_support order by release,product_id'),support);
  assert.deepEqual(await query(functions),protectedFunctions);
  assert.equal((await rpc('publish_burrow_shop_catalog_v1',[release])).applied,false);
  assert.equal((await rpc('publish_burrow_shop_catalog_v1',[historicalPublication])).applied,false);
  const staleRelease = '2'.repeat(64);
  const stale = {...historicalPublication,release:staleRelease,
    clients:{...historicalPublication.clients,[staleRelease]:catalog.clients[catalog.release]}};
  await assert.rejects(()=>rpc('publish_burrow_shop_catalog_v1',[stale]),/Invalid Shop category policy/);
  await rpc('prepare_adventure_encounters_v2',[b]);
  assert.deepEqual(await treasure(frozenFlower.id),frozenFlower.snapshot);
  assert.equal((await rpc('adventure_command_v2',[b,frozenFlower.id,'treasure',{}])).itemId,flower.id);
  assert.equal((await rpc('adventure_command_v2',[b,frozenFlower.id,'treasure',{}])).applied,false);
  assert.equal((await rpc('adventure_command_v2',[b,frozenFlower.id,'claim',{}])).applied,true);

  const legacyChest = await reserveChest(legacyPlayer,release.release);
  assert.equal(legacyChest.snapshot.treasureSnapshot,null);
  assert.equal(legacyChest.snapshot.treasureCoins,100);
  const newVase = await reserveChest(b,capability.release,defaultVase.id);
  assert.equal(newVase.snapshot.treasureSnapshot.category,'flower_vases');
  assert.equal((await rpc('adventure_command_v2',[b,newVase.id,'treasure',{}])).itemId,defaultVase.id);
  assert.equal((await rpc('adventure_command_v2',[b,newVase.id,'treasure',{}])).applied,false);
  assert.equal((await query(`select count(*)::int as count from user_inventory where owner_id=$1 and item_id=$2`,[b,defaultVase.id]))[0].count,1);
  assert.equal(await wallet(b),2400);

  await db.exec(migration('20261124000349_emotion_jar'));
  assert.equal((await rpc('publish_burrow_shop_catalog_v1',[catalog])).applied,true);
  assert.equal((await query('select price from catalog_items where stable_id=$1',[otherVase.id]))[0].price,110);
  console.log('Vases: isolated Shop, Admin, new Adventure draws, frozen reward claims and old bundle checks passed');
} finally {
  await db.close();
}
