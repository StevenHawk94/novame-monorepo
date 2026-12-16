-- Independent QA only. The allowlist contains pairing generations, never user IDs.
-- To restore the normal start cap, remove the relevant row from the allowlist.
begin;
set local lock_timeout='4s';
do $guard$
begin
 if not exists (select 1 from burrow_qa_private.environment
  where project_ref='gutuvsmuyxspgeaqgajh' and purpose='qa') then
  raise exception 'Independent QA marker required';
 end if;
end $guard$;
create table if not exists burrow_qa_private.tame_unlimited (
 pair_version text primary key check(pair_version ~ '^[0-9a-f]{32}$')
);
revoke all on burrow_qa_private.tame_unlimited from public, anon, authenticated;
do $overlay$
declare
 src text := pg_get_functiondef('public.tame_together_v1(uuid,text,text,jsonb)'::regprocedure);
 flag text := 'exists (select 1 from burrow_qa_private.tame_unlimited q where q.pair_version=p)';
 anchor text;
 replacement text;
begin
 for anchor, replacement in select * from (values
  ($a$if tame_used_v1(u,d,'start')>=cap then$a$,
   'if not '||flag||$a$ and tame_used_v1(u,d,'start')>=cap then$a$),
  ($a$'used',tame_used_v1(u,d,'start'),'pair'$a$,
   $a$'used',case when $a$||flag||$a$ then 0 else tame_used_v1(u,d,'start') end,'pair'$a$)
 ) as branches(a,b) loop
  if strpos(src,replacement)>0 then continue;end if;
  if array_length(string_to_array(src,anchor),1) is distinct from 2 then
   raise exception 'Unexpected Tame Together definition';
  end if;
  src:=replace(src,anchor,replacement);
 end loop;
 execute src;
end $overlay$;
commit;
