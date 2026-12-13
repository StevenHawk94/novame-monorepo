-- Run against a migrated QA database. All test data, including the account, rolls back.
begin;
do $test$
declare
  actor uuid := gen_random_uuid();
  vase constant text := 'shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb';
  release text;
  result jsonb;
  balance_before integer;
  version bigint;
begin
  insert into auth.users(id,aud,role,email,created_at,updated_at)
    values(actor,'authenticated','authenticated',actor::text||'@example.invalid',now(),now());
  insert into public.profiles(id) values(actor) on conflict(id) do nothing;
  result := public.solo_burrow_initialize_v1(actor);
  if result->>'error' is not null or not exists(select from public.user_inventory
      where owner_id=actor and item_id=vase and source='starter') then
    raise exception 'New account did not receive Default Vase: %',result;
  end if;
  select carrot_balance into strict balance_before from public.wallets where user_id=actor;
  select shop_price_version into strict version from public.catalog_items where stable_id=vase;
  result := public.set_burrow_shop_prices_v1(actor,'vase-test@example.invalid',
    jsonb_build_array(jsonb_build_object('id',vase,'price',100,'version',version)),'Test read-only starter');
  if result->>'error' is distinct from 'read_only_item' then raise exception 'Admin guard: %',result; end if;
  result := public.solo_burrow_purchase_v1(actor,vase,'default-vase-sale');
  if result->>'error' is null then raise exception 'Unexpected sale: %',result; end if;
  perform public.activate_personal_room_v1(actor);
  select s.release into strict release from public.burrow_shop_release_support s
      where product_id=vase order by s.release limit 1;
  result := public.purchase_personal_room_changes_v1(actor,jsonb_build_object('flower_vase',vase),
    jsonb_build_object(vase,0),0,'default-vase-equip',release);
  if (result->>'total')::integer is distinct from 0 or result->>'error' is not null
    or not exists(select from public.room_loadouts where owner_id=actor and room_type='home'
      and slot='flower_vase' and item_id=vase)
    or (select carrot_balance from public.wallets where user_id=actor) is distinct from balance_before
    or exists(select from public.catalog_purchases where buyer_id=actor and item_id=vase) then
    raise exception 'Expected free equip without a purchase: %',result;
  end if;
end $test$;
rollback;
