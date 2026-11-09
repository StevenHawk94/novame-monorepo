// Offline PostgreSQL fixture; no production balance/entitlement changes.
import assert from 'node:assert/strict';
import {personalRoomTestDb} from './personal-room-test-db.mjs';
const {db,query,rpc,release,migrate}=await personalRoomTestDb();
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
let assertions=0;const check=(v,m)=>{assert.ok(v,m);assertions++;};
try{
 await query('insert into profiles(id) values($1),($2)',[A,B]);
 await query('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[A,B]);
 await query('insert into wallets(user_id,carrot_balance) values($1,50000),($2,50000) on conflict(user_id) do update set carrot_balance=excluded.carrot_balance',[A,B]);
 await migrate();
 await rpc('activate_personal_room_v1',[A]);await rpc('activate_personal_room_v1',[B]);
 const version=await rpc('burrow_pair_version_v1',[A,B]);
 const product=(await query("select stable_id,price from catalog_items where status='active' and price>0 and not plus_only and tradable and metadata->>'slot'='lamp' order by stable_id limit 1"))[0];
 assert.ok(product);
 const balance=async id=>Number((await query('select carrot_balance n from wallets where user_id=$1',[id]))[0].n);
 for(const [sender,recipient] of [[A,B],[B,A]]){
  const before=await balance(sender),otherBefore=await balance(recipient),key='bidirectional-'+sender;
  const args=[sender,recipient,version,recipient,product.stable_id,product.price,key,release.release];
  const receipt=await rpc('purchase_catalog_item_scoped_v1',args);
  check(!receipt.error&&!!receipt.giftId,'purchase succeeds: '+JSON.stringify(receipt));
  check(await balance(sender)===before-product.price,'sender pays exact current catalog price');
  check(await balance(recipient)===otherBefore,'recipient wallet untouched');
  const claimed=await rpc('claim_personal_shop_gift_v1',[recipient,receipt.giftId,false,version]);
  check(!claimed.error&&claimed.applied===true,'recipient claims gift');
  check((await query('select 1 from user_inventory where owner_id=$1 and item_id=$2',[recipient,product.stable_id])).length===1,'recipient owns item');
  check((await rpc('purchase_catalog_item_scoped_v1',args)).applied===false,'purchase receipt retry is idempotent');
  check((await rpc('claim_personal_shop_gift_v1',[recipient,receipt.giftId,false,version])).applied===false,'claim retry is idempotent');
  check(await balance(sender)===before-product.price,'retry never charges again');
 }
 console.log(JSON.stringify({assertions,isolated:true,productionWrites:false}));
}finally{await db.close();}
