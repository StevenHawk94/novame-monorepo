-- Independent QA only. Outside the test window the original writers win.
-- To remove the temporary branches early, change enable_fast_start to false and rerun.
begin;
set local lock_timeout='4s';
set local statement_timeout='20s';
do $qa$
declare
  enable_fast_start constant boolean := true;
  target regprocedure;
  original text;
  normal text;
  shortened text;
  revised text;
begin
  if to_regclass('burrow_qa_private.environment') is null then
    raise exception 'Independent QA marker required';
  end if;
  if not exists (select 1 from burrow_qa_private.environment
    where project_ref='gutuvsmuyxspgeaqgajh' and purpose='qa') then
    raise exception 'Unexpected QA project';
  end if;
  foreach target in array array[
    'public.solo_burrow_start_adventure_v1(uuid,uuid,text)'::regprocedure,
    'public.start_adventure_v1(uuid,uuid,text)'::regprocedure,
    'public.start_adventure_v5(uuid,uuid,text,text,uuid,text)'::regprocedure,
    'public.start_adventure_planned_v1(uuid,uuid,text,text,uuid,text,uuid)'::regprocedure
  ] loop
    original:=pg_get_functiondef(target);
    normal:=case (select proname from pg_proc where oid=target)
      when 'solo_burrow_start_adventure_v1' then 'case when paid then 10800 else 21600 end'
      when 'start_adventure_v1' then 'case when v_has_plus then 10800 else 21600 end'
      else 'case when mine.plus_snapshot then 10800 else 21600 end' end;
    shortened:='case when clock_timestamp() < timestamptz ''2026-12-18 08:00:00+00'' then 20 else '||normal||' end';
    if length(original)-length(replace(original,normal,''))<>length(normal) then
      raise exception 'Unexpected timing expression for %',target;
    end if;
    revised:=replace(original,shortened,normal);
    if enable_fast_start then revised:=replace(revised,normal,shortened); end if;
    if revised<>original then execute revised; end if;
    if pg_get_functiondef(target)<>revised then raise exception 'Unexpected writer change for %',target;end if;
  end loop;
end $qa$;
commit;
