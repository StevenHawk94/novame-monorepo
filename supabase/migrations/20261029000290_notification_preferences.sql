-- Approved Notification redesign only. No economic, claim, permission,
-- relationship, unread, reward or content-writer changes. Candidate: NOT live.
begin;
create table public.notification_preferences (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 revision bigint not null default 0,
 preferences jsonb,
 active_since jsonb not null default '{}',
 prompt_seen boolean not null default false,
 configured_at timestamptz,
 updated_at timestamptz not null default now()
);
create table public.notification_preference_receipts (
 user_id uuid not null references public.profiles(id) on delete cascade,
 idempotency_key uuid not null,
 expected_revision bigint not null,
 preferences jsonb not null,
 receipt jsonb not null,
 primary key(user_id,idempotency_key)
);
create table public.notification_preferences_policy (
 id boolean primary key default true check(id), activated_at timestamptz not null default now()
);
insert into public.notification_preferences_policy(id) values(true);
alter table public.notification_preferences enable row level security;
alter table public.notification_preference_receipts enable row level security;
alter table public.notification_preferences_policy enable row level security;
revoke all on public.notification_preferences,public.notification_preference_receipts,public.notification_preferences_policy from public,anon,authenticated;
grant all on public.notification_preferences,public.notification_preference_receipts,public.notification_preferences_policy to service_role;

create function public.valid_notification_preferences_v1(p jsonb) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
begin
 if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p->'categories') is distinct from 'object'
  or jsonb_typeof(p->'dailyReminder') is distinct from 'object' then return false;end if;
 return coalesce(jsonb_typeof(p)='object' and jsonb_typeof(p->'categories')='object'
  and (select count(*)=2 from jsonb_object_keys(p)) and (select count(*)=3 from jsonb_object_keys(p->'dailyReminder'))
  and (select count(*)=8 from jsonb_object_keys(p->'categories'))
  and not exists(select 1 from unnest(array['affection','surprises','touchNotes','gifts','games','adventureCompleted','partnerMoments','adventureInvites']) k
    where jsonb_typeof(p->'categories'->k) is distinct from 'boolean')
  and jsonb_typeof(p->'dailyReminder'->'enabled')='boolean'
  and jsonb_typeof(p->'dailyReminder'->'hour')='number' and jsonb_typeof(p->'dailyReminder'->'min')='number'
  and (p->'dailyReminder'->>'hour')~'^(0|[1-9]|1[0-9]|2[0-3])$'
  and (p->'dailyReminder'->>'min')~'^(0|[1-9]|[1-5][0-9])$',false);
end
$$;
alter table public.notification_preferences add constraint notification_preferences_valid check(preferences is null or valid_notification_preferences_v1(preferences));

create function public.notification_preferences_v1(p_user uuid,p_action text default 'get',p_key uuid default null,p_expected bigint default null,p_preferences jsonb default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare item notification_preferences%rowtype; old notification_preference_receipts%rowtype; result jsonb; key text; switched_on boolean;
begin
 if p_action not in('get','save','prompt-seen') then raise exception 'invalid_action';end if;
 perform pg_advisory_xact_lock(hashtextextended('notification-preferences:'||p_user,0));
 if p_action<>'get' then insert into notification_preferences(user_id) values(p_user) on conflict do nothing;end if;
 select * into item from notification_preferences where user_id=p_user;
 if p_action='save' then
  if p_key is null or p_expected is null or p_expected<0 or not valid_notification_preferences_v1(p_preferences) then raise exception 'invalid_preferences';end if;
  select * into old from notification_preference_receipts where user_id=p_user and idempotency_key=p_key;
  if found then
   if old.preferences is distinct from p_preferences or old.expected_revision is distinct from p_expected then raise exception 'idempotency_conflict';end if;
   return old.receipt;
  end if;
  if item.revision<>p_expected then return jsonb_build_object('revision',item.revision,'preferences',item.preferences,'promptSeen',item.prompt_seen,'conflict',true);end if;
  foreach key in array array['affection','surprises','touchNotes','gifts','games','adventureCompleted','partnerMoments','adventureInvites','dailyReminder'] loop
   switched_on:=case when key='dailyReminder' then (p_preferences->key->>'enabled')::boolean and coalesce((item.preferences->key->>'enabled')::boolean,false)=false
    else (p_preferences->'categories'->>key)::boolean and coalesce((item.preferences->'categories'->>key)::boolean,false)=false end;
   if switched_on then item.active_since:=jsonb_set(item.active_since,array[key],to_jsonb(now()));end if;
  end loop;
  update notification_preferences set preferences=p_preferences,active_since=item.active_since,revision=revision+1,configured_at=coalesce(configured_at,now()),updated_at=now()
   where user_id=p_user returning * into item;
 elsif p_action='prompt-seen' then
  update notification_preferences set prompt_seen=true,updated_at=now() where user_id=p_user returning * into item;
 end if;
 result:=jsonb_build_object('revision',coalesce(item.revision,0),'preferences',item.preferences,'promptSeen',coalesce(item.prompt_seen,false));
 if p_action='save' then insert into notification_preference_receipts values(p_user,p_key,p_expected,p_preferences,result);end if;
 return result;
end $$;

-- Re-enabling a category is prospective, not a replay of its old queue or
-- delayed source repairs. Unchanged categories retain their original cutoff.
create function public.notification_event_since_v1(p_user uuid,p_type text) returns timestamptz
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((active_since->>(case p_type when 'affection_received' then 'affection' when 'surprise_received' then 'surprises'
  when 'plushie_touch' then 'touchNotes' when 'gift_received' then 'gifts' when 'game_invite' then 'games' when 'game_ready' then 'games'
  when 'adventure_completed' then 'adventureCompleted' when 'partner_daily_moment' then 'partnerMoments'
  when 'adventure_invite' then 'adventureInvites' when 'adventure_reminder' then 'dailyReminder' end))::timestamptz,configured_at)
 from notification_preferences where user_id=p_user and preferences is not null
$$;

create function public.notification_category_enabled_v1(p_user uuid,p_type text) returns boolean
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare prefs jsonb; category text;
begin
 select preferences into prefs from notification_preferences where user_id=p_user;
 if prefs is null then return p_type not in('gift_received','adventure_completed','partner_daily_moment');end if;
 category:=case p_type when 'affection_received' then 'affection' when 'surprise_received' then 'surprises'
  when 'plushie_touch' then 'touchNotes' when 'gift_received' then 'gifts' when 'game_invite' then 'games' when 'game_ready' then 'games'
  when 'adventure_completed' then 'adventureCompleted' when 'partner_daily_moment' then 'partnerMoments' when 'adventure_invite' then 'adventureInvites' end;
 if p_type='adventure_reminder' then return (prefs->'dailyReminder'->>'enabled')::boolean;end if;
 return coalesce((prefs->'categories'->>category)::boolean,false);
end $$;

-- Clock selection follows the existing notification/profile zone; daily
-- eligibility uses the account's immutable ECONOMIC calendar, never the clock picker.
create or replace function public.adventure_reminder_eligible_v1(p_user uuid,p_day date,p_now timestamptz default now()) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select notification_category_enabled_v1(p_user,'adventure_reminder')
  and (p_now at time zone notification_timezone_v1(p_user))::date=p_day
  and p_now>=(p_day+make_time(coalesce((n.preferences->'dailyReminder'->>'hour')::int,20),coalesce((n.preferences->'dailyReminder'->>'min')::int,0),0)) at time zone notification_timezone_v1(p_user)
  and p_now<((p_day+make_time(coalesce((n.preferences->'dailyReminder'->>'hour')::int,20),coalesce((n.preferences->'dailyReminder'->>'min')::int,0),0)) at time zone notification_timezone_v1(p_user))+interval '15 minutes'
  and not exists(select 1 from adventures where user_id=p_user and local_date=(p_now at time zone coalesce((select timezone_name from account_economic_calendars where user_id=p_user),notification_timezone_v1(p_user)))::date and started_at is not null)
  and not exists(select 1 from adventures where user_id=p_user and status in('in_progress','result_ready','interaction_required'))
 from (select 1) one left join notification_preferences n on n.user_id=p_user
$$;

-- Pure readiness: due, recoverable frozen content, and no reward already claimed.
create function public.notification_adventure_ready_v1(p_user uuid,p_adventure uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from adventures a where a.id=p_adventure and a.user_id=p_user and a.ends_at<=now()
  and a.status in('in_progress','result_ready','interaction_required')
  and (a.partner_id is null or a.partner_id=p_user or exists(select 1 from pairings where user_id=p_user and partner_user_id=a.partner_id))
  and (exists(select 1 from adventure_encounter_plans p where p.adventure_id=a.id and p.user_id=p_user and p.status='bound'
    and p.snapshot->>'encounterV2'='true')
   or exists(select 1 from adventure_results r where r.adventure_id=a.id and r.claim_status<>'claimed')))
$$;

-- Preserve the entire existing Touch v2 / Adventure Nudge / Game readiness chain.
alter function public.system_notification_context_v1(uuid,text,jsonb) rename to system_notification_context_before_preferences_v1;
create function public.system_notification_context_v1(p_user uuid,p_type text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; partner uuid; allowed boolean:=false;
begin
 if not notification_category_enabled_v1(p_user,p_type) then return jsonb_build_object('allowed',false);end if;
 if nullif(p_payload->>'_queuedAt','')::timestamptz<notification_event_since_v1(p_user,p_type) then return jsonb_build_object('allowed',false);end if;
 if p_type='affection_received' and exists(select 1 from affection_events where id=(p_payload->>'eventId')::uuid
   and completed_at<notification_event_since_v1(p_user,p_type)) then return jsonb_build_object('allowed',false);end if;
 if p_type='surprise_received' and exists(select 1 from burrow_surprises where id=(p_payload->>'surpriseId')::uuid
   and sent_at<notification_event_since_v1(p_user,p_type)) then return jsonb_build_object('allowed',false);end if;
 if p_type not in('gift_received','adventure_completed','partner_daily_moment') then
  result:=system_notification_context_before_preferences_v1(p_user,p_type,p_payload);
  return result||jsonb_build_object('preferencesConfigured',exists(select 1 from notification_preferences where user_id=p_user and preferences is not null));
 end if;
 if p_type='adventure_completed' then return jsonb_build_object('allowed',notification_adventure_ready_v1(p_user,(p_payload->>'adventureId')::uuid)
  and exists(select 1 from adventures where id=(p_payload->>'adventureId')::uuid and ends_at>=notification_event_since_v1(p_user,p_type)));end if;
 select partner_user_id into partner from pairings where user_id=p_user;
 if partner is null or not exists(select 1 from pairings where user_id=partner and partner_user_id=p_user)
  or p_payload->>'pairVersion' is distinct from burrow_pair_version_v1(p_user,partner) or p_payload->>'senderId' is distinct from partner::text then return jsonb_build_object('allowed',false);end if;
 if p_type='gift_received' then
  allowed:=exists(select 1 from gifts where id=(p_payload->>'giftId')::uuid and recipient_id=p_user and sender_id=partner and status='pending'
   and burrow_relation_row_matches_v1(least(p_user,partner),greatest(p_user,partner),pair_version)
   and created_at>=notification_event_since_v1(p_user,p_type)
   and created_at>=(select created_at from pairings where user_id=p_user));
 else
  allowed:=exists(select 1 from moment_events m join reflects r on r.id::text=m.reference_id and r.user_id=m.actor_id
   where m.id=(p_payload->>'eventId')::uuid and m.actor_id=partner and m.pair_low=least(p_user,partner) and m.pair_high=greatest(p_user,partner)
    and m.event_type='adventure_record_saved' and m.visibility='pair' and r.journal_kind in('write_freely','tap_your_day')
    and burrow_relation_row_matches_v1(m.pair_low,m.pair_high,m.pair_version)
    and m.created_at>=notification_event_since_v1(p_user,p_type)
    and m.created_at>=(select created_at from pairings where user_id=p_user));
 end if;
 return jsonb_build_object('allowed',allowed,'partnerName',(select display_name from profiles where id=partner));
exception when invalid_text_representation then return jsonb_build_object('allowed',false);
end $$;

create function public.enqueue_notification_preferences_event_v1(p_kind text,p_id uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare recipient uuid; sender uuid; happened timestamptz; event text; payload jsonb; key text; day date;
begin
 if p_kind='gifts' then
  select recipient_id,sender_id,created_at into recipient,sender,happened from gifts where id=p_id and status='pending';
  event:='gift_received';key:='gift-received:'||p_id;payload:=jsonb_build_object('giftId',p_id);
 elsif p_kind='moment_events' then
  select case when m.actor_id=m.pair_low then m.pair_high else m.pair_low end,m.actor_id,m.created_at,r.local_date,
   jsonb_build_object('recordId',r.id,'eventId',m.id) into recipient,sender,happened,day,payload
   from moment_events m join reflects r on r.id::text=m.reference_id and r.user_id=m.actor_id
   where m.id=p_id and m.event_type='adventure_record_saved' and m.visibility='pair' and m.pair_low<>m.pair_high
    and r.journal_kind in('write_freely','tap_your_day');
  event:='partner_daily_moment';key:='partner-moment:'||sender||':'||day;
 else return;end if;
 if recipient is null or happened<(select activated_at from notification_preferences_policy where id)
  or happened<notification_event_since_v1(recipient,event)
  or not exists(select 1 from notification_preferences where user_id=recipient and configured_at<=happened)
  or not exists(select 1 from pairings where user_id=recipient and partner_user_id=sender and created_at<=happened) then return;end if;
 payload:=payload||jsonb_build_object('senderId',sender,'pairVersion',burrow_pair_version_v1(recipient,sender));
 if not (system_notification_context_v1(recipient,event,payload)->>'allowed')::boolean then return;end if;
 insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
  values(recipient,key,event,payload,happened+interval '24 hours') on conflict(recipient_user_id,event_key) do nothing;
end $$;
create function public.capture_notification_preferences_event_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform enqueue_notification_preferences_event_v1(tg_table_name,new.id);
 insert into system_notification_sources(kind,id) values('preferences:'||tg_table_name,new.id) on conflict do nothing;
 return new;
exception when others then raise warning 'notification_preferences_pending';return new;
end $$;
create trigger gift_notification_preferences after insert on public.gifts for each row execute function public.capture_notification_preferences_event_v1();
create trigger moment_notification_preferences after insert on public.moment_events for each row
 when(new.event_type='adventure_record_saved') execute function public.capture_notification_preferences_event_v1();

-- Retain the existing bounded repair sidecars, replacing ONLY their fixed-time
-- reminder loop with account preferences. No settlement or claim is performed.
create or replace function public.prepare_system_notifications_v1() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare row record; scanned integer:=0; day date; zone text; prefs jsonb; expiry timestamptz;
begin
 for row in select id from affection_events where completed_at>=greatest(now()-interval '24 hours',(select activated_at from system_notification_policy where id))
  and not exists(select 1 from system_notification_sources where kind='affection_events' and system_notification_sources.id=affection_events.id) order by completed_at limit 200 loop
  perform enqueue_affection_push_v1(row.id);insert into system_notification_sources values('affection_events',row.id) on conflict do nothing;
 end loop;
 for row in select id from burrow_surprises where sent_at>=greatest(now()-interval '24 hours',(select activated_at from system_notification_policy where id))
  and expired_at is null and not exists(select 1 from system_notification_sources where kind='burrow_surprises' and system_notification_sources.id=burrow_surprises.id) order by sent_at limit 200 loop
  perform enqueue_surprise_push_v1(row.id);insert into system_notification_sources values('burrow_surprises',row.id) on conflict do nothing;
 end loop;
 for row in select p.id,n.preferences from profiles p left join notification_preferences n on n.user_id=p.id
  where exists(select 1 from device_push_tokens t where t.user_id=p.id and t.enabled and
   ((n.preferences is not null and t.notification_version>=3) or(n.preferences is null and t.notification_version>=2 and t.adventure_reminder_enabled)))
  and adventure_reminder_eligible_v1(p.id,(now() at time zone notification_timezone_v1(p.id))::date)
  and not exists(select 1 from notification_outbox o where o.recipient_user_id=p.id and o.event_key='adventure-reminder:'||(now() at time zone notification_timezone_v1(p.id))::date)
  order by p.id limit 200 loop
  zone:=notification_timezone_v1(row.id);day:=(now() at time zone zone)::date;prefs:=row.preferences;
  expiry:=((day+make_time(coalesce((prefs->'dailyReminder'->>'hour')::int,20),coalesce((prefs->'dailyReminder'->>'min')::int,0),0)) at time zone zone)+interval '15 minutes';
  insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
   values(row.id,'adventure-reminder:'||day,'adventure_reminder',jsonb_build_object('localDate',day),expiry) on conflict(recipient_user_id,event_key) do nothing;
  scanned:=scanned+1;
 end loop;
 for row in select id,'gifts' kind from gifts where created_at>=greatest(now()-interval '24 hours',(select activated_at from notification_preferences_policy where id))
  and not exists(select 1 from system_notification_sources s where s.kind='preferences:gifts' and s.id=gifts.id) order by created_at limit 200 loop
  perform enqueue_notification_preferences_event_v1(row.kind,row.id);insert into system_notification_sources values('preferences:gifts',row.id) on conflict do nothing;
 end loop;
 for row in select id,'moment_events' kind from moment_events where event_type='adventure_record_saved'
  and created_at>=greatest(now()-interval '24 hours',(select activated_at from notification_preferences_policy where id))
  and not exists(select 1 from system_notification_sources s where s.kind='preferences:moment_events' and s.id=moment_events.id) order by created_at limit 200 loop
  perform enqueue_notification_preferences_event_v1(row.kind,row.id);insert into system_notification_sources values('preferences:moment_events',row.id) on conflict do nothing;
 end loop;
 for row in select a.id,a.user_id,a.ends_at from adventures a join notification_preferences n on n.user_id=a.user_id
  where a.status in('in_progress','result_ready','interaction_required') and a.ends_at<=now()
  and a.ends_at>=greatest(now()-interval '24 hours',(select activated_at from notification_preferences_policy where id),n.configured_at)
  and a.ends_at>=coalesce(notification_event_since_v1(a.user_id,'adventure_completed'),a.ends_at)
  and notification_adventure_ready_v1(a.user_id,a.id)
  and not exists(select 1 from system_notification_sources s where s.kind='preferences:adventure' and s.id=a.id)
  order by a.ends_at limit 200 loop
  if notification_category_enabled_v1(row.user_id,'adventure_completed') then
  insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
   values(row.user_id,'adventure-completed:'||row.id,'adventure_completed',jsonb_build_object('adventureId',row.id),row.ends_at+interval '24 hours') on conflict(recipient_user_id,event_key) do nothing;
  end if;
  insert into system_notification_sources values('preferences:adventure',row.id) on conflict do nothing;
 end loop;
 return jsonb_build_object('reminders',scanned);
end $$;

revoke all on function public.valid_notification_preferences_v1(jsonb),public.notification_preferences_v1(uuid,text,uuid,bigint,jsonb),
 public.notification_category_enabled_v1(uuid,text),public.notification_adventure_ready_v1(uuid,uuid),
 public.notification_event_since_v1(uuid,text),
 public.enqueue_notification_preferences_event_v1(text,uuid),public.capture_notification_preferences_event_v1(),
 public.system_notification_context_before_preferences_v1(uuid,text,jsonb),public.system_notification_context_v1(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.notification_preferences_v1(uuid,text,uuid,bigint,jsonb),public.system_notification_context_v1(uuid,text,jsonb),
 public.enqueue_notification_preferences_event_v1(text,uuid) to service_role;
notify pgrst,'reload schema';
commit;
