-- Local candidate, user approved: Free latest five PER DIRECTION; latest five
-- always survive. Excess media gets a thirty-day Plus recovery window starting
-- when it first becomes excess. Financial rows/receipts are never deleted.
begin;
set local lock_timeout='5s';set local statement_timeout='60s';
-- Replacing the three existing service functions must preserve their reviewed
-- per-function settings, including the original search_path.
create temporary table surprise307_previous_settings on commit drop as
 select oid::regprocedure::text signature,proconfig from pg_proc
 where pronamespace='public'::regnamespace and proname in
 ('burrow_surprise_history_v1','read_burrow_surprises_v1','collect_surprise_garbage_v1');
alter table public.burrow_surprises add column history_overflow_at timestamptz;
alter table public.burrow_surprises add column history_deleted_at timestamptz;
create index burrow_surprise_history_cleanup on public.burrow_surprises(history_overflow_at,id)
 where history_overflow_at is not null and history_deleted_at is null;
create table public.burrow_surprise_retention_scopes(
 pair_low uuid not null references public.profiles(id) on delete cascade,pair_high uuid not null references public.profiles(id) on delete cascade,pair_version text not null,
 checked_at timestamptz not null default '-infinity',was_plus boolean,
 primary key(pair_low,pair_high,pair_version),check(pair_low<pair_high)
);
create table public.burrow_surprise_plus_resets(user_id uuid primary key references public.profiles(id) on delete cascade,gained_at timestamptz not null);
alter table public.burrow_surprise_retention_scopes enable row level security;
alter table public.burrow_surprise_plus_resets enable row level security;
revoke all on public.burrow_surprise_retention_scopes,public.burrow_surprise_plus_resets from public,anon,authenticated;
grant all on public.burrow_surprise_retention_scopes,public.burrow_surprise_plus_resets to service_role;
create index surprise_retention_scope_due on public.burrow_surprise_retention_scopes(checked_at);
-- Seed scheduling metadata only. No deployment-time pruning, expiry or content rewrite.
insert into public.burrow_surprise_retention_scopes(pair_low,pair_high,pair_version)
 select distinct least(sender_id,recipient_id),greatest(sender_id,recipient_id),pair_version
 from public.burrow_surprises where sent_at is not null;

create function public.refresh_surprise_retention_v1(p_a uuid,p_b uuid,p_version text,p_force boolean default false)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare entitled boolean;reset_at timestamptz;previous burrow_surprise_retention_scopes%rowtype;
begin
 if p_a is null or p_b is null or p_a=p_b or p_version is null then return;end if;
 -- All retention writers lock the scope before historical message rows.
 insert into burrow_surprise_retention_scopes(pair_low,pair_high,pair_version)
 values(least(p_a,p_b),greatest(p_a,p_b),p_version) on conflict do nothing;
 select * into previous from burrow_surprise_retention_scopes
 where pair_low=least(p_a,p_b) and pair_high=greatest(p_a,p_b) and pair_version=p_version for update;
 entitled:=burrow_has_plus_v1(p_a) or burrow_has_plus_v1(p_b);
 select max(gained_at) into reset_at from burrow_surprise_plus_resets where user_id in(p_a,p_b);
 if not p_force and found and previous.was_plus is not distinct from entitled
  and previous.checked_at>now()-interval '1 hour' and (reset_at is null or reset_at<=previous.checked_at) then return;end if;
 with ranked as materialized(
  select id,row_number() over(partition by sender_id,recipient_id order by sent_at desc,id desc) n
  from burrow_surprises where pair_version=p_version and sent_at is not null
   and ((sender_id=p_a and recipient_id=p_b) or(sender_id=p_b and recipient_id=p_a))
 ), changes as(
  select s.id,case when entitled or r.n<=5 then null
   when s.history_overflow_at is null or reset_at>s.history_overflow_at then now()
   else s.history_overflow_at end next_overflow
  from burrow_surprises s join ranked r using(id) where s.history_deleted_at is null
 )
 update burrow_surprises s set history_overflow_at=c.next_overflow from changes c
 where s.id=c.id and s.history_overflow_at is distinct from c.next_overflow;
 insert into burrow_surprise_retention_scopes values(least(p_a,p_b),greatest(p_a,p_b),p_version,now(),entitled)
 on conflict(pair_low,pair_high,pair_version) do update set checked_at=excluded.checked_at,was_plus=excluded.was_plus;
end $$;

-- One canonical visibility rule, before cursor/pagination and signed links.
create function public.visible_surprise_history_v1(p_user uuid,p_partner uuid,p_version text)
returns setof public.burrow_surprises language sql stable security definer set search_path=public,pg_temp as $$
 with ranked as materialized(
  select id,row_number() over(partition by sender_id,recipient_id order by sent_at desc,id desc) n
  from burrow_surprises where sent_at is not null and pair_version=p_version
  and ((sender_id=p_user and recipient_id=p_partner) or(recipient_id=p_user and sender_id=p_partner))
 )
 select s.* from burrow_surprises s join ranked r using(id)
 where s.history_deleted_at is null and (burrow_has_plus_v1(p_user) or r.n<=5);
$$;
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
  select id,sender_id,recipient_id,frame,duration_ms,sent_at,opened_at from visible_surprise_history_v1(p_user,partner,version)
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
  select id,sender_id,recipient_id,frame,duration_ms,sent_at,opened_at from visible_surprise_history_v1(p_user,partner,version)
  order by sent_at desc,id desc limit 100
 ) s;
 return jsonb_build_object('items',items,'historyLimit',case when burrow_has_plus_v1(p_user) then null else 5 end);
end $$;

create function public.note_surprise_history_sent_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.sent_at is not null and (tg_op='INSERT' or old.sent_at is null) then
  perform refresh_surprise_retention_v1(new.sender_id,new.recipient_id,new.pair_version,true);
 end if;return new;
end $$;
create trigger surprise_history_sent_retention after insert or update of sent_at on public.burrow_surprises
 for each row execute function public.note_surprise_history_sent_v1();

-- A tiny authoritative Plus reset marker survives upgrades/downgrades between
-- cleanup runs. Never scan message history or change billing in these triggers.
create function public.note_surprise_history_plus_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare account uuid;partner uuid;candidate uuid;
begin
 account:=new.user_id;if account is null then return new;end if;
 select a.partner_user_id into partner from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id where a.user_id=account;
 for candidate in select distinct value from unnest(array[account,partner]) value where value is not null order by value loop
  if burrow_has_plus_v1(candidate) then
   insert into burrow_surprise_plus_resets values(candidate,now()) on conflict(user_id) do update set gained_at=excluded.gained_at;
  end if;
 end loop;return new;
end $$;
create trigger surprise_history_store_plus_reset after insert or update on public.store_subscription_states
 for each row execute function public.note_surprise_history_plus_v1();
create trigger surprise_history_subscription_plus_reset after insert or update on public.subscriptions
 for each row execute function public.note_surprise_history_plus_v1();

create function public.maintain_surprise_history_v1(p_limit integer default 100) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare scope burrow_surprise_retention_scopes%rowtype;visited integer:=0;removed integer:=0;
begin
 for scope in select * from burrow_surprise_retention_scopes where checked_at<=now()-interval '1 hour'
  order by checked_at,pair_low,pair_high,pair_version limit least(greatest(p_limit,1),1000) for update skip locked loop
  perform refresh_surprise_retention_v1(scope.pair_low,scope.pair_high,scope.pair_version,true);visited:=visited+1;
 end loop;
 with due as materialized(
  select s.id from burrow_surprises s where s.sent_at is not null and s.history_deleted_at is null
   and s.history_overflow_at<=now()-interval '30 days'
   and not burrow_has_plus_v1(s.sender_id) and not burrow_has_plus_v1(s.recipient_id)
   and not exists(select 1 from burrow_surprise_plus_resets r where r.user_id in(s.sender_id,s.recipient_id) and r.gained_at>s.history_overflow_at)
   and (select count(*) from burrow_surprises newer where newer.pair_version=s.pair_version
    and newer.sender_id=s.sender_id and newer.recipient_id=s.recipient_id and newer.sent_at is not null
    and(newer.sent_at,newer.id)>(s.sent_at,s.id))>=5
  order by s.history_overflow_at,s.id limit least(greatest(p_limit,1),1000) for update skip locked
 ) update burrow_surprises s set history_deleted_at=now() from due where s.id=due.id;
 get diagnostics removed=row_count;return jsonb_build_object('scopes',visited,'expired',removed);
end $$;
-- Existing cleanup keeps its abandoned-upload rules and adds only expired
-- history media. Tombstones retain the immutable financial receipt forever.
create or replace function public.collect_surprise_garbage_v1() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare paths jsonb;
begin
 with abandoned as(select id from burrow_surprises where sent_at is null and paid_at is null and expired_at is null
  and created_at<now()-interval '7 days' order by created_at for update skip locked limit 100)
 update burrow_surprises set expired_at=now() where id in(select id from abandoned);
 select coalesce(jsonb_agg(name),'[]'::jsonb) into paths from(
  select o.name from storage.objects o left join burrow_surprises s on o.name in(s.photo_path,s.audio_path)
  where o.bucket_id='burrow-surprises' and o.created_at<now()-interval '1 day'
   and(s.id is null or s.expired_at is not null or s.history_deleted_at is not null)
  order by o.created_at limit 100
 ) garbage;return paths;
end $$;
revoke all on function public.refresh_surprise_retention_v1(uuid,uuid,text,boolean),public.visible_surprise_history_v1(uuid,uuid,text),
 public.note_surprise_history_sent_v1(),public.note_surprise_history_plus_v1(),public.maintain_surprise_history_v1(integer) from public,anon,authenticated;
grant execute on function public.refresh_surprise_retention_v1(uuid,uuid,text,boolean),public.visible_surprise_history_v1(uuid,uuid,text),public.maintain_surprise_history_v1(integer) to service_role;
do $restore_settings$
declare f record;setting text;setting_name text;setting_value text;previous_value text;
begin
 for f in select * from surprise307_previous_settings loop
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
