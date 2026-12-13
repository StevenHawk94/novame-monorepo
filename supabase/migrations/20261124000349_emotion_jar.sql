begin;

-- Only the last personal selection exists. Its share grant belongs to one
-- generation of one reciprocal relationship and never transfers on re-pair.
create table public.burrow_current_moods (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  emotion text not null check (emotion in ('Amazing','Excited','Energetic','Confident','Silly','Happy','Hopeful','Grateful','Loving','Romantic','Flirtatious','Cuddly','Cute','Content','Focused','Relaxed','Calm','Okay','Sleepy','Unsure','Bored','Tired','Worried','Lonely','Sad','Frustrated','Stressed','Anxious','Grumpy','Angry')),
  selected_ms bigint not null,
  selection_id uuid not null,
  shared_pair text
);
alter table public.burrow_current_moods enable row level security;
revoke all on public.burrow_current_moods from public,anon,authenticated;
grant all on public.burrow_current_moods to service_role;

create function public.read_burrow_moods_v1(p_user uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  with relationship as (
    select a.partner_user_id as peer,burrow_pair_version_v1(p_user,a.partner_user_id) as version
    from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=p_user
    where a.user_id=p_user
  )
  select jsonb_build_object('owner',p_user,'partnerId',r.peer,'pairVersion',r.version,
    'mine',case when m.owner_id is not null then jsonb_build_object('name',m.emotion,'at',m.selected_ms) end,
    'partner',case when p.owner_id is not null then jsonb_build_object('name',p.emotion,'at',p.selected_ms) end)
  from (values(1)) anchor(i) left join relationship r on true
  left join burrow_current_moods m on m.owner_id=p_user
  left join burrow_current_moods p on p.owner_id=r.peer and p.shared_pair=r.version;
$$;

create function public.set_burrow_mood_v1(p_user uuid,p_emotion text,p_ms bigint,p_id uuid,p_pair text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare peer uuid; share_version text;
begin
  if p_ms is null or p_ms <= 0 or p_ms > extract(epoch from clock_timestamp())*1000+300000
    then raise exception 'invalid timestamp' using errcode='22023'; end if;
  if p_pair is not null then
    peer:=lock_burrow_pair(p_user);
    if peer is not null and burrow_pair_version_v1(p_user,peer)=p_pair then share_version:=p_pair; end if;
  end if;
  insert into burrow_current_moods as m(owner_id,emotion,selected_ms,selection_id,shared_pair)
    values(p_user,p_emotion,p_ms,p_id,share_version)
    on conflict(owner_id) do update set emotion=excluded.emotion,selected_ms=excluded.selected_ms,
      selection_id=excluded.selection_id,shared_pair=excluded.shared_pair
    where (excluded.selected_ms,excluded.selection_id)>(m.selected_ms,m.selection_id);
  return read_burrow_moods_v1(p_user);
end $$;

revoke all on function public.set_burrow_mood_v1(uuid,text,bigint,uuid,text),public.read_burrow_moods_v1(uuid) from public,anon,authenticated;
grant execute on function public.set_burrow_mood_v1(uuid,text,bigint,uuid,text),public.read_burrow_moods_v1(uuid) to service_role;

-- Retain receipts, loadouts and inventory. Future catalog publications must
-- keep even the old starter retired, while replaying an immutable release is safe.
do $migration$
declare publisher text:=pg_get_functiondef('public.publish_burrow_shop_catalog_v1(jsonb)'::regprocedure);
  anchor constant text:='where c not in(''games'',''surprises'',''flower_vases'') and';
begin
  if strpos(publisher,anchor)=0 then raise exception 'Review Shop starter validation'; end if;
  execute replace(publisher,anchor,'where c not in(''games'',''surprises'',''flower_vases'',''dresser_plants'') and');
end $migration$;
update public.catalog_items set status='retired',updated_at=now() where category='dresser_plants' and status='active';
alter table public.catalog_items add constraint burrow_kettle_shelf_retired check(category<>'dresser_plants' or status<>'active');
commit;
