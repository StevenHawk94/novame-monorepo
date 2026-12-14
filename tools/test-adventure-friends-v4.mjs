import {sql as candidate} from './adventure-friends-v4-sql.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {seedLegacyRoomPhotos} from './test-burrow-room-photo-cleanup-database.mjs';
const {PGlite}=await import(pathToFileURL(process.env.BURROW_PGLITE_PATH).href);
const db=new PGlite();
const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
const rpc=async(name,args)=>(await q(`select ${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args))[0].result;
const sql=n=>fs.readFileSync('supabase/migrations/'+n+'.sql','utf8');
try{
 const base=fs.readFileSync('tools/test-burrow-game-room.mjs','utf8');
 await db.exec(base.match(/await db.exec\(`\n([\s\S]*?)`\);/)[1]);
 // The production pairings table already has created_at; the old fixture does not.
 await db.exec('alter table pairings add column created_at timestamptz default now()');
 const list=base.match(/for\(const suffix of (\[[\s\S]*?\])\)/)[1];
 for(const [,suffix] of list.matchAll(/'([^']+)'/g)){
   if(suffix.startsWith('130_'))await seedLegacyRoomPhotos({db,rpc});
   await db.exec(sql('20260920000'+suffix));
 }
 for(const n of ['20261010000213_adventure_encounter_foundation','20261010000214_adventure_friends_content',
   '20261010000215_adventure_encounter_runtime','20261011000218_adventure_treasure_furniture',
   '20261011000219_adventure_unified_settlement','20261014000233_burrow_repair_history_isolation',
   '20261014000235_friend_visit_couple_runtime','20261014000236_friend_visit_workbook_content',
   '20261018000244_friend_visit_prepared_dialogue'])await db.exec(sql(n));

 const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
 await q("insert into profiles(id,display_name) values($1,'Alex'),($2,'Sam')",[A,B]);
 await db.exec("update app_config set value='true' where key in('app_major_update_enabled','adventure_friends_v2_enabled')");
 await rpc('prepare_adventure_friend_gifts_v2',[B]);
 await q("insert into user_inventory(owner_id,item_id,source,source_reference_id) values($1,'adventure_gift_237','adventure','old')",[B]);
 await rpc('select_adventure_gift_v2',[B,'adventure_gift_237']);
 await q("update adventure_encounter_plans set snapshot=snapshot||'{\"treasureCoins\":100}'::jsonb where user_id=$1",[B]);
 const before=await q("select id,friend_id,dialogue_id,snapshot->'treasureCoins' coins,snapshot->'friendSnapshot'->>'name' name from adventure_encounter_plans where user_id=$1 order by id",[B]);
 await db.exec(candidate);
 await db.exec(candidate);
 assert.deepEqual(await q("select id,friend_id,dialogue_id,snapshot->'treasureCoins' coins,snapshot->'friendSnapshot'->>'name' name from adventure_encounter_plans where user_id=$1 and status='reserved' order by id",[B]),before);
 assert.equal((await q("select count(*)::int n from adventure_encounter_plans where user_id=$1 and snapshot->'friendSnapshot'->'metadata'->>'adventureName' is not null and gift_id=snapshot->'dialogue'->>'giftId'",[B]))[0].n,2);
 assert.equal((await q("select count(*)::int n from adventure_dialogues_v2 where status='active'"))[0].n,480);
 assert.equal((await q("select count(*)::int n from catalog_items where metadata->>'historicalGift'='true'"))[0].n,3);
 assert.equal((await q('select gift_id from adventure_gift_display where user_id=$1',[B]))[0].gift_id,'adventure_gift_237');
 assert.equal((await rpc('select_adventure_gift_v2',[A,'adventure_gift_237'])).error,'item_not_owned');
 for(let i=0;i<480;i++){
  await rpc('prepare_adventure_friend_gifts_v2',[A]);
  const [row]=await q("update adventure_encounter_plans set status='completed' where id=(select min(id) from adventure_encounter_plans where user_id=$1 and status='reserved') returning dialogue_id,gift_id,snapshot",[A]);
  assert.ok(row?.gift_id,i.toString());
  assert.notEqual(row.snapshot.giftSnapshot.metadata.historicalGift,true);
  if(row.dialogue_id)assert.equal(row.snapshot.dialogue.giftId,row.gift_id);
 }
 assert.equal((await rpc('prepare_adventure_friend_gifts_v2',[A])).gifts.length,0);
 console.log('480 unique gifts, legacy protection and idempotent migration passed');
}catch(error){console.error(error.message,error.where);process.exitCode=1;}finally{await db.close();}
