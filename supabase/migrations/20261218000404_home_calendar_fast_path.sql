begin;
set local lock_timeout='5s';
-- Refuse to overwrite a different calendar contract. Preserve OID, grants,
-- server clock, reset holds and the complete initialization/change path.
do $guard$
begin
 if (select md5(prosrc) from pg_proc where oid='public.sync_device_economic_calendar_v2(uuid,text)'::regprocedure)
   is distinct from '4d8196008f719b667af1f01fe430c0dd' then raise exception 'Unexpected calendar implementation'; end if;
end $guard$;

create or replace function public.sync_device_economic_calendar_v2(p_user uuid,p_timezone text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare old_zone text; day date; stamp timestamptz:=statement_timestamp(); boundary timestamptz; inserted integer;
begin
 -- The service-only row already holds a validated IANA name. Take the
 -- same row lock as a timezone change, including across concurrent devices.
 -- Missing history still needs the original initialization below.
 if length(p_timezone)<=100 then
  perform 1 from account_economic_calendars
   where user_id=p_user and timezone_name=p_timezone for update;
  if found and exists(select 1 from account_economic_calendar_changes where user_id=p_user) then
   return economic_calendar_state_v2(p_user,stamp);
  end if;
 end if;
 if p_timezone is null or length(p_timezone)>100 or not exists(select 1 from pg_timezone_names where name=p_timezone)
  then raise exception 'invalid_timezone';end if;
 -- The authenticated API supplies p_user. No client EXECUTE/table writes.
 insert into account_economic_calendars(user_id,timezone_name)
  select id,p_timezone from profiles where id=p_user on conflict(user_id) do nothing;
 get diagnostics inserted=row_count;
 select timezone_name into old_zone from account_economic_calendars where user_id=p_user for update;
 if not found then raise exception 'profile_not_found';end if;
 insert into account_economic_calendar_changes(user_id,changed_at,timezone_name)
  select p_user,'-infinity',old_zone where not exists(select 1 from account_economic_calendar_changes where user_id=p_user);
 if old_zone<>p_timezone then
  day:=economic_date_at_v2(p_user,stamp);
  boundary:=(((stamp at time zone p_timezone)::date+1)::timestamp at time zone p_timezone);
  insert into account_economic_calendar_changes(user_id,changed_at,timezone_name,previous_timezone,held_local_date,hold_until)
   values(p_user,stamp,p_timezone,old_zone,day,boundary);
  update account_economic_calendars set timezone_name=p_timezone where user_id=p_user;
 end if;
 -- Same-zone retries NEVER move the boundary, even after a lost response.
 return economic_calendar_state_v2(p_user,stamp);
end $$;

commit;
