-- Compatible archive sealing for live Touch Notes. Existing v6 callers keep their original wire format.
begin;
set local lock_timeout='5s';

create function public.touch_live_start_sealing_v6(p_user uuid,p_pair text,p_id uuid,p_toy text,p_photo uuid,p_beats jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare accepted jsonb;
begin
 accepted:=touch_live_start_v6(p_user,p_pair,p_id,p_toy,p_photo,p_beats);
 if accepted?'error' or accepted?'sealsArchive' then return accepted; end if;
 update plushie_touch_messages set clip=clip||'{"sealArchive":true}'::jsonb where id=p_id
  and sender_id=p_user and pair_version=p_pair and clip->>'version'='6'
  and clock_timestamp()<created_at+interval '68 seconds';
 if not found then return accepted; end if;
 accepted:=accepted||'{"sealsArchive":true}'::jsonb;
 update plushie_touch_sends set receipt=accepted where user_id=p_user and command_key=p_id;
 return accepted;
end $$;

create function public.touch_live_seal_v6(p_user uuid,p_pair text,p_id uuid,p_total integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;m plushie_touch_messages%rowtype;stored integer;last_seq integer;
begin
 if p_total is null or p_total not between 1 and 999 then return jsonb_build_object('error','invalid_request'); end if;
 partner:=touch_live_partner(p_user,p_pair);
 if partner is null then return jsonb_build_object('error','pair_changed'); end if;
 select * into m from plushie_touch_messages where id=p_id and sender_id=p_user and recipient_id=partner
  and pair_version=p_pair and clip->>'version'='6' and clip?'sealArchive' for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if m.clip?'finalBeatCount' then
  if (m.clip->>'finalBeatCount')::int<>p_total then return jsonb_build_object('error','idempotency_conflict'); end if;
  return jsonb_build_object('total',p_total);
 end if;
 if clock_timestamp()>=m.created_at+interval '68 seconds' then return jsonb_build_object('error','touch_period_expired'); end if;
 select coalesce(sum(jsonb_array_length(beats)),0),coalesce(max(first_seq+jsonb_array_length(beats)),0)
  into stored,last_seq from plushie_touch_live_batches where message_id=p_id;
 if stored<>p_total or last_seq<>p_total then return jsonb_build_object('error','touch_sequence_changed'); end if;
 update plushie_touch_messages set clip=clip||jsonb_build_object('finalBeatCount',p_total) where id=p_id;
 perform touch_live_signal(partner,p_id,'plushie_touch_live_batch');
 return jsonb_build_object('total',p_total);
end $$;

create or replace function public.touch_live_append_v6(p_user uuid,p_pair text,p_id uuid,p_first integer,p_beats jsonb) returns jsonb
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
 if m.clip?'finalBeatCount' then return jsonb_build_object('error','touch_period_expired'); end if;
 if elapsed>=68000 then return jsonb_build_object('error','touch_period_expired'); end if;
 select * into strict b from plushie_touch_live_batches where message_id=p_id order by first_seq desc limit 1;
 next_seq:=b.first_seq+jsonb_array_length(b.beats);
 if p_first<>next_seq then return jsonb_build_object('error','touch_sequence_changed'); end if;
 if (p_beats->0->>0)::int<(b.beats->(-1)->>0)::int then return jsonb_build_object('error','invalid_request'); end if;
 if (p_beats->(-1)->>0)::int>elapsed+1500 then
  return jsonb_build_object('error',case when m.clip?'sealArchive' then 'touch_batch_early' else 'invalid_request' end);
 end if;
 insert into plushie_touch_live_batches values(p_id,p_first,p_beats);
 perform touch_live_signal(partner,p_id,'plushie_touch_live_batch');
 return jsonb_build_object('next',p_first+jsonb_array_length(p_beats));
end $$;

create or replace function public.touch_live_read_v6(p_user uuid,p_pair text,p_id uuid,p_from integer,p_seen boolean default false)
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
 -- Wait for any accepted last append/seal before publishing an immutable result.
 -- A live delta may be stale until the next pull, a terminal snapshot must not be.
 if stamp>=m.created_at+interval '68 seconds' then
  select * into m from plushie_touch_messages where id=p_id for update;
  if not found then return jsonb_build_object('error','not_found'); end if;
  stamp:=clock_timestamp();
 end if;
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
   when not (m.clip?'finalBeatCount') and stamp<m.created_at+interval '68 seconds' then 'settling' else 'complete' end,
  'beats',beats,'next',greatest(p_from,next_seq)) ||
  case when m.clip?'finalBeatCount' then jsonb_build_object('archive','sealed','total',(m.clip->>'finalBeatCount')::int)
       when stamp>=m.created_at+interval '68 seconds' then
        jsonb_build_object('archive',case when m.clip?'sealArchive' then 'partial' else 'legacy' end)
       else '{}'::jsonb end;
end $$;

revoke all on function public.touch_live_start_sealing_v6(uuid,text,uuid,text,uuid,jsonb),
 public.touch_live_seal_v6(uuid,text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.touch_live_start_sealing_v6(uuid,text,uuid,text,uuid,jsonb),
 public.touch_live_seal_v6(uuid,text,uuid,integer) to service_role;
notify pgrst,'reload schema';
commit;
