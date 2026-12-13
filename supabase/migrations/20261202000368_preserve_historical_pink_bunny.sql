-- Preserve the former starter for accounts that existed when migration 367
-- retired it. The catalog row remains retired for every purchase/issuance path.
begin;
set local lock_timeout = '5s';

do $compat$
declare
  bunny constant text := 'placeholder_couple_dolls_01';
  retired_at timestamptz;
  body text;
  anchor text;
begin
  select updated_at into strict retired_at from public.catalog_items
    where stable_id=bunny and status='retired' and metadata->>'starter'='false' for share;

  insert into public.user_inventory(owner_id,item_id,source)
    select p.id,bunny,'starter' from public.profiles p where p.created_at < retired_at
    on conflict(owner_id,item_id) do nothing;
  insert into public.room_loadouts(room_type,owner_id,slot,item_id,updated_by)
    select 'home',i.owner_id,'couple_doll',bunny,i.owner_id from public.user_inventory i
    where i.item_id=bunny
    on conflict(owner_id,slot) where room_type='home' do nothing;

  body := pg_get_functiondef('public.purchase_personal_room_changes_v1(uuid,jsonb,jsonb,integer,text,text)'::regprocedure);
  anchor := 'stable_id=item_id_value and status=''active'' for share';
  if strpos(body,anchor)=0 then raise exception 'Review personal checkout before permitting historical placement'; end if;
  execute replace(body,anchor,$place$stable_id=item_id_value and (status='active' or
    (status='retired' and stable_id='placeholder_couple_dolls_01' and exists
      (select 1 from user_inventory i where i.owner_id=p_user_id and i.item_id=item_id_value))) for share$place$);

  body := pg_get_functiondef('public.personal_burrow_toy_photo_target_allowed_v1(uuid,uuid,text,uuid)'::regprocedure);
  anchor := 'c.status=''active'' and r.status=''published''';
  if strpos(body,anchor)=0 then raise exception 'Review personal photo ownership contract'; end if;
  execute replace(body,anchor,$photo$(c.status='active' or (c.status='retired' and c.stable_id='placeholder_couple_dolls_01'))
    and r.status='published'$photo$);
end $compat$;
commit;
