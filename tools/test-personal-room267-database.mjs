import assert from 'node:assert/strict';
import {personalRoomTestDb} from './personal-room-test-db.mjs';
const {db,query,rpc,release,migrate}=await personalRoomTestDb();
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
let assertions=0;const check=(v,m)=>{assert.ok(v,m);assertions++;};
try{
 await query("insert into app_config(key,value) values('app_major_update_enabled','true') on conflict(key) do update set value='true'");
 await query('insert into profiles(id) values($1),($2),($3)',[A,B,C]);
 await query('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[A,B]);
 await query('insert into wallets(user_id,carrot_balance) values($1,50000),($2,50000),($3,0) on conflict(user_id) do update set carrot_balance=excluded.carrot_balance',[A,B,C]);
 // Publication preserves live Admin offers for existing rows, so exercise
 // the quoted prices a real client receives, including legacy seed overrides.
 const offers=new Map((await query("select stable_id,price,plus_only from catalog_items where status='active'"))
  .map(row=>[row.stable_id,row]));
 const products=cat=>release.products.filter(p=>p.category===cat&&p.status==='active'&&!p.metadata.starter
   &&offers.get(p.id)?.price>0&&!offers.get(p.id).plus_only)
  .map(p=>({...p,seed:{...p.seed,price:offers.get(p.id).price}}));
 const [wall,wall2]=products('wallpapers'),[lamp,lamp2]=products('lamps'),[toy,toy2]=products('couple_dolls');
 const version=await rpc('burrow_pair_version_v1',[A,B]);
 await query('insert into user_inventory(owner_id,item_id,source) values($1,$2,\'purchase\')',[A,wall.id]);
 await query("insert into room_loadouts(room_type,pair_low,pair_high,slot,item_id,updated_by) values('our',$1,$2,'wallpaper',$3,$1)",[A,B,wall.id]);
 await query("insert into room_loadouts(room_type,owner_id,slot,item_id,updated_by) values('home',$1,'lamp',$2,$1)",[C,lamp.id]);
 const immutable=async()=>JSON.stringify(await query('select owner_id,item_id,source from user_inventory order by owner_id,item_id'));
 const inv=await immutable(),money=JSON.stringify(await query('select * from wallets order by user_id'));
 await migrate();
 check(await immutable()===inv&&JSON.stringify(await query('select * from wallets order by user_id'))===money,'migration never changes inventory or money');
 const late=await rpc('purchase_room_changes_v1',[A,B,version,{wallpaper:wall2.id},{[wall2.id]:wall2.seed.price},wall2.seed.price,'old-rollout',release.release]);
 check(!late.error,'old installed client can buy during rollout before capable startup');
 await rpc('activate_personal_room_v1',[A]);await rpc('activate_personal_room_v1',[B]);
 check((await query('select count(*) n from burrow_room_recovery_archive'))[0].n>0,'old layouts archived');
 check((await query("select item_id from room_loadouts where room_type='home' and owner_id=$1 and slot='wallpaper'",[A]))[0].item_id===wall2.id,'first capable startup recovers latest personally owned rollout purchase');
 check(!(await query("select 1 from room_loadouts where room_type='home' and owner_id=$1 and slot='wallpaper'",[B])).length,'partner does not inherit unowned decoration');
 check(!(await query("select 1 from room_loadouts where room_type='home' and owner_id=$1",[C])).length,'unowned historical personal choice is archived rather than fabricated as ownership');
 const balance=async owner=>Number((await query('select carrot_balance n from wallets where user_id=$1',[owner]))[0].n);
 const buy=(owner,changes,prices,total,key)=>rpc('purchase_personal_room_changes_v1',[owner,changes,prices,total,key,release.release]);
 const before=await balance(B),first=await buy(B,{wallpaper:wall.id},{[wall.id]:wall.seed.price},wall.seed.price,'b-wall');
 check(!first.error&&first.ownerId===B,'B buys even though A owns same product');
 check(await balance(B)===before-wall.seed.price,'B pays exactly once');
 check((await buy(B,{wallpaper:wall.id},{[wall.id]:wall.seed.price},wall.seed.price,'b-wall')).applied===false,'lost response replay');
 check(await balance(B)===before-wall.seed.price,'replay never double charges');
 check((await buy(B,{lamp:lamp.id},{[lamp.id]:lamp.seed.price},lamp.seed.price,'b-wall')).error==='idempotency_conflict','key bound to immutable intent');
 const a=await buy(A,{wallpaper:wall2.id,couple_doll:toy.id},{[wall2.id]:wall2.seed.price,[toy.id]:toy.seed.price},wall2.seed.price+toy.seed.price,'a-design');
 check(!a.error,'multi-slot personal purchase succeeds');
 check((await query("select item_id from room_loadouts where room_type='home' and owner_id=$1 and slot='wallpaper'",[B]))[0].item_id===wall.id,'A cannot change B room');
 const b=await buy(B,{couple_doll:toy2.id},{[toy2.id]:toy2.seed.price},toy2.seed.price,'b-toy');check(!b.error,'B equips different plushie');
 const bootstrap=await rpc('burrow_bootstrap_v2',[A]);
 check(!bootstrap.error&&bootstrap.roomModel==='personal-v2','actual capable bootstrap selects personal contract: '+JSON.stringify(bootstrap));
 check(bootstrap.loadouts.every(row=>row.room_type==='home'&&[A,B].includes(row.owner_id)),
  'actual bootstrap never exposes shared or unrelated room rows');
 check(await rpc('current_personal_burrow_toy_v1',[A,B])===toy.id&&await rpc('current_personal_burrow_toy_v1',[B,A])===toy2.id,'photo target resolves exact room owner');
 check(await rpc('personal_burrow_toy_photo_target_allowed_v1',[A,B,toy.id,B])===false,'partner ownership cannot authorize wrong room plushie');
 check(await rpc('personal_burrow_toy_photo_target_allowed_v1',[A,B,toy2.id,B])===true,'explicit current-partner face editing remains allowed');
 check((await buy(C,{lamp:lamp.id},{[lamp.id]:lamp.seed.price},lamp.seed.price,'poor')).error==='insufficient_balance','insufficient balance rejected');
 check(!(await query('select 1 from user_inventory where owner_id=$1 and item_id=$2',[C,lamp.id])).length,'failed checkout grants nothing');
 check((await buy(A,{lamp:lamp.id},{[lamp.id]:lamp.seed.price+1},lamp.seed.price+1,'price')).error==='price_changed','price tampering rejected');
 const beforeRollback=await balance(A),outfit=products('outfits')[0];
 await query('update catalog_items set plus_only=true where stable_id=$1',[outfit.id]);
 const failed=await buy(A,{lamp:lamp2.id,outfit:outfit.id},{[lamp2.id]:lamp2.seed.price,[outfit.id]:outfit.seed.price},lamp2.seed.price+outfit.seed.price,'rollback');
 check(failed.error==='plus_required'&&await balance(A)===beforeRollback,'late rejection rolls back all debits');
 check(!(await query('select 1 from user_inventory where owner_id=$1 and item_id=$2',[A,lamp2.id])).length,'late rejection rolls back first inventory grant');
 const state=await rpc('burrow_reward_wallet_state_v1',[A]);check(state.spends.includes('shop-room:a-design'),'wallet acknowledges personal reservation');
 const gift=await rpc('purchase_catalog_item_scoped_v1',[A,B,version,B,lamp.id,lamp.seed.price,'gift',release.release]);
 check(!!gift.giftId,'gift purchased');
 const claim=await rpc('claim_personal_shop_gift_v1',[B,gift.giftId,true,version]);check(!claim.error,'gift claim and equip atomic');
 check((await query("select item_id from room_loadouts where room_type='home' and owner_id=$1 and slot='lamp'",[B]))[0].item_id===lamp.id,'gift only equips recipient');
 check(!(await query("select 1 from room_loadouts where room_type='home' and owner_id=$1 and slot='lamp'",[A])).length,'gift cannot equip sender');
 await buy(B,{lamp:lamp2.id},{[lamp2.id]:lamp2.seed.price},lamp2.seed.price,'new-lamp');
 await rpc('claim_personal_shop_gift_v1',[B,gift.giftId,true,version]);
 check((await query("select item_id from room_loadouts where room_type='home' and owner_id=$1 and slot='lamp'",[B]))[0].item_id===lamp2.id,'claim replay never re-equips old gift');
 await query('delete from pairings where user_id in($1,$2)',[A,B]);
 check((await buy(A,{wallpaper:wall2.id,couple_doll:toy.id},{[wall2.id]:wall2.seed.price,[toy.id]:toy.seed.price},wall2.seed.price+toy.seed.price,'a-design')).applied===false,'personal receipt survives unpair');
 for(const role of ['anon','authenticated'])for(const fn of ['public.purchase_personal_room_changes_v1(uuid,jsonb,jsonb,integer,text,text)','public.claim_personal_shop_gift_v1(uuid,uuid,boolean,text)','public.burrow_bootstrap_v2(uuid)'])
  check(!(await query("select has_function_privilege($1,$2,'execute') allowed",[role,fn]))[0].allowed,'RPC service-only');
 check((await query('select 1 from burrow_room_recovery_archive where owner_low=$1',[C])).length===1,'recovery archive stays linked to its owner');
 await query('delete from profiles where id=$1',[C]);
 check(!(await query('select 1 from burrow_room_recovery_archive where owner_low=$1',[C])).length,'account deletion also deletes private recovery evidence');
 console.log(JSON.stringify({assertions,isolated:true,productionWrites:false}));
}finally{await db.close();}
