begin;

-- V3 separates immutable work, delivery and receipts. V1/V2 payloads keep
-- their existing schema and can be read by the clients that created them.
alter table public.burrow_doodle_receipts add column protocol smallint not null default 2
  check (protocol in (2,3)), add column archive_digest text;

create table public.burrow_doodle_clients_v3 (
  user_id uuid primary key references public.profiles(id) on delete cascade
);

create table public.burrow_doodle_objects_v3 (
  id uuid primary key,
  owner_id uuid not null,
  digest text not null check (length(digest)=64),
  path text unique not null,
  staged_until timestamptz not null,
  deleting boolean not null default false
);

create table public.burrow_doodle_deliveries_v3 (
  id uuid primary key references public.burrow_doodle_objects_v3(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  pair_version text not null,
  mode text not null check (mode in ('drawing','replay','live')),
  has_photo boolean not null,
  sent_at timestamptz not null,
  expires_at timestamptz not null,
  downloaded_at timestamptz,
  seen_at timestamptz,
  check (sender_id<>recipient_id)
);
create index burrow_doodle_inbox_v3 on public.burrow_doodle_deliveries_v3(recipient_id,pair_version,sent_at desc,id)
  where downloaded_at is null;
create index burrow_doodle_delivery_due_v3 on public.burrow_doodle_deliveries_v3(expires_at);
create index burrow_doodle_object_due_v3 on public.burrow_doodle_objects_v3(staged_until);

alter table public.burrow_doodle_clients_v3 enable row level security;
alter table public.burrow_doodle_objects_v3 enable row level security;
alter table public.burrow_doodle_deliveries_v3 enable row level security;
revoke all on public.burrow_doodle_clients_v3,public.burrow_doodle_objects_v3,public.burrow_doodle_deliveries_v3
  from public,anon,authenticated,service_role;

-- PGlite fixtures can omit Supabase's managed storage schema.
do $$begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values('burrow-doodle-works','burrow-doodle-works',false,600000,array['application/json'])
    on conflict(id) do nothing;
  end if;
end$$;

create function public.burrow_doodle_counts_v3(p_user uuid,p_day date,p_plus boolean)
returns table(drawings bigint,replays bigint) language sql stable set search_path=public,pg_temp as $$
  select count(*) filter(where r.send_mode='doodle' and r.local_date=p_day),
         count(*) filter(where r.send_mode='live')
    from burrow_doodle_receipts r
    where r.sender_id=p_user and r.local_date between
      (case when p_plus then p_day else p_day-(extract(isodow from p_day)::int-1) end) and p_day
$$;

create or replace function public.burrow_doodle_price_v1(p_user uuid,p_day date,p_plus boolean)
returns integer language sql stable set search_path=public,pg_temp as $$
  select case when not exists(select 1 from burrow_doodle_clients_v3 where user_id=p_user)
    and exists(select 1 from burrow_doodle_receipts r where r.sender_id=p_user and r.send_mode='doodle'
      and r.local_date between (case when p_plus then p_day else p_day-(extract(isodow from p_day)::int-1) end) and p_day)
    then 100 else 0 end
$$;

create or replace function public.burrow_doodle_live_available_v2(p_user uuid,p_day date,p_plus boolean)
returns boolean language sql stable set search_path=public,pg_temp as $$
  select case when exists(select 1 from burrow_doodle_clients_v3 where user_id=p_user)
    then (select replays=0 from burrow_doodle_counts_v3(p_user,p_day,p_plus))
    else not exists(select 1 from burrow_doodle_receipts r where r.sender_id=p_user and r.send_mode='live'
      and r.local_date between (case when p_plus then p_day else date_trunc('month',p_day::timestamp)::date end) and p_day)
    end
$$;

-- The legacy transaction still serves old payloads and immutable receipts.
-- Once the account activates V3, new legacy sends use the same quota at zero
-- cost. Raising here rolls back the entire old transaction on a stale quote.
create function public.guard_doodle_legacy_v3() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare is_plus boolean; used record;
begin
  if new.protocol=3 or not exists(select 1 from burrow_doodle_clients_v3 where user_id=new.sender_id) then return new; end if;
  if new.coins<>0 then raise exception 'doodle_legacy_price_changed'; end if;
  is_plus:=burrow_has_plus_v1(new.sender_id) and burrow_pair_economy_allowed_v1(new.sender_id,lock_burrow_pair(new.sender_id));
  select * into used from burrow_doodle_counts_v3(new.sender_id,new.local_date,coalesce(is_plus,false));
  if new.send_mode='doodle' and used.drawings>=(case when is_plus then 10 else 5 end)
    or new.send_mode='live' and used.replays>=1 then raise exception 'doodle_limit_reached'; end if;
  return new;
end$$;
create trigger burrow_doodle_legacy_quota_v3 before insert on public.burrow_doodle_receipts
  for each row execute function public.guard_doodle_legacy_v3();

create function public.burrow_doodle_quote_v3(p_user uuid,p_partner uuid,p_stamp timestamptz)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare cal jsonb; day date; is_plus boolean; used record; reset_at timestamptz; replay_reset timestamptz;
begin
  cal:=economic_calendar_state_v2(p_user,p_stamp);
  day:=(cal->>'localDate')::date;
  reset_at:=(cal->>'nextResetAt')::timestamptz;
  is_plus:=coalesce(burrow_has_plus_v1(p_user) and burrow_pair_economy_allowed_v1(p_user,p_partner),false);
  select * into used from burrow_doodle_counts_v3(p_user,day,is_plus);
  replay_reset:=case when is_plus then reset_at else greatest(reset_at,
    ((day+(8-extract(isodow from day)::int))::timestamp at time zone (cal->>'timezone'))) end;
  return jsonb_build_object('plus',is_plus,'localDate',day,'timeZone',cal->>'timezone','drawingRemaining',
    greatest(0,(case when is_plus then 10 else 5 end)-used.drawings),
    'replayRemaining',greatest(0,1-used.replays),'drawingResetsAt',reset_at,'replayResetsAt',replay_reset,
    'canDrawLive',is_plus and to_regclass('public.burrow_doodle_live_v3') is not null,
    'partnerReady',exists(select 1 from burrow_doodle_clients_v3 where user_id=p_partner));
end$$;

create function public.burrow_doodle_sync_v3(p_user uuid,p_pair text,p_before timestamptz,p_before_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; items jsonb; stamp timestamptz:=clock_timestamp();
begin
  partner:=lock_burrow_pair(p_user);
  if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair then
    return jsonb_build_object('error','pair_changed');
  end if;
  insert into burrow_doodle_clients_v3(user_id) values(p_user) on conflict do nothing;
  select coalesce(jsonb_agg(to_jsonb(item) order by item."sentAt" desc,item.id desc),'[]'::jsonb) into items
  from (select d.id,d.sent_at as "sentAt",d.has_photo as "hasPhoto",d.mode,
    d.seen_at is null as unread,'received' as direction
    from burrow_doodle_deliveries_v3 d
    where d.recipient_id=p_user and d.sender_id=partner and d.pair_version=p_pair
      and d.downloaded_at is null and d.expires_at>stamp
      and (p_before is null or (d.sent_at,d.id)<(p_before,p_before_id))
    order by d.sent_at desc,d.id desc limit 32) item;
  return jsonb_build_object('items',items,'quote',burrow_doodle_quote_v3(p_user,partner,stamp));
end$$;

create function public.stage_burrow_doodle_v3(p_user uuid,p_id uuid,p_digest text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare work burrow_doodle_objects_v3%rowtype;
begin
  if p_id is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','invalid_request'); end if;
  insert into burrow_doodle_objects_v3(id,owner_id,digest,path,staged_until)
    values(p_id,p_user,p_digest,p_user::text||'/'||p_id::text||'-'||gen_random_uuid()::text||'.json',clock_timestamp()+interval '2 hours')
    on conflict(id) do nothing;
  select * into work from burrow_doodle_objects_v3 where id=p_id for update;
  if work.owner_id<>p_user or work.digest<>p_digest then return jsonb_build_object('error','idempotency_conflict'); end if;
  if work.deleting then return jsonb_build_object('error','staging_busy'); end if;
  update burrow_doodle_objects_v3 set staged_until=greatest(staged_until,clock_timestamp()+interval '2 hours') where id=p_id;
  return jsonb_build_object('path',work.path);
end$$;

create function public.send_burrow_doodle_v3(p_user uuid,p_partner uuid,p_pair text,p_id uuid,
  p_digest text,p_mode text,p_duration integer,p_has_plus_brush boolean,p_has_photo boolean,p_commit boolean default true)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; previous burrow_doodle_receipts%rowtype; work burrow_doodle_objects_v3%rowtype;
  stamp timestamptz:=clock_timestamp(); q jsonb; is_plus boolean;
begin
  partner:=lock_burrow_pair(p_user);
  if partner is null or partner<>p_partner or burrow_pair_version_v1(p_user,partner) is distinct from p_pair
    then return jsonb_build_object('error','pair_changed'); end if;
  select * into previous from burrow_doodle_receipts where sender_id=p_user and command_id=p_id;
  if found then
    if previous.protocol<>3 or previous.request_digest<>p_digest or previous.pair_version<>p_pair
      then return jsonb_build_object('error','idempotency_conflict'); end if;
    return jsonb_build_object('id',p_id,'sentAt',previous.sent_at);
  end if;
  if p_mode is null or p_mode not in ('drawing','replay') or p_duration is null or p_duration<0
    or p_has_plus_brush is null or p_has_photo is null then return jsonb_build_object('error','invalid_request'); end if;
  if not exists(select 1 from burrow_doodle_clients_v3 where user_id=partner)
    then return jsonb_build_object('error','partner_update_required'); end if;
  insert into burrow_doodle_clients_v3(user_id) values(p_user) on conflict do nothing;
  q:=burrow_doodle_quote_v3(p_user,partner,stamp);
  is_plus:=(q->>'plus')::boolean;
  if (p_has_plus_brush and not is_plus) then return jsonb_build_object('error','plus_required'); end if;
  if p_duration>(case when p_mode='drawing' then 0 when is_plus then 120000 else 30000 end)
    then return jsonb_build_object('error','doodle_too_long'); end if;
  if (q->>(case when p_mode='drawing' then 'drawingRemaining' else 'replayRemaining' end))::int=0
    then return jsonb_build_object('error','doodle_limit_reached','quote',q); end if;
  if not p_commit then return jsonb_build_object('allowed',true); end if;
  select * into work from burrow_doodle_objects_v3 where id=p_id for update;
  if not found or work.owner_id<>p_user or work.digest<>p_digest or work.deleting
    then return jsonb_build_object('error','doodle_object_unavailable'); end if;
  insert into burrow_doodle_receipts(sender_id,command_id,pair_version,request_digest,local_date,sent_at,coins,send_mode,protocol)
    values(p_user,p_id,p_pair,p_digest,(q->>'localDate')::date,stamp,0,case when p_mode='drawing' then 'doodle' else 'live' end,3);
  insert into burrow_doodle_deliveries_v3(id,sender_id,recipient_id,pair_version,mode,has_photo,sent_at,expires_at)
    values(p_id,p_user,partner,p_pair,p_mode,p_has_photo,stamp,stamp+interval '30 days');
  return jsonb_build_object('id',p_id,'sentAt',stamp,'quote',burrow_doodle_quote_v3(p_user,partner,stamp));
end$$;

create function public.read_burrow_doodle_delivery_v3(p_user uuid,p_pair text,p_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; item burrow_doodle_deliveries_v3%rowtype; work burrow_doodle_objects_v3%rowtype;
  sent timestamptz; stamp timestamptz:=clock_timestamp();
begin
  partner:=lock_burrow_pair(p_user);
  if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair
    then return jsonb_build_object('error','pair_changed'); end if;
  if p_action='receipt' then
    select sent_at into sent from burrow_doodle_receipts
      where sender_id=p_user and command_id=p_id and pair_version=p_pair and protocol=3
        and (request_digest not like 'live:%' or archive_digest is not null);
    return jsonb_build_object('receipt',case when sent is not null then jsonb_build_object('id',p_id,'sentAt',sent) end);
  end if;
  select * into item from burrow_doodle_deliveries_v3 where id=p_id and recipient_id=p_user
    and sender_id=partner and pair_version=p_pair for update;
  if not found or item.expires_at<=stamp then return jsonb_build_object('error','not_found'); end if;
  if p_action='seen' and item.downloaded_at is not null then
    update burrow_doodle_deliveries_v3 set seen_at=coalesce(seen_at,stamp) where id=p_id;
    return jsonb_build_object('seen',true);
  end if;
  if p_action='downloaded' then
    update burrow_doodle_deliveries_v3 set downloaded_at=coalesce(downloaded_at,stamp) where id=p_id;
    return jsonb_build_object('downloaded',true);
  end if;
  if p_action<>'read' or item.downloaded_at is not null then return jsonb_build_object('error','not_found'); end if;
  select * into work from burrow_doodle_objects_v3 where id=p_id and not deleting;
  if not found then return jsonb_build_object('error','not_found'); end if;
  return jsonb_build_object('id',p_id,'path',work.path,'sentAt',item.sent_at,'mode',item.mode,'hasPhoto',item.has_photo,'unread',item.seen_at is null);
end$$;

create function public.close_doodle_deliveries_v3() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='DELETE' or old.partner_user_id is distinct from new.partner_user_id then
    update burrow_doodle_deliveries_v3 set expires_at=least(expires_at,clock_timestamp())
      where (sender_id=old.user_id and recipient_id=old.partner_user_id)
         or (sender_id=old.partner_user_id and recipient_id=old.user_id);
  end if;
  return null;
end$$;
create trigger close_doodle_deliveries_v3 after delete or update of partner_user_id on public.pairings
  for each row execute function public.close_doodle_deliveries_v3();

create function public.collect_doodle_objects_v3() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare paths jsonb;
begin
  with due as (
    select w.id from burrow_doodle_objects_v3 w left join burrow_doodle_deliveries_v3 d on d.id=w.id
    where w.deleting or (d.id is null and w.staged_until<=now())
      or d.expires_at<=now() or d.downloaded_at is not null
    order by w.deleting desc,w.staged_until limit 200 for update of w skip locked
  ), claimed as (
    update burrow_doodle_objects_v3 w set deleting=true from due where due.id=w.id returning w.path
  ) select coalesce(jsonb_agg(path),'[]'::jsonb) into paths from claimed;
  return paths;
end$$;

create function public.finish_doodle_objects_v3(p_paths text[]) returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare removed integer;
begin
  delete from burrow_doodle_objects_v3 where deleting and path=any(p_paths);
  get diagnostics removed = row_count;
  return removed;
end$$;

revoke all on function public.burrow_doodle_counts_v3(uuid,date,boolean),public.burrow_doodle_quote_v3(uuid,uuid,timestamptz),
  public.guard_doodle_legacy_v3(),public.close_doodle_deliveries_v3(),
  public.burrow_doodle_sync_v3(uuid,text,timestamptz,uuid),public.stage_burrow_doodle_v3(uuid,uuid,text),
  public.send_burrow_doodle_v3(uuid,uuid,text,uuid,text,text,integer,boolean,boolean,boolean),
  public.read_burrow_doodle_delivery_v3(uuid,text,uuid,text),public.collect_doodle_objects_v3(),public.finish_doodle_objects_v3(text[])
  from public,anon,authenticated,service_role;
grant execute on function public.burrow_doodle_sync_v3(uuid,text,timestamptz,uuid),public.stage_burrow_doodle_v3(uuid,uuid,text),
  public.send_burrow_doodle_v3(uuid,uuid,text,uuid,text,text,integer,boolean,boolean,boolean),
  public.read_burrow_doodle_delivery_v3(uuid,text,uuid,text),public.collect_doodle_objects_v3(),public.finish_doodle_objects_v3(text[])
  to service_role;

commit;
