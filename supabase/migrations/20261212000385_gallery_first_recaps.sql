begin;
set local lock_timeout='5s';
-- One irreversible generation binding per account. Never infer a first partner
-- from a current pairing alone. Previously paired accounts get a closed slot.
create table public.gallery_first_relationship(
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 generation text
);
alter table public.gallery_first_relationship enable row level security;
revoke all on public.gallery_first_relationship from public,anon,authenticated;
lock table public.pairings in share row exclusive mode;
insert into gallery_first_relationship(owner_id)
 select user_id from bunny_identities where pair_resolved
 union select user_id from pairings where partner_user_id is not null
 union select owner_id from adventure_journal_details where pair_version is not null
 union select owner_id from gallery_exhibits where peer<>owner_id;

create function public.gallery_bind_first() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare gen text;
begin
 if exists(select from pairings a join pairings b on a.partner_user_id=b.user_id and b.partner_user_id=a.user_id
           where a.user_id=new.user_id and b.user_id=new.partner_user_id) then
   gen:=burrow_pair_version_v1(new.user_id,new.partner_user_id);
   insert into gallery_first_relationship values(new.user_id,gen),(new.partner_user_id,gen)
    on conflict do nothing;
 end if;
 return null;
end $$;
revoke all on function gallery_bind_first() from public,anon,authenticated;
create constraint trigger gallery_first_binding after insert or update of partner_user_id on pairings
 deferrable initially deferred for each row execute function gallery_bind_first();

-- A gallery-only copy, never a grant on the underlying journal or Moments.
alter table gallery_exhibits drop constraint gallery_exhibits_source_check,
 add constraint gallery_exhibits_source_check check(source in ('import','frame','recap','handoff'));
create trigger gallery_handoff_cleanup after delete on gallery_exhibits for each row
 when(old.source='handoff' and old.path is not null) execute function gallery_queue_deleted();

-- Keep the existing list cursor, photoDate receipts, read window and cleanup.
do $$
declare body text:=pg_get_functiondef('public.gallery_action(uuid,jsonb)'::regprocedure);
 cleanup text:=pg_get_functiondef('public.gallery_cleanup()'::regprocedure);
begin
 if position('if act=''photoDate'' then' in body)=0 or position('if settings is null and act' in body)=0
 or position('item.source=''import'' and not item.purging' in body)=0 or position('source=''import''' in cleanup)=0
 then raise exception 'Unexpected Gallery contract'; end if;
 body:=replace(body,'if settings is null and act', $branch$
 if act='handoff' or (act in ('inspect','commit') and exists(
    select from gallery_exhibits where id=(input->>'id')::uuid and source='handoff')) then
   if partner=actor or not exists(select from gallery_first_relationship where owner_id=actor and generation=gen)
    then return '{"error":"not_first_pair"}'; end if;
   perform 1 from adventure_journal_details where owner_id=actor and photo_id=(input->>'id')::uuid
     and recipient is null and pair_version is null for update;
   if not found then return '{"error":"unavailable"}'; end if;
   select * into item from gallery_exhibits where id=(input->>'id')::uuid for update;
   if found and (item.source<>'handoff' or item.generation<>gen or item.owner_id<>actor or item.peer<>partner)
    then return '{"error":"conflict"}'; end if;
   if item.published is not null then return jsonb_build_object('done',true,'id',item.id); end if;
   if act='handoff' then
    if item.id is null then
      insert into gallery_exhibits(id,owner_id,peer,generation,source,path,taken,width,height,fingerprint)
      values((input->>'id')::uuid,actor,partner,gen,'handoff',actor::text||'/'||gen_random_uuid()::text||'.jpg',
        (input->>'taken')::date,(input->>'width')::int,(input->>'height')::int,input->>'fingerprint') returning * into item;
    elsif item.fingerprint is distinct from input->>'fingerprint' then return '{"error":"conflict"}';
    elsif item.purging and item.path is not null then return '{"error":"unavailable"}';
    else
      update gallery_exhibits set created_at=stamp,removed=false,purging=false,
       path=coalesce(path,actor::text||'/'||gen_random_uuid()::text||'.jpg') where id=item.id returning * into item;
    end if;
    return jsonb_build_object('id',item.id,'path',item.path);
   end if;
   if item.id is null or item.removed or item.purging or item.created_at<=stamp-interval '2 hours'
    then return '{"error":"reservation_expired"}'; end if;
   if act='inspect' then
    return jsonb_build_object('path',item.path,'fingerprint',item.fingerprint,'width',item.width,'height',item.height);
   end if;
   update gallery_exhibits set published=stamp,backup_until=greatest(gallery_backup_until(actor),gallery_backup_until(partner)) where id=item.id;
   return '{"done":true}';
 end if;
 if settings is null and act$branch$);
 body:=replace(body,'return jsonb_build_object(''dates'',settings,''items'',result',
   'return jsonb_build_object(''firstPair'',exists(select from gallery_first_relationship where owner_id=actor and generation=gen),''dates'',settings,''items'',result');
 body:=replace(body,'elsif item.source=''import'' and not item.purging','elsif item.source in (''import'',''handoff'') and not item.purging');
 body:=replace(body,'where owner_id=actor and generation=gen and fingerprint=', 'where source=''import'' and owner_id=actor and generation=gen and fingerprint=');
 execute body;
 execute replace(cleanup,'source=''import''','source in (''import'',''handoff'')');
end $$;
commit;
