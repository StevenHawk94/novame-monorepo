begin;
-- The playable recording keeps its original timestamps. Only the ledger debit is capped.
create or replace function doodle_budget_quote(p_user uuid,p_partner uuid,p_stamp timestamptz)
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
  return q||jsonb_build_object('replayMillis',case when remaining>0 and slots>0 then least(greatest(remaining,120000),max_replay) else 0 end,
    'replayRemaining',case when remaining>0 and slots>0 then 1 else 0 end,'togetherAvailable',plus and remaining>=3000);
end$$;

create or replace function guard_doodle_budget_receipt() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare plus boolean; remaining integer;
begin
  if new.send_mode<>'live' or not exists(select 1 from burrow_doodle_clients_v3 where user_id=new.sender_id and time_budget)
    then return new; end if;
  plus:=coalesce(burrow_has_plus_v1(new.sender_id) and burrow_pair_economy_allowed_v1(new.sender_id,lock_burrow_pair(new.sender_id)),false);
  remaining:=doodle_budget_left_ms(new.sender_id,new.local_date,plus);
  if plus and new.replay_ms is not null and doodle_replay_slots(new.sender_id,new.local_date)=0 then
    raise exception 'doodle_limit_reached';
  end if;
  if remaining=0 or (new.replay_ms is null and remaining < (case when plus then 1500000 else 300000 end))
    then raise exception 'doodle_limit_reached'; end if;
  if new.replay_ms is not null then new.replay_ms:=least(new.replay_ms,remaining); end if;
  return new;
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
    if replay_cost>60000 or doodle_budget_left_ms(p_user,local_day,enabled_plus)=0 then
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
create or replace function doodle_publish_batch(p_user uuid,p_pair text,p_seat uuid,p_id uuid,p_seq integer,p_frame jsonb)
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
  if s.closing_at<=stamp or s.expires_at<=stamp or
     (s.closing_at is not null and (case when mine_low then s.low_final else s.high_final end) is not null) then return jsonb_build_object('error','doodle_live_ended'); end if;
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

notify pgrst,'reload schema';
commit;
