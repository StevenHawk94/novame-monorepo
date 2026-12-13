begin;

create table public.burrow_doodle_backup_access_v3 (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  verified_end timestamptz not null,
  generation uuid not null default gen_random_uuid(),
  grace_end timestamptz
);
create table public.burrow_doodle_backups_v3 (
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_id uuid not null,
  object_id uuid not null references public.burrow_doodle_objects_v3(id) on delete restrict,
  item jsonb not null,
  unclaimed boolean not null default false,
  primary key (user_id,entry_id)
);
create index burrow_doodle_backup_object_v3 on public.burrow_doodle_backups_v3(object_id);
create index burrow_doodle_backup_page_v3 on public.burrow_doodle_backups_v3(user_id,(item->>'sentAt') desc,entry_id desc);
create table public.burrow_doodle_backup_tombstones_v3 (
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_id uuid not null,
  primary key(user_id,entry_id)
);
alter table public.burrow_doodle_backup_access_v3 enable row level security;
alter table public.burrow_doodle_backups_v3 enable row level security;
alter table public.burrow_doodle_backup_tombstones_v3 enable row level security;
revoke all on public.burrow_doodle_backup_access_v3,public.burrow_doodle_backups_v3,
  public.burrow_doodle_backup_tombstones_v3 from public,anon,authenticated,service_role;

create function public.doodle_own_plus_end_v3(p_user uuid) returns timestamptz
language sql stable set search_path=public,pg_temp as $$
  select max(expires) from (
    select (s.snapshot->>'periodEnd')::timestamptz as expires
      from store_subscription_states s
      where s.user_id=p_user and s.environment=economic_domain_v1(p_user)
        and s.snapshot->>'state' in ('active','cancelled','grace_period')
    union all
    select coalesce(s.current_period_end,'infinity'::timestamptz)
      from subscriptions s where s.user_id=p_user and s.plan='plus'
        and s.status in ('active','cancelled','trialing','grace_period')
        and case when s.store_environment='sandbox' then 'sandbox' else 'production' end=economic_domain_v1(p_user)
        and (s.current_period_end is not null or (s.apple_original_transaction_id is null and s.google_purchase_token is null))
        and not exists(select 1 from store_subscription_states v where v.user_id=p_user and v.snapshot ? 'state')
  ) verified
$$;

create function public.refresh_doodle_backup_access_v3(p_user uuid) returns jsonb
language plpgsql set search_path=public,pg_temp as $$
declare stamp timestamptz:=clock_timestamp(); effective_end timestamptz; saving boolean; access_row burrow_doodle_backup_access_v3%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('doodle-backup:'||p_user::text,0));
  select * into access_row from burrow_doodle_backup_access_v3 where user_id=p_user;
  saving:=coalesce(burrow_has_plus_v1(p_user),false);
  if saving then
    select max(period_end) into effective_end from (
      select doodle_own_plus_end_v3(p_user) as period_end where has_own_active_plus(p_user)
      union all
      select doodle_own_plus_end_v3(a.partner_user_id)
        from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
        where a.user_id=p_user and same_economic_domain_v1(p_user,a.partner_user_id) and has_own_active_plus(a.partner_user_id)
    ) verified;
    -- Allow authority-backed grants without an advertised expiry. The
    -- first verified loss then supplies the cutoff.
    effective_end:=coalesce(effective_end,'infinity'::timestamptz);
    if access_row.grace_end<=stamp then
      delete from burrow_doodle_backups_v3 where user_id=p_user;
      delete from burrow_doodle_backup_access_v3 where user_id=p_user;
    end if;
    insert into burrow_doodle_backup_access_v3(user_id,verified_end)
      values(p_user,effective_end)
      on conflict(user_id) do update set verified_end=excluded.verified_end,grace_end=null
      returning * into access_row;
    return jsonb_build_object('saving',true,'readable',true,'generation',access_row.generation);
  end if;
  if access_row.user_id is null then return jsonb_build_object('saving',false,'readable',false); end if;
  if access_row.grace_end is null then
    access_row.grace_end:=least(access_row.verified_end,stamp)+interval '30 days';
    update burrow_doodle_backup_access_v3 set grace_end=access_row.grace_end where user_id=p_user;
  end if;
  if access_row.grace_end<=stamp then
    delete from burrow_doodle_backups_v3 where user_id=p_user;
    delete from burrow_doodle_backup_access_v3 where user_id=p_user;
    return jsonb_build_object('saving',false,'readable',false);
  end if;
  return jsonb_build_object('saving',false,'readable',true,'graceUntil',access_row.grace_end,'generation',access_row.generation);
end$$;

create function public.backup_doodle_on_delivery_v3() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare owner uuid; other uuid; received boolean; access jsonb;
begin
  if tg_op='UPDATE' then
    update burrow_doodle_backups_v3 set unclaimed=false where user_id=new.recipient_id and entry_id=new.id;
    if found then return new; end if;
  end if;
  for owner in select id from unnest(array[new.sender_id,new.recipient_id]) id
    where tg_op='INSERT' or id=new.recipient_id order by id
  loop
    received:=owner=new.recipient_id;
    other:=case when received then new.sender_id else new.recipient_id end;
    if not burrow_has_plus_v1(owner) or exists(select 1 from burrow_doodle_backup_tombstones_v3
      where user_id=owner and entry_id=new.id) then continue; end if;
    access:=refresh_doodle_backup_access_v3(owner);
    if (access->>'saving')::boolean then
      insert into burrow_doodle_backups_v3(user_id,entry_id,object_id,item,unclaimed)
        values(owner,new.id,new.id,jsonb_build_object('id',new.id,'sentAt',new.sent_at,
          'hasPhoto',new.has_photo,'direction',case when received then 'received' else 'sent' end,
          'mode',new.mode,'pair',new.pair_version,'partner',other,'unread',false),
          received and new.downloaded_at is null) on conflict do nothing;
    end if;
  end loop;
  return new;
end$$;
create trigger backup_doodle_on_commit_v3 after insert on public.burrow_doodle_deliveries_v3
  for each row execute function public.backup_doodle_on_delivery_v3();
create trigger backup_doodle_on_download_v3 after update of downloaded_at on public.burrow_doodle_deliveries_v3
  for each row when (old.downloaded_at is null and new.downloaded_at is not null)
  execute function public.backup_doodle_on_delivery_v3();

create or replace function public.close_doodle_deliveries_v3() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare member uuid;
begin
  if tg_op='DELETE' or old.partner_user_id is distinct from new.partner_user_id then
    delete from burrow_doodle_backups_v3 b using burrow_doodle_deliveries_v3 d
      where b.object_id=d.id and b.unclaimed
        and ((d.sender_id=old.user_id and d.recipient_id=old.partner_user_id)
         or (d.sender_id=old.partner_user_id and d.recipient_id=old.user_id));
    update burrow_doodle_deliveries_v3 set expires_at=least(expires_at,clock_timestamp())
      where (sender_id=old.user_id and recipient_id=old.partner_user_id)
         or (sender_id=old.partner_user_id and recipient_id=old.user_id);
    for member in select id from unnest(array[old.user_id,old.partner_user_id]) id
      where exists(select 1 from burrow_doodle_backup_access_v3 where user_id=id) order by id
    loop
      perform refresh_doodle_backup_access_v3(member);
    end loop;
  end if;
  return null;
end$$;

create function public.burrow_doodle_backup_v3(p_user uuid,p_id uuid,p_action text,p_before text,p_before_id uuid,
  p_object uuid,p_item jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare access jsonb; item burrow_doodle_backups_v3%rowtype; work burrow_doodle_objects_v3%rowtype; items jsonb;
begin
  access:=refresh_doodle_backup_access_v3(p_user);
  if p_action='list' then
    select coalesce(jsonb_agg(x.item order by x.item->>'sentAt' desc,x.entry_id desc),'[]'::jsonb) into items
      from (select * from burrow_doodle_backups_v3 b where b.user_id=p_user
        and (p_before is null or ((b.item->>'sentAt'),b.entry_id)<(p_before,p_before_id))
        order by b.item->>'sentAt' desc,b.entry_id desc limit 40) x;
    return jsonb_build_object('access',access,'items',items);
  end if;
  if p_action='delete' then
    insert into burrow_doodle_backup_tombstones_v3(user_id,entry_id) values(p_user,p_id) on conflict do nothing;
    delete from burrow_doodle_backups_v3 where user_id=p_user and entry_id=p_id;
    return jsonb_build_object('deleted',true);
  end if;
  select * into item from burrow_doodle_backups_v3 where user_id=p_user and entry_id=p_id for update;
  if p_action='read' then
    if item.entry_id is null or not (access->>'readable')::boolean then return jsonb_build_object('error','not_found'); end if;
    select * into work from burrow_doodle_objects_v3 where id=item.object_id and not deleting;
    if not found then return jsonb_build_object('error','not_found'); end if;
    return jsonb_build_object('item',item.item,'path',work.path);
  end if;
  if p_action='restore_ack' then
    update burrow_doodle_backups_v3 set unclaimed=false where user_id=p_user and entry_id=p_id;
    return jsonb_build_object('restored',true);
  end if;
  if (p_action is distinct from 'write' and p_action is distinct from 'check') or not (access->>'saving')::boolean
    then return jsonb_build_object('error','plus_required'); end if;
  if exists(select 1 from burrow_doodle_backup_tombstones_v3 where user_id=p_user and entry_id=p_id)
    then return jsonb_build_object('backedUp',true,'excluded',true); end if;
  if item.entry_id is not null then return jsonb_build_object('backedUp',true); end if;
  if p_action='check' then return jsonb_build_object('backedUp',false); end if;
  select * into work from burrow_doodle_objects_v3 where id=p_object and owner_id=p_user and not deleting for update;
  if not found then return jsonb_build_object('error','doodle_object_unavailable'); end if;
  insert into burrow_doodle_backups_v3(user_id,entry_id,object_id,item)
    values(p_user,p_id,p_object,p_item||jsonb_build_object('id',p_id,'unread',false)) on conflict do nothing;
  return jsonb_build_object('backedUp',true);
end$$;

create or replace function public.collect_doodle_objects_v3() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare paths jsonb; owner uuid;
begin
  for owner in select a.user_id from burrow_doodle_backup_access_v3 a
    where (a.grace_end is null and not burrow_has_plus_v1(a.user_id))
       or a.grace_end<=now() or a.verified_end<=now()
    order by coalesce(a.grace_end,a.verified_end),a.user_id limit 200
  loop
    perform refresh_doodle_backup_access_v3(owner);
  end loop;
  with due as (
    select w.id from burrow_doodle_objects_v3 w left join burrow_doodle_deliveries_v3 d on d.id=w.id
    where (w.deleting or (d.id is null and w.staged_until<=now()) or d.expires_at<=now() or d.downloaded_at is not null)
      and not exists(select 1 from burrow_doodle_backups_v3 b where b.object_id=w.id)
    order by w.deleting desc,w.staged_until limit 200 for update of w skip locked
  ), claimed as (
    update burrow_doodle_objects_v3 w set deleting=true from due where due.id=w.id returning w.path
  ) select coalesce(jsonb_agg(path),'[]'::jsonb) into paths from claimed;
  return paths;
end$$;

revoke all on function public.doodle_own_plus_end_v3(uuid),public.refresh_doodle_backup_access_v3(uuid),
  public.backup_doodle_on_delivery_v3(),public.burrow_doodle_backup_v3(uuid,uuid,text,text,uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.burrow_doodle_backup_v3(uuid,uuid,text,text,uuid,uuid,jsonb) to service_role;
commit;
