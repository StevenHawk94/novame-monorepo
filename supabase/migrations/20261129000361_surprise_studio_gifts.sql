begin;
-- New-format receipts and relay objects have a separate lifetime from voice gifts.
create table public.studio_gifts (
 id uuid primary key default gen_random_uuid(), sender_id uuid not null references profiles(id) on delete cascade,
 recipient_id uuid not null references profiles(id) on delete cascade, pair_version text not null,
 send_key uuid not null, digest text not null, starter boolean not null, frame text not null,
 sent_at timestamptz, delivered_at timestamptz, opened_at timestamptz,
 lease uuid, lease_end timestamptz, unique(sender_id,send_key)
);
create index studio_incoming on studio_gifts(recipient_id,pair_version,sent_at desc);
create table public.studio_gift_objects (
 -- Keep the private object path available to cleanup after profile deletion.
 photo_id uuid primary key,
 path text not null unique, state text not null check(state in ('staged','ready','deleting')),
 staged_at timestamptz not null default now()
);
create table public.studio_gift_grants (
 photo_id uuid references studio_gift_objects(photo_id) on delete cascade,
 beneficiary uuid references profiles(id) on delete cascade, verified_end timestamptz not null,
 grace_end timestamptz, primary key(photo_id,beneficiary)
);
alter table studio_gifts enable row level security;
alter table studio_gift_objects enable row level security;
alter table studio_gift_grants enable row level security;
revoke all on studio_gifts,studio_gift_objects,studio_gift_grants from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('surprise-studio','surprise-studio',false,1500000,array['application/json']);
create function studio_refresh_grant(p_photo uuid,p_user uuid,p_create boolean) returns boolean
language plpgsql set search_path=public,pg_temp as $$
declare expiry timestamptz; g studio_gift_grants%rowtype; stamp timestamptz:=now();
begin
 select * into g from studio_gift_grants where photo_id=p_photo and beneficiary=p_user for update;
 if g.grace_end<=stamp then
   delete from studio_gift_grants where photo_id=p_photo and beneficiary=p_user;
   g.photo_id:=null;
 end if;
 if g.photo_id is null and not p_create then return false; end if;
 if burrow_has_plus_v1(p_user) then
   select max(e) into expiry from (
    select doodle_own_plus_end_v3(p_user) e where has_own_active_plus(p_user)
    union all select doodle_own_plus_end_v3(a.partner_user_id) from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
      where a.user_id=p_user
      and same_economic_domain_v1(p_user,a.partner_user_id) and has_own_active_plus(a.partner_user_id)
   ) periods;
   insert into studio_gift_grants values(p_photo,p_user,coalesce(expiry,'infinity'),null)
    on conflict(photo_id,beneficiary) do update set verified_end=excluded.verified_end,grace_end=null;
   return true;
 end if;
 if g.photo_id is null then return false; end if;
 expiry:=coalesce(g.grace_end,least(stamp,g.verified_end)+interval '15 days');
 if expiry<=stamp then
   delete from studio_gift_grants where photo_id=p_photo and beneficiary=p_user;
   return false;
 end if;
 update studio_gift_grants set grace_end=expiry where photo_id=p_photo and beneficiary=p_user and grace_end is null;
 return true;
end$$;


create function public.studio_gift_send(p_user uuid,p_partner uuid,p_version text,p_key uuid,p_digest text,
 p_frame text,p_starter boolean,p_commit boolean) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare g studio_gifts%rowtype; o studio_gift_objects%rowtype; peer uuid; receipt jsonb; starter burrow_onboarding_gifts%rowtype;
begin
 peer:=lock_burrow_pair(p_user);
 if peer is null or peer is distinct from p_partner or p_version is distinct from burrow_pair_version_v1(p_user,peer)
 then return jsonb_build_object('error','pair_changed'); end if;
 if p_starter is null or p_key is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_frame is null
 or p_frame !~ '^F-(03|04|05|07|08|09|12|13|15|16|17|18|19|20|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41)$'
 or (p_starter and p_frame not in ('F-08','F-15','F-26')) then return jsonb_build_object('error','invalid_request'); end if;
 select * into g from studio_gifts where sender_id=p_user and send_key=p_key for update;
 if found then
  if g.recipient_id<>peer or g.pair_version<>p_version or g.digest<>p_digest or g.starter<>p_starter or g.frame<>p_frame
  then return jsonb_build_object('error','idempotency_conflict'); end if;
  if g.sent_at is not null then return jsonb_build_object('id',g.id,'sentAt',g.sent_at); end if;
 end if;
 if not burrow_pair_economy_allowed_v1(p_user,peer) then return jsonb_build_object('error','economic_domain_mismatch'); end if;
 if p_starter then
  select * into starter from burrow_onboarding_gifts where owner_id=p_user for update;
  if not found or starter.toy_id is null or starter.surprise_key is not null then return jsonb_build_object('error','ineligible'); end if;
 end if;
 if g.id is null then
  insert into studio_gifts(sender_id,recipient_id,pair_version,send_key,digest,starter,frame)
  values(p_user,peer,p_version,p_key,p_digest,p_starter,p_frame) returning * into g;
 end if;
 select * into o from studio_gift_objects where photo_id=g.id for update;
 if o.state='deleting' then return jsonb_build_object('error','retry_later'); end if;
 if not p_commit then
  if o.photo_id is null then insert into studio_gift_objects(photo_id,path,state)
   values(g.id,p_user::text||'/'||gen_random_uuid()::text||'.json','staged') returning * into o; end if;
  return jsonb_build_object('path',o.path);
 end if;
 if o.state is distinct from 'staged' or not exists(select 1 from storage.objects where bucket_id='surprise-studio' and name=o.path)
 then return jsonb_build_object('error','media_incomplete'); end if;
 if p_starter then update burrow_onboarding_gifts set surprise_key=p_key where owner_id=p_user;
 else
  receipt:=change_carrot_balance_v1(p_user,-100,'surprise_sent','surprise',g.id::text,'surprise:'||g.id::text);
  if receipt->>'error' is not null then return receipt; end if;
 end if;
 update studio_gift_objects set state='ready' where photo_id=g.id;
 update studio_gifts set sent_at=now() where id=g.id;
 perform studio_refresh_grant(g.id,p_user,true);
 perform studio_refresh_grant(g.id,peer,true);
 if now()>=(select activated_at from system_notification_policy where id)
 then insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
  values(peer,'surprise-received:'||g.id,'surprise_received',
   jsonb_build_object('surpriseId',g.id,'senderId',p_user,'pairVersion',p_version,'studio',true),now()+interval '24 hours')
  on conflict(recipient_user_id,event_key) do nothing;
 end if;
 return jsonb_build_object('id',g.id,'sentAt',now());
end$$;

create function public.studio_gift_access(p_user uuid,p_id uuid,p_device uuid,p_action text) returns jsonb
 language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid; g studio_gifts%rowtype; o studio_gift_objects%rowtype; relay boolean; backup boolean;
begin
 peer:=lock_burrow_pair(p_user);
 select * into g from studio_gifts where id=p_id and sent_at is not null for update;
 if not found or peer is null or not ((g.sender_id=p_user and g.recipient_id=peer) or (g.recipient_id=p_user and g.sender_id=peer))
 or g.pair_version is distinct from burrow_pair_version_v1(p_user,peer) then return jsonb_build_object('error','not_found'); end if;
 if p_action='open' and g.recipient_id=p_user and g.delivered_at is not null then
  update studio_gifts set opened_at=coalesce(opened_at,now()) where id=g.id; return jsonb_build_object('done',true); end if;
 if p_action='ack' and p_device is not null and g.recipient_id=p_user
    and (g.lease=p_device or g.delivered_at is not null and burrow_has_plus_v1(p_user)) then
  update studio_gifts set delivered_at=coalesce(delivered_at,now()) where id=g.id;
  return jsonb_build_object('done',true); end if;
 select * into o from studio_gift_objects where photo_id=p_id for update;
 if o.state is distinct from 'ready' then return jsonb_build_object('error','not_found'); end if;
 relay:=g.delivered_at is null and now()<g.sent_at+interval '7 days';
 backup:=studio_refresh_grant(g.id,p_user,relay);
 if p_action='read' and (backup or (relay and p_user=g.recipient_id)) then
  if p_user=g.recipient_id and g.delivered_at is null then
   if p_device is null or (not backup and g.lease_end>now() and g.lease is distinct from p_device)
   then return jsonb_build_object('error','lease_busy'); end if;
   update studio_gifts set lease=p_device,lease_end=now()+interval '3 minutes' where id=g.id;
  end if;
  return jsonb_build_object('path',o.path,'digest',g.digest);
 end if;
 return jsonb_build_object('error','not_found');
end$$;

-- An upgrade can back up an intact local copy even after relay cleanup.
create function public.studio_gift_restore(p_user uuid,p_id uuid,p_digest text,p_commit boolean) returns jsonb
 language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid; g studio_gifts%rowtype; o studio_gift_objects%rowtype;
begin
 peer:=lock_burrow_pair(p_user);
 select * into g from studio_gifts where id=p_id and sent_at is not null and digest=p_digest for update;
 if not found or peer is null or g.pair_version is distinct from burrow_pair_version_v1(p_user,peer)
 or not ((g.sender_id=p_user and g.recipient_id=peer) or (g.sender_id=peer and g.recipient_id=p_user))
 or not burrow_has_plus_v1(p_user) then return jsonb_build_object('error','not_found'); end if;
 select * into o from studio_gift_objects where photo_id=p_id for update;
 if o.state='deleting' then return jsonb_build_object('error','retry_later'); end if;
 if o.state='ready' then perform studio_refresh_grant(p_id,p_user,true);return jsonb_build_object('done',true); end if;
 if not p_commit then
  if o.photo_id is null then insert into studio_gift_objects(photo_id,path,state)
   values(p_id,p_user::text||'/'||gen_random_uuid()::text||'.json','staged') returning * into o; end if;
  return jsonb_build_object('path',o.path);
 end if;
 if o.photo_id is null or not exists(select 1 from storage.objects where bucket_id='surprise-studio' and name=o.path)
 then return jsonb_build_object('error','media_incomplete'); end if;
 update studio_gift_objects set state='ready' where photo_id=p_id;
 perform studio_refresh_grant(p_id,p_user,true);
 return jsonb_build_object('done',true);
end$$;

create function public.studio_gift_list(p_user uuid,p_before timestamptz,p_before_id uuid) returns setof jsonb
 language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('id',g.id,'frame',g.frame,'sender_id',g.sender_id,'recipient_id',g.recipient_id,
 'sent_at',g.sent_at,'opened_at',g.opened_at,'digest',g.digest)
 from studio_gifts g join pairings a on a.user_id=p_user join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=p_user
 join studio_gift_objects o on o.photo_id=g.id and o.state='ready'
 where ((g.sender_id=p_user and g.recipient_id=a.partner_user_id) or (g.recipient_id=p_user and g.sender_id=a.partner_user_id))
 and g.pair_version=burrow_pair_version_v1(p_user,a.partner_user_id) and g.sent_at is not null
 and (p_before is null or (g.sent_at,g.id)<(p_before,p_before_id))
 and ((g.recipient_id=p_user and g.delivered_at is null and now()<g.sent_at+interval '7 days')
 or exists(select 1 from studio_gift_grants b where b.photo_id=g.id and b.beneficiary=p_user
 and coalesce(b.grace_end,b.verified_end+interval '15 days')>now()))
 order by g.sent_at desc,g.id desc limit 50
$$;
create function public.studio_collect_gifts(p_only uuid default null) returns setof text
 language plpgsql security definer set search_path=public,pg_temp as $$
declare o studio_gift_objects%rowtype; g studio_gifts%rowtype; who uuid; keep boolean; paired boolean;
begin
 for o in select * from studio_gift_objects where p_only is null or photo_id=p_only
 order by staged_at limit 200 for update skip locked loop
  select * into g from studio_gifts where id=o.photo_id;
  if g.id is not null and o.state='staged' and o.staged_at>now()-interval '2 hours' then continue; end if;
  keep:=false;
  if g.id is not null and o.state='ready' then
   paired:=exists(select 1 from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
    where a.user_id=g.sender_id and a.partner_user_id=g.recipient_id and burrow_pair_version_v1(a.user_id,b.user_id)=g.pair_version);
   keep:=paired and g.delivered_at is null and g.sent_at+interval '7 days'>now();
   foreach who in array array[g.sender_id,g.recipient_id] loop
    if studio_refresh_grant(g.id,who,keep and g.delivered_at is null and paired and g.sent_at+interval '7 days'>now()) then keep:=true; end if;
   end loop;
  end if;
  if o.state='ready' and not paired then keep:=false; end if;
  if keep then update studio_gift_objects set staged_at=now() where photo_id=o.photo_id;
  else update studio_gift_objects set state='deleting' where photo_id=o.photo_id; return next o.path; end if;
 end loop;
end$$;
create function public.studio_finish_cleanup(p_paths text[]) returns void language sql security definer set search_path=public,pg_temp as $$
 delete from studio_gift_objects where state='deleting' and path=any(p_paths)
$$;
do $$declare f regprocedure;
begin
 foreach f in array array['studio_refresh_grant(uuid,uuid,boolean)'::regprocedure,'studio_gift_send(uuid,uuid,text,uuid,text,text,boolean,boolean)'::regprocedure,
 'studio_gift_access(uuid,uuid,uuid,text)'::regprocedure,'studio_gift_restore(uuid,uuid,text,boolean)'::regprocedure,
 'studio_gift_list(uuid,timestamptz,uuid)'::regprocedure,'studio_collect_gifts(uuid)'::regprocedure,'studio_finish_cleanup(text[])'::regprocedure] loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end$$;
-- Called only for Studio receipts by the existing Surprise notification dispatcher.
create function public.studio_push_context(p_user uuid,p_payload jsonb) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select jsonb_build_object('allowed',true,'partnerName',p.display_name)
  from studio_gifts g join profiles p on p.id=g.sender_id
  where g.id=(p_payload->>'surpriseId')::uuid and g.recipient_id=p_user and g.opened_at is null
  and g.sender_id::text=p_payload->>'senderId' and g.pair_version=p_payload->>'pairVersion'
  and burrow_relation_row_matches_v1(least(g.sender_id,p_user),greatest(g.sender_id,p_user),g.pair_version)
  and notification_category_enabled_v1(p_user,'surprise_received')
  and g.sent_at>=notification_event_since_v1(p_user,'surprise_received')
  and now()<g.sent_at+interval '24 hours'),jsonb_build_object('allowed',false))
$$;
revoke all on function public.studio_push_context(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.studio_push_context(uuid,jsonb) to service_role;

create trigger studio_meme_daily_quest after update of sent_at on studio_gifts
 for each row when(old.sent_at is null and new.sent_at is not null)
 execute function public.advance_sent_room_quest_v1('send_meme');
create trigger studio_delivery_changed after update of sent_at,opened_at on studio_gifts
 for each row execute function public.broadcast_surprise_delivery_v1();

notify pgrst,'reload schema';
commit;
