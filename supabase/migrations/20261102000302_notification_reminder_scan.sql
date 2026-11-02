-- Preserve all eligibility rules; evaluate costly timezone checks only after
-- materializing the existing eligible-device set. No data backfill or sends.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create or replace function public.prepare_system_notification_batch_v2(p_kind text,p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare row record;scanned integer:=0;day date;zone text;prefs jsonb;expiry timestamptz;
begin
 if p_kind not in('affection','surprises','reminders','gifts','moments','adventure') then raise exception 'invalid_notification_batch';end if;
 if not pg_try_advisory_xact_lock(hashtextextended('notification-prepare:'||p_kind,0)) then return jsonb_build_object('busy',true);end if;
 -- Bounded technical receipt history only, never app notification content or
 -- a pending/accepted delivery needed to prevent a duplicate send.
 if p_kind='affection' then
  delete from notification_push_deliveries d using(
   select x.outbox_id,x.device_id from notification_push_deliveries x join notification_outbox o on o.id=x.outbox_id
   where x.status in('receipt_ok','failed','unknown') and x.updated_at<now()-interval '7 days' and o.status in('sent','failed')
   order by x.updated_at limit 500
  ) old where d.outbox_id=old.outbox_id and d.device_id=old.device_id;
 end if;
 if p_kind='affection' then
 for row in select id from affection_events where completed_at>=greatest(now()-interval '24 hours',(select activated_at from system_notification_policy where id))
  and not exists(select 1 from system_notification_sources where kind='affection_events' and system_notification_sources.id=affection_events.id) order by completed_at limit least(greatest(p_limit,1),100) loop
  perform enqueue_affection_push_v1(row.id);insert into system_notification_sources values('affection_events',row.id) on conflict do nothing;
 end loop;
 elsif p_kind='surprises' then
 for row in select id from burrow_surprises where sent_at>=greatest(now()-interval '24 hours',(select activated_at from system_notification_policy where id))
  and expired_at is null and not exists(select 1 from system_notification_sources where kind='burrow_surprises' and system_notification_sources.id=burrow_surprises.id) order by sent_at limit least(greatest(p_limit,1),100) loop
  perform enqueue_surprise_push_v1(row.id);insert into system_notification_sources values('burrow_surprises',row.id) on conflict do nothing;
 end loop;
 elsif p_kind='reminders' then
 for row in with candidates as materialized (
  select p.id,n.preferences from profiles p left join notification_preferences n on n.user_id=p.id
  where exists(select 1 from device_push_tokens t where t.user_id=p.id and t.enabled and
   ((n.preferences is not null and t.notification_version>=3) or(n.preferences is null and t.notification_version>=2 and t.adventure_reminder_enabled)))
 ) select c.id,c.preferences from candidates c
  where adventure_reminder_eligible_v1(c.id,(now() at time zone notification_timezone_v1(c.id))::date)
  and not exists(select 1 from notification_outbox o where o.recipient_user_id=c.id and o.event_key='adventure-reminder:'||(now() at time zone notification_timezone_v1(c.id))::date)
  order by c.id limit least(greatest(p_limit,1),100) loop
  zone:=notification_timezone_v1(row.id);day:=(now() at time zone zone)::date;prefs:=row.preferences;
  expiry:=((day+make_time(coalesce((prefs->'dailyReminder'->>'hour')::int,20),coalesce((prefs->'dailyReminder'->>'min')::int,0),0)) at time zone zone)+interval '15 minutes';
  insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
   values(row.id,'adventure-reminder:'||day,'adventure_reminder',jsonb_build_object('localDate',day),expiry) on conflict(recipient_user_id,event_key) do nothing;
  scanned:=scanned+1;
 end loop;
 elsif p_kind='gifts' then
 for row in select id,'gifts' kind from gifts where created_at>=greatest(now()-interval '24 hours',(select activated_at from notification_preferences_policy where id))
  and not exists(select 1 from system_notification_sources s where s.kind='preferences:gifts' and s.id=gifts.id) order by created_at limit least(greatest(p_limit,1),100) loop
  perform enqueue_notification_preferences_event_v1(row.kind,row.id);insert into system_notification_sources values('preferences:gifts',row.id) on conflict do nothing;
 end loop;
 elsif p_kind='moments' then
 for row in select id,'moment_events' kind from moment_events where event_type='adventure_record_saved'
  and created_at>=greatest(now()-interval '24 hours',(select activated_at from notification_preferences_policy where id))
  and not exists(select 1 from system_notification_sources s where s.kind='preferences:moment_events' and s.id=moment_events.id) order by created_at limit least(greatest(p_limit,1),100) loop
  perform enqueue_notification_preferences_event_v1(row.kind,row.id);insert into system_notification_sources values('preferences:moment_events',row.id) on conflict do nothing;
 end loop;
 elsif p_kind='adventure' then
 for row in select a.id,a.user_id,a.ends_at from adventures a join notification_preferences n on n.user_id=a.user_id
  where a.status in('in_progress','result_ready','interaction_required') and a.ends_at<=now()
  and a.ends_at>=greatest(now()-interval '24 hours',(select activated_at from notification_preferences_policy where id),n.configured_at)
  and a.ends_at>=coalesce(notification_event_since_v1(a.user_id,'adventure_completed'),a.ends_at)
  and notification_adventure_ready_v1(a.user_id,a.id)
  and not exists(select 1 from system_notification_sources s where s.kind='preferences:adventure' and s.id=a.id)
  order by a.ends_at limit least(greatest(p_limit,1),100) loop
  if notification_category_enabled_v1(row.user_id,'adventure_completed') then
  insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
   values(row.user_id,'adventure-completed:'||row.id,'adventure_completed',jsonb_build_object('adventureId',row.id),row.ends_at+interval '24 hours') on conflict(recipient_user_id,event_key) do nothing;
  end if;
  insert into system_notification_sources values('preferences:adventure',row.id) on conflict do nothing;
 end loop;
 end if;
 return jsonb_build_object('kind',p_kind,'reminders',scanned);
end $$;
revoke all on function public.prepare_system_notification_batch_v2(text,integer) from public,anon,authenticated;
grant execute on function public.prepare_system_notification_batch_v2(text,integer) to service_role;
notify pgrst,'reload schema';
commit;
