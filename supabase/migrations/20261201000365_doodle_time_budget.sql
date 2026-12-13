begin;
-- Use milliseconds of replay throughout the ledger. Three seconds equal one
-- Plus point. A batch costs 3,000 ms, so partial points carry across sends.
alter table burrow_doodle_clients_v3 add column time_budget boolean not null default false;
alter table burrow_doodle_receipts add column replay_ms integer check(replay_ms between 0 and 300000);
create table doodle_batch_usage (
  owner_id uuid not null references profiles(id) on delete cascade,
  local_date date not null,
  batches integer not null check(batches between 1 and 500),
  primary key(owner_id,local_date)
);
alter table doodle_batch_usage enable row level security;
revoke all on doodle_batch_usage from public,anon,authenticated,service_role;

create function doodle_budget_left_ms(p_user uuid,p_day date,p_plus boolean)
returns integer language sql stable set search_path=public,pg_temp as $$
  select greatest(0,(case when p_plus then 1500000 else 300000 end)
    - coalesce((select sum(coalesce(replay_ms,case when p_plus then 1500000 else 300000 end))
      from burrow_doodle_receipts where sender_id=p_user and send_mode='live' and local_date between
         (case when p_plus then p_day else date_trunc('week',p_day::timestamp)::date end) and p_day),0)
    - case when p_plus then coalesce((select 3000*batches from doodle_batch_usage
      where owner_id=p_user and local_date=p_day),0) else 0 end)::int
$$;

create function doodle_replay_slots(p_user uuid,p_day date)
returns integer language sql stable set search_path=public,pg_temp as $$
  select greatest(0,10-count(*)::int) from burrow_doodle_receipts
    where sender_id=p_user and local_date=p_day and replay_ms is not null
$$;

create function doodle_budget_quote(p_user uuid,p_partner uuid,p_stamp timestamptz)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare q jsonb:=burrow_doodle_quote_v3(p_user,p_partner,p_stamp);
  plus boolean:=(q->>'plus')::boolean;
  remaining integer:=doodle_budget_left_ms(p_user,(q->>'localDate')::date,plus);
  max_replay integer;
  slots integer:=case when plus then doodle_replay_slots(p_user,(q->>'localDate')::date) else 1 end;
begin
  max_replay:=case when not (q->>'partnerReady')::boolean then 60000
    when exists(select 1 from burrow_doodle_clients_v3 where user_id=p_partner and time_budget) then 300000
    else 120000 end;
  return q||jsonb_build_object('replayMillis',case when remaining>0 and slots>0 then least(remaining,max_replay) else 0 end,
    'replayRemaining',case when remaining>0 and slots>0 then 1 else 0 end,'togetherAvailable',plus and remaining>=3000);
end$$;

create function burrow_doodle_sync_budget(p_user uuid,p_pair text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb:=burrow_doodle_sync_v3(p_user,p_pair,null,null); peer uuid;
begin
  if result?'error' then return result; end if;
  select partner_user_id into peer from pairings where user_id=p_user;
  update burrow_doodle_clients_v3 set time_budget=true where user_id=p_user and not time_budget;
  return result||jsonb_build_object('quote',doodle_budget_quote(p_user,peer,clock_timestamp()));
end$$;

alter table burrow_doodle_together_v1
 add column low_budget boolean not null default false, add column high_budget boolean not null default false,
 add column low_setup jsonb, add column high_setup jsonb,
 add column low_seq integer not null default 0, add column high_seq integer not null default 0;

-- Append only the small wire batch. Reconnect reads the latest checkpoint
-- and following deltas. Expiring the parent deletes both participants' ink.
create table doodle_together_frames (
  room_id uuid not null references burrow_doodle_together_v1(id) on delete cascade,
  author uuid not null,
  seq integer not null,
  digest bytea not null,
  frame jsonb,
  primary key(room_id,author,seq)
);
alter table doodle_together_frames enable row level security;
revoke all on doodle_together_frames from public,anon,authenticated,service_role;

do $$begin
  if to_regclass('realtime.messages') is not null then
    execute $policy$create policy doodle_metered_read on realtime.messages for select to authenticated
      using (extension='broadcast' and realtime.topic() like 'doodle-ink:%'
        and public.doodle_together_topic_v1('doodle-together:'||substr(realtime.topic(),12)))$policy$;
  end if;
end$$;

-- The pair lock used by all Doodle writes serializes metering with checkout.
-- Unknown legacy durations retain their already-consumed period allowance.
create function guard_doodle_budget_receipt() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare plus boolean; remaining integer;
begin
  if new.send_mode<>'live' or not exists(select 1 from burrow_doodle_clients_v3 where user_id=new.sender_id and time_budget)
    then return new; end if;
  plus:=coalesce(burrow_has_plus_v1(new.sender_id) and burrow_pair_economy_allowed_v1(new.sender_id,lock_burrow_pair(new.sender_id)),false);
  remaining:=doodle_budget_left_ms(new.sender_id,new.local_date,plus);
  if plus and new.replay_ms is not null and doodle_replay_slots(new.sender_id,new.local_date)=0 then
    raise exception 'doodle_limit_reached';
  end if;
  if remaining=0 or coalesce(new.replay_ms,case when plus then 1500000 else 300000 end)>remaining then raise exception 'doodle_limit_reached'; end if;
  return new;
end$$;
create trigger doodle_budget_receipt before insert on burrow_doodle_receipts
  for each row execute function guard_doodle_budget_receipt();

create or replace function public.send_burrow_doodle_v3(p_user uuid,p_partner uuid,p_pair text,p_id uuid,
  p_digest text,p_mode text,p_duration integer,p_has_plus_brush boolean,p_has_photo boolean,p_commit boolean default true)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; previous burrow_doodle_receipts%rowtype; work burrow_doodle_objects_v3%rowtype;
  stamp timestamptz:=clock_timestamp(); q jsonb; is_plus boolean; metered boolean; cost integer;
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
  select time_budget into metered from burrow_doodle_clients_v3 where user_id=p_user;
  q:=case when metered then doodle_budget_quote(p_user,partner,stamp) else burrow_doodle_quote_v3(p_user,partner,stamp) end;
  if metered and p_mode='replay' then
    cost:=p_duration;
    if cost>(q->>'replayMillis')::int then return jsonb_build_object('error','doodle_limit_reached','quote',q); end if;
  end if;
  is_plus:=(q->>'plus')::boolean;
  if (p_has_plus_brush and not is_plus) then return jsonb_build_object('error','plus_required'); end if;
  if p_duration>(case when p_mode='drawing' then 0 when metered then 300000 when is_plus then 120000 else 30000 end)
    then return jsonb_build_object('error','doodle_too_long'); end if;
  if (q->>(case when p_mode='drawing' then 'drawingRemaining' else 'replayRemaining' end))::int=0
    then return jsonb_build_object('error','doodle_limit_reached','quote',q); end if;
  if not p_commit then return jsonb_build_object('allowed',true); end if;
  select * into work from burrow_doodle_objects_v3 where id=p_id for update;
  if not found or work.owner_id<>p_user or work.digest<>p_digest or work.deleting
    then return jsonb_build_object('error','doodle_object_unavailable'); end if;
  insert into burrow_doodle_receipts(sender_id,command_id,pair_version,request_digest,local_date,sent_at,coins,send_mode,protocol,replay_ms)
    values(p_user,p_id,p_pair,p_digest,(q->>'localDate')::date,stamp,0,case when p_mode='drawing' then 'doodle' else 'live' end,3,cost);
  insert into burrow_doodle_deliveries_v3(id,sender_id,recipient_id,pair_version,mode,has_photo,sent_at,expires_at)
    values(p_id,p_user,partner,p_pair,p_mode,p_has_photo,stamp,stamp+interval '30 days');
  return jsonb_build_object('id',p_id,'sentAt',stamp,'quote',case when metered then doodle_budget_quote(p_user,partner,stamp) else burrow_doodle_quote_v3(p_user,partner,stamp) end);
end$$;

create or replace function public.send_burrow_doodle_v2(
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
  retained integer; replay_cost integer;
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

  if mode='live' and exists(select 1 from burrow_doodle_clients_v3 where user_id=p_user and time_budget) then
    replay_cost:=greatest(0,(p_drawing#>>'{strokes,-1,points,-1,2}')::int -
      coalesce((p_drawing->'strokes'->coalesce((p_drawing->>'staticPrefix')::int,0)->'points'->0->>2)::int,0));
    if replay_cost>60000 or replay_cost>doodle_budget_left_ms(p_user,local_day,enabled_plus) then
      return jsonb_build_object('error','doodle_limit_reached'); end if;
  elsif mode='live' and not burrow_doodle_live_available_v2(p_user,local_day,enabled_plus) then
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

  insert into burrow_doodle_receipts(sender_id,command_id,pair_version,request_digest,local_date,sent_at,coins,send_mode,replay_ms)
    values(p_user,p_id,p_pair,p_digest,local_day,stamp,actual_price,mode,replay_cost);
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

create or replace function public.guard_doodle_legacy_v3() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare is_plus boolean; used record;
begin
  if new.protocol=3 or not exists(select 1 from burrow_doodle_clients_v3 where user_id=new.sender_id) then return new; end if;
  if new.coins<>0 then raise exception 'doodle_legacy_price_changed'; end if;
  is_plus:=burrow_has_plus_v1(new.sender_id) and burrow_pair_economy_allowed_v1(new.sender_id,lock_burrow_pair(new.sender_id));
  select * into used from burrow_doodle_counts_v3(new.sender_id,new.local_date,coalesce(is_plus,false));
  if new.send_mode='doodle' and used.drawings>=(case when is_plus then 10 else 5 end)
    or new.send_mode='live' and new.replay_ms is null and used.replays>=1 then raise exception 'doodle_limit_reached'; end if;
  return new;
end$$;

create or replace function public.doodle_together_command_v1(
  p_user uuid,p_pair text,p_seat uuid,p_id uuid,p_action text,p_value jsonb default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  s burrow_doodle_together_v1%rowtype;
  peer uuid;
  stamp timestamptz;
  is_low boolean;
  mine jsonb;
  theirs jsonb;
  peer_present boolean;
  both_ready boolean;
  finished boolean;
  announce boolean:=false;
begin
  peer:=lock_burrow_pair(p_user);
  stamp:=clock_timestamp();
  if peer is null or burrow_pair_version_v1(p_user,peer) is distinct from p_pair
  then return jsonb_build_object('error','pair_changed'); end if;
  is_low:=p_user<peer;

  if p_action='enter' then
    -- A repeated start from the same seat resolves to the same session even
    -- if the other device supplied its canonical identifier.
    select * into s from burrow_doodle_together_v1
      where pair_version=p_pair and
        (id=p_id or (case when is_low then low_seat else high_seat end)=p_seat
          or (closing_at is null and expires_at>stamp and
          (greatest(low_until,high_until)>stamp or connected_at is not null and not (low_budget and high_budget))))
      order by (id=p_id) desc,expires_at desc limit 1 for update;
    if not found or s.closing_at is null and
      (case when is_low then s.low_seat else s.high_seat end) is distinct from p_seat then
      mine:=burrow_doodle_quote_v3(p_user,peer,stamp);
      if not (mine->>'plus')::boolean then return jsonb_build_object('error','plus_required'); end if;
      if coalesce((p_value->>'budget')::boolean,false) then
        mine:=doodle_budget_quote(p_user,peer,stamp);
        if not (mine->>'togetherAvailable')::boolean then return jsonb_build_object('error','doodle_limit_reached'); end if;
      elsif (mine->>'replayRemaining')::int=0 then return jsonb_build_object('error','doodle_limit_reached'); end if;
      if s.id is not null and (case when is_low then s.low_seat else s.high_seat end) is not null
        and (s.connected_at is not null or coalesce(case when is_low then s.low_until else s.high_until end,stamp)>stamp)
      then return jsonb_build_object('error','doodle_live_busy'); end if;
      if s.id is null then
        insert into burrow_doodle_together_v1(id,pair_version,low_user,high_user,expires_at)
          values(p_id,p_pair,least(p_user,peer),greatest(p_user,peer),stamp+interval '60 seconds')
          returning * into s;
      end if;
      if is_low then
        update burrow_doodle_together_v1 set low_budget=coalesce((p_value->>'budget')::boolean,false),low_seat=p_seat,low_until=stamp+interval '22 seconds',low_ready=false where id=s.id returning * into s;
      else
        update burrow_doodle_together_v1 set high_budget=coalesce((p_value->>'budget')::boolean,false),high_seat=p_seat,high_until=stamp+interval '22 seconds',high_ready=false where id=s.id returning * into s;
      end if;
      announce:=true;
    end if;
  else
    select * into s from burrow_doodle_together_v1 where pair_version=p_pair and id=p_id for update;
  end if;
  if s.id is null or (case when is_low then s.low_seat else s.high_seat end) is distinct from p_seat
  then return jsonb_build_object('error','doodle_live_ended'); end if;

  if s.closing_at is null and s.expires_at<=stamp then
    if s.connected_at is null then return jsonb_build_object('error','doodle_live_ended'); end if;
    update burrow_doodle_together_v1 set closing_at=stamp+interval '6 seconds' where id=s.id returning * into s;
    announce:=true;
  end if;
  if p_action='ready' and s.low_budget and s.high_budget then
    if p_value->'setup' is null then p_action:='ping';
    elsif is_low then
      update burrow_doodle_together_v1 set low_setup=coalesce(low_setup,p_value->'setup') where id=s.id returning * into s;
    else
      update burrow_doodle_together_v1 set high_setup=coalesce(high_setup,p_value->'setup') where id=s.id returning * into s;
    end if;
  end if;
  if p_action='wake' and s.low_budget and s.high_budget and s.closing_at is null then
    perform notify_doodle_live_v3(p_user,peer);
  end if;
  if p_action in ('enter','ping','ready','wake') and s.closing_at is null then
    if is_low then
      update burrow_doodle_together_v1 set low_until=stamp+interval '22 seconds',
        low_ready=low_ready or p_action='ready',
        expires_at=case when connected_at is null then stamp+interval '60 seconds' else expires_at end
        where id=s.id returning * into s;
    else
      update burrow_doodle_together_v1 set high_until=stamp+interval '22 seconds',
        high_ready=high_ready or p_action='ready',
        expires_at=case when connected_at is null then stamp+interval '60 seconds' else expires_at end
        where id=s.id returning * into s;
    end if;
    announce:=announce or p_action='ready';
    if s.low_ready and s.high_ready and s.low_until>stamp and s.high_until>stamp and s.connected_at is null then
      mine:=burrow_doodle_quote_v3(p_user,peer,stamp);
      theirs:=burrow_doodle_quote_v3(peer,p_user,stamp);
      if s.low_budget and s.high_budget then
        mine:=doodle_budget_quote(p_user,peer,stamp);
        theirs:=doodle_budget_quote(peer,p_user,stamp);
      end if;
      if not (mine->>'plus')::boolean or not (theirs->>'plus')::boolean
        or (not (s.low_budget and s.high_budget) and
          (doodle_budget_left_ms(p_user,(mine->>'localDate')::date,true)<1500000
          or doodle_budget_left_ms(peer,(theirs->>'localDate')::date,true)<1500000))
        or not coalesce((mine->>'togetherAvailable')::boolean,(mine->>'replayRemaining')::int>0)
        or not coalesce((theirs->>'togetherAvailable')::boolean,(theirs->>'replayRemaining')::int>0)
      then
        update burrow_doodle_together_v1 set closing_at=stamp where id=s.id;
        perform notify_doodle_live_v3(p_user,peer);
        return jsonb_build_object('error','doodle_together_unavailable');
      end if;
      update burrow_doodle_together_v1 set connected_at=stamp,expires_at=stamp+case when s.low_budget and s.high_budget then interval '1 day' else interval '2 minutes' end where id=s.id returning * into s;
      announce:=true;
    end if;
  elsif p_action='leave' and s.closing_at is null then
    if is_low then
      update burrow_doodle_together_v1 set low_until=stamp,low_ready=false where id=s.id returning * into s;
    else
      update burrow_doodle_together_v1 set high_until=stamp,high_ready=false where id=s.id returning * into s;
    end if;
    if s.connected_at is null and greatest(s.low_until,s.high_until)<=stamp then
      update burrow_doodle_together_v1 set closing_at=stamp where id=s.id returning * into s;
    end if;
    announce:=true;
  elsif p_action='first' and not (s.low_budget and s.high_budget) and s.closing_at is null and s.connected_at is not null and s.charged_at is null then
    if is_low then
      update burrow_doodle_together_v1 set low_first=(p_value->>'seed')::integer where id=s.id returning * into s;
    else
      update burrow_doodle_together_v1 set high_first=(p_value->>'seed')::integer where id=s.id returning * into s;
    end if;
  elsif p_action='ack' and not (s.low_budget and s.high_budget) and s.charged_at is null then
    if s.connected_at is null or s.closing_at is not null or s.low_until<=stamp or s.high_until<=stamp then
      return jsonb_build_object('error','doodle_partner_inactive');
    end if;
    if (case when is_low then s.high_first else s.low_first end) is distinct from (p_value->>'seed')::integer then
      return jsonb_build_object('error','doodle_live_not_ready');
    end if;
    mine:=burrow_doodle_quote_v3(p_user,peer,stamp);
    theirs:=burrow_doodle_quote_v3(peer,p_user,stamp);
    if not (mine->>'plus')::boolean or not (theirs->>'plus')::boolean
      or doodle_budget_left_ms(p_user,(mine->>'localDate')::date,true)<1500000
      or doodle_budget_left_ms(peer,(theirs->>'localDate')::date,true)<1500000
      or (mine->>'replayRemaining')::int=0 or (theirs->>'replayRemaining')::int=0 then
      update burrow_doodle_together_v1 set closing_at=stamp where id=s.id returning * into s;
    else
      insert into burrow_doodle_receipts(sender_id,command_id,pair_version,request_digest,local_date,sent_at,coins,send_mode,protocol)
        values(p_user,s.id,p_pair,'live:'||s.id::text,(mine->>'localDate')::date,stamp,0,'live',3),
              (peer,s.id,p_pair,'live:'||s.id::text,(theirs->>'localDate')::date,stamp,0,'live',3);
      update burrow_doodle_together_v1 set charged_at=stamp where id=s.id returning * into s;
    end if;
    announce:=true;
  elsif p_action='finish' and s.connected_at is not null and (s.closing_at is null or s.closing_at>stamp) then
    if is_low then
      update burrow_doodle_together_v1 set low_final=coalesce(low_final,p_value),
        closing_at=coalesce(closing_at,stamp+interval '6 seconds') where id=s.id returning * into s;
    else
      update burrow_doodle_together_v1 set high_final=coalesce(high_final,p_value),
        closing_at=coalesce(closing_at,stamp+interval '6 seconds') where id=s.id returning * into s;
    end if;
    announce:=true;
  end if;

  if announce then perform notify_doodle_live_v3(p_user,peer); end if;
  peer_present:=coalesce((case when is_low then s.high_until else s.low_until end)>stamp,false);
  both_ready:=s.low_ready and s.high_ready and coalesce(s.low_until>stamp and s.high_until>stamp,false);
  finished:=s.closing_at is not null and (s.closing_at<=stamp or s.low_final is not null and s.high_final is not null);
  return jsonb_build_object('id',s.id,'peerPresent',peer_present,'ready',both_ready,
    'selfReady',case when is_low then s.low_ready else s.high_ready end,
    'phase',case when finished then 'finished' when s.closing_at is not null then 'finishing'
      when s.connected_at is not null then 'drawing' else 'waiting' end,
    'metered',s.low_budget and s.high_budget,'charged',s.charged_at is not null,'expiresAt',s.expires_at)
    ||case when s.low_budget and s.high_budget and p_action in ('ready','recover')
       then jsonb_build_object('recovery',jsonb_build_object(
         'setup',case when is_low then s.high_setup else s.low_setup end,
         'frames',coalesce((select jsonb_agg(f.frame order by f.seq) from doodle_together_frames f
           where f.room_id=s.id and f.author=peer and f.frame is not null),'[]'::jsonb)))
       else '{}'::jsonb end
    ||case when finished then jsonb_build_object('peerFinal',case when is_low then s.high_final else s.low_final end) else '{}'::jsonb end;
end$$;

-- A single accepted publish and its charge commit together. The room's
-- private ink channel only permits clients to receive server broadcasts.
create function doodle_publish_batch(p_user uuid,p_pair text,p_seat uuid,p_id uuid,p_seq integer,p_frame jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid:=lock_burrow_pair(p_user); stamp timestamptz:=clock_timestamp();
  s burrow_doodle_together_v1%rowtype; mine_low boolean; last_seq integer; day date;
begin
  if peer is null or p_pair is distinct from burrow_pair_version_v1(p_user,peer) then return jsonb_build_object('error','pair_changed'); end if;
  select * into s from burrow_doodle_together_v1 where id=p_id and pair_version=p_pair for update;
  mine_low:=p_user=s.low_user;
  if not found or not(s.low_budget and s.high_budget) or s.connected_at is null or
    (case when mine_low then s.low_seat else s.high_seat end) is distinct from p_seat
    then return jsonb_build_object('error','doodle_live_ended'); end if;
  last_seq:=case when mine_low then s.low_seq else s.high_seq end;
  if p_frame is null or coalesce(p_frame->>'kind','') not in ('batch','checkpoint') or (p_frame->>'seq')::integer is distinct from p_seq
    or p_seq is null or p_seq<1 or p_seq>10000 then return jsonb_build_object('error','invalid_request'); end if;
  day:=economic_date_at_v2(p_user,stamp);
  if p_seq<=last_seq then
    if not exists(select 1 from doodle_together_frames where room_id=p_id and author=p_user and seq=p_seq and digest=sha256(convert_to(p_frame::text,'UTF8'))) then return jsonb_build_object('error','idempotency_conflict'); end if;
    return jsonb_build_object('seq',p_seq,'canContinue',doodle_budget_left_ms(p_user,day,true)>=3000);
  end if;
  if p_frame->>'kind'='batch' and p_seq-last_seq<>jsonb_array_length(p_frame->'deltas')
    or p_frame->>'kind'='checkpoint' and p_seq<>last_seq+1 then return jsonb_build_object('error','invalid_request'); end if;
  if s.closing_at is not null or s.expires_at<=stamp then return jsonb_build_object('error','doodle_live_ended'); end if;
  if least(s.low_until,s.high_until)<=stamp or not(s.low_ready and s.high_ready) then
    return jsonb_build_object('error','doodle_partner_inactive'); end if;
  if not burrow_has_plus_v1(p_user) or not burrow_pair_economy_allowed_v1(p_user,peer) then return jsonb_build_object('error','plus_required'); end if;
  if doodle_budget_left_ms(p_user,day,true)<3000 then return jsonb_build_object('error','doodle_limit_reached'); end if;
  perform realtime.send(jsonb_build_object('id',p_id,'author',p_user,'frame',p_frame),'doodle-budget-ink','doodle-ink:'||p_id::text,true);
  insert into doodle_batch_usage values(p_user,day,1) on conflict(owner_id,local_date) do update set batches=doodle_batch_usage.batches+1;
  if p_frame->>'kind'='checkpoint' then
    update doodle_together_frames set frame=null where room_id=p_id and author=p_user and frame is not null;
  end if;
  insert into doodle_together_frames values(p_id,p_user,p_seq,sha256(convert_to(p_frame::text,'UTF8')),p_frame);
  update burrow_doodle_together_v1 set
    low_setup=case when mine_low then coalesce(p_frame->'setup',low_setup) else low_setup end,
    high_setup=case when not mine_low then coalesce(p_frame->'setup',high_setup) else high_setup end,
    low_seq=case when mine_low then p_seq else low_seq end,
    high_seq=case when mine_low then high_seq else p_seq end,expires_at=stamp+interval '1 day' where id=p_id;
  return jsonb_build_object('seq',p_seq,'canContinue',doodle_budget_left_ms(p_user,day,true)>=3000);
end$$;
revoke all on function doodle_replay_slots(uuid,date),doodle_budget_left_ms(uuid,date,boolean),doodle_budget_quote(uuid,uuid,timestamptz),
 guard_doodle_budget_receipt(),burrow_doodle_sync_budget(uuid,text),doodle_publish_batch(uuid,text,uuid,uuid,integer,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function burrow_doodle_sync_budget(uuid,text),doodle_publish_batch(uuid,text,uuid,uuid,integer,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
