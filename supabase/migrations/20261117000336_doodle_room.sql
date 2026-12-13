create table public.burrow_doodle_receipts (
  sender_id uuid not null references public.profiles(id) on delete cascade,
  command_id uuid not null,
  pair_version text not null,
  request_digest text not null,
  local_date date not null,
  sent_at timestamptz not null,
  coins integer not null check (coins in (0,100)),
  primary key (sender_id,command_id)
);

create index burrow_doodle_quota on public.burrow_doodle_receipts(sender_id,local_date);

create table public.burrow_doodles (
  id uuid primary key,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  pair_version text not null,
  sent_at timestamptz not null,
  drawing jsonb not null,
  photo text check (length(photo)<=400000),
  seen_at timestamptz,
  check (sender_id<>recipient_id)
);

create index burrow_doodle_history on public.burrow_doodles(pair_version,sender_id,recipient_id,sent_at desc,id desc);
alter table public.burrow_doodles enable row level security;
alter table public.burrow_doodle_receipts enable row level security;
revoke all on public.burrow_doodles,public.burrow_doodle_receipts from public,anon,authenticated;

create function public.burrow_doodle_price_v1(p_user uuid,p_day date,p_plus boolean)
returns integer language sql stable set search_path=public,pg_temp as $$
  select case when exists(
    select 1 from public.burrow_doodle_receipts r where r.sender_id=p_user
      and r.local_date between
        case when p_plus then p_day else p_day-(extract(isodow from p_day)::int-1) end
        and p_day
  ) then 100 else 0 end
$$;

create function public.send_burrow_doodle_v1(
  p_user uuid,p_partner uuid,p_pair text,p_id uuid,p_price integer,p_digest text,p_drawing jsonb,p_photo text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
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

  stamp:=clock_timestamp();
  local_day:=economic_date_at_v2(p_user,stamp);
  enabled_plus:=burrow_has_plus_v1(p_user) and burrow_pair_economy_allowed_v1(p_user,partner);
  if not enabled_plus and exists(select 1 from jsonb_array_elements(p_drawing->'strokes') s where (s->>'brush')::int>0)
    then return jsonb_build_object('error','plus_required'); end if;

  actual_price:=burrow_doodle_price_v1(p_user,local_day,enabled_plus);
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

  insert into burrow_doodle_receipts values(p_user,p_id,p_pair,p_digest,local_day,stamp,actual_price);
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

create function public.read_burrow_doodle_v1(p_user uuid,p_pair text,p_id uuid,p_open boolean)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  partner uuid;
  enabled_plus boolean;
  keep_count integer;
  local_day date;
  result jsonb;
begin
  partner:=lock_burrow_pair(p_user);
  if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair
    then return jsonb_build_object('error','pair_changed'); end if;
  enabled_plus:=burrow_has_plus_v1(p_user) and burrow_pair_economy_allowed_v1(p_user,partner);
  keep_count:=case when enabled_plus then 5 else 1 end;

  with visible as (
    (select * from burrow_doodles where sender_id=p_user and recipient_id=partner and pair_version=p_pair
      order by sent_at desc,id desc limit keep_count)
    union all
    (select * from burrow_doodles where sender_id=partner and recipient_id=p_user and pair_version=p_pair
      order by sent_at desc,id desc limit keep_count)
  )
  select case when p_id is null then coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'sentAt',sent_at,'hasPhoto',photo is not null,
      'direction',case when sender_id=p_user then 'sent' else 'received' end,
      'unread',recipient_id=p_user and seen_at is null) order by sent_at desc,id desc),'[]'::jsonb)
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
    'price',burrow_doodle_price_v1(p_user,local_day,enabled_plus),'plus',enabled_plus,'localDate',local_day));
end $$;

create function public.clear_burrow_doodle_pair_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='DELETE' or old.partner_user_id is distinct from new.partner_user_id then
    delete from burrow_doodles
      where (sender_id=old.user_id and recipient_id=old.partner_user_id)
        or (sender_id=old.partner_user_id and recipient_id=old.user_id);
  end if;
  return null;
end $$;

create trigger burrow_doodle_pair_deleted after delete or update of partner_user_id on public.pairings
for each row execute function public.clear_burrow_doodle_pair_v1();

revoke all on function public.burrow_doodle_price_v1(uuid,date,boolean),
  public.send_burrow_doodle_v1(uuid,uuid,text,uuid,integer,text,jsonb,text),
  public.read_burrow_doodle_v1(uuid,text,uuid,boolean),public.clear_burrow_doodle_pair_v1()
  from public,anon,authenticated;
grant execute on function public.send_burrow_doodle_v1(uuid,uuid,text,uuid,integer,text,jsonb,text),
  public.read_burrow_doodle_v1(uuid,text,uuid,boolean) to service_role;
