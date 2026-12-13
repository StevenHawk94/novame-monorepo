begin;
create table public.burrow_onboarding_gifts (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 toy_id text references public.catalog_items(stable_id),
 surprise_key uuid
);
alter table public.burrow_onboarding_gifts enable row level security;
revoke all on public.burrow_onboarding_gifts from public,anon,authenticated;
create function public.register_burrow_onboarding_gifts() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into burrow_onboarding_gifts(owner_id) values(new.id);
 return new;
end $$;
revoke all on function public.register_burrow_onboarding_gifts() from public,anon,authenticated;
create trigger register_onboarding_gifts after insert on public.profiles for each row execute function public.register_burrow_onboarding_gifts();

create function public.claim_burrow_starter_plushie(p_user uuid,p_toy text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare chosen text;
begin
 if p_toy is null or p_toy not in ('burrow_art_couple_dolls_22',
 'shop:couple_dolls:681d7b3a-ec5d-496c-a5cd-6302a02ac92e',
 'shop:couple_dolls:bef1b9d3-9d3e-438f-84c6-15114065adc6',
 'shop:couple_dolls:993f5c53-154d-4d08-9a2b-213007eeb101',
 'shop:couple_dolls:c79e8aa0-b210-4e91-b2fb-fb2e1dbda4aa',
 'shop:couple_dolls:695e456d-7e9e-4368-b5f3-349a4ee356bf',
 'burrow_art_couple_dolls_11',
 'shop:couple_dolls:5454355d-aaa0-421c-80f8-cd62eed2d28d') then return jsonb_build_object('error','invalid_request'); end if;
 if not exists(select 1 from burrow_onboarding_gifts where owner_id=p_user) then return jsonb_build_object('error','ineligible'); end if;
 perform activate_personal_room_v1(p_user);
 perform lock_burrow_inventory(p_user,p_user);
 select toy_id into chosen from burrow_onboarding_gifts where owner_id=p_user for update;
 if not found then return jsonb_build_object('error','ineligible'); end if;
 if chosen is not null then return jsonb_build_object('toyId',chosen); end if;
 insert into user_inventory(owner_id,item_id,source) values(p_user,p_toy,'starter') on conflict(owner_id,item_id) do nothing;
 insert into room_loadouts(room_type,owner_id,slot,item_id,updated_by) values('home',p_user,'couple_doll',p_toy,p_user)
 on conflict(owner_id,slot) where room_type='home' do update set item_id=excluded.item_id,updated_at=now(),updated_by=p_user
 where room_loadouts.item_id='placeholder_couple_dolls_01';
 update burrow_onboarding_gifts set toy_id=p_toy where owner_id=p_user;
 return jsonb_build_object('toyId',p_toy);
end $$;

alter table public.burrow_surprises add column onboarding_gift boolean not null default false;
alter table public.burrow_surprises drop constraint burrow_surprises_price_paid_check;
alter table public.burrow_surprises add constraint burrow_surprises_price_paid_check check (
 (not onboarding_gift and price_paid between 1 and 1000000) or
 (onboarding_gift and price_paid=0 and frame='head_pov_you_miss_me' and animation_id=17 and paid_at is null)
);
create function public.prepare_onboarding_surprise(p_user uuid,p_partner uuid,p_version text,p_key uuid,p_frame text,p_duration integer,p_digest text,p_expected_price integer,p_animation_id integer)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; gift burrow_onboarding_gifts%rowtype; item burrow_surprises%rowtype; prefix text;
begin
 partner:=lock_burrow_pair(p_user);
 if partner is null or partner is distinct from p_partner or p_version is null or p_version is distinct from burrow_pair_version_v1(p_user,partner)
 then return jsonb_build_object('error','pair_changed'); end if;
 if p_frame is distinct from 'head_pov_you_miss_me' or p_animation_id is distinct from 17 or p_duration is null or p_duration not between 10000 and 60000
 or p_key is null or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or p_expected_price is not null then return jsonb_build_object('error','invalid_request'); end if;
 select * into gift from burrow_onboarding_gifts where owner_id=p_user for update;
 if not found or gift.toy_id is null then return jsonb_build_object('error','ineligible'); end if;
 select * into item from burrow_surprises where sender_id=p_user and idempotency_key=p_key for update;
 if found then
  if not item.onboarding_gift or item.digest<>p_digest or item.pair_version<>p_version or item.recipient_id<>partner or item.duration_ms<>p_duration then return jsonb_build_object('error','idempotency_conflict'); end if;
  if item.expired_at is not null then return jsonb_build_object('error','draft_expired'); end if;
 else
  if not burrow_pair_economy_allowed_v1(p_user,partner) then return jsonb_build_object('error','economic_domain_mismatch'); end if;
  if gift.surprise_key is not null then return jsonb_build_object('error','already_claimed'); end if;
  prefix:=p_user::text||'/'||p_key::text;
  insert into burrow_surprises(sender_id,recipient_id,pair_version,frame,animation_id,duration_ms,digest,idempotency_key,photo_path,audio_path,price_paid,onboarding_gift)
   values(p_user,partner,p_version,p_frame,17,p_duration,p_digest,p_key,prefix||'/face.webp',prefix||'/voice.m4a',0,true) returning * into item;
  update burrow_onboarding_gifts set surprise_key=p_key where owner_id=p_user;
 end if;
 return jsonb_build_object('id',item.id,'photoPath',item.photo_path,'audioPath',item.audio_path,'committed',item.sent_at is not null);
end $$;
create function public.set_burrow_anniversary(p_user uuid,p_partner uuid,p_version text,p_date date) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;
begin
 partner:=lock_burrow_pair(p_user);
 if partner is null or partner is distinct from p_partner or p_version is null or p_version is distinct from burrow_pair_version_v1(p_user,partner) then return jsonb_build_object('error','pair_changed'); end if;
 if p_date is null or p_date<date '1900-01-01' or p_date>current_date+1 then return jsonb_build_object('error','invalid_request'); end if;
 update pairings set relationship_since=p_date where (user_id=p_user and partner_user_id=partner) or (user_id=partner and partner_user_id=p_user);
 return jsonb_build_object('relationshipSince',p_date);
end $$;

-- Keep the installed economic-domain/temporary-pair admission checks for ordinary orders.
do $patch$
declare original text; revised text;
begin
 original:=pg_get_functiondef('public.complete_burrow_surprise_v1(uuid,uuid)'::regprocedure);
 revised:=replace(original,'if item.paid_at is null then','if item.paid_at is null and not item.onboarding_gift then');
 if revised=original or strpos(revised,'-- A paid order')=0 then raise exception 'Unexpected Surprise settlement contract'; end if;
 revised:=replace(revised,'-- A paid order', 'if item.onboarding_gift and not burrow_pair_economy_allowed_v1(p_user,partner) then return jsonb_build_object(''error'',''economic_domain_mismatch''); end if; -- A paid order');
 execute revised;
end $patch$;
revoke all on function public.claim_burrow_starter_plushie(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_burrow_starter_plushie(uuid,text) to service_role;
revoke all on function public.prepare_onboarding_surprise(uuid,uuid,text,uuid,text,integer,text,integer,integer) from public,anon,authenticated;
grant execute on function public.prepare_onboarding_surprise(uuid,uuid,text,uuid,text,integer,text,integer,integer) to service_role;
revoke all on function public.set_burrow_anniversary(uuid,uuid,text,date) from public,anon,authenticated;
grant execute on function public.set_burrow_anniversary(uuid,uuid,text,date) to service_role;
commit;
