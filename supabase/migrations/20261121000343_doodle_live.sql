begin;

create table public.burrow_doodle_room_presence_v3 (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  seat uuid not null,
  pair_version text not null,
  expires_at timestamptz not null
);
create table public.burrow_doodle_live_v3 (
  id uuid primary key,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  pair_version text not null,
  sender_seat uuid not null,
  recipient_seat uuid,
  phase text not null check (phase in ('invited','joined','ready','first','active','closed')),
  board jsonb not null,
  first_stroke jsonb,
  started_at timestamptz,
  expires_at timestamptz not null
);
create index burrow_doodle_live_pair_v3 on public.burrow_doodle_live_v3(pair_version,expires_at);
create index burrow_doodle_live_sender_v3 on public.burrow_doodle_live_v3(sender_id,expires_at);
alter table public.burrow_doodle_room_presence_v3 enable row level security;
alter table public.burrow_doodle_live_v3 enable row level security;
revoke all on public.burrow_doodle_room_presence_v3,public.burrow_doodle_live_v3 from public,anon,authenticated,service_role;

create function public.doodle_seat_valid_v3(p_user uuid,p_seat uuid,p_pair text,p_now timestamptz)
returns boolean language sql stable set search_path=public,pg_temp as $$
  select exists(select 1 from burrow_doodle_room_presence_v3
    where user_id=p_user and seat=p_seat and pair_version=p_pair and expires_at>p_now)
$$;

create function public.notify_doodle_live_v3(p_sender uuid,p_recipient uuid) returns void
language plpgsql set search_path=public,pg_temp as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    begin
      perform realtime.send('{}'::jsonb,'doodle-live','doodle-invite:'||p_sender::text,true);
      perform realtime.send('{}'::jsonb,'doodle-live','doodle-invite:'||p_recipient::text,true);
    exception when others then null;
    end;
  end if;
end$$;

create function public.block_reserved_doodle_replay_v3() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.send_mode='live' and exists(select 1 from burrow_doodle_live_v3
    where sender_id=new.sender_id and id<>new.command_id and phase in ('joined','ready','first')
      and expires_at>clock_timestamp()) then raise exception 'doodle_live_reserved'; end if;
  return new;
end$$;
create trigger block_reserved_doodle_replay_v3 before insert on public.burrow_doodle_receipts
  for each row execute function public.block_reserved_doodle_replay_v3();

create function public.doodle_live_state_v3(s burrow_doodle_live_v3,p_user uuid,p_board boolean)
returns jsonb language sql stable set search_path=public,pg_temp as $$
  select jsonb_build_object('id',s.id,'role',case when s.sender_id=p_user then 'sender' else 'viewer' end,
    'phase',s.phase,'expiresAt',s.expires_at,'startedAt',s.started_at,'first',s.first_stroke,
    'peerReady',case when s.sender_id=p_user then doodle_seat_valid_v3(s.recipient_id,s.recipient_seat,s.pair_version,clock_timestamp())
      else doodle_seat_valid_v3(s.sender_id,s.sender_seat,s.pair_version,clock_timestamp()) end)
    ||case when p_board then jsonb_build_object('board',s.board) else '{}'::jsonb end
$$;

create function public.doodle_live_command_v3(p_user uuid,p_pair text,p_seat uuid,p_id uuid,p_action text,p_value jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid; s burrow_doodle_live_v3%rowtype; stamp timestamptz:=clock_timestamp(); q jsonb;
begin
  if p_action in ('ping','leave') then
    select partner_user_id into peer from pairings where user_id=p_user;
  else
    peer:=lock_burrow_pair(p_user);
  end if;
  if peer is null or burrow_pair_version_v1(p_user,peer) is distinct from p_pair
    then return jsonb_build_object('error','pair_changed'); end if;
  if p_action='ping' then
    insert into burrow_doodle_room_presence_v3(user_id,seat,pair_version,expires_at)
      values(p_user,p_seat,p_pair,stamp+interval '22 seconds')
      on conflict(user_id) do update set seat=excluded.seat,pair_version=excluded.pair_version,expires_at=excluded.expires_at;
    select * into s from burrow_doodle_live_v3 where pair_version=p_pair and phase<>'closed' and expires_at>stamp
      and ((sender_id=p_user and sender_seat=p_seat) or (recipient_id=p_user and (recipient_seat is null or recipient_seat=p_seat)))
      order by expires_at desc limit 1;
    return jsonb_build_object('session',case when s.id is not null then doodle_live_state_v3(s,p_user,false) end);
  end if;
  if p_action='leave' then
    delete from burrow_doodle_room_presence_v3 where user_id=p_user and seat=p_seat and pair_version=p_pair;
    if found then perform notify_doodle_live_v3(p_user,peer); end if;
    return jsonb_build_object('left',true);
  end if;
  if not doodle_seat_valid_v3(p_user,p_seat,p_pair,stamp)
    then return jsonb_build_object('error','doodle_room_inactive'); end if;
  if p_action='invite' then
    q:=burrow_doodle_quote_v3(p_user,peer,stamp);
    if not (q->>'plus')::boolean then return jsonb_build_object('error','plus_required'); end if;
    if (q->>'replayRemaining')::int=0 then return jsonb_build_object('error','doodle_limit_reached','quote',q); end if;
    select * into s from burrow_doodle_live_v3 where pair_version=p_pair and phase<>'closed' and expires_at>stamp
      order by expires_at desc limit 1;
    if found then
      if s.id=p_id and s.sender_id=p_user and s.sender_seat=p_seat then return doodle_live_state_v3(s,p_user,false); end if;
      return jsonb_build_object('error','doodle_live_busy');
    end if;
    insert into burrow_doodle_live_v3(id,sender_id,recipient_id,pair_version,sender_seat,phase,board,expires_at)
      values(p_id,p_user,peer,p_pair,p_seat,'invited',p_value,stamp+interval '60 seconds') returning * into s;
    perform notify_doodle_live_v3(p_user,peer);
    return doodle_live_state_v3(s,p_user,false);
  end if;
  select * into s from burrow_doodle_live_v3 where id=p_id and pair_version=p_pair
    and ((sender_id=p_user and sender_seat=p_seat) or (recipient_id=p_user and (recipient_seat is null or recipient_seat=p_seat)))
    for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  if p_action='cancel' and s.phase<>'active' then
    update burrow_doodle_live_v3 set phase='closed',expires_at=stamp,board='{}' where id=s.id returning * into s;
    perform notify_doodle_live_v3(p_user,peer);
    return doodle_live_state_v3(s,p_user,false);
  end if;
  if s.phase='closed' or s.expires_at<=stamp then return jsonb_build_object('error','doodle_live_ended'); end if;
  if p_action='join' and s.recipient_id=p_user and s.phase='invited'
    and doodle_seat_valid_v3(s.sender_id,s.sender_seat,p_pair,stamp) then
    q:=burrow_doodle_quote_v3(s.sender_id,s.recipient_id,stamp);
    if not (q->>'plus')::boolean then return jsonb_build_object('error','plus_required'); end if;
    if (q->>'replayRemaining')::int=0 then return jsonb_build_object('error','doodle_limit_reached','quote',q); end if;
    update burrow_doodle_live_v3 set phase='joined',recipient_seat=p_seat where id=s.id returning * into s;
    perform notify_doodle_live_v3(p_user,peer);
    return doodle_live_state_v3(s,p_user,true);
  end if;
  if p_action='join' and s.recipient_seat=p_seat and s.recipient_id=p_user
    then return doodle_live_state_v3(s,p_user,true); end if;
  if not doodle_seat_valid_v3(s.sender_id,s.sender_seat,p_pair,stamp)
    or not doodle_seat_valid_v3(s.recipient_id,s.recipient_seat,p_pair,stamp)
    then return jsonb_build_object('error','doodle_partner_inactive'); end if;
  if p_action='ready' and s.recipient_id=p_user and s.phase='joined' then
    update burrow_doodle_live_v3 set phase='ready' where id=s.id returning * into s;
  elsif p_action='first' and s.sender_id=p_user and s.phase='ready' then
    update burrow_doodle_live_v3 set phase='first',first_stroke=p_value,started_at=stamp,
      expires_at=stamp+interval '2 minutes' where id=s.id returning * into s;
  elsif p_action='ack' and s.recipient_id=p_user and s.phase='first' then
    q:=burrow_doodle_quote_v3(s.sender_id,s.recipient_id,stamp);
    if not (q->>'plus')::boolean then return jsonb_build_object('error','plus_required'); end if;
    if (q->>'replayRemaining')::int=0 then return jsonb_build_object('error','doodle_limit_reached','quote',q); end if;
    insert into burrow_doodle_receipts(sender_id,command_id,pair_version,request_digest,local_date,sent_at,coins,send_mode,protocol)
      values(s.sender_id,s.id,p_pair,'live:'||s.id::text,(q->>'localDate')::date,stamp,0,'live',3)
      on conflict(sender_id,command_id) do nothing;
    if not exists(select 1 from burrow_doodle_receipts where sender_id=s.sender_id and command_id=s.id
      and request_digest='live:'||s.id::text) then return jsonb_build_object('error','idempotency_conflict'); end if;
    update burrow_doodle_live_v3 set phase='active' where id=s.id returning * into s;
  elsif not ((p_action='ready' and s.recipient_id=p_user and s.phase in ('ready','first','active'))
      or (p_action='first' and s.sender_id=p_user and s.phase in ('first','active'))
      or (p_action='ack' and s.recipient_id=p_user and s.phase='active')) then
    return jsonb_build_object('error','doodle_live_not_ready');
  end if;
  perform notify_doodle_live_v3(p_user,peer);
  return doodle_live_state_v3(s,p_user,false);
end$$;

create function public.finish_doodle_live_v3(p_user uuid,p_pair text,p_id uuid,p_digest text,p_has_photo boolean,p_commit boolean default true)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid; stamp timestamptz:=clock_timestamp(); s burrow_doodle_live_v3%rowtype;
  receipt burrow_doodle_receipts%rowtype; work burrow_doodle_objects_v3%rowtype;
begin
  peer:=lock_burrow_pair(p_user);
  if peer is null or burrow_pair_version_v1(p_user,peer) is distinct from p_pair
    then return jsonb_build_object('error','pair_changed'); end if;
  select * into receipt from burrow_doodle_receipts where sender_id=p_user and command_id=p_id
    and pair_version=p_pair and request_digest='live:'||p_id::text for update;
  if not found then return jsonb_build_object('error','doodle_live_not_ready'); end if;
  if receipt.archive_digest is not null then
    if receipt.archive_digest<>p_digest then return jsonb_build_object('error','idempotency_conflict'); end if;
    return jsonb_build_object('id',p_id,'sentAt',receipt.sent_at);
  end if;
  select * into s from burrow_doodle_live_v3 where id=p_id and sender_id=p_user and recipient_id=peer and phase='active' for update;
  if not found or stamp>s.expires_at+interval '24 hours' then return jsonb_build_object('error','doodle_live_ended'); end if;
  if not p_commit then return jsonb_build_object('allowed',true); end if;
  select * into work from burrow_doodle_objects_v3 where id=p_id and owner_id=p_user and digest=p_digest and not deleting for update;
  if not found then return jsonb_build_object('error','doodle_object_unavailable'); end if;
  update burrow_doodle_receipts set archive_digest=p_digest where sender_id=p_user and command_id=p_id;
  insert into burrow_doodle_deliveries_v3(id,sender_id,recipient_id,pair_version,mode,has_photo,sent_at,expires_at)
    values(p_id,p_user,peer,p_pair,'live',p_has_photo,stamp,stamp+interval '30 days');
  update burrow_doodle_live_v3 set phase='closed',expires_at=stamp,board='{}',first_stroke=null where id=p_id;
  perform notify_doodle_live_v3(p_user,peer);
  return jsonb_build_object('id',p_id,'sentAt',receipt.sent_at);
end$$;

create function public.cleanup_doodle_live_v3() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare removed integer;
begin
  delete from burrow_doodle_room_presence_v3 where user_id in (
    select user_id from burrow_doodle_room_presence_v3 where expires_at<=now() limit 500 for update skip locked);
  update burrow_doodle_live_v3 set board='{}',first_stroke=null where id in (
    select id from burrow_doodle_live_v3 where expires_at<=now() and (board<>'{}' or first_stroke is not null)
      limit 200 for update skip locked);
  delete from burrow_doodle_live_v3 where id in (
    select id from burrow_doodle_live_v3 where expires_at+interval '24 hours'<=now() limit 200 for update skip locked);
  get diagnostics removed=row_count;
  return removed;
end$$;

create function public.close_doodle_live_pair_v3() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if tg_op='DELETE' or old.partner_user_id is distinct from new.partner_user_id then
    update burrow_doodle_live_v3 set phase='closed',expires_at=clock_timestamp(),board='{}',first_stroke=null
      where phase<>'closed' and ((sender_id=old.user_id and recipient_id=old.partner_user_id)
        or (sender_id=old.partner_user_id and recipient_id=old.user_id));
    if found then perform notify_doodle_live_v3(old.user_id,old.partner_user_id); end if;
  end if;
  return null;
end$$;
create trigger close_doodle_live_pair_v3 after delete or update of partner_user_id on public.pairings
  for each row execute function public.close_doodle_live_pair_v3();

create function public.doodle_live_topic_v3(p_user uuid,p_topic text) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select case when p_user is null or p_user is distinct from auth.uid()
    or p_topic !~ '^doodle-live:[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then false else
  exists(select 1 from burrow_doodle_live_v3 s where s.id=substring(p_topic from 13)::uuid
    and (s.sender_id=p_user or s.recipient_id=p_user) and s.phase='active' and s.expires_at>now()
    and burrow_pair_version_v1(s.sender_id,s.recipient_id)=s.pair_version
    and doodle_seat_valid_v3(s.sender_id,s.sender_seat,s.pair_version,now())
    and doodle_seat_valid_v3(s.recipient_id,s.recipient_seat,s.pair_version,now())) end
$$;
do $$begin
  if to_regclass('realtime.messages') is not null then
    execute $policy$create policy doodle_invites_own_v3 on realtime.messages for select to authenticated
      using (extension='broadcast' and realtime.topic()='doodle-invite:'||auth.uid()::text)$policy$;
    execute $policy$create policy doodle_live_receive_v3 on realtime.messages for select to authenticated
      using (extension='broadcast' and public.doodle_live_topic_v3(auth.uid(),realtime.topic()))$policy$;
    execute $policy$create policy doodle_live_send_v3 on realtime.messages for insert to authenticated
      with check (extension='broadcast' and public.doodle_live_topic_v3(auth.uid(),realtime.topic()))$policy$;
  end if;
end$$;

revoke all on function public.doodle_seat_valid_v3(uuid,uuid,text,timestamptz),public.notify_doodle_live_v3(uuid,uuid),
  public.block_reserved_doodle_replay_v3(),public.doodle_live_state_v3(public.burrow_doodle_live_v3,uuid,boolean),
  public.doodle_live_command_v3(uuid,text,uuid,uuid,text,jsonb),public.finish_doodle_live_v3(uuid,text,uuid,text,boolean,boolean),
  public.cleanup_doodle_live_v3(),public.close_doodle_live_pair_v3(),public.doodle_live_topic_v3(uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.doodle_live_topic_v3(uuid,text) to authenticated;
grant execute on function public.doodle_live_command_v3(uuid,text,uuid,uuid,text,jsonb),public.finish_doodle_live_v3(uuid,text,uuid,text,boolean,boolean),
  public.cleanup_doodle_live_v3() to service_role;
commit;
