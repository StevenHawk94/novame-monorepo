-- Apply only to an independent QA database with the current Burrow schema.
-- This file deliberately lives outside supabase/migrations.
begin;
set local lock_timeout = '5s';

do $qa_guard$
begin
  if not exists (
    select 1 from pg_db_role_setting s
    join pg_database d on d.oid = s.setdatabase
    where d.datname = current_database() and s.setrole = 0
      and 'burrow.environment=qa' = any(s.setconfig)
  ) then
    raise exception 'Touch Note QA overlay requires a database-level burrow.environment=qa setting';
  end if;
end
$qa_guard$;

-- Read the QA switch in the same transactions as quota status and sends.
-- The existing functions keep their identity, ownership and grants.
do $qa_touch$
declare
  target regprocedure;
  anchor text;
  replacement text;
  original text;
  flag text := $flag$exists (select 1 from public.app_config
    where key = 'qa_touch_note_unlimited' and value = 'true')$flag$;
begin
  for target, anchor, replacement in
    select * from (values
      ('public.plushie_touch_state_v2(uuid,text)'::regprocedure,
        'greatest(0,1-used)', 'case when ' || flag || ' then 1 else greatest(0,1-used) end'),
      ('public.plushie_touch_state_v3(uuid,text)'::regprocedure,
        'greatest(0,1-used)', 'case when ' || flag || ' then 1 else greatest(0,1-used) end'),
      ('public.plushie_touch_state_v4(uuid,text)'::regprocedure,
        'greatest(0,1-used)', 'case when ' || flag || ' then 1 else greatest(0,1-used) end'),
      ('public.plushie_touch_state_v5(uuid,text)'::regprocedure,
        'greatest(0,1-used)', 'case when ' || flag || ' then 1 else greatest(0,1-used) end'),
      ('public.touch_live_state_v6(uuid,text)'::regprocedure,
        'else' || chr(10) || '   (not exists(select 1 from plushie_touch_sends',
        'when ' || flag || ' then 1 else' || chr(10) || '   (not exists(select 1 from plushie_touch_sends'),
      ('public.send_plushie_touch_v1(uuid,uuid,text,date,uuid,text,uuid,jsonb)'::regprocedure,
        'if exists(select 1 from plushie_touch_sends where user_id=p_user and',
        'if not ' || flag || ' and exists(select 1 from plushie_touch_sends where user_id=p_user and'),
      ('public.touch_live_start_v6(uuid,text,uuid,text,uuid,jsonb)'::regprocedure,
        'if exists(select 1 from plushie_touch_sends where user_id=p_user and',
        'if not ' || flag || ' and exists(select 1 from plushie_touch_sends where user_id=p_user and')
    ) as functions(signature, old_expression, new_expression)
  loop
    original := pg_get_functiondef(target);
    if strpos(original, replacement) > 0 then
      continue;
    end if;
    if (length(original) - length(replace(original, anchor, ''))) / length(anchor) <> 1 then
      raise exception 'Unexpected Touch Note quota definition: %', target;
    end if;
    execute replace(original, anchor, replacement);
  end loop;
end
$qa_touch$;

insert into public.app_config(key, value) values ('qa_touch_note_unlimited', 'true')
on conflict (key) do update set value = excluded.value;
commit;
