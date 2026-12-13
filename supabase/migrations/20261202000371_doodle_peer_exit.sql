begin;

alter table public.burrow_doodle_together_v1
  add column resume_author uuid,
  add column resume_strokes jsonb;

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
    ||case when s.resume_author is not null and p_action in ('recover','ready') then
       jsonb_build_object('restored',jsonb_build_object('author',s.resume_author,'strokes',s.resume_strokes))
       else '{}'::jsonb end
    ||case when s.closing_at is not null and (case when is_low then s.high_final else s.low_final end) is not null
       then jsonb_build_object('peerExited',true) else '{}'::jsonb end
    ||case when finished or s.closing_at is not null then jsonb_build_object('peerFinal',case when is_low then s.high_final else s.low_final end) else '{}'::jsonb end;
end$$;

create or replace function public.doodle_invitation_v1(p_user uuid,p_pair text,p_id uuid default null,p_seat uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid; board public.burrow_doodle_together_v1; stamp timestamptz; prior public.burrow_doodle_together_v1; joined jsonb;
begin
  peer:=lock_burrow_pair(p_user);
  if peer is null or burrow_pair_version_v1(p_user,peer) is distinct from p_pair then
    return jsonb_build_object('error','pair_changed');
  end if;
  stamp:=clock_timestamp();
  select * into board from burrow_doodle_together_v1
    where pair_version=p_pair and low_user=least(p_user,peer) and high_user=greatest(p_user,peer)
      and (p_id is null or id=p_id) and expires_at>stamp and closing_at is null
      and ((p_seat is not null and (case when p_user=low_user then low_seat else high_seat end)=p_seat)
        or (connected_at is null
          and (case when p_user=low_user then high_until else low_until end)>stamp
          and coalesce(case when p_user=low_user then low_until else high_until end,stamp)<=stamp))
    order by expires_at desc limit 1;
  if p_id is not null then
    if board.id is null or p_seat is null then return jsonb_build_object('error','doodle_live_ended'); end if;
    joined:=doodle_together_command_v1(p_user,p_pair,p_seat,board.id,'enter','{"budget":true}'::jsonb);
    -- Only an editor that stayed open reuses its own seat on a verified new invitation.
    if joined->>'id'=board.id::text and board.connected_at is null and board.resume_author is null then
      select * into prior from burrow_doodle_together_v1
        where pair_version=p_pair and id<>board.id and closing_at is not null
          and (case when p_user=low_user then low_seat else high_seat end)=p_seat
          and (case when p_user=low_user then high_final else low_final end) is not null
        order by closing_at desc limit 1;
      if found then
        update burrow_doodle_together_v1 set resume_author=peer,
          resume_strokes=case when p_user=prior.low_user then prior.high_final else prior.low_final end
          where id=board.id;
      end if;
    end if;
    return joined;
  end if;
  return jsonb_build_object('invite',case when board.id is not null then jsonb_build_object(
    'id',board.id,'pair',p_pair,'partner',peer,'expiresAt',board.expires_at) end);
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
  -- Receipt retries above stay idempotent. After either Finish no fresh ink is billable.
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

notify pgrst,'reload schema';
commit;
