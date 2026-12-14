// Reproducible SQL generator. No DB connection or uploads.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir='apps/api/src/data/adventure-friends/';
const cast=fs.readdirSync(dir).sort().map(f=>JSON.parse(fs.readFileSync(dir+f)));
const legacy=JSON.parse(fs.readFileSync('apps/api/src/data/adventure-legacy-gifts.json'));
const gifts=cast.flatMap(f=>f.gifts.map(g=>{
 const {id,key,width,height,bounds,friendId,sourceId,category:giftCategory,categoryCode:giftCategoryCode,dialogueId}=g;
 assert.equal(f.dialogues.find(d=>d.id===dialogueId)?.giftId,id);
 return {id,title:g.name,asset:{renderer:'r2',url:'https://media.novameapp.com/'+key,key,width,height,bounds},
  metadata:{giftCategory,giftCategoryCode,friendId,sourceId,dialogueId}};
}));
const conversations=cast.flatMap(f=>f.dialogues);
assert.equal(new Set(gifts.map(g=>g.id)).size,480);
assert.equal(new Set(conversations.map(d=>d.id)).size,480);
assert.equal(legacy.length,3);
function json(rows){
 const str=JSON.stringify(rows);
 assert(!str.includes('$v4$'));return '$v4$'+str+'$v4$::jsonb';
}
export const sql=`begin;
create temp table v4_cast on commit drop as select * from jsonb_to_recordset(${json(cast.map(({id,name})=>({id,name})))}) as x(id text,name text);
create temp table v4_gifts on commit drop as select * from jsonb_to_recordset(${json(gifts)}) as x(id text,title text,asset jsonb,metadata jsonb);
create temp table v4_dialogues on commit drop as select value as doc from jsonb_array_elements(${json(conversations)});
create temp table v4_legacy on commit drop as select value as id from jsonb_array_elements_text(${json(legacy.map(g=>g.id))});
do $check$ begin
 if (select count(*) from friend_definitions f join v4_cast x on f.stable_id=x.id where f.metadata->>'adventureV2'='true')<>15
 or (select count(*) from catalog_items c join v4_gifts x on c.stable_id=x.id where 'adventure_v2_gift'=any(c.tags)
   and c.metadata->>'friendId'=x.metadata->>'friendId' and c.metadata->>'sourceId'=x.metadata->>'sourceId')<>480
 or (select count(*) from catalog_items c join v4_legacy x on c.stable_id=x.id where c.metadata->>'friendId'='adventure_friend_ar' and 'adventure_v2_gift'=any(c.tags))<>3
 or exists(select 1 from adventure_dialogues_v2 d join v4_dialogues x on d.id=x.doc->>'id' where d.friend_id<>x.doc->>'friendId')
 then raise exception 'V4 roster or gift identity mismatch'; end if;
end $check$;
-- Old clients index art by name. Add the V4 name to new snapshots only.
update friend_definitions f set metadata=f.metadata||jsonb_build_object('adventureName',x.name),updated_at=now()
 from v4_cast x where f.stable_id=x.id and f.metadata->>'adventureName' is distinct from x.name;
insert into adventure_dialogues_v2(id,friend_id,phase,seq,weight,content)
select doc->>'id',doc->>'friendId',doc->>'phase',(doc->>'seq')::int,
 case when doc->>'type'='Rare' then 0.25 else 1 end,doc from v4_dialogues
on conflict(id) do update set phase=excluded.phase,seq=excluded.seq,weight=excluded.weight,content=excluded.content,status='active';
update catalog_items c set title=x.title,asset=x.asset,metadata=c.metadata||x.metadata,updated_at=now()
 from v4_gifts x where c.stable_id=x.id;
-- Keep ownership, display, artwork and existing frozen journeys. Never offer legacy slots on a new draw.
update catalog_items c set metadata=c.metadata||'{"historicalGift":true,"giftCategory":"Legacy Gifts","giftCategoryCode":"ZZ"}'::jsonb,updated_at=now()
 from v4_legacy x where c.stable_id=x.id;
-- Only refresh unbound previews. Keep plan IDs, friend, conversation ID,
-- treasure and coins. Honour inventory and all other outstanding reservations.
do $previews$
declare p adventure_encounter_plans%rowtype; g catalog_items%rowtype; d jsonb; f jsonb;
begin
 for p in select * from adventure_encounter_plans where status='reserved' and adventure_id is null and gift_id is not null
   order by id for update loop
  select content into d from adventure_dialogues_v2 where id=p.dialogue_id;
  select to_jsonb(x) into f from friend_definitions x where x.stable_id=p.friend_id;
  select c.* into g from catalog_items c join v4_gifts v on v.id=c.stable_id
   where c.status='active' and (p.friend_id is null or c.metadata->>'friendId'=p.friend_id)
    and not exists(select 1 from user_inventory i where i.owner_id=p.user_id and i.item_id=c.stable_id)
    and not exists(select 1 from adventure_encounter_plans z where z.user_id=p.user_id and z.id<>p.id and z.gift_id=c.stable_id and z.status<>'cancelled')
   order by case when c.stable_id=d->>'giftId' then 0 when c.stable_id=p.gift_id then 1 else 2 end,c.stable_id limit 1;
  if g.stable_id is null then raise exception 'No eligible replacement for unstarted gift';end if;
  update adventure_encounter_plans set gift_id=g.stable_id,
   snapshot=snapshot||jsonb_build_object('friendSnapshot',f,'dialogue',d,'giftSnapshot',to_jsonb(g)) where id=p.id;
 end loop;
end $previews$;
-- Preserve the no-repeat rule, visit exclusions, weights and all chest logic.
-- A mapped gift acquired under the old random catalogue is never granted twice.
do $planner$
declare original text; revised text;
begin
 original:=pg_get_functiondef('public.prepare_adventure_friend_gifts_v2(uuid)'::regprocedure);
 if strpos(original,'historicalGift')=0 then
  if regexp_count(original,'''adventure_v2_gift''=any[(]y.tags[)]')<>2 or strpos(original,'order by case when not exists(select 1 from adventure_dialogues_v2 z')=0
  then raise exception 'Unrecognized gift selector';end if;
  revised:=replace(original,'''adventure_v2_gift''=any(y.tags)','''adventure_v2_gift''=any(y.tags) and (y.metadata->>''historicalGift'') is distinct from ''true''');
  revised:=replace(revised,'order by case when not exists(select 1 from adventure_dialogues_v2 z',
    'order by case when y.stable_id=d.content->>''giftId'' then 0 else 1 end,
       case when not exists(select 1 from adventure_dialogues_v2 z');
  execute revised;
 end if;
end $planner$;
commit;`;
