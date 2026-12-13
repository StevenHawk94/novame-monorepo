begin;

create table public.burrow_doodle_together_v1 (
  id uuid primary key,
  pair_version text not null,
  low_user uuid not null references public.profiles on delete cascade,
  high_user uuid not null references public.profiles on delete cascade,
  low_seat uuid,
  high_seat uuid,
  low_until timestamptz,
  high_until timestamptz,
  low_ready boolean not null default false,
  high_ready boolean not null default false,
  low_first integer,
  high_first integer,
  low_final jsonb,
  high_final jsonb,
  connected_at timestamptz,
  charged_at timestamptz,
  closing_at timestamptz,
  expires_at timestamptz not null,
  check (low_user < high_user)
);
create index doodle_together_pair_idx on public.burrow_doodle_together_v1(pair_version,expires_at desc);
create index doodle_together_cleanup_idx on public.burrow_doodle_together_v1(expires_at);
alter table public.burrow_doodle_together_v1 enable row level security;
revoke all on public.burrow_doodle_together_v1 from public,anon,authenticated,service_role;

create function public.doodle_together_command_v1(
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
          (connected_at is not null or greatest(low_until,high_until)>stamp)))
      order by (id=p_id) desc,expires_at desc limit 1 for update;
    if not found or s.closing_at is null and
      (case when is_low then s.low_seat else s.high_seat end) is distinct from p_seat then
      mine:=burrow_doodle_quote_v3(p_user,peer,stamp);
      if not (mine->>'plus')::boolean then return jsonb_build_object('error','plus_required'); end if;
      if (mine->>'replayRemaining')::int=0 then return jsonb_build_object('error','doodle_limit_reached'); end if;
      if s.id is not null and (case when is_low then s.low_seat else s.high_seat end) is not null
        and (s.connected_at is not null or coalesce(case when is_low then s.low_until else s.high_until end,stamp)>stamp)
      then return jsonb_build_object('error','doodle_live_busy'); end if;
      if s.id is null then
        insert into burrow_doodle_together_v1(id,pair_version,low_user,high_user,expires_at)
          values(p_id,p_pair,least(p_user,peer),greatest(p_user,peer),stamp+interval '60 seconds')
          returning * into s;
      end if;
      if is_low then
        update burrow_doodle_together_v1 set low_seat=p_seat,low_until=stamp+interval '22 seconds',low_ready=false where id=s.id returning * into s;
      else
        update burrow_doodle_together_v1 set high_seat=p_seat,high_until=stamp+interval '22 seconds',high_ready=false where id=s.id returning * into s;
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
  if p_action in ('enter','ping','ready') and s.closing_at is null then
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
      if not (mine->>'plus')::boolean or not (theirs->>'plus')::boolean
        or (mine->>'replayRemaining')::int=0 or (theirs->>'replayRemaining')::int=0
      then
        update burrow_doodle_together_v1 set closing_at=stamp where id=s.id;
        perform notify_doodle_live_v3(p_user,peer);
        return jsonb_build_object('error','doodle_together_unavailable');
      end if;
      update burrow_doodle_together_v1 set connected_at=stamp,expires_at=stamp+interval '2 minutes' where id=s.id returning * into s;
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
  elsif p_action='first' and s.closing_at is null and s.connected_at is not null and s.charged_at is null then
    if is_low then
      update burrow_doodle_together_v1 set low_first=(p_value->>'seed')::integer where id=s.id returning * into s;
    else
      update burrow_doodle_together_v1 set high_first=(p_value->>'seed')::integer where id=s.id returning * into s;
    end if;
  elsif p_action='ack' and s.charged_at is null then
    if s.connected_at is null or s.closing_at is not null or s.low_until<=stamp or s.high_until<=stamp then
      return jsonb_build_object('error','doodle_partner_inactive');
    end if;
    if (case when is_low then s.high_first else s.low_first end) is distinct from (p_value->>'seed')::integer then
      return jsonb_build_object('error','doodle_live_not_ready');
    end if;
    mine:=burrow_doodle_quote_v3(p_user,peer,stamp);
    theirs:=burrow_doodle_quote_v3(peer,p_user,stamp);
    if not (mine->>'plus')::boolean or not (theirs->>'plus')::boolean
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
    'charged',s.charged_at is not null,'expiresAt',s.expires_at)
    ||case when finished then jsonb_build_object('peerFinal',case when is_low then s.high_final else s.low_final end) else '{}'::jsonb end;
end$$;

-- Receiving and publishing ink use a distinct ephemeral channel, available
-- only to the current pair after the caller has opted into this session.
create function public.doodle_together_topic_v1(p_topic text) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select case when p_topic !~ '^doodle-together:[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then false else
  exists(select 1 from burrow_doodle_together_v1 s where s.id=substring(p_topic from 17)::uuid
    and ((auth.uid()=s.low_user and s.low_until>now()) or (auth.uid()=s.high_user and s.high_until>now()))
    and s.expires_at>now() and s.closing_at is null
    and burrow_pair_version_v1(s.low_user,s.high_user)=s.pair_version) end
$$;
do $$begin
  if to_regclass('realtime.messages') is not null then
    execute $policy$create policy doodle_together_read_v1 on realtime.messages for select to authenticated
      using (extension='broadcast' and public.doodle_together_topic_v1(realtime.topic()))$policy$;
    execute $policy$create policy doodle_together_write_v1 on realtime.messages for insert to authenticated
      with check (extension='broadcast' and public.doodle_together_topic_v1(realtime.topic()))$policy$;
  end if;
end$$;

create function public.cleanup_doodle_together_v1() returns void
language sql security definer set search_path=public,pg_temp as $$
  delete from burrow_doodle_together_v1 where id in (
    select id from burrow_doodle_together_v1 where expires_at<now()-interval '10 minutes' limit 500 for update skip locked
  );
$$;

revoke all on function public.doodle_together_command_v1(uuid,text,uuid,uuid,text,jsonb),
  public.cleanup_doodle_together_v1(),public.doodle_together_topic_v1(text) from public,anon,authenticated,service_role;
grant execute on function public.doodle_together_command_v1(uuid,text,uuid,uuid,text,jsonb),
  public.cleanup_doodle_together_v1() to service_role;
grant execute on function public.doodle_together_topic_v1(text) to authenticated;

commit;
