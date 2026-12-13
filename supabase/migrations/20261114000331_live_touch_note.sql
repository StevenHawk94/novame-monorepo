-- Touch Note v6. Reuse the inbox, quota receipts, pruning and notification outbox.
begin;
set local lock_timeout='5s';

create table public.plushie_touch_live_clients(
 user_id uuid primary key references profiles(id) on delete cascade,
 last_seen timestamptz not null
);
create table public.plushie_touch_live_batches(
 message_id uuid not null references plushie_touch_messages(id) on delete cascade,
 first_seq integer not null check(first_seq between 0 and 998),
 beats jsonb not null,
 primary key(message_id,first_seq)
);
alter table public.plushie_touch_live_clients enable row level security;
alter table public.plushie_touch_live_batches enable row level security;
revoke all on public.plushie_touch_live_clients,public.plushie_touch_live_batches from public,anon,authenticated,service_role;

-- v5 clients cannot read or mark a v6 message. Filter before applying LIMIT.
do $legacy$
declare spec record; original text;
begin
 for spec in select * from (values
 ('plushie_touch_state_v5(uuid,text)','(m.recipient_id=p_user and m.sender_id=partner)',
  '(m.recipient_id=p_user and m.sender_id=partner and (m.clip->>''version'')::int<=5)'),
 ('read_plushie_touch_v5(uuid,text,uuid,boolean)','(recipient_id=p_user and sender_id=partner)',
  '(recipient_id=p_user and sender_id=partner and (clip->>''version'')::int<=5)')
 ) as v(signature,needle,replacement) loop
  original:=pg_get_functiondef(('public.'||spec.signature)::regprocedure);
  if (length(original)-length(replace(original,spec.needle,'')))/length(spec.needle)<>1 then
   raise exception 'Unexpected Touch Note reader %',spec.signature;
  end if;
  execute replace(original,spec.needle,spec.replacement);
 end loop;
end $legacy$;

create function public.touch_live_beats_valid(p_beats jsonb) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
declare beat jsonb; at_ms integer; action integer; strength integer; rub integer; previous integer:=-1;
begin
 if jsonb_typeof(p_beats) is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_beats) not between 1 and 64 then return false; end if;
 for beat in select value from jsonb_array_elements(p_beats) loop
  if jsonb_typeof(beat) is distinct from 'array' then return false; end if;
  if jsonb_array_length(beat)<>4 or exists(select 1 from jsonb_array_elements(beat) v
    where jsonb_typeof(v)<>'number' or v::text!~'^[0-9]{1,5}$') then return false; end if;
  at_ms:=(beat->>0)::integer; action:=(beat->>1)::integer; strength:=(beat->>2)::integer; rub:=(beat->>3)::integer;
  if at_ms<previous or at_ms>=60000 or action>3 or strength>1 or (strength=1 and action<>0)
   or (case when action=1 then rub not between 1 and at_ms else rub<>0 end) then return false; end if;
  previous:=at_ms;
 end loop;
 return true;
end $$;

create function public.touch_live_signal(p_user uuid,p_id uuid,p_event text) returns void
language plpgsql set search_path=public,pg_temp as $$
begin
 if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
  begin
   perform realtime.send(jsonb_build_object('id',p_id),p_event,'burrow:'||p_user::text,true);
  exception when others then null;
  end;
 end if;
end $$;

-- Lock only the relationship for each stream read/write. Session creation
-- still uses the existing pair/commerce lock and consumes quota atomically.
create function public.touch_live_partner(p_user uuid,p_pair text) returns uuid
language plpgsql set search_path=public,pg_temp as $$
declare partner uuid;
begin
 select partner_user_id into partner from pairings where user_id=p_user;
 if partner is null then return null; end if;
 perform 1 from pairings where user_id in(p_user,partner) order by user_id for share;
 if not exists(select 1 from pairings where user_id=p_user and partner_user_id=partner)
  or not exists(select 1 from pairings where user_id=partner and partner_user_id=p_user)
  or burrow_pair_version_v1(p_user,partner) is distinct from p_pair then return null; end if;
 return partner;
end $$;

create function public.touch_live_state_v6(p_user uuid,p_pair text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare base jsonb; partner uuid; live_allowed boolean; day date; stamp timestamptz:=clock_timestamp();
begin
 base:=plushie_touch_state_v5(p_user,p_pair);
 if base?'error' then return base; end if;
 partner:=(base->>'partnerId')::uuid; day:=(base->>'localDate')::date;
 insert into plushie_touch_live_clients values(p_user,stamp) on conflict(user_id) do nothing;
 if found then
  perform touch_live_signal(partner,p_user,'plushie_touch_changed');
 else
  update plushie_touch_live_clients set last_seen=stamp
   where user_id=p_user and last_seen<stamp-interval '1 hour';
 end if;
 live_allowed:=exists(select 1 from plushie_touch_live_clients where user_id=partner and last_seen>stamp-interval '30 days');
 return base||jsonb_build_object(
  'liveEnabled',live_allowed,'liveRemaining',case when not live_allowed then null else
   (not exists(select 1 from plushie_touch_sends where user_id=p_user and
    local_date between (case when (base->>'sendHasPlus')::boolean then day else date_trunc('week',day::timestamp)::date end) and day))::integer end,
  'liveActive', (select jsonb_build_object('id',m.id,'createdAt',m.created_at,'readAt',m.read_at)
   from plushie_touch_messages m where m.recipient_id=p_user and m.sender_id=partner and m.pair_version=p_pair
   and m.clip->>'version'='6' and stamp<m.created_at+interval '68 seconds'
   order by m.created_at desc,m.id desc limit 1),
  'items',coalesce((select jsonb_agg(to_jsonb(v) order by created_at desc,id desc) from (
   select m.id,m.sender_id,m.recipient_id,m.pair_version,m.toy_id,m.created_at,m.expires_at,m.read_at,
    case when m.clip->>'version'<>'6' then (m.clip->>'touches')::int end touches,
    (m.clip->>'version')::int clip_version,
    case when m.clip->>'version'='6' then (
     select jsonb_build_array(coalesce(sum((beat->>3)::int),0),
      count(*) filter(where beat->>1='0'),count(*) filter(where beat->>1='2'),count(*) filter(where beat->>1='3'))
     from plushie_touch_live_batches b cross join lateral jsonb_array_elements(b.beats) e(beat)
     where b.message_id=m.id
    ) when m.clip->>'version' in ('4','5') then (
     select jsonb_build_array(coalesce(sum((beat->>3)::int) filter(where beat->>1='7'),0),
      count(*) filter(where beat->>1 in ('6','8')),count(*) filter(where beat->>1='4'),count(*) filter(where beat->>1='5'))
     from jsonb_array_elements(m.clip->'events') e(beat)
    ) end flavor_points
   from plushie_touch_messages m where m.recipient_id=p_user and m.sender_id=partner and m.pair_version=p_pair
   and (m.clip->>'version'<>'6' or stamp>=m.created_at+interval '68 seconds')
   order by m.created_at desc,m.id desc limit 10
  ) v),'[]'::jsonb));
end $$;

create function public.touch_live_start_v6(p_user uuid,p_pair text,p_id uuid,p_toy text,p_photo uuid,p_beats jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; plus boolean; day date; stamp timestamptz; digest text; old plushie_touch_sends%rowtype; receipt jsonb;
begin
 partner:=lock_burrow_pair(p_user);
 if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair then return jsonb_build_object('error','pair_changed'); end if;
 if p_id is null or p_toy is null or p_photo is null or not touch_live_beats_valid(p_beats) or jsonb_array_length(p_beats)<>1
  or (p_beats->0->>0)::int<>0 or (p_beats->0->>1)::int=1 or (p_beats->0->>2)::int<>0 then return jsonb_build_object('error','invalid_request'); end if;
 perform pg_advisory_xact_lock(hashtextextended('plushie-touch:'||least(p_user,partner)::text,0));
 perform pg_advisory_xact_lock(hashtextextended('plushie-touch:'||greatest(p_user,partner)::text,0));
 digest:=md5(jsonb_build_array('live',partner,p_pair,p_toy,p_photo,p_beats)::text);
 select * into old from plushie_touch_sends where user_id=p_user and command_key=p_id;
 if found then
  if old.request_hash<>digest then return jsonb_build_object('error','idempotency_conflict'); end if;
  return old.receipt;
 end if;
 stamp:=clock_timestamp();
 if (select count(*) from plushie_touch_live_clients where user_id in(p_user,partner) and last_seen>stamp-interval '30 days')<>2 then return jsonb_build_object('error','live_unavailable'); end if;
 if not burrow_pair_economy_allowed_v1(p_user,partner) and not plushie_touch_test_pair_allowed_v1(p_user,partner,p_pair) then
  return jsonb_build_object('error','economic_domain_conflict');
 end if;
 plus:=burrow_has_plus_v1(p_user);
 day:=economic_date_at_v2(p_user,stamp);
 if exists(select 1 from plushie_touch_sends where user_id=p_user and
  local_date between (case when plus then day else date_trunc('week',day::timestamp)::date end) and day) then
  return jsonb_build_object('error','touch_quota_used');
 end if;
 if exists(select 1 from plushie_touch_messages where sender_id=p_user and pair_version=p_pair and clip->>'version'='6'
   and created_at>stamp-interval '68 seconds') then return jsonb_build_object('error','touch_pending'); end if;
 if not personal_burrow_toy_photo_target_allowed_v1(p_user,p_user,p_toy,partner)
  or not exists(select 1 from room_photos where id=p_photo and owner_id=p_user and kind='doll' and toy_id=p_toy)
  then return jsonb_build_object('error','touch_toy_unavailable'); end if;
 -- This note contains no coordinates, photo reference or asset snapshot.
 insert into plushie_touch_messages(id,sender_id,recipient_id,pair_version,toy_id,asset_snapshot,clip,created_at)
 values(p_id,p_user,partner,p_pair,p_toy,'{}',jsonb_build_object('version',6),stamp);
 insert into plushie_touch_live_batches values(p_id,0,p_beats);
 receipt:=jsonb_build_object('id',p_id,'recipientId',partner,'pairVersion',p_pair,'startedAt',stamp,'endsAt',stamp+interval '60 seconds');
 insert into plushie_touch_sends(user_id,command_key,local_date,request_hash,receipt) values(p_user,p_id,day,digest,receipt);
 perform prune_plushie_touch_v1(partner);
 insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
 values(partner,'plushie-touch:'||p_id,'plushie_touch',jsonb_build_object('messageId',p_id,'senderId',p_user,'pairVersion',p_pair,'live',true),stamp+interval '1 day')
 on conflict do nothing;
 perform touch_live_signal(partner,p_id,'plushie_touch_live_started');
 return receipt;
end $$;

-- Receipt recovery never creates a session or consumes quota.
create function public.touch_live_receipt_v6(p_user uuid,p_pair text,p_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; recovered jsonb;
begin
 partner:=touch_live_partner(p_user,p_pair);
 if partner is null then return jsonb_build_object('error','pair_changed'); end if;
 select receipt into recovered from plushie_touch_sends
 where user_id=p_user and command_key=p_id and receipt->>'recipientId'=partner::text and receipt->>'pairVersion'=p_pair and receipt?'endsAt';
 return recovered;
end $$;

create function public.touch_live_append_v6(p_user uuid,p_pair text,p_id uuid,p_first integer,p_beats jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;m plushie_touch_messages%rowtype;b plushie_touch_live_batches%rowtype;next_seq integer;elapsed integer;
begin
 if p_first is null or p_first<1 or not touch_live_beats_valid(p_beats) or p_first>999-jsonb_array_length(p_beats) then
  return jsonb_build_object('error','invalid_request'); end if;
 partner:=touch_live_partner(p_user,p_pair);
 if partner is null then return jsonb_build_object('error','pair_changed'); end if;
 select * into m from plushie_touch_messages where id=p_id and sender_id=p_user and recipient_id=partner
  and pair_version=p_pair and clip->>'version'='6' for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 select * into b from plushie_touch_live_batches where message_id=p_id and first_seq=p_first;
 if found then
  if b.beats<>p_beats then return jsonb_build_object('error','idempotency_conflict'); end if;
  return jsonb_build_object('next',p_first+jsonb_array_length(p_beats));
 end if;
 elapsed:=floor(extract(epoch from clock_timestamp()-m.created_at)*1000);
 if elapsed>=68000 then return jsonb_build_object('error','touch_period_expired'); end if;
 select * into strict b from plushie_touch_live_batches where message_id=p_id order by first_seq desc limit 1;
 next_seq:=b.first_seq+jsonb_array_length(b.beats);
 if p_first<>next_seq then return jsonb_build_object('error','touch_sequence_changed'); end if;
 if (p_beats->0->>0)::int<(b.beats->(-1)->>0)::int or (p_beats->(-1)->>0)::int>elapsed+1500
  then return jsonb_build_object('error','invalid_request'); end if;
 insert into plushie_touch_live_batches values(p_id,p_first,p_beats);
 perform touch_live_signal(partner,p_id,'plushie_touch_live_batch');
 return jsonb_build_object('next',p_first+jsonb_array_length(p_beats));
end $$;

create function public.touch_live_read_v6(p_user uuid,p_pair text,p_id uuid,p_from integer,p_seen boolean default false)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;m plushie_touch_messages%rowtype;stamp timestamptz;beats jsonb;next_seq integer;
begin
 if p_from is null or p_from not between 0 and 999 then return jsonb_build_object('error','invalid_request'); end if;
 partner:=touch_live_partner(p_user,p_pair);
 if partner is null then return jsonb_build_object('error','pair_changed'); end if;
 select * into m from plushie_touch_messages where id=p_id and recipient_id=p_user and sender_id=partner
  and pair_version=p_pair and clip->>'version'='6';
 if found and exists(
  select 1 from plushie_touch_messages newer where newer.recipient_id=p_user and newer.sender_id=partner
   and newer.pair_version=p_pair and (newer.created_at,newer.id)>(m.created_at,m.id)
  offset case when burrow_has_plus_v1(p_user) and burrow_pair_economy_allowed_v1(partner,p_user) then 9 else 0 end
 ) then return jsonb_build_object('error','not_found'); end if;
 if not found then return jsonb_build_object('error','not_found'); end if;
 stamp:=clock_timestamp();
 if p_seen and m.read_at is null then
  update plushie_touch_messages set read_at=coalesce(read_at,stamp) where id=p_id returning read_at into m.read_at;
  perform touch_live_signal(p_user,p_id,'plushie_touch_changed');
 end if;
 select coalesce(jsonb_agg(e.beat order by b.first_seq,e.ord) filter(where b.first_seq+e.ord>p_from),'[]'),
  coalesce(max(b.first_seq+e.ord),0) into beats,next_seq
 from plushie_touch_live_batches b cross join lateral jsonb_array_elements(b.beats) with ordinality as e(beat,ord)
 where b.message_id=p_id and (p_from=0 or b.first_seq+jsonb_array_length(b.beats)>p_from);
 return jsonb_build_object('id',p_id,'startedAt',m.created_at,'endsAt',m.created_at+interval '60 seconds',
  'serverNow',stamp,'readAt',m.read_at,'status',case when stamp<m.created_at+interval '60 seconds' then 'live'
   when stamp<m.created_at+interval '68 seconds' then 'settling' else 'complete' end,'beats',beats,'next',greatest(p_from,next_seq));
end $$;

create function public.touch_live_push_context_v6(p_user uuid,p_id uuid,p_pair text,p_queued timestamptz) returns jsonb
language sql security definer set search_path=public,pg_temp as $$
 select coalesce((select jsonb_build_object('allowed',true,'touchVersion',6,'partnerName',p.display_name)
 from plushie_touch_messages m join profiles p on p.id=m.sender_id
 where m.id=p_id and m.recipient_id=p_user and m.clip->>'version'='6' and m.pair_version=p_pair
  and m.read_at is null and p_pair=burrow_pair_version_v1(p_user,m.sender_id)
  and exists(select 1 from pairings where user_id=p_user and partner_user_id=m.sender_id)
  and exists(select 1 from pairings where user_id=m.sender_id and partner_user_id=p_user)
  and notification_category_enabled_v1(p_user,'plushie_touch')
  and p_queued>=coalesce(notification_event_since_v1(p_user,'plushie_touch'),p_queued)),jsonb_build_object('allowed',false))
$$;

revoke all on function public.touch_live_partner(uuid,text),public.touch_live_signal(uuid,uuid,text),public.touch_live_beats_valid(jsonb),
 public.touch_live_state_v6(uuid,text),public.touch_live_start_v6(uuid,text,uuid,text,uuid,jsonb),
 public.touch_live_receipt_v6(uuid,text,uuid),public.touch_live_append_v6(uuid,text,uuid,integer,jsonb),public.touch_live_read_v6(uuid,text,uuid,integer,boolean),
 public.touch_live_push_context_v6(uuid,uuid,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.touch_live_state_v6(uuid,text),public.touch_live_start_v6(uuid,text,uuid,text,uuid,jsonb),
 public.touch_live_receipt_v6(uuid,text,uuid),public.touch_live_append_v6(uuid,text,uuid,integer,jsonb),public.touch_live_read_v6(uuid,text,uuid,integer,boolean),
 public.touch_live_push_context_v6(uuid,uuid,text,timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
