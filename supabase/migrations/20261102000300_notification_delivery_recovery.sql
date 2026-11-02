-- Notification-only delivery state and independently bounded preparation.
-- No wallet, reward, entitlement, quota, purchase or room ownership writers.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table public.notification_push_deliveries(
 outbox_id uuid not null references public.notification_outbox(id) on delete cascade,
 device_id uuid not null references public.device_push_tokens(id) on delete cascade,
 ticket_id text,status text not null check(status in('accepted','receipt_ok','retry','failed','unknown')),
 last_error text,receipt_checks integer not null default 0,next_receipt_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(outbox_id,device_id)
);
alter table public.notification_push_deliveries enable row level security;
revoke all on public.notification_push_deliveries from public,anon,authenticated;
grant all on public.notification_push_deliveries to service_role;
create index notification_receipts_due_300 on public.notification_push_deliveries(next_receipt_at) where status='accepted';
create index notification_delivery_history_300 on public.notification_push_deliveries(updated_at) where status in('receipt_ok','failed','unknown');
create index notification_pending_due_300 on public.notification_outbox(next_attempt_at,created_at) where status in('pending','retry');
create index affection_notification_repair_300 on public.affection_events(completed_at,id);
create index affection_notification_first_300 on public.affection_events(sender_id,recipient_id,completed_at,id);
create index surprise_notification_repair_300 on public.burrow_surprises(sent_at,id) where sent_at is not null and expired_at is null;
create index gift_notification_repair_300 on public.gifts(created_at,id);
create index moment_notification_repair_300 on public.moment_events(created_at,id) where event_type='adventure_record_saved';
create index adventure_notification_due_300 on public.adventures(ends_at,id) where status in('in_progress','result_ready','interaction_required');

-- Serialize receipt application with the outbox claim, and reject a stale
-- ticket after a newer delivery. Never requeue an event already ruled ineligible.
create function public.apply_notification_push_receipt_v1(p_outbox uuid,p_device uuid,p_ticket text,p_patch jsonb) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare queue notification_outbox%rowtype; updated integer;
begin
 if p_patch->>'status' not in('accepted','receipt_ok','retry','failed','unknown') then raise exception 'invalid_receipt_status';end if;
 select * into queue from notification_outbox where id=p_outbox for update;
 if not found or queue.status='sending' then return false;end if;
 update notification_push_deliveries set status=p_patch->>'status',last_error=p_patch->>'last_error',
  receipt_checks=(p_patch->>'receipt_checks')::integer,next_receipt_at=(p_patch->>'next_receipt_at')::timestamptz,updated_at=now()
  where outbox_id=p_outbox and device_id=p_device and ticket_id=p_ticket and status='accepted';
 get diagnostics updated=row_count;if updated=0 then return false;end if;
 if p_patch->>'last_error'='DeviceNotRegistered' then update device_push_tokens set enabled=false where id=p_device;end if;
 if p_patch->>'status'='retry' and queue.status in('sent','retry') and queue.attempts<8 then
  update notification_outbox set status='retry',next_attempt_at=now(),last_error='receipt_delivery_retry' where id=p_outbox;
 end if;
 return true;
end $$;
revoke all on function public.apply_notification_push_receipt_v1(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.apply_notification_push_receipt_v1(uuid,uuid,text,jsonb) to service_role;

-- Same preference lock/CAS/receipts as Save. A concurrent or later initializer
-- can NEVER reset a user's already saved switches or chosen reminder time.
create function public.initialize_notification_preferences_v1(p_user uuid,p_key uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare current_row notification_preferences%rowtype; defaults jsonb;
begin
 if p_key is null then raise exception 'invalid_preferences';end if;
 perform pg_advisory_xact_lock(hashtextextended('notification-preferences:'||p_user,0));
 select * into current_row from notification_preferences where user_id=p_user;
 if current_row.preferences is not null then return notification_preferences_v1(p_user);end if;
 defaults:='{"categories":{"affection":true,"surprises":true,"touchNotes":true,"gifts":true,"games":true,"adventureCompleted":true,"partnerMoments":true,"adventureInvites":true},"dailyReminder":{"enabled":true,"hour":20,"min":0}}'::jsonb;
 return notification_preferences_v1(p_user,'save',p_key,coalesce(current_row.revision,0),defaults);
end $$;
revoke all on function public.initialize_notification_preferences_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.initialize_notification_preferences_v1(uuid,uuid) to service_role;

create function public.prepare_system_notification_batch_v2(p_kind text,p_limit integer default 50) returns jsonb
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
 for row in select p.id,n.preferences from profiles p left join notification_preferences n on n.user_id=p.id
  where exists(select 1 from device_push_tokens t where t.user_id=p.id and t.enabled and
   ((n.preferences is not null and t.notification_version>=3) or(n.preferences is null and t.notification_version>=2 and t.adventure_reminder_enabled)))
  and adventure_reminder_eligible_v1(p.id,(now() at time zone notification_timezone_v1(p.id))::date)
  and not exists(select 1 from notification_outbox o where o.recipient_user_id=p.id and o.event_key='adventure-reminder:'||(now() at time zone notification_timezone_v1(p.id))::date)
  order by p.id limit least(greatest(p_limit,1),100) loop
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
