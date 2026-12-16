import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {seedLegacyRoomPhotos} from './test-burrow-room-photo-cleanup-database.mjs';
const {PGlite}=await import(pathToFileURL(process.env.BURROW_PGLITE_PATH).href);
const db=new PGlite();
const q=async(sql,args=[])=>(await db.query(sql,args)).rows;
const rpc=async(name,args)=>(await q(`select ${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args))[0].result;
const sql=n=>fs.readFileSync('supabase/migrations/'+n+'.sql','utf8');
// Replaying the deployed SQL matters here. Regenerating 389 with the new
// catalogue would start the test with all the new names already in place.
const candidate=sql('20261214000389_adventure_friends_v4');
const titles=sql('20261214000390_adventure_gift_titles');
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
 const root='apps/api/src/data/adventure-friends/';
 const gifts=fs.readdirSync(root).flatMap(file=>JSON.parse(fs.readFileSync(root+file)).gifts)
   .concat(JSON.parse(fs.readFileSync('apps/api/src/data/adventure-legacy-gifts.json')));
 const expected=Object.fromEntries(gifts.map(g=>[g.id,g.name]));
 assert.equal(new Set(Object.values(expected)).size,483);
 const catalogue=()=>q(`select stable_id,title,to_jsonb(c)-'title'-'updated_at' other
   from catalog_items c where 'adventure_v2_gift'=any(tags) order by stable_id`);
 const original=await catalogue();
 // Miss Fox hats in an unstarted preview and a frozen journey.
 await q(`insert into adventure_encounter_plans(user_id,gift_id,status,snapshot)
   select $1,c.stable_id,s.status,jsonb_build_object('giftSnapshot',to_jsonb(c),'treasureCoins',50)
   from catalog_items c join (values('adventure_gift_33','reserved'),('adventure_gift_63','bound'))
   s(id,status) on c.stable_id=s.id`,[A]);
 const plans=()=>q('select id,user_id,gift_id,status,snapshot from adventure_encounter_plans order by id');
 const planned=await plans();
 for(const row of planned)if(row.status==='reserved')row.snapshot.giftSnapshot.title=expected[row.gift_id];
 await db.exec(titles);
 const updated=await catalogue();
 assert.deepEqual(updated,original.map(row=>({...row,title:expected[row.stable_id]})));
 assert.deepEqual(await plans(),planned);
 await db.exec(titles);
 assert.deepEqual(await catalogue(),updated);
 assert.deepEqual(await plans(),planned);
 assert.equal((await q('select gift_id from adventure_gift_display where user_id=$1',[B]))[0].gift_id,'adventure_gift_237');
 assert.equal((await q('select item_id from user_inventory where owner_id=$1 and item_id=$2',[B,'adventure_gift_237'])).length,1);
 // The same dialogue must refresh in an unstarted plan, but remain frozen
 // once bound. Never replace any of the separately reserved rewards.
 await q(`update adventure_encounter_plans p set snapshot=p.snapshot||jsonb_build_object('dialogue',d.content),
   dialogue_id=d.id,friend_id=d.friend_id from adventure_dialogues_v2 d
   where p.user_id=$1 and d.id=case when p.status='reserved' then 'MM-01' else 'HZ-01' end`,[A]);
 const frozen=await plans();
 const source=(dir,key)=>fs.readdirSync(dir).flatMap(f=>JSON.parse(fs.readFileSync(dir+'/'+f))[key]);
 const expectedDialogs=source(root,'dialogues'),expectedVisits=source('apps/api/src/data/friend-visits','questions');
 const [visit]=await q(`insert into friend_visit_instances_v2
   (pair_low,pair_high,pair_version,visit_date,friend_id,question_id,kind,content_snapshot,waiting_line)
   select $1,$2,'original',current_date,friend_id,id,kind,content,'Waiting for Sam'
   from friend_visit_questions_v2 where id='MM-V03' returning id,content_snapshot`,[A,B]);
 const review=sql('20261214000391_friend_appearance_copy');
 await db.exec(review);
 await db.exec(review);
 const guest=sql('20261214000392_guest_room_v4');
 const oldVisit=await q('select * from friend_visit_instances_v2 where id=$1',[visit.id]);
 await db.exec(guest);
 await db.exec(guest);
 assert.deepEqual(await q('select * from friend_visit_instances_v2 where id=$1',[visit.id]),oldVisit);
 const waiting=await q('select friend_id,waiting_lines from friend_visit_characters_v2');
 assert.equal(waiting.length,15);
 for(const {friend_id,waiting_lines} of waiting){
   const code=friend_id.split('_').at(-1).toUpperCase();
   assert.deepEqual(waiting_lines,JSON.parse(fs.readFileSync('apps/api/src/data/friend-visits/'+code+'.json')).waitingLines);
 }
 assert.notDeepEqual(visit.content_snapshot,expectedVisits.find(v=>v.id==='MM-V03'));
 assert.deepEqual(await q('select id,content_snapshot from friend_visit_instances_v2 where id=$1',[visit.id]),[visit]);
 for(const [table,docs] of [['adventure_dialogues_v2',expectedDialogs],['friend_visit_questions_v2',expectedVisits]]){
   const actual=await q('select id,content from '+table+" where status='active'");
   const byId=new Map(actual.map(r=>[r.id,r.content]));
   assert.equal(byId.size,docs.length);
   for(const doc of docs)assert.deepEqual(byId.get(doc.id),doc,doc.id);
 }
 for(const row of frozen)if(row.status==='reserved'&&row.snapshot.dialogue)
   row.snapshot.dialogue=expectedDialogs.find(d=>d.id===row.snapshot.dialogue.id);
 assert.deepEqual(await plans(),frozen);
 await q('delete from adventure_encounter_plans where user_id=$1',[A]);
 for(let i=0;i<480;i++){
  await rpc('prepare_adventure_friend_gifts_v2',[A]);
  const [row]=await q("update adventure_encounter_plans set status='completed' where id=(select min(id) from adventure_encounter_plans where user_id=$1 and status='reserved') returning dialogue_id,gift_id,snapshot",[A]);
  assert.ok(row?.gift_id,i.toString());
  assert.notEqual(row.snapshot.giftSnapshot.metadata.historicalGift,true);
  assert.equal(row.snapshot.giftSnapshot.title,expected[row.gift_id]);
  if(row.dialogue_id)assert.equal(row.snapshot.dialogue.giftId,row.gift_id);
 }
 assert.equal((await rpc('prepare_adventure_friend_gifts_v2',[A])).gifts.length,0);
 console.log('480 unique gifts, legacy protection and idempotent migration passed');
}catch(error){console.error(error.message,error.where);process.exitCode=1;}finally{await db.close();}
