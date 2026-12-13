begin;
set local lock_timeout = '5s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication', 0));

do $vases$
declare
  item record;
begin
  for item in
    select * from (values
      ('limited:holiday26-red-gold:flower_vase', '9c870e35518bb4f3e4c84826b2f22a9df9448cb7b21d2872ebfd2077ebef802d', '522d09fbe5192abb511022beb3cc0926aaefce5609e2db188e62cc9bd916dbe2'),
      ('limited:holiday26-gingerbread:flower_vase', '26cc2ab0f00e69a48d8c55a45a811001ef553de94ad79b8127f33efb188690ef', '1c27742669972d202646510e748e56de8339a490aaf610e75f11c26b6f6704dc')
    ) as art(id, previous_hash, current_hash)
  loop
    perform 1 from public.catalog_items
      where stable_id = item.id and category = 'flower_vases'
        and asset->>'renderer' = 'limited-webp'
        and asset->>'sha256' in (item.previous_hash, item.current_hash)
      for update;
    if not found then
      raise exception 'Unexpected Holiday Limited vase artwork for %', item.id;
    end if;
    update public.catalog_items
      set asset = jsonb_set(asset, '{sha256}', to_jsonb(item.current_hash)), updated_at = now()
      where stable_id = item.id and asset->>'sha256' = item.previous_hash;
  end loop;
end $vases$;
commit;
