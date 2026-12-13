begin;
set local lock_timeout='5s';
-- New Gallery only. Source photos retain their own delivery and deletion rules.
create table gallery_settings (
 generation text primary key, dates jsonb not null,
 low_id uuid not null references profiles(id) on delete cascade, high_id uuid not null references profiles(id) on delete cascade
);
create table gallery_exhibits (
 id uuid primary key, owner_id uuid not null references profiles(id) on delete cascade,
 peer uuid not null references profiles(id) on delete cascade, generation text not null,
 source text not null check (source in ('frame','recap','import')), path text,
 taken date not null, width integer, height integer, fingerprint text,
 backup_until timestamptz, purging boolean not null default false, created_at timestamptz not null default now(), published timestamptz, removed boolean not null default false
);
create index gallery_wall on gallery_exhibits(generation,published desc,id);
create index gallery_allowance on gallery_exhibits(owner_id,created_at) where source='import';
create unique index gallery_duplicate on gallery_exhibits(owner_id,generation,fingerprint) where source='import' and not removed;
alter table gallery_exhibits enable row level security;
alter table gallery_settings enable row level security;
revoke all on gallery_settings,gallery_exhibits from public,anon,authenticated;
grant all on gallery_settings,gallery_exhibits to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('burrow-gallery','burrow-gallery',false,524288,array['image/jpeg']);

-- Optional clients pass only the capture day. The original receipt and its
-- Gallery projection are produced together by the canonical save transaction.
create function gallery_save_frame(p_user_id uuid,p_ticket_id uuid,p_taken date) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform set_config('burrow.gallery_taken',p_taken::text,true);
 return complete_room_photo_v1(p_user_id,p_ticket_id);
end $$;
create function gallery_save_recap(p_user_id uuid,p_payload jsonb,p_memories jsonb,p_xp integer,p_week text,p_taken date) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform set_config('burrow.gallery_taken',p_taken::text,true);
 return begin_saved_reflect(p_user_id,p_payload,p_memories,p_xp,p_week);
end $$;
revoke all on function gallery_save_frame(uuid,uuid,date),gallery_save_recap(uuid,jsonb,jsonb,integer,text,date) from public,anon,authenticated;
grant execute on function gallery_save_frame(uuid,uuid,date),gallery_save_recap(uuid,jsonb,jsonb,integer,text,date) to service_role;
create function gallery_capture_source() returns trigger language plpgsql security definer set search_path=public as $$
declare actor uuid; partner uuid; version text; upload_day date; capture_day date:=nullif(current_setting('burrow.gallery_taken',true),'')::date;
begin
 if tg_table_name='burrow_frame_photo_history' then
  select u.actor_id,u.partner_id,u.committed_date into actor,partner,upload_day from room_photo_uploads u
   where u.private_path=new.private_path and u.kind='frame' and u.actor_id<>u.partner_id limit 1;
  if exists(select 1 from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
            where a.user_id=actor and b.user_id=partner) then
   version:=burrow_pair_version_v1(actor,partner);
   if version is not null then
    insert into gallery_exhibits(id,owner_id,peer,generation,source,path,taken,published)
     values(new.id,actor,partner,version,'frame',new.private_path,coalesce(capture_day,upload_day,new.created_at::date),new.created_at) on conflict do nothing;
   end if;
  end if;
 elsif new.recipient is not null and new.photo_id is not null and new.pair_version is not null then
  insert into gallery_exhibits(id,owner_id,peer,generation,source,taken,published)
   values(new.photo_id,new.owner_id,new.recipient,new.pair_version,'recap',coalesce(capture_day,current_date),now()) on conflict do nothing;
 end if;
 return new;
end $$;
create trigger gallery_new_frame after insert on burrow_frame_photo_history for each row execute function gallery_capture_source();
create trigger gallery_new_recap after insert on adventure_journal_details for each row execute function gallery_capture_source();
create function gallery_remove_source() returns trigger language plpgsql set search_path=public security definer as $$
begin
 if tg_table_name='adventure_journal_details' then update gallery_exhibits set removed=true where id=old.photo_id;
 elsif tg_table_name='burrow_record_sharing' then
  update gallery_exhibits set removed=true where id=(select photo_id from adventure_journal_details where record_id=old.record_id);
 elsif tg_table_name='room_photos' then
  update gallery_exhibits set removed=true where source='frame' and path=old.private_path
   and exists(select 1 from burrow_frame_photo_history where private_path=old.private_path and retired_at is null);
 else update gallery_exhibits set removed=true where id=old.id; end if;
 return null;
end $$;
create trigger gallery_delete_current_frame after delete on room_photos for each row when(old.kind='frame') execute function gallery_remove_source();
create trigger gallery_remove_frame after delete on burrow_frame_photo_history for each row execute function gallery_remove_source();
create trigger gallery_remove_recap after delete on adventure_journal_details for each row execute function gallery_remove_source();
create trigger gallery_unshare after update of shared on burrow_record_sharing for each row when(old.shared and not new.shared) execute function gallery_remove_source();
create trigger gallery_delete_share after delete on burrow_record_sharing for each row execute function gallery_remove_source();

-- Entitlement expiry (including shared Plus) follows the existing photo grant sources.
create function gallery_backup_until(u uuid) returns timestamptz language sql stable set search_path=public as $$
 select max(expiry)+interval '30 days' from (
 select doodle_own_plus_end_v3(u) expiry where has_own_active_plus(u)
 union all select doodle_own_plus_end_v3(a.partner_user_id) from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=u
 where a.user_id=u and same_economic_domain_v1(u,a.partner_user_id) and has_own_active_plus(a.partner_user_id)
 ) periods where burrow_has_plus_v1(u)
$$;
-- Only the API service can invoke this function, after authenticating the actor.
create function gallery_action(actor uuid, input jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; gen text:=input->>'generation'; act text:=input->>'action'; item gallery_exhibits%rowtype;
 settings jsonb; n integer; result jsonb; stamp timestamptz:=now();
begin
 if act='removed' then
  return jsonb_build_object('ids',array(select requested.value::uuid from jsonb_array_elements_text(input->'ids') requested
   where not exists(select 1 from gallery_exhibits g where g.id=requested.value::uuid and actor in(g.owner_id,g.peer) and not g.removed)));
 end if;
 select a.partner_user_id into partner from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
 where a.user_id=actor for share of a,b;
 if partner is null or gen is null or burrow_pair_version_v1(actor,partner) is distinct from gen then return '{"error":"pair_changed"}'; end if;
 select dates into settings from gallery_settings where generation=gen;
 if act='setup' then
  insert into gallery_settings values(gen,input->'dates',least(actor,partner),greatest(actor,partner)) on conflict do nothing;
  select dates into settings from gallery_settings where generation=gen;
  return jsonb_build_object('dates',settings);
 elsif act='date' and settings is not null then
  update gallery_settings set dates=dates||jsonb_build_object(input->>'key',input->'date') where generation=gen returning dates into settings;
  return jsonb_build_object('dates',settings);
 end if;
 if act='list' then
  select coalesce(jsonb_agg(to_jsonb(s) order by published desc,id desc),'[]') into result from (
   select id,source,taken,width,height,published from gallery_exhibits
   where generation=gen and actor in(owner_id,peer) and published is not null and not removed
    and (input->>'after' is null or (published,id)>((input->>'after')::timestamptz,(input->>'afterId')::uuid))
    and (input->>'before' is null or (published,id)<((input->>'before')::timestamptz,(input->>'beforeId')::uuid))
   order by published desc,id desc limit 64) s;
  select count(*) into n from gallery_exhibits where owner_id=actor and source='import' and published>stamp-interval '30 days';
  return jsonb_build_object('dates',settings,'items',result,'remaining',greatest(0,50-n),'plus',burrow_has_plus_v1(actor));
 end if;
 if settings is null and act<>'read' then return '{"error":"setup_required"}'; end if;
 if act in ('reserve','commit') then perform pg_advisory_xact_lock(hashtextextended(actor::text,379)); end if;
 select * into item from gallery_exhibits where id=(input->>'id')::uuid and generation=gen and actor in(owner_id,peer) and not removed;
 if act='reserve' then
  if item.id is not null and (item.owner_id<>actor or item.fingerprint is distinct from input->>'fingerprint') then return '{"error":"conflict"}'; end if;
  if item.id is null then
   select * into item from gallery_exhibits where owner_id=actor and generation=gen and fingerprint=input->>'fingerprint' and not removed;
  end if;
  if item.published is not null then return jsonb_build_object('done',true,'id',item.id); end if;
  if not burrow_has_plus_v1(actor) then return '{"error":"plus_required"}'; end if;
  select count(*) into n from gallery_exhibits where owner_id=actor and source='import' and id<>coalesce(item.id,(input->>'id')::uuid) and
   (published>stamp-interval '30 days' or published is null and not removed and created_at>stamp-interval '2 hours');
  if n>=50 then return '{"error":"quota_reached"}'; end if;
  if item.id is null then
   -- Recover the same immutable intent after abandoned staging was reclaimed.
   update gallery_exhibits set removed=false,purging=false,path=actor::text||'/'||gen_random_uuid()::text||'.jpg',created_at=stamp
    where id=(input->>'id')::uuid and removed and purging and path is null and published is null and owner_id=actor
    and source='import' and generation=gen and fingerprint=input->>'fingerprint' returning * into item;
   if item.id is not null then return jsonb_build_object('id',item.id,'path',item.path); end if;
   if exists(select 1 from gallery_exhibits where id=(input->>'id')::uuid) then return '{"error":"conflict"}'; end if;
   insert into gallery_exhibits(id,owner_id,peer,generation,source,path,taken,width,height,fingerprint)
   values((input->>'id')::uuid,actor,partner,gen,'import',actor::text||'/'||(input->>'id')||'.jpg',(input->>'taken')::date,
    (input->>'width')::integer,(input->>'height')::integer,input->>'fingerprint') returning * into item;
  else update gallery_exhibits set created_at=stamp where id=item.id; end if;
  return jsonb_build_object('id',item.id,'path',item.path);
 elsif act='inspect' and item.source='import' and item.owner_id=actor and not item.purging then
  if item.published is not null then return '{"done":true}'; end if;
  return jsonb_build_object('path',item.path,'fingerprint',item.fingerprint,'width',item.width,'height',item.height);
 elsif act='commit' and not item.purging and item.source='import' and item.owner_id=actor then
  if item.published is not null then return '{"done":true}'; end if;
  if item.created_at<=stamp-interval '2 hours' or not burrow_has_plus_v1(actor) then return '{"error":"reservation_expired"}'; end if;
  update gallery_exhibits set published=stamp,backup_until=greatest(gallery_backup_until(actor),gallery_backup_until(partner)) where id=item.id;
  return '{"done":true}';
 elsif act='read' and item.published is not null then
  if item.source='frame' and exists(select 1 from burrow_frame_photo_history h where h.id=item.id and h.retired_at is null)
    and (burrow_has_plus_v1(actor) or item.published>stamp-interval '7 days') then
    return jsonb_build_object('bucket','burrow-room-photos','path',item.path);
  elsif item.source='import' and not item.purging and (burrow_has_plus_v1(actor) or item.backup_until>stamp or item.published>stamp-interval '7 days') then
    update gallery_exhibits set backup_until=greatest(backup_until,gallery_backup_until(actor)) where id=item.id and not purging;
    return jsonb_build_object('bucket','burrow-gallery','path',item.path);
  end if;
 end if;
 return '{"error":"unavailable"}';
end $$;
revoke all on function gallery_action(uuid,jsonb),gallery_capture_source(),gallery_remove_source() from public,anon,authenticated;
grant execute on function gallery_action(uuid,jsonb) to service_role;
create table gallery_object_garbage(path text primary key);
alter table gallery_object_garbage enable row level security;
revoke all on gallery_object_garbage from public,anon,authenticated;
grant all on gallery_object_garbage to service_role;
create function gallery_queue_deleted() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into gallery_object_garbage values(old.path) on conflict do nothing;
 return null;
end $$;
revoke all on function gallery_queue_deleted() from public,anon,authenticated;
create trigger gallery_account_cleanup after delete on gallery_exhibits for each row when(old.source='import' and old.path is not null)
 execute function gallery_queue_deleted();
create function gallery_cleanup() returns setof text language plpgsql security definer set search_path=public,pg_temp as $$
begin
 -- Refresh expiring grants while a subscription is active, including renewals
 -- during months when neither phone opens Gallery. Bound revoked/lifetime grants.
 update gallery_exhibits e set backup_until=case
  when burrow_has_plus_v1(owner_id) or burrow_has_plus_v1(peer)
   then greatest(backup_until,gallery_backup_until(owner_id),gallery_backup_until(peer))
  else least(backup_until,now()+interval '30 days') end
 where e.id in (
  select id from gallery_exhibits where source='import' and published is not null and not purging and
   ((backup_until<now()+interval '30 days' and greatest(gallery_backup_until(owner_id),gallery_backup_until(peer))>backup_until)
    or (backup_until>now()+interval '30 days' and not burrow_has_plus_v1(owner_id) and not burrow_has_plus_v1(peer)))
  order by backup_until limit 512 for update skip locked);
 return query select g.path from gallery_object_garbage g limit 64;
 -- Mark before deleting immutable objects. Retries can never publish a retired reservation.
 return query with due as (
 select id from gallery_exhibits where source='import' and path is not null and
 (purging or (published is null and created_at<now()-interval '3 hours') or
 (published is not null and greatest(backup_until,published+interval '7 days')<now()
 and not burrow_has_plus_v1(owner_id) and not burrow_has_plus_v1(peer)))
 order by created_at for update skip locked limit 64
 ) update gallery_exhibits g set purging=true,removed=case when published is null then true else removed end
 from due where g.id=due.id returning g.path;
end $$;
revoke all on function gallery_cleanup(),gallery_backup_until(uuid) from public,anon,authenticated;
grant execute on function gallery_cleanup() to service_role;
commit;
