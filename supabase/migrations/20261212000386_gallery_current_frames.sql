begin;
set local lock_timeout='5s';
-- Index only the live Home frame both users can already open. Never scan
-- replaced images into a new relationship or restart their delivery window.
insert into public.gallery_exhibits(id,owner_id,peer,generation,source,path,taken,published)
select h.id,p.owner_id,b.user_id,public.burrow_pair_version_v1(a.user_id,b.user_id),
 'frame',h.private_path,(p.updated_at at time zone 'UTC')::date,p.updated_at
from public.pairings a
join public.pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
join lateral public.current_burrow_frame_photo_v1(a.user_id) p on p.owner_id=a.user_id
join public.burrow_frame_photo_history h on h.owner_id=p.owner_id and h.private_path=p.private_path
where p.kind='frame' and h.retired_at is null and h.created_at=p.updated_at
 and p.pair_low=least(a.user_id,b.user_id) and p.pair_high=greatest(a.user_id,b.user_id)
 and p.updated_at>=a.created_at and p.updated_at>=b.created_at
 and public.burrow_pair_version_v1(a.user_id,b.user_id) is not null
on conflict(id) do nothing;
commit;
