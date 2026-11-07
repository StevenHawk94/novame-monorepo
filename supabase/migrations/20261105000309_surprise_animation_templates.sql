-- Approved ten fixed playback templates. Metadata only: preserve the existing
-- financial RPCs, media commit, shared Plus, retention, ACLs and notifications.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
-- Preserve the existing reader settings/ACL contract when replacing bodies.
create temporary table surprise309_previous_settings on commit drop as
 select oid::regprocedure::text signature,proconfig from pg_proc
 where pronamespace='public'::regnamespace and proname in
 ('burrow_surprise_history_v1','read_burrow_surprises_v1');
alter table public.burrow_surprises add column animation_id smallint not null default 0
 constraint burrow_surprise_animation_id_check check(animation_id between 0 and 9);

create function public.prepare_burrow_surprise_animation_v1(p_user uuid,p_partner uuid,p_version text,p_key uuid,p_frame text,p_duration integer,p_digest text,p_expected_price integer,p_animation_id integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare ticket jsonb; existing burrow_surprises%rowtype;
begin
 if p_animation_id is null or p_animation_id<0 or p_animation_id>9 then return jsonb_build_object('error','invalid_request');end if;
 -- Same lock order as the original writer; no extra per-wallet lock or queue.
 perform pg_advisory_xact_lock_shared(hashtextextended('burrow-shop-prices',0));
 perform lock_burrow_pair(p_user);
 select * into existing from burrow_surprises where sender_id=p_user and idempotency_key=p_key for update;
 if found and existing.animation_id<>p_animation_id then return jsonb_build_object('error','idempotency_conflict');end if;
 ticket:=prepare_burrow_surprise_v2(p_user,p_partner,p_version,p_key,p_frame,p_duration,p_digest,p_expected_price);
 -- Even a definitive insufficient-balance response can leave the original
 -- immutable prepared ticket. Bind its metadata without changing its receipt.
 update burrow_surprises set animation_id=p_animation_id where sender_id=p_user
  and idempotency_key=p_key and digest=p_digest;
 if ticket->>'error' is not null then return ticket;end if;
 return ticket;
end $$;
revoke all on function public.prepare_burrow_surprise_animation_v1(uuid,uuid,text,uuid,text,integer,text,integer,integer) from public,anon,authenticated;
grant execute on function public.prepare_burrow_surprise_animation_v1(uuid,uuid,text,uuid,text,integer,text,integer,integer) to service_role;

create function public.pay_burrow_surprise_animation_v1(p_user uuid,p_partner uuid,p_version text,p_key uuid,p_frame text,p_duration integer,p_digest text,p_expected_price integer,p_animation_id integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare ticket jsonb; existing burrow_surprises%rowtype;
begin
 if p_animation_id is null or p_animation_id<0 or p_animation_id>9 then return jsonb_build_object('error','invalid_request');end if;
 -- Same lock order as the original writer; no extra per-wallet lock or queue.
 perform pg_advisory_xact_lock_shared(hashtextextended('burrow-shop-prices',0));
 perform lock_burrow_pair(p_user);
 select * into existing from burrow_surprises where sender_id=p_user and idempotency_key=p_key for update;
 if found and existing.animation_id<>p_animation_id then return jsonb_build_object('error','idempotency_conflict');end if;
 ticket:=pay_burrow_surprise_v1(p_user,p_partner,p_version,p_key,p_frame,p_duration,p_digest,p_expected_price);
 -- Even a definitive insufficient-balance response can leave the original
 -- immutable prepared ticket. Bind its metadata without changing its receipt.
 update burrow_surprises set animation_id=p_animation_id where sender_id=p_user
  and idempotency_key=p_key and digest=p_digest;
 if ticket->>'error' is not null then return ticket;end if;
 return ticket;
end $$;
revoke all on function public.pay_burrow_surprise_animation_v1(uuid,uuid,text,uuid,text,integer,text,integer,integer) from public,anon,authenticated;
grant execute on function public.pay_burrow_surprise_animation_v1(uuid,uuid,text,uuid,text,integer,text,integer,integer) to service_role;

-- Same authorized, retention-filtered rows; add only the display identifier.
create or replace function public.burrow_surprise_history_v1(p_user uuid,p_direction text,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;version text;items jsonb;more boolean;last_item jsonb;entitled boolean;
begin
 if p_direction is null or p_direction not in('received','sent') or (p_before is null)<>(p_before_id is null)
 then return jsonb_build_object('error','invalid_request');end if;
 partner:=lock_burrow_pair(p_user);
 if partner is null then return jsonb_build_object('items','[]'::jsonb,'nextCursor',null);end if;
 version:=burrow_pair_version_v1(p_user,partner);entitled:=burrow_has_plus_v1(p_user);
 perform refresh_surprise_retention_v1(p_user,partner,version);
 select coalesce(jsonb_agg(to_jsonb(s) order by s.sent_at desc,s.id desc),'[]'::jsonb) into items from(
  select id,sender_id,recipient_id,frame,duration_ms,sent_at,opened_at,animation_id from visible_surprise_history_v1(p_user,partner,version)
  where ((p_direction='sent' and sender_id=p_user) or(p_direction='received' and recipient_id=p_user))
   and (p_before is null or(sent_at,id)<(p_before,p_before_id)) order by sent_at desc,id desc limit 21
 ) s;
 more:=jsonb_array_length(items)>20;if more then items:=items-20;end if;last_item:=items->19;
 return jsonb_build_object('items',items,'nextCursor',case when more then jsonb_build_object('sentAt',last_item->>'sent_at','id',last_item->>'id') else null end,
  'historyLimit',case when entitled then null else 5 end);
end $$;
create or replace function public.read_burrow_surprises_v1(p_user uuid,p_id uuid default null,p_open boolean default false)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;version text;item burrow_surprises%rowtype;items jsonb;
begin
 partner:=lock_burrow_pair(p_user);if partner is null then return jsonb_build_object('items','[]'::jsonb);end if;
 version:=burrow_pair_version_v1(p_user,partner);perform refresh_surprise_retention_v1(p_user,partner,version);
 if p_id is not null then
  select * into item from visible_surprise_history_v1(p_user,partner,version) where id=p_id;
  if not found then return jsonb_build_object('error','not_found');end if;
  if p_open and item.recipient_id=p_user then update burrow_surprises set opened_at=coalesce(opened_at,now()) where id=p_id;end if;
  return jsonb_build_object('photoPath',item.photo_path,'audioPath',item.audio_path);
 end if;
 select coalesce(jsonb_agg(to_jsonb(s) order by s.sent_at desc,s.id desc),'[]'::jsonb) into items from(
  select id,sender_id,recipient_id,frame,duration_ms,sent_at,opened_at,animation_id from visible_surprise_history_v1(p_user,partner,version)
  order by sent_at desc,id desc limit 100
 ) s;
 return jsonb_build_object('items',items,'historyLimit',case when burrow_has_plus_v1(p_user) then null else 5 end);
end $$;

do $restore_settings$
declare f record;setting text;setting_name text;setting_value text;previous_value text;
begin
 for f in select * from surprise309_previous_settings loop
  execute format('alter function %s reset all',f.signature);
  foreach setting in array coalesce(f.proconfig,array[]::text[]) loop
   setting_name:=split_part(setting,'=',1);
   setting_value:=substr(setting,length(setting_name)+2);
   previous_value:=current_setting(setting_name,true);
   perform set_config(setting_name,setting_value,true);
   execute format('alter function %s set %I from current',f.signature,setting_name);
   perform set_config(setting_name,previous_value,true);
  end loop;
 end loop;
end $restore_settings$;
notify pgrst,'reload schema';
commit;
