-- Preserve 393's pair locks, receipts, settlement, retention and any independent QA cap overlay.
begin;
set local lock_timeout='4s';
alter table public.tame_sessions add column if not exists weakened boolean not null default false;
do $migration$
declare
 src text := pg_get_functiondef('public.tame_together_v1(uuid,text,text,jsonb)'::regprocedure);
 anchor text;
 replacement text;
begin
 for anchor, replacement in select * from (values
  ($a$if op='sync' then$a$,
   $b$if op='sync' then
  -- Only B can report finishing the initial swipes. No chat revision, unread or push.
  if j->'weakened'='true'::jsonb then
   update tame_sessions set weakened=true where pair_version=p and partner=u and initiator=v
    and id=(j->>'current')::uuid and rev=(j->>'rev')::int and phase='waiting' and not weakened;
   if found and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    begin
     perform realtime.send('{}','tame_changed','burrow:'||v::text,true);
    exception when others then null;end;
   end if;
  end if;$b$),
  ($a$'phase',t.phase,'rev',t.rev$a$,
   $b$'phase',t.phase,'rev',t.rev,
   'joined',t.phase<>'waiting' or t.b_unread=0 or t.weakened,
   'weakened',t.phase<>'waiting' or t.weakened$b$),
  ($a$and rev=(j->>'rev')::int;$a$,
   $b$and rev=(j->>'rev')::int
    and (case when u=initiator then a_unread else b_unread end)>0 returning * into s;
  if found and s.partner=u and s.phase='waiting' and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
   begin
    perform realtime.send('{}','tame_changed','burrow:'||v::text,true);
   exception when others then null;end;
  end if;$b$),
  ($a$elsif s.phase='waiting' then return '{"error":"wait_for_comfort"}';end if;$a$,
   $b$elsif s.phase='waiting' then return '{"error":"wait_for_comfort"}';
   -- Delayed free chat sent before the request must not consume it.
   elsif not a and s.phase='more' and (j->>'round')::int=s.round_no then
    s.phase:='chat';
   end if;$b$)
 ) as branches(a,b) loop
  if strpos(src,replacement)>0 then continue;end if;
  if array_length(string_to_array(src,anchor),1) is distinct from 2 then
   raise exception 'Unexpected Tame Together definition at %',anchor;
  end if;
  src:=replace(src,anchor,replacement);
 end loop;
 execute src;
end $migration$;
commit;
