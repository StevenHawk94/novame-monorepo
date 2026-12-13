import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { personalRoomTestDb } from './personal-room-test-db.mjs';

const {db,query,rpc,migrate,release} = await personalRoomTestDb();
try {
  await migrate();
  for(const name of ['20261019000248_admin_shop_sales','20261012000224_burrow_shop_plus_toggle','20261013000227_burrow_service_catalog_permissions','20261015000238_burrow_free_games','20261123000345_flower_vase_shop_contract','20261123000346_flower_vase_shop_catalog','20261123000347_activate_flower_vase_shop','20261123000348_adventure_vase_treasure','20261124000349_emotion_jar'])
    await db.exec(readFileSync('supabase/migrations/'+name+'.sql','utf8'));


  await db.exec("create table if not exists account_economic_calendars(user_id uuid primary key,timezone_name text); alter table profiles add column if not exists timezone_name text;");
  await db.exec(readFileSync('supabase/migrations/20261124000350_limited_shop.sql','utf8'));
  const [a,b]=[randomUUID(),randomUUID()];
  await query("insert into profiles(id,timezone_name) values ($1,'America/Los_Angeles'),($2,'Asia/Tokyo')",[a,b]);
  await query("insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)",[a,b]);
  await query("insert into wallets(user_id,carrot_balance) values($1,2000),($2,1000) on conflict(user_id) do update set carrot_balance=excluded.carrot_balance",[a,b]);
  await query("insert into app_config(key,value) values('app_major_update_enabled','true') on conflict(key) do update set value='true'");
  const event='holiday-2026', prefix='limited:holiday26:', lamp=prefix+'lamp', rug=prefix+'rug', current=release.release+':limited1';
  const window=async(start,end)=>query("update burrow_shop_events set starts_local=(now() at time zone 'America/Los_Angeles')+$1::interval,ends_local=(now() at time zone 'America/Los_Angeles')+$2::interval where slug=$3",[start,end,event]);
  const schedule=id=>rpc('limited_shop_schedule_v1',[id]);
  const buy=(key,category='lamp',client=current,price=100)=>rpc('purchase_personal_room_changes_v1',[a,{[category]:prefix+category},{[prefix+category]:price},price,key,client]);
  const seed=await query("select c.*,i.position from catalog_items c join burrow_shop_event_items i on i.item_id=c.stable_id order by i.position");
  const [dates]=await query("select starts_local::text,ends_local::text from burrow_shop_events where slug=$1",[event]);
  assert.deepEqual(dates,{starts_local:'2026-11-28 12:00:00',ends_local:'2026-12-28 12:00:00'});
  const manifest=JSON.parse(readFileSync('catalog/holiday-limited-2026.json','utf8'));
  assert.deepEqual(seed.map(r=>[r.stable_id,r.category,r.metadata.slot,r.asset.sha256,r.price,r.plus_only,r.tradable]),
    manifest.map(r=>[r.id,r.category,r.slot,r.sha256,100,false,true]));
  const admin=(payload)=>rpc('save_limited_shop_event_v1',[a,'admin@example.test',payload]);
  const edit={slug:event,title:'Holiday Limited',published:true,version:1,...dates,items:seed.map(r=>({id:r.stable_id,version:r.shop_price_version,price:100,plus_only:false}))};
  assert.equal((await admin({...edit,slug:'next',version:0})).error,'invalid_product');
  assert.equal((await admin(edit)).saved,true);
  assert.equal((await admin(edit)).error,'version_conflict');
  assert.equal((await admin({...edit,slug:'next',version:0,published:false,items:[]})).saved,true);
  await window('1 day','30 days');
  const [first]=await schedule(a), [other]=await schedule(b);
  assert.equal(first.items.length,13); assert.notEqual(first.endsAt,other.endsAt);
  await query("update profiles set timezone_name='Europe/London' where id=$1",[a]);
  assert.equal((await schedule(a))[0].endsAt,first.endsAt);
  assert.equal((await buy('too-early')).error,'not_for_sale');
  assert.equal((await admin({...edit,version:2})).error,'schedule_already_assigned');
  await window('-1 day','1 day');
  for(const product of seed){
    const slot=product.metadata.slot, id=product.stable_id;
    // Independent user exercises every real equipment slot with the production checkout.
    const [tester]=await query("insert into profiles(id,timezone_name) values(gen_random_uuid(),'America/Los_Angeles') returning id");
    await query('insert into wallets(user_id,carrot_balance) values ($1,100) on conflict(user_id) do update set carrot_balance=100',[tester.id]);
    await schedule(tester.id);
    const paid=await rpc('purchase_personal_room_changes_v1',[tester.id,{[slot]:id},{[id]:100},100,'equip',current]);
    assert.equal(paid.error,null,id+' '+JSON.stringify(paid));
    assert.equal((await query('select item_id from room_loadouts where owner_id=$1 and slot=$2',[tester.id,slot]))[0].item_id,id);
  }
  assert.equal((await rpc('purchase_catalog_item_v1',[a,b,lamp,'bypass'])).error,'not_for_sale');
  assert.equal((await buy('old','lamp',release.release)).error,'client_upgrade_required');
  assert.equal((await buy('ok')).error,null);
  const version=await rpc('burrow_pair_version_v1',[a,b]);
  const gift=()=>rpc('purchase_catalog_item_scoped_v1',[a,b,version,b,rug,100,'gift',current]);
  const delivered=await gift(); assert.ok(delivered.giftId,JSON.stringify(delivered));
  await window('-2 days','-1 day');
  assert.deepEqual(await schedule(a),[]);
  assert.equal((await buy('late','rug')).error,'not_for_sale');
  assert.equal((await buy('ok')).applied,false);
  assert.equal((await buy('equip','lamp',current,0)).total,0);
  assert.equal((await gift()).giftId,delivered.giftId);
  assert.ok(!(await rpc('claim_personal_shop_gift_v1',[b,delivered.giftId,true,version])).error);
  assert.equal((await query('select carrot_balance from wallets where user_id=$1',[a]))[0].carrot_balance,1800);
  assert.equal((await query("select count(*)::int n from catalog_items where left(stable_id,8)='limited:' and price=100 and not plus_only and tradable"))[0].n,13);
  await query("update catalog_items set plus_only=true where item_type='decor' and left(stable_id,8)<>'limited:'");
  await query("update app_config set value='true' where key='adventure_friends_v2_enabled'");
  const [adventure]=await query(`insert into adventures(user_id,partner_id,local_date,status,started_at,ends_at,duration_seconds,content_revision,idempotency_key)
    values($1,$1,current_date,'in_progress',now()-interval '1 hour',now(),3600,(select value from app_config where key='app_major_update_content_revision'),'limited-chest') returning id`,[a]);
  await query(`insert into adventure_encounter_plans(user_id,adventure_id,status,snapshot)
    values($1,$2,'bound',jsonb_build_object('encounterV2',true,'treasureVersion',4,'catalogRelease',$3::text))`,[a,adventure.id,current]);
  assert.equal((await rpc('prepare_adventure_encounters_v2',[a])).error,null);
  const [chest]=await query('select snapshot from adventure_encounter_plans where adventure_id=$1',[adventure.id]);
  assert.equal(chest.snapshot.treasureSnapshot,null);
  assert.equal(chest.snapshot.treasureCoins,100);
  console.log('PASS limited catalog, anchored account schedule, checkout boundaries, legacy rejection, gift, post-expiry equip/claim and idempotent replay');

  // Undo the artificial all-Plus Adventure fixture for the initial free window.
  await query("update catalog_items set plus_only=false where stable_id='window_frame_cross_dark_wood'");
  const replacements=JSON.parse(readFileSync('catalog/holiday-limited-2026-red-gold-gingerbread.json','utf8'));
  const oldRows=await query("select * from catalog_items where stable_id like 'limited:holiday26:%' order by stable_id");
  const pinned=await query("select * from burrow_shop_event_zones where event_slug=$1 order by user_id",[event]);
  await db.exec(readFileSync('supabase/migrations/20261124000351_holiday_limited_two_collections.sql','utf8'));
  assert.deepEqual(await query("select * from catalog_items where stable_id like 'limited:holiday26:%' order by stable_id"),oldRows);
  assert.deepEqual(await query("select * from burrow_shop_event_zones where event_slug=$1 order by user_id",[event]),pinned);
  const next=await query("select c.* from catalog_items c join burrow_shop_event_items i on i.item_id=c.stable_id where i.event_slug=$1 order by i.position",[event]);
  assert.deepEqual(next.map(r=>[r.stable_id,r.metadata.slot,r.metadata.limitedGroup,r.price,r.plus_only]),
    replacements.map(r=>[r.id,r.slot,r.group,100,r.group==='Gingerbread']));
  await db.exec(readFileSync('supabase/migrations/20261125000352_holiday_furniture_titles.sql','utf8'));
  const renamed=await query("select c.* from catalog_items c join burrow_shop_event_items i on i.item_id=c.stable_id where i.event_slug=$1 order by i.position",[event]);
  const shortTitleMigration=readFileSync('supabase/migrations/20261125000353_holiday_furniture_short_titles.sql','utf8');
  const previousTitles=new Map(Array.from(shortTitleMigration.matchAll(/\('(limited:[^']+)', '([^']+)', '[^']+'\)/g),m=>[m[1],m[2]]));
  assert.deepEqual(renamed,next.map((row,i)=>{
    const {width,height,bounds,sha256}=row.category==='music_players'?replacements[i]:row.asset;
    return {...row,title:previousTitles.get(row.stable_id)??replacements[i].title,asset:{...row.asset,width,height,bounds,sha256}};
  }));
  assert.deepEqual(renamed.filter((row,i)=>next[i].asset.sha256!==row.asset.sha256).map(r=>r.category),['music_players','music_players']);
  assert.equal(renamed.filter((row,i)=>row.title!==next[i].title).length,28);
  await db.exec(shortTitleMigration);
  const shortened=await query("select c.* from catalog_items c join burrow_shop_event_items i on i.item_id=c.stable_id where i.event_slug=$1 order by i.position",[event]);
  assert.deepEqual(shortened,renamed.map((row,i)=>({...row,title:replacements[i].title})));
  assert.equal(shortened.filter((row,i)=>row.title!==renamed[i].title).length,26);
  assert.equal(new Set(shortened.map(row=>row.title)).size,30);
  await db.exec(readFileSync('supabase/migrations/20261125000354_window_frame_refresh.sql','utf8'));
  const updated=await query("select c.* from catalog_items c join burrow_shop_event_items i on i.item_id=c.stable_id where i.event_slug=$1 order by i.position",[event]);
  for(const [i,row] of updated.entries()){
    const product=replacements[i];
    if(product.category!=='windows'){assert.deepEqual(row,shortened[i]);continue;}
    assert.equal(row.price,100);assert.equal(row.plus_only,false);
    assert.deepEqual(row.asset,{...shortened[i].asset,sha256:product.sha256,bounds:product.bounds,windowFrameKey:product.windowFrameKey});
  }
  await db.exec(readFileSync('supabase/migrations/20261125000355_holiday_art_and_light_strings.sql','utf8'));
  const refreshed=await query("select c.* from catalog_items c join burrow_shop_event_items i on i.item_id=c.stable_id where i.event_slug=$1 order by i.position",[event]);
  for(const [i,row] of refreshed.entries()){
    const p=replacements[i];
    const {sha256,width,height,bounds}=p;
    assert.deepEqual(row.asset,{...updated[i].asset,sha256,width,height,bounds,...(p.category==='frames'?{photoBounds:p.photoBounds}:{})});
    assert.deepEqual({...row,asset:updated[i].asset,updated_at:updated[i].updated_at},updated[i]);
  }
  assert.equal(refreshed.filter((r,i)=>r.asset.sha256!==updated[i].asset.sha256).length,14);
  assert.deepEqual((await query("select status from catalog_items where stable_id in ('shop:light_strings:0cff1a91-f39d-48bc-a957-79024f98b81f','shop:light_strings:680b459f-0135-4fdc-adfc-4623ec3af952')")).map(r=>r.status),['retired','retired']);
  const regular=await query("select stable_id,price,plus_only,metadata from catalog_items where category='windows' and status='active' and stable_id like 'window_frame_%'");
  assert.equal(regular.length,37);
  for(const row of regular){assert.equal(row.plus_only,false);assert.equal(row.price,row.metadata.starter?0:100);}
  const newFrame=regular.find(row=>!row.metadata.starter).stable_id;
  const checkout=version=>rpc('purchase_personal_room_changes_v1',[a,{window:newFrame},{[newFrame]:100},100,'window-purchase',version]);
  assert.equal((await checkout(current)).error,'client_upgrade_required');
  const frameRelease=JSON.parse(readFileSync('apps/mobile/src/lib/generated/shop-catalog-capability.json')).release+':limited1';
  assert.equal((await checkout(frameRelease)).error,null);
  assert.equal((await checkout(frameRelease)).applied,false);
  await window('-1 day','1 day');
  assert.deepEqual((await schedule(a))[0].items,replacements.map(r=>r.id));
  assert.equal((await buy('obsolete','rug')).error,'not_for_sale');
  const apply=(owner,row,key)=>rpc('purchase_personal_room_changes_v1',[owner,{[row.slot]:row.id},{[row.id]:100},100,key,current]);
  for(const product of replacements){
    const [tester]=await query("insert into profiles(id,timezone_name,subscription_tier) values(gen_random_uuid(),'America/Los_Angeles',$1) returning id",
      [product.plusOnly?'plus':'free']);
    await query('insert into wallets(user_id,carrot_balance) values($1,100) on conflict(user_id) do update set carrot_balance=100',[tester.id]);
    await schedule(tester.id);
    const paid=await apply(tester.id,product,'new-equip');
    assert.equal(paid.error,null,product.id+' '+JSON.stringify(paid));
    assert.equal((await query('select item_id from room_loadouts where owner_id=$1 and slot=$2',[tester.id,product.slot]))[0].item_id,product.id);
  }
  const gingerbread=replacements.find(row=>row.plusOnly);
  assert.equal((await apply(a,gingerbread,'free-blocked')).error,'plus_required');
  const send=(product,key)=>rpc('purchase_catalog_item_scoped_v1',[a,b,version,b,product.id,100,key,current]);
  assert.equal((await send(gingerbread,'free-gift-blocked')).error,'plus_required');
  const freeGift=await send(replacements[0],'red-gold-gift');
  assert.ok(freeGift.giftId,JSON.stringify(freeGift));
  await query("update profiles set subscription_tier='plus' where id=$1",[a]);
  const plusGift=await send(gingerbread,'gingerbread-gift');
  assert.ok(plusGift.giftId,JSON.stringify(plusGift));
  await window('-2 days','-1 day');
  assert.deepEqual(await schedule(a),[]);
  assert.equal((await apply(a,replacements[1],'expired-replacement')).error,'not_for_sale');
  assert.equal((await send(gingerbread,'gingerbread-gift')).giftId,plusGift.giftId);
  assert.ok(!(await rpc('claim_personal_shop_gift_v1',[b,plusGift.giftId,true,version])).error);
  console.log('PASS two collections, all 30 equipment slots, Plus checkout and gifting, expiry and preserved old ownership');
} finally {await db.close();}
