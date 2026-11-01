-- Approved daily care: actual actor's phone economic calendar, four separate
-- daily actions. No historical rows, reward keys or committed receipts change.
-- Candidate only: requires separate production authorization.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';

-- Existing immutable daily ledger keys are also the once-per-day witness.
-- Even a wallet-cap delta=0 writes a ledger row. Legacy owner care had no
-- reward, so retain its actual completion as an independent witness too.
create function public.room_care_used_daily_v3(p_actor uuid,p_owner uuid,p_action text,p_day date)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from currency_ledger where user_id=p_actor and idempotency_key=
  (case p_action when 'leaf' then 'room-need-reward:food:' when 'fertilizer' then 'room-need-reward:water:'
   else 'room-care-reward:'||p_action||':' end)||p_day::text)
  or (p_actor=p_owner and p_action in('carrot','water')
   and economic_date_at_v2(p_actor,room_care_last_v2(p_owner,p_action))=p_day)
$$;

create or replace function public.room_care_state_v2(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;version text;owner uuid;actor uuid;kind text;last_at timestamptz;day date;
 rooms jsonb:='{}';states jsonb;used boolean;boundary timestamptz;
begin
 partner:=lock_burrow_pair(p_user_id);
 if not exists(select 1 from profiles where id=p_user_id) then return jsonb_build_object('error','profile_not_found');end if;
 version:=case when partner is not null then burrow_pair_version_v1(p_user_id,partner) end;
 foreach owner in array array[p_user_id,partner] loop
  if owner is null then continue;end if;
  states:='{}';
  foreach kind in array array['carrot','water','leaf','fertilizer'] loop
   -- Owner actions use the owner's day; helper actions use the actual helper's
   -- day. The two displayed playable actions in each room therefore always
   -- use the requesting actor's calendar, not the other phone's midnight.
   actor:=case when kind in('carrot','water') then owner
    when owner=p_user_id then partner else p_user_id end;
   last_at:=room_care_last_v2(owner,kind);
   used:=false;day:=null;boundary:=null;
   if actor is not null then
    perform economic_timezone_v1(actor);
    day:=economic_date_at_v2(actor);
    used:=coalesce(room_care_used_daily_v3(actor,owner,kind,day),false);
    if used then boundary:=(economic_calendar_state_v2(actor)->>'nextResetAt')::timestamptz;end if;
   end if;
   states:=states||jsonb_build_object(kind,jsonb_build_object('lastAt',last_at,'nextAt',boundary,
    'usedDate',case when used then day end,
    'lastEconomicDate',case when last_at is not null then economic_date_at_v2(owner,last_at) end));
  end loop;
  rooms:=rooms||jsonb_build_object(case when owner=p_user_id then 'own' else 'partner' end,states);
 end loop;
 return jsonb_build_object('version',2,'cadence','daily','actorId',p_user_id,'partnerId',partner,'pairVersion',version,
  'own',rooms->'own','partner',rooms->'partner');
end $$;

-- Narrow checked patch: preserve canonical locks, immutable receipt replay
-- BEFORE date/pair checks, wallet/quest attribution and every existing write.
do $migration$
declare original text;revised text;old_gate text;
begin
 select pg_get_functiondef('public.complete_room_care_v2(uuid,uuid,text,uuid,text,date,text)'::regprocedure) into original;
 old_gate:=$gate$last_at:=room_care_last_v2(p_owner_id,p_action);
 if last_at>now()-interval '12 hours' then return jsonb_build_object('error','care_cooldown','nextAt',last_at+interval '12 hours');end if;$gate$;
 if position('economic_date_at_v2(p_user_id)' in original)=0 or position(old_gate in original)=0
  or position($receipt$'coinReward',jsonb_build_object('key',reward_key,'amount',reward));$receipt$ in original)=0
  then raise exception 'Unexpected daily care migration baseline';end if;
 revised:=replace(original,old_gate,$gate$if public.room_care_used_daily_v3(p_user_id,p_owner_id,p_action,today) then
  return jsonb_build_object('error','care_cooldown','careCadence','daily','localDate',today,
   'nextAt',public.economic_calendar_state_v2(p_user_id)->>'nextResetAt');end if;$gate$);
 revised:=replace(revised,$receipt$'coinReward',jsonb_build_object('key',reward_key,'amount',reward));$receipt$,
  $receipt$'coinReward',jsonb_build_object('key',reward_key,'amount',reward),'careCadence','daily','localDate',today,
   'nextAt',public.economic_calendar_state_v2(p_user_id)->>'nextResetAt');$receipt$);
 execute revised;
end $migration$;

revoke all on function public.room_care_used_daily_v3(uuid,uuid,text,date) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
