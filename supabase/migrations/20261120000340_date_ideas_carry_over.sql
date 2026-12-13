-- Preserve the existing Date Ideas RPC and response contract for 339 clients.
-- Only Date Ideas records are changed. Old rounds are adopted lazily per pair.
begin;
set local lock_timeout='5s';

alter table public.date_ideas_rounds add column carry_over boolean not null default false;

create or replace function public.burrow_date_ideas_v1(p_user uuid,p_pair text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  partner uuid;
  lo uuid;
  hi uuid;
  zone_name text;
  stamp timestamptz;
  today date;
  next_midnight timestamptz;
  r date_ideas_rounds%rowtype;
  item date_ideas_list%rowtype;
  cached burrow_command_receipts%rowtype;
  deck jsonb;
  previous_first_card text;
  rounds jsonb;
  picks text[];
  previous_picks text[];
  common_ids text[];
  amount integer;
  credit_low jsonb;
  credit_high jsonb;
  target uuid;
  event_type text;
  request jsonb;
  response jsonb;
  cmd text;
  done boolean;
  before_id uuid;
  before_time timestamptz;
  todo_count integer;
  done_count integer;
  wallet jsonb;
begin
  if p_user is null or p_pair is null or p_action is null or p_action not in ('today','round','submit','seen','list','done','reschedule')
    then return '{"error":"invalid_request"}'::jsonb; end if;

  partner:=lock_burrow_pair(p_user);
  if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair then
    return '{"error":"pair_changed"}'::jsonb;
  end if;
  lo:=least(p_user,partner);
  hi:=greatest(p_user,partner);
  stamp:=clock_timestamp();
  select zone into zone_name from date_ideas_calendars where pair_low=lo and pair_high=hi;

  if p_action='today' then
    if zone_name is null then
      select p.timezone_name into zone_name
      from profiles p join pg_timezone_names t on t.name=p.timezone_name where p.id=lo;
      zone_name:=coalesce(zone_name,'UTC');
      insert into date_ideas_calendars values(lo,hi,zone_name);
    end if;
    today:=(stamp at time zone zone_name)::date;
    next_midnight:=(today+1)::timestamp at time zone zone_name;
    -- Keep the pair's assigned deck even when neither phone has submitted yet.
    -- Older rounds without this marker retain their original grace period unless
    -- one is adopted as the current deck.
    select * into r from date_ideas_rounds
    where pair_low=lo and pair_high=hi and pair_version=p_pair
      and ((carry_over and settled_at is null) or day=today
        or (settled_at is null and expires_at>stamp)
        or (carry_over and settled_at at time zone zone_name >= today::timestamp))
    order by case when carry_over and settled_at is null then 0
      when day=today then 1
      when carry_over and settled_at is not null then 2
      when low_picks is not null or high_picks is not null then 3 else 4 end, day desc
    limit 1;
    if not found then
      -- Advance from the last deck that was actually assigned. Skipped calendar
      -- days must not make a carried deck reappear immediately after completion.
      select cards->0->>'id' into previous_first_card from date_ideas_rounds
      where pair_low=lo and pair_high=hi and pair_version=p_pair
      order by day desc limit 1;
      with available as (
        select id,body,row_number() over(order by md5(lo::text||hi::text||id),id)-1 as slot,
          count(*) over() as total
        from date_ideas_catalog where available
      )
      select jsonb_agg(jsonb_build_object('id',id,'body',body) order by position) into deck from (
        select id,body,mod(slot-mod(coalesce(
          (select prev.slot+5 from available prev where prev.id=previous_first_card),
          (today-date '2000-01-01')::bigint*5),total)+total,total) as position
        from available where total>=5
      ) slots where position<5;
      if coalesce(jsonb_array_length(deck),0)<>5 then return '{"error":"deck_unavailable"}'::jsonb; end if;
      insert into date_ideas_rounds(pair_low,pair_high,pair_version,day,turnover_at,expires_at,cards,carry_over)
        values(lo,hi,p_pair,today,next_midnight,'9999-12-30 00:00:00+00',deck,true)
      returning * into r;
    elsif r.settled_at is null and (not r.carry_over or r.turnover_at<next_midnight) then
      update date_ideas_rounds set carry_over=true,expires_at='9999-12-30 00:00:00+00',
        turnover_at=next_midnight where id=r.id returning * into r;
    end if;
    select coalesce(jsonb_agg(date_ideas_round_view(s,p_user,stamp) order by s.day desc),'[]'::jsonb)
    into rounds from (
      select t.* from date_ideas_rounds t where t.pair_low=lo and t.pair_high=hi and t.pair_version=p_pair and t.id<>r.id and t.day<=today
      and ((t.settled_at is not null and case when p_user=lo then t.low_seen_at is null else t.high_seen_at is null end)
        or (t.settled_at is null and t.expires_at>stamp))
      order by t.day desc limit 12
    ) s;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return jsonb_build_object('round',date_ideas_round_view(r,p_user,stamp),'earlier',rounds,'serverNow',stamp,'wallet',wallet);
  end if;

  if p_action='list' then
    if jsonb_typeof(p_input->'done') is distinct from 'boolean' then return '{"error":"invalid_request"}'::jsonb; end if;
    done:=(p_input->>'done')::boolean;
    if p_input->>'before' is not null then
      before_id:=(p_input->>'before')::uuid;
      select created_at into before_time from date_ideas_list
        where id=before_id and pair_low=lo and pair_high=hi and pair_version=p_pair;
      if not found then return '{"error":"invalid_request"}'::jsonb; end if;
    end if;
    select count(*) filter(where done_at is null),count(*) filter(where done_at is not null)
      into todo_count,done_count from date_ideas_list where pair_low=lo and pair_high=hi and pair_version=p_pair;
    select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'body',s.body,'version',s.version,'done',s.done_at is not null,'createdAt',s.created_at)
      order by s.created_at desc,s.id desc),'[]'::jsonb)
      into rounds from (
        select t.* from date_ideas_list t where t.pair_low=lo and t.pair_high=hi and t.pair_version=p_pair
          and (t.done_at is not null)=done
          and (before_id is null or (t.created_at,t.id)<(before_time,before_id))
        order by t.created_at desc,t.id desc limit 21
      ) s;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return jsonb_build_object('items',rounds,'todoCount',todo_count,'doneCount',done_count,'wallet',wallet);
  end if;

  if p_action in ('round','submit','seen') then
    select * into r from date_ideas_rounds where id=(p_input->>'id')::uuid
      and pair_low=lo and pair_high=hi and pair_version=p_pair;
    if not found then return '{"error":"round_not_found"}'::jsonb; end if;
    if p_action='round' then return date_ideas_round_view(r,p_user,stamp); end if;
    if p_action='seen' then
      if r.settled_at is null then return '{"error":"result_not_ready"}'::jsonb; end if;
      if p_user=lo then update date_ideas_rounds set low_seen_at=coalesce(low_seen_at,stamp) where id=r.id;
      else update date_ideas_rounds set high_seen_at=coalesce(high_seen_at,stamp) where id=r.id; end if;
      return '{"seen":true}'::jsonb;
    end if;

    if jsonb_typeof(p_input->'votes') is distinct from 'array' then return '{"error":"invalid_request"}'::jsonb; end if;
    if jsonb_array_length(p_input->'votes')<>5
      or exists(select 1 from jsonb_array_elements(p_input->'votes') v where jsonb_typeof(v)<>'boolean')
      then return '{"error":"invalid_request"}'::jsonb; end if;
    select coalesce(array_agg(c.value->>'id' order by c.ordinality),'{}') into picks
    from jsonb_array_elements(r.cards) with ordinality c
    where (p_input->'votes'->((c.ordinality-1)::integer))='true'::jsonb;
    previous_picks:=case when p_user=lo then r.low_picks else r.high_picks end;
    if previous_picks is not null then
      if previous_picks<>picks then return '{"error":"choices_already_submitted"}'::jsonb; end if;
      return date_ideas_round_view(r,p_user,stamp);
    end if;
    if not r.carry_over and stamp>=r.expires_at then return '{"error":"round_expired"}'::jsonb; end if;
    if not burrow_pair_economy_allowed_v1(p_user,partner) then return '{"error":"economy_not_available"}'::jsonb; end if;
    if p_user=lo then r.low_picks:=picks; else r.high_picks:=picks; end if;
    if r.low_picks is not null and r.high_picks is not null then
      select coalesce(array_agg(id),'{}') into common_ids from unnest(r.low_picks) id where id=any(r.high_picks);
      amount:=case when cardinality(common_ids)>0 or cardinality(r.low_picks)+cardinality(r.high_picks)=0 then 10 else 5 end;
      -- A reconnect creates a new private scope. A carried deck also counts on
      -- the shared calendar day it settles, so late completion cannot re-award that day.
      if not exists(select 1 from date_ideas_rounds prior where prior.pair_low=lo and prior.pair_high=hi
          and prior.id<>r.id and prior.settled_at is not null
          and (prior.day=r.day or (r.carry_over and prior.settled_at at time zone zone_name >= date_trunc('day',stamp at time zone zone_name)))) then
        credit_low:=change_carrot_balance_v1(lo,amount,'date_ideas_round','date_ideas',r.id::text,'date-ideas-round:'||r.id);
        credit_high:=change_carrot_balance_v1(hi,amount,'date_ideas_round','date_ideas',r.id::text,'date-ideas-round:'||r.id);
        if credit_low->>'error' is not null or credit_high->>'error' is not null then raise exception 'date_ideas_wallet_unavailable'; end if;
        r.low_coins:=(credit_low->>'delta')::integer;
        r.high_coins:=(credit_high->>'delta')::integer;
      end if;
      r.settled_at:=stamp;
      if r.carry_over then
        r.turnover_at:=(((stamp at time zone zone_name)::date+1)::timestamp at time zone zone_name);
      end if;
      insert into date_ideas_list(pair_low,pair_high,pair_version,idea_id,body)
        select lo,hi,p_pair,c->>'id',c->>'body' from jsonb_array_elements(r.cards) c where (c->>'id')=any(common_ids)
        on conflict(pair_low,pair_high,pair_version,idea_id) do nothing;
      event_type:='date_ideas_result';
    else
      event_type:='date_ideas_invite';
    end if;
    update date_ideas_rounds set low_picks=r.low_picks,high_picks=r.high_picks,settled_at=r.settled_at,
      low_coins=r.low_coins,high_coins=r.high_coins,turnover_at=r.turnover_at where id=r.id;
    target:=partner;
    insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
      values(target,event_type||':'||r.id,event_type,jsonb_build_object('roundId',r.id,'pairVersion',p_pair),
        case when r.settled_at is null then least(r.expires_at,stamp+interval '48 hours') else stamp+interval '24 hours' end)
      on conflict(recipient_user_id,event_key) do nothing;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return date_ideas_round_view(r,p_user,stamp)||jsonb_build_object('wallet',wallet);
  end if;

  if p_input->>'key' is null or p_input->>'id' is null or p_input->>'version' is null then
    return '{"error":"invalid_request"}'::jsonb;
  end if;
  cmd:='date-ideas:'||(p_input->>'key')::uuid;
  request:=jsonb_build_object('action',p_action,'pair',p_pair,'id',p_input->>'id','version',p_input->>'version');
  select * into cached from burrow_command_receipts where actor_id=p_user and command_key=cmd;
  if found then
    if cached.request is distinct from request then return '{"error":"idempotency_conflict"}'::jsonb; end if;
    return cached.response;
  end if;
  select * into item from date_ideas_list where id=(p_input->>'id')::uuid
    and pair_low=lo and pair_high=hi and pair_version=p_pair;
  if not found then return '{"error":"idea_not_found"}'::jsonb; end if;
  done:=p_action='done';
  amount:=0;
  if item.version<>(p_input->>'version')::integer then return '{"error":"idea_changed"}'::jsonb; end if;
  if (item.done_at is not null)<>done then
    if done and item.rewarded_at is null then
      if not burrow_pair_economy_allowed_v1(p_user,partner) then return '{"error":"economy_not_available"}'::jsonb; end if;
      credit_low:=change_carrot_balance_v1(lo,5,'date_ideas_done','date_ideas',item.id::text,'date-ideas-done:'||item.id);
      credit_high:=change_carrot_balance_v1(hi,5,'date_ideas_done','date_ideas',item.id::text,'date-ideas-done:'||item.id);
      if credit_low->>'error' is not null or credit_high->>'error' is not null then raise exception 'date_ideas_wallet_unavailable'; end if;
      amount:=((case when p_user=lo then credit_low else credit_high end)->>'delta')::integer;
      item.rewarded_at:=stamp;
    end if;
    update date_ideas_list set done_at=case when done then stamp end,rewarded_at=item.rewarded_at,version=version+1
      where id=item.id returning * into item;
  end if;
  select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
  response:=jsonb_build_object('id',item.id,'done',item.done_at is not null,'version',item.version,'coins',amount,'wallet',wallet);
  insert into burrow_command_receipts(actor_id,command_key,request,response) values(p_user,cmd,request,response);
  return response;
exception when invalid_text_representation or numeric_value_out_of_range then return '{"error":"invalid_request"}'::jsonb;
end $$;

notify pgrst,'reload schema';
commit;
