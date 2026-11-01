-- Approved current-room visibility, not a partner history endpoint. No photo,
-- upload receipt, quota, Storage path or financial record is rewritten.
begin;
create function public.current_burrow_frame_photo_v1(p_owner uuid)
returns setof public.room_photos language sql stable security definer set search_path=public as $$
 select p.* from room_photos p where p.owner_id=p_owner and p.kind='frame' and (
  p.pair_low=p_owner and p.pair_high=p_owner or exists(
   select 1 from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
   where a.user_id=p_owner and p.pair_low=least(a.user_id,a.partner_user_id)
    and p.pair_high=greatest(a.user_id,a.partner_user_id)))
 order by p.updated_at desc,p.id desc limit 1
$$;

create or replace function public.read_room_photo_v1(p_user_id uuid,p_photo_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare partner uuid; photo public.room_photos%rowtype;
begin
 if p_user_id is null then return jsonb_build_object('error','not_found'); end if;
 partner:=lock_burrow_pair(p_user_id);
 select * into photo from room_photos where id=p_photo_id;
 if not found then return jsonb_build_object('error','not_found'); end if;
 if photo.owner_id<>p_user_id and (partner is null or photo.owner_id<>partner) then
  return jsonb_build_object('error','not_found');
 end if;
 if photo.kind='frame' and not exists(select 1 from current_burrow_frame_photo_v1(photo.owner_id) p where p.id=photo.id) then
  return jsonb_build_object('error','not_found');
 end if;
 return jsonb_build_object('error',null,'path',photo.private_path);
end $$;

create or replace function public.burrow_bootstrap_v2(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare snapshot jsonb; partner uuid; frames jsonb; dolls jsonb;
begin
 partner:=lock_burrow_pair(p_user_id);
 perform activate_personal_room_v1(p_user_id);
 snapshot:=burrow_bootstrap_v1(p_user_id);
 if snapshot->>'error' is not null then return snapshot; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'ownerId',p.owner_id,'kind',p.kind,'updatedAt',p.updated_at)),'[]'::jsonb)
 into frames from (select * from current_burrow_frame_photo_v1(p_user_id)
  union all select * from current_burrow_frame_photo_v1(partner)) p;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'ownerId',owner_id,'kind',kind,
  'toyId',nullif(toy_id,''),'updatedAt',updated_at)),'[]'::jsonb) into dolls
  from room_photos where kind='doll' and (owner_id=p_user_id or owner_id=partner);
 return snapshot||jsonb_build_object('roomModel','personal-v2','roomPhotos',frames||dolls,
  'loadouts',coalesce((select jsonb_agg(to_jsonb(l)) from room_loadouts l
   where l.room_type='home' and (l.owner_id=p_user_id or l.owner_id=partner)),'[]'::jsonb));
end $$;
revoke all on function public.current_burrow_frame_photo_v1(uuid),public.read_room_photo_v1(uuid,uuid),public.burrow_bootstrap_v2(uuid) from public,anon,authenticated;
grant execute on function public.current_burrow_frame_photo_v1(uuid),public.read_room_photo_v1(uuid,uuid),public.burrow_bootstrap_v2(uuid) to service_role;
commit;
