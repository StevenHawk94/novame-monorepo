-- Only initiation changes. Preserve the independent reward cap and QA allowlist.
begin;
set local lock_timeout = '4s';
do $migration$
declare
  src text := pg_get_functiondef('public.tame_together_v1(uuid,text,text,jsonb)'::regprocedure);
  prior text := 'cap:=case when burrow_has_plus_v1(u) then 2 else 1 end;';
  updated text := 'cap:=case when burrow_has_plus_v1(u) then 3 else 1 end;';
begin
  if array_length(string_to_array(src, prior), 1) is distinct from 2
     or strpos(src, 'burrow_has_plus_v1(who) then 2 else 1') = 0 then
    raise exception 'Unexpected tame_together_v1 start or reward cap';
  end if;
  execute replace(src, prior, updated);
end
$migration$;
commit;
