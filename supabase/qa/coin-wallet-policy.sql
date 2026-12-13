-- QA only: initialize the policy row omitted by schema-only restores.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';

do $qa_guard$
begin
  if not exists (
    select 1 from pg_db_role_setting s
    join pg_database d on d.oid = s.setdatabase
    where d.datname = current_database() and s.setrole = 0
      and 'burrow.environment=qa' = any(s.setconfig)
  ) then
    if to_regclass('burrow_qa_private.environment') is null then
      raise exception 'QA coin policy requires an independent QA database';
    end if;
    if not exists (
      select 1 from burrow_qa_private.environment
      where project_ref = 'gutuvsmuyxspgeaqgajh' and purpose = 'qa'
    ) then
      raise exception 'QA coin policy requires the verified QA project marker';
    end if;
  end if;
end
$qa_guard$;

insert into public.burrow_coin_test_policy(singleton, activated_at)
values (true, statement_timestamp())
on conflict (singleton) do nothing;
commit;
