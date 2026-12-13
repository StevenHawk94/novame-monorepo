begin;

alter table public.burrow_doodle_receipts add column send_mode text not null default 'doodle'
  check (send_mode in ('doodle','live'));
alter table public.burrow_doodles add column sender_hidden_at timestamptz, add column recipient_hidden_at timestamptz;
create index burrow_doodle_open_sent on public.burrow_doodles(sender_id,sent_at,id) where sender_hidden_at is null;
create index burrow_doodle_open_received on public.burrow_doodles(recipient_id,sent_at,id) where recipient_hidden_at is null;

create function public.burrow_doodle_live_available_v2(p_user uuid,p_day date,p_plus boolean)
returns boolean language sql stable set search_path=public,pg_temp as $$
  select not exists(
    select 1 from burrow_doodle_receipts r where r.sender_id=p_user and r.send_mode='live'
      and r.local_date between (case when p_plus then p_day else date_trunc('month',p_day::timestamp)::date end) and p_day
  )
$$;

create or replace function public.burrow_doodle_price_v1(p_user uuid,p_day date,p_plus boolean)
returns integer language sql stable set search_path=public,pg_temp as $$
  select case when exists(
    select 1 from public.burrow_doodle_receipts r where r.sender_id=p_user and r.send_mode='doodle'
      and r.local_date between
        case when p_plus then p_day else p_day-(extract(isodow from p_day)::int-1) end
        and p_day
  ) then 100 else 0 end
$$;

create function public.send_burrow_doodle_v2(
  p_user uuid,p_partner uuid,p_pair text,p_id uuid,p_price integer,p_digest text,p_drawing jsonb,p_photo text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  mode text;
  partner uuid;
  previous burrow_doodle_receipts%rowtype;
  enabled_plus boolean;
  stamp timestamptz;
  local_day date;
  actual_price integer;
  balance integer;
  wallet_version bigint;
  retained integer;
begin
  partner:=lock_burrow_pair(p_user);
  if partner is null or partner is distinct from p_partner
    or burrow_pair_version_v1(p_user,partner) is distinct from p_pair
    then return jsonb_build_object('error','pair_changed'); end if;

  select * into previous from burrow_doodle_receipts where sender_id=p_user and command_id=p_id;
  if found then
    if previous.request_digest is distinct from p_digest or previous.pair_version is distinct from p_pair
      then return jsonb_build_object('error','idempotency_conflict'); end if;
    select carrot_balance,version into balance,wallet_version from wallets where user_id=p_user;
    return jsonb_build_object('id',p_id,'sentAt',previous.sent_at,'price',previous.coins,
      'wallet',case when balance is not null then jsonb_build_object('balance',balance,'version',wallet_version) end);
  end if;

  mode:=coalesce(p_drawing->>'mode','doodle');
  if mode not in ('doodle','live') then return jsonb_build_object('error','invalid_request'); end if;
  stamp:=clock_timestamp();
  local_day:=economic_date_at_v2(p_user,stamp);
  enabled_plus:=burrow_has_plus_v1(p_user) and burrow_pair_economy_allowed_v1(p_user,partner);
  if not enabled_plus and exists(select 1 from jsonb_array_elements(p_drawing->'strokes') s where (s->>'brush')::int>0)
    then return jsonb_build_object('error','plus_required'); end if;

  if mode='live' and not burrow_doodle_live_available_v2(p_user,local_day,enabled_plus) then
    return jsonb_build_object('error','live_limit_reached');
  end if;
  actual_price:=case when mode='live' then 0 else burrow_doodle_price_v1(p_user,local_day,enabled_plus) end;
  if actual_price is distinct from p_price then
    return jsonb_build_object('error','price_changed','price',actual_price);
  end if;
  if actual_price>0 then
    if not burrow_pair_economy_allowed_v1(p_user,partner) then
      return jsonb_build_object('error','economy_not_available');
    end if;
    perform pg_advisory_xact_lock(hashtextextended('wallet:'||p_user::text,0));
    update wallets set carrot_balance=carrot_balance-actual_price,version=version+1,updated_at=stamp
      where user_id=p_user and carrot_balance>=actual_price
      returning carrot_balance,version into balance,wallet_version;
    if not found then return jsonb_build_object('error','insufficient_balance'); end if;
    insert into currency_ledger(user_id,requested_delta,delta,balance_after,reason,reference_type,reference_id,idempotency_key)
      values(p_user,-actual_price,-actual_price,balance,'doodle_send','doodle',p_id::text,'doodle-send:'||p_id);
  end if;

  insert into burrow_doodle_receipts(sender_id,command_id,pair_version,request_digest,local_date,sent_at,coins,send_mode)
    values(p_user,p_id,p_pair,p_digest,local_day,stamp,actual_price,mode);
  insert into burrow_doodles(id,sender_id,recipient_id,pair_version,sent_at,drawing,photo)
    values(p_id,p_user,partner,p_pair,stamp,p_drawing,p_photo);

  retained:=case when enabled_plus or (burrow_has_plus_v1(partner) and burrow_pair_economy_allowed_v1(p_user,partner)) then 5 else 1 end;
  delete from burrow_doodles where id in (
    select d.id from burrow_doodles d where d.sender_id=p_user and d.recipient_id=partner and d.pair_version=p_pair
    order by d.sent_at desc,d.id desc offset retained
  );
  return jsonb_build_object('id',p_id,'sentAt',stamp,'price',actual_price,
    'wallet',case when balance is not null then jsonb_build_object('balance',balance,'version',wallet_version) end);
end $$;

create function public.read_burrow_doodle_v2(p_user uuid,p_pair text,p_id uuid,p_open boolean,p_v2 boolean)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  partner uuid;
  enabled_plus boolean;
  keep_count integer;
  local_day date;
  result jsonb;
  inactive boolean;
begin
  partner:=lock_burrow_pair(p_user);
  if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair
    then return jsonb_build_object('error','pair_changed'); end if;
  enabled_plus:=burrow_has_plus_v1(p_user) and burrow_pair_economy_allowed_v1(p_user,partner);
  keep_count:=case when enabled_plus then 5 else 1 end;

  select not enabled_plus and coalesce(last_active_at,created_at,now()) <= now()-interval '30 days'
    into inactive from profiles where id=p_user;

  with retained as (
    (select * from burrow_doodles where sender_id=p_user and recipient_id=partner and pair_version=p_pair and sender_hidden_at is null
      and (not inactive or sent_at>now()-interval '30 days') order by sent_at desc,id desc limit keep_count)
    union all
    (select * from burrow_doodles where sender_id=partner and recipient_id=p_user and pair_version=p_pair and recipient_hidden_at is null
      and (not inactive or sent_at>now()-interval '30 days') order by sent_at desc,id desc limit keep_count)
  ), visible as (
    select * from retained where p_v2 or drawing->>'version'='1'
  )
  select case when p_id is null then coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'sentAt',sent_at,'hasPhoto',photo is not null,
      'direction',case when sender_id=p_user then 'sent' else 'received' end,
      'unread',recipient_id=p_user and seen_at is null)
      || case when p_v2 then jsonb_build_object('mode',coalesce(drawing->>'mode','live')) else '{}'::jsonb end order by sent_at desc,id desc),'[]'::jsonb)
    else (select jsonb_build_object('drawing',drawing,'photo',photo) from visible where id=p_id)
    end into result from visible;

  if p_id is not null then
    if result is null then return jsonb_build_object('error','not_found'); end if;
    if p_open then
      update burrow_doodles set seen_at=now() where id=p_id and recipient_id=p_user and seen_at is null;
      return jsonb_build_object('seen',true);
    end if;
    return result;
  end if;
  local_day:=economic_date_at_v2(p_user,now());
  return jsonb_build_object('items',result,'quote',jsonb_build_object(
    'price',burrow_doodle_price_v1(p_user,local_day,enabled_plus),'plus',enabled_plus,'localDate',local_day)
    || case when p_v2 then jsonb_build_object('liveAvailable',burrow_doodle_live_available_v2(p_user,local_day,enabled_plus))
       else '{}'::jsonb end);
end $$;

create or replace function public.send_burrow_doodle_v1(
  p_user uuid,p_partner uuid,p_pair text,p_id uuid,p_price integer,p_digest text,p_drawing jsonb,p_photo text
) returns jsonb language sql security definer set search_path=public,pg_temp as $$
  select case when p_drawing->>'version'='1' and not (p_drawing ? 'mode')
    then send_burrow_doodle_v2(p_user,p_partner,p_pair,p_id,p_price,p_digest,p_drawing,p_photo)
    else jsonb_build_object('error','invalid_request') end
$$;

create or replace function public.read_burrow_doodle_v1(p_user uuid,p_pair text,p_id uuid,p_open boolean)
returns jsonb language sql security definer set search_path=public,pg_temp as $$
  select read_burrow_doodle_v2(p_user,p_pair,p_id,p_open,false)
$$;

-- A participant's expiry never revokes the other participant's retained copy.
create function public.mark_burrow_doodle_history_expired_v2(p_user uuid,p_before timestamptz,p_stamp timestamptz)
returns void language plpgsql set search_path=public,pg_temp as $$
begin
  update burrow_doodles set
    sender_hidden_at=case when sender_id=p_user then p_stamp else sender_hidden_at end,
    recipient_hidden_at=case when recipient_id=p_user then p_stamp else recipient_hidden_at end
  where id in (
    select id from burrow_doodles where sent_at<=p_before
      and ((sender_id=p_user and sender_hidden_at is null) or (recipient_id=p_user and recipient_hidden_at is null))
    order by id for update
  );
end $$;

-- Preserve expiry even if someone comes back between two sweep runs.
create function public.expire_burrow_doodles_at_activity_v2() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if coalesce(old.last_active_at,old.created_at,new.last_active_at) <= new.last_active_at-interval '30 days'
    and not burrow_has_plus_v1(old.id) then
      perform mark_burrow_doodle_history_expired_v2(old.id,new.last_active_at-interval '30 days',now());
  end if;
  return new;
end $$;

create trigger burrow_doodle_activity_expiry before update of last_active_at on public.profiles
for each row when (new.last_active_at is not null and new.last_active_at is distinct from old.last_active_at)
execute function public.expire_burrow_doodles_at_activity_v2();

create function public.cleanup_burrow_doodle_v2() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  cutoff timestamptz:=now()-interval '30 days';
  candidate uuid;
  removed integer;
begin
  -- Serialize sweeps, without locking profiles being updated elsewhere.
  perform pg_advisory_xact_lock(hashtext('burrow_doodle_retention_v2'));
  for candidate in
    with needs_expiry as (
      select sender_id as owner from burrow_doodles where sender_hidden_at is null and sent_at<=cutoff
      union
      select recipient_id from burrow_doodles where recipient_hidden_at is null and sent_at<=cutoff
    )
    select p.id from needs_expiry d join profiles p on p.id=d.owner
      where coalesce(p.last_active_at,p.created_at,now())<=cutoff and not burrow_has_plus_v1(p.id)
      order by p.id limit 100 for no key update of p skip locked
  loop
    perform mark_burrow_doodle_history_expired_v2(candidate,cutoff,now());
  end loop;
  delete from burrow_doodles where id in (
    select id from burrow_doodles where sender_hidden_at is not null and recipient_hidden_at is not null
    order by id limit 500 for update skip locked
  );
  get diagnostics removed = row_count;
  return removed;
end $$;

revoke all on function public.burrow_doodle_live_available_v2(uuid,date,boolean),
  public.send_burrow_doodle_v2(uuid,uuid,text,uuid,integer,text,jsonb,text),
  public.read_burrow_doodle_v2(uuid,text,uuid,boolean,boolean),
  public.mark_burrow_doodle_history_expired_v2(uuid,timestamptz,timestamptz),
  public.expire_burrow_doodles_at_activity_v2(),public.cleanup_burrow_doodle_v2()
  from public,anon,authenticated;
grant execute on function public.send_burrow_doodle_v2(uuid,uuid,text,uuid,integer,text,jsonb,text),
  public.read_burrow_doodle_v2(uuid,text,uuid,boolean,boolean), public.cleanup_burrow_doodle_v2() to service_role;

commit;
