-- Approved 2026-10-29: server time + phone IANA zone. A zone change holds the
-- existing business date until the NEXT midnight in the requested zone. Never
-- rewrite existing dates, receipts, rewards, journeys or Memories calendars.
begin;

create table public.account_economic_calendar_changes (
 user_id uuid not null references public.profiles(id) on delete cascade,
 revision bigint generated always as identity,
 changed_at timestamptz not null,
 timezone_name text not null,
 previous_timezone text,
 held_local_date date,
 hold_until timestamptz,
 primary key(user_id,revision)
);
create index on public.account_economic_calendar_changes(user_id,changed_at desc,revision desc);
alter table public.account_economic_calendar_changes enable row level security;
revoke all on public.account_economic_calendar_changes from public,anon,authenticated,service_role;
grant select on public.account_economic_calendar_changes to service_role;
-- Historical timestamp validation must retain the ORIGINAL date interpretation.
insert into public.account_economic_calendar_changes(user_id,changed_at,timezone_name)
 select user_id,'-infinity',timezone_name from public.account_economic_calendars;

create function public.economic_date_at_v2(p_user uuid,p_at timestamptz default now())
returns date language plpgsql stable security definer set search_path=public,pg_temp as $$
declare period account_economic_calendar_changes%rowtype; zone text;
begin
 select * into period from account_economic_calendar_changes where user_id=p_user and changed_at<=p_at
  order by changed_at desc,revision desc limit 1;
 if found then
  if p_at<period.hold_until then return period.held_local_date;end if;
  zone:=period.timezone_name;
 else
  select timezone_name into zone from account_economic_calendars where user_id=p_user;
  if not found then
   select coalesce(z.name,'UTC') into zone from profiles p left join pg_timezone_names z on z.name=nullif(p.timezone_name,'') where p.id=p_user;
  end if;
 end if;
 if zone is null then raise exception 'profile_not_found';end if;
 return (p_at at time zone zone)::date;
end $$;

create function public.economic_calendar_state_v2(p_user uuid,p_at timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare period account_economic_calendar_changes%rowtype; zone text; day date; boundary timestamptz;
begin
 select * into period from account_economic_calendar_changes where user_id=p_user and changed_at<=p_at
  order by changed_at desc,revision desc limit 1;
 zone:=period.timezone_name;
 if zone is null then
  select timezone_name into zone from account_economic_calendars where user_id=p_user;
 end if;
 if zone is null then
  select coalesce(z.name,'UTC') into zone from profiles p left join pg_timezone_names z on z.name=nullif(p.timezone_name,'') where p.id=p_user;
 end if;
 day:=economic_date_at_v2(p_user,p_at);
 boundary:=case when p_at<period.hold_until then period.hold_until
  else (((p_at at time zone zone)::date+1)::timestamp at time zone zone) end;
 return jsonb_build_object('version',2,'timezone',zone,'localDate',day,'nextResetAt',boundary,
  'holdFrom',case when period.hold_until is not null then period.changed_at end,
  'holdUntil',period.hold_until,'heldDate',period.held_local_date,'previousTimezone',period.previous_timezone,
  'history',coalesce((select jsonb_agg(jsonb_build_object('from',case when isfinite(changed_at) then changed_at end,
    'timezone',timezone_name,'heldDate',held_local_date,'holdUntil',hold_until) order by changed_at desc,revision desc)
   from(select * from account_economic_calendar_changes where user_id=p_user and changed_at<=p_at
    order by changed_at desc,revision desc limit 16) recent),'[]'::jsonb));
end $$;

-- Keep indexed sender/time scans bounded. A held day may extend beyond 24h;
-- do not cap it to a fixed duration or scan a sender's entire history per tap.
create function public.economic_day_floor_v2(p_user uuid,p_day date)
returns timestamptz language sql stable security definer set search_path=public,pg_temp as $$
 select least(p_day::timestamp at time zone 'Pacific/Kiritimati',
  (select min(changed_at) from account_economic_calendar_changes where user_id=p_user and held_local_date=p_day))
$$;

create function public.sync_device_economic_calendar_v2(p_user uuid,p_timezone text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare old_zone text; day date; stamp timestamptz:=statement_timestamp(); boundary timestamptz; inserted integer;
begin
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

create or replace function public.economic_calendar_v1(p_user uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform economic_timezone_v1(p_user);
 return economic_calendar_state_v2(p_user);
end $$;
revoke all on function public.economic_date_at_v2(uuid,timestamptz),public.economic_calendar_state_v2(uuid,timestamptz),public.economic_day_floor_v2(uuid,date),public.sync_device_economic_calendar_v2(uuid,text) from public,anon,authenticated;
grant execute on function public.economic_date_at_v2(uuid,timestamptz),public.economic_calendar_state_v2(uuid,timestamptz),public.economic_day_floor_v2(uuid,date),public.sync_device_economic_calendar_v2(uuid,text) to service_role;

-- Love Note's existing single technical window did not retain counts for
-- revisiting a prior date. Keep counters (no message content), so timezone
-- hopping + deleting letters cannot refill the existing 100/day allowance.
create table public.love_note_economic_usage (
 user_id uuid not null references public.profiles(id) on delete cascade,
 local_date date not null,
 sent_count integer not null check(sent_count>=0),
 primary key(user_id,local_date)
);
alter table public.love_note_economic_usage enable row level security;
revoke all on public.love_note_economic_usage from public,anon,authenticated,service_role;
grant select on public.love_note_economic_usage to service_role;
insert into public.love_note_economic_usage(user_id,local_date,sent_count)
 select user_id,public.economic_date_at_v2(user_id,day_start),daily_count from public.love_note_send_limits;

-- The existing actor-specific readers/writers all use this single day helper.
-- Fail on unexpected definitions; do not globally rewrite arbitrary calendars.
do $migration$
declare spec record;fn record; original text; revised text; pattern text; matches integer;
begin
 for spec in select * from (values
  ('advance_daily_quest_v1','p_user_id','v_timezone'),('assign_daily_quests_v1','p_user_id','v_timezone'),
  ('burrow_affection_state_v1','p_user_id','tz'),('burrow_bootstrap_core_v1','p_user_id','tz'),
  ('burrow_photo_quota_v1','p_actor',null),('burrow_photo_usage_v1','p_user',null),
  ('burrow_record_date_v1','p_user_id',null),('burrow_reward_wallet_state_v1','p_user_id',null),
  ('complete_affection_v1','p_sender_id','v_timezone'),('complete_personal_toy_photo_v1','p_user_id','zone'),
  ('complete_room_photo_before_expiry_v1','p_user_id','tz'),('complete_toy_photo_v1','p_user_id','zone'),
  ('daily_plus_bonus_state_v1','p_user_id','zone'),('interact_burrow_toy_v1','p_user_id',null),
  ('interact_room_need_v1','p_actor_id','v_timezone'),('prepare_personal_toy_photo_v1','p_user_id','zone'),
  ('prepare_room_photo_before_expiry_v1','p_user_id','tz'),('prepare_toy_photo_v1','p_user_id','zone'),
  ('record_burrow_toy_window_v1','p_user_id','zone'),('release_room_status_v1','p_user_id',null),
  ('solo_burrow_complete_photo_v1','p_user_id','zone'),('solo_burrow_initialize_v1','p_user_id','zone'),
  ('solo_burrow_prepare_photo_v1','p_user_id','zone'),('solo_burrow_start_adventure_v1','p_user_id','timezone_name_value'),
  ('start_adventure_v1','p_user_id','v_timezone'),('submit_release_room_v1','p_user_id',null),
  ('complete_room_care_v2','p_user_id',null),('plushie_touch_state_v2','p_user',null),
  ('send_plushie_touch_v1','p_user',null),('adventure_nudge_status_v1','partner',null)
 ) s(name,actor,zone) loop
  matches:=0;
  for fn in select oid from pg_proc where pronamespace='public'::regnamespace and proname=spec.name loop
   original:=pg_get_functiondef(fn.oid);
   pattern:='\(now\(\) at time zone '||case when spec.zone is not null then spec.zone
    else '(public\.)?economic_timezone_v1\('||spec.actor||'\)' end||'\)::date';
   revised:=regexp_replace(original,pattern,'public.economic_date_at_v2('||spec.actor||')','g');
   if revised=original then raise exception 'Unexpected calendar consumer: %',spec.name;end if;
   -- Preserve first-use pinning for legacy callers that do not sync a phone
   -- zone yet. Removing the old inline timezone call must not remove its guard.
   if spec.zone is null then revised:=replace(revised,'public.economic_date_at_v2('||spec.actor||')',
    '(case when public.economic_timezone_v1('||spec.actor||') is not null then public.economic_date_at_v2('||spec.actor||') end)');end if;
   if spec.name in('complete_affection_v1','burrow_affection_state_v1') then
    pattern:='completed_at >= \((v_local_date|day)::timestamp at time zone (v_timezone|tz)\)\s+and completed_at < \(\((v_local_date|day)\+1\)::timestamp at time zone (v_timezone|tz)\)';
    revised:=regexp_replace(revised,pattern,'completed_at >= public.economic_day_floor_v2('||spec.actor||',\1) and public.economic_date_at_v2('||spec.actor||',completed_at)=\1','g');
    if revised ~ 'completed_at >= .*timestamp at time zone' then raise exception 'Affection range not converted';end if;
   end if;
   if spec.name='record_burrow_toy_window_v1' then
    revised:=replace(revised,'(p_occurred_at at time zone zone)::date','public.economic_date_at_v2(p_user_id,p_occurred_at)');
    revised:=replace(revised,'(p_last_occurred_at at time zone zone)::date','public.economic_date_at_v2(p_user_id,p_last_occurred_at)');
   end if;
   if spec.name='burrow_bootstrap_core_v1' then
    if revised not like '%''economicTimezone'',tz,%' then raise exception 'Unexpected calendar bootstrap';end if;
    revised:=replace(revised,'''economicTimezone'',tz,','''economicTimezone'',tz,''economicCalendar'',public.economic_calendar_state_v2(p_user_id),');
   end if;
   if spec.name='burrow_reward_wallet_state_v1' then
    if revised not like '%''serverNow'',now(),%' then raise exception 'Unexpected calendar wallet';end if;
    revised:=replace(revised,'''serverNow'',now(),','''serverNow'',now(),''economicCalendar'',public.economic_calendar_state_v2(p_user_id),');
   end if;
   execute revised;matches:=matches+1;
  end loop;
  if matches<>1 then raise exception 'Missing/ambiguous calendar consumer: %',spec.name;end if;
 end loop;
 -- Historical quest evidence follows the date in effect when it occurred.
 select pg_get_functiondef('public.get_quest_activity_counts_v2(uuid,date)'::regprocedure) into original;
 revised:=replace(original,'(completed_at at time zone v_timezone)::date=p_local_date','completed_at >= public.economic_day_floor_v2(p_user_id,p_local_date) and public.economic_date_at_v2(p_user_id,completed_at)=p_local_date');
 if revised=original then raise exception 'Unexpected historical quest date';end if;execute revised;
 -- Care proof is attributed by the server's historical calendar, not by
 -- reinterpreting yesterday's timestamp in the phone's newest zone.
 select pg_get_functiondef('public.room_care_state_v2(uuid)'::regprocedure) into original;
 revised:=replace(original,'''lastAt'',last_at,''nextAt'',last_at+interval ''12 hours''',
  '''lastAt'',last_at,''nextAt'',last_at+interval ''12 hours'',''lastEconomicDate'',case when last_at is not null then public.economic_date_at_v2(owner,last_at) end');
 if revised=original then raise exception 'Unexpected care date proof';end if;execute revised;
 -- Love Note has a separate existing 100/day + 5/min technical window. A held
 -- day cannot expire at the OLD midnight; neither edits nor retries refill it.
 select pg_get_functiondef('public.enforce_love_note_send_limits_v1()'::regprocedure) into original;
 revised:=replace(original,'(stamp at time zone coalesce(zone_name, ''UTC''))::date','public.economic_date_at_v2(new.author_id,stamp)');
 revised:=replace(revised,'window_start := local_day::timestamp at time zone coalesce(zone_name, ''UTC'');','window_start := stamp;');
 revised:=replace(revised,'window_end := (local_day + 1)::timestamp at time zone coalesce(zone_name, ''UTC'');','window_end := (public.economic_calendar_state_v2(new.author_id,stamp)->>''nextResetAt'')::timestamptz;');
 revised:=replace(revised,'created_at >= window_start and created_at < window_end','created_at >= public.economic_day_floor_v2(new.author_id,local_day) and public.economic_date_at_v2(new.author_id,created_at)=local_day');
 revised:=replace(revised,'elsif stamp >= allowance.day_end then','elsif public.economic_date_at_v2(new.author_id,allowance.day_start)<>local_day then');
 revised:=replace(revised,'allowance.daily_count := 0;','select count(*)::integer into allowance.daily_count from memory_room_entries where author_id=new.author_id and pair_low<>pair_high and left(body,2)=''💌 '' and created_at >= public.economic_day_floor_v2(new.author_id,local_day) and public.economic_date_at_v2(new.author_id,created_at)=local_day;');
 revised:=replace(revised,'select coalesce(array_agg(value order by value)', 'allowance.day_end := window_end;'||chr(10)||'  select coalesce(array_agg(value order by value)');
 revised:=replace(revised,'if allowance.daily_count >= 100 then',
  'insert into public.love_note_economic_usage(user_id,local_date,sent_count) values(new.author_id,local_day,allowance.daily_count) on conflict(user_id,local_date) do update set sent_count=greatest(love_note_economic_usage.sent_count,excluded.sent_count);'||chr(10)||
  '  select sent_count into allowance.daily_count from public.love_note_economic_usage where user_id=new.author_id and local_date=local_day;'||chr(10)||
  '  if allowance.daily_count >= 100 then');
 revised:=replace(revised,'update love_note_send_limits set day_start',
  'update public.love_note_economic_usage set sent_count=allowance.daily_count+1 where user_id=new.author_id and local_date=local_day;'||chr(10)||'  update love_note_send_limits set day_start');
 if revised=original or revised like '%window_start := local_day::timestamp%' then raise exception 'Unexpected Love Note window';end if;execute revised;
end $migration$;
commit;
