begin;
set local lock_timeout='5s';
alter table public.gallery_exhibits add column date_edited boolean not null default false;
create table public.gallery_date_receipts (
 actor_id uuid not null references public.profiles(id) on delete cascade,
 operation uuid not null, exhibit uuid not null references public.gallery_exhibits(id) on delete cascade,
 day date not null, primary key(actor_id,operation)
);
alter table public.gallery_date_receipts enable row level security;
revoke all on public.gallery_date_receipts from public,anon,authenticated;
-- Retain 380's service-only generation checks and source retention rules.
create or replace function gallery_action(actor uuid, input jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid; gen text:=input->>'generation'; act text:=input->>'action'; item gallery_exhibits%rowtype;
 settings jsonb; n integer; result jsonb; stamp timestamptz:=now();
begin
 if act='removed' then
  -- Piggyback changes to older cards on existing bounded reconciliation batches.
  return jsonb_build_object('datesById',(
   select jsonb_object_agg(g.id,g.taken) from gallery_exhibits g
    where g.generation=gen and actor in(g.owner_id,g.peer) and not g.removed and g.published is not null
      and g.date_edited and g.id in (select value::uuid from jsonb_array_elements_text(input->'ids'))
  ),'ids',array(select requested.value::uuid from jsonb_array_elements_text(input->'ids') with ordinality requested(value,position)
   where not exists(select 1 from gallery_exhibits g where g.id=requested.value::uuid and actor in(g.owner_id,g.peer) and not g.removed) order by requested.position));
 end if;
 if gen='solo:'||actor::text then
  perform pg_advisory_xact_lock(hashtextextended(actor::text,380));
  if exists(select 1 from pairings where user_id=actor and partner_user_id is not null) then return '{"error":"pair_changed"}'; end if;
  partner:=actor;
 else
  select a.partner_user_id into partner from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
   where a.user_id=actor for share of a,b;
  if partner is null or gen is null or burrow_pair_version_v1(actor,partner) is distinct from gen then return '{"error":"pair_changed"}'; end if;
 end if;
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
 if act='photoDate' then
  if item.published is null then return '{"error":"unavailable"}'; end if;
  insert into gallery_date_receipts(actor_id,operation,exhibit,day)
    values(actor,(input->>'key')::uuid,item.id,(input->>'taken')::date) on conflict do nothing;
  if found then
   update gallery_exhibits set taken=(input->>'taken')::date,date_edited=true
     where id=item.id and generation=gen and not removed returning taken into item.taken;
   if not found then raise exception 'gallery_exhibit_changed'; end if;
  elsif not exists(select 1 from gallery_date_receipts where actor_id=actor and operation=(input->>'key')::uuid
    and exhibit=item.id and day=(input->>'taken')::date) then
   return '{"error":"conflict"}';
  end if;
  return jsonb_build_object('taken',item.taken);
 end if;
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
    and (burrow_has_plus_v1(actor) or greatest(item.published,item.handoff_at)>stamp-interval '7 days') then
    return jsonb_build_object('bucket','burrow-room-photos','path',item.path);
  elsif item.source='import' and not item.purging and (burrow_has_plus_v1(actor) or item.backup_until>stamp or greatest(item.published,item.handoff_at)>stamp-interval '7 days') then
    update gallery_exhibits set backup_until=greatest(backup_until,gallery_backup_until(actor)) where id=item.id and not purging;
    return jsonb_build_object('bucket','burrow-gallery','path',item.path);
  end if;
 end if;
 return '{"error":"unavailable"}';
end $$;
commit;
