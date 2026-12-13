-- Stage only the fifteen approved Vase offers and register their bundle.
-- The legacy API can keep serving traffic while these rows are drafts.
begin;
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
select pg_advisory_xact_lock(hashtextextended('burrow-shop-prices',0));

do $migration$
declare
  previous_release constant text := 'aae1f07fed6add8e412959958fb37fef6ebfe57e07754a2a503a6c25338628ec';
  previous_digest constant text := 'aae1f07fed6add8e412959958fb37fef6ebfe57e07754a2a503a6c25338628ec';
  candidate_release constant text := '7db733d7466cf0eaacdf5d1ad9bdc4d7faea891a00eec92f68b4301958970092';
  products constant jsonb := jsonb_build_array(
  $vase${"id":"shop:flower_vases:0ecaf82a-e422-49ed-8d21-d58437486a58","type":"decor","category":"flower_vases","title":"Sky Plaid","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/18_Sky_Plaid.webp","ordinal":14,"renderer":"bundled","productId":"shop:flower_vases:0ecaf82a-e422-49ed-8d21-d58437486a58","bundledArtHash":"6880615165964df35d2876cb0add97015054365af2c09b3d5d74817cca2c09c8"},"metadata":{"artName":"Sky Plaid","artOrdinal":14,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:14dfa7d6-4e5c-4a18-93c1-364d4e17b863","type":"decor","category":"flower_vases","title":"Love Hearts","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/10_Love_Hearts.webp","ordinal":9,"renderer":"bundled","productId":"shop:flower_vases:14dfa7d6-4e5c-4a18-93c1-364d4e17b863","bundledArtHash":"4473d8ba6008302d858af2e07a05ab9a3e016a85f213254383bb7d51811857a5"},"metadata":{"artName":"Love Hearts","artOrdinal":9,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:2e0458f4-bdec-4b27-9f10-3a33ab5e0500","type":"decor","category":"flower_vases","title":"Sunshine","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/08_Sunshine.webp","ordinal":7,"renderer":"bundled","productId":"shop:flower_vases:2e0458f4-bdec-4b27-9f10-3a33ab5e0500","bundledArtHash":"49878fc84230852f8a2f5ff031aa7de8665d33ac70c733bc5841e3ba1b9215a6"},"metadata":{"artName":"Sunshine","artOrdinal":7,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:3b714c99-911b-4549-926e-2305fd0829ed","type":"decor","category":"flower_vases","title":"Emerald Checker","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/12_Emerald_Checker.webp","ordinal":11,"renderer":"bundled","productId":"shop:flower_vases:3b714c99-911b-4549-926e-2305fd0829ed","bundledArtHash":"f724bd611f50126ad13f891b5798d24238da586bb7447dd51f655e6f964c4078"},"metadata":{"artName":"Emerald Checker","artOrdinal":11,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:59e8662c-aef8-4134-9699-baa2a3b2f6dc","type":"decor","category":"flower_vases","title":"Honey Gingham","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/05_Honey_Gingham.webp","ordinal":4,"renderer":"bundled","productId":"shop:flower_vases:59e8662c-aef8-4134-9699-baa2a3b2f6dc","bundledArtHash":"678a7d6db2fc4221a2389f52c62d5d76465b53113299850065e9bd4d6e8e36a3"},"metadata":{"artName":"Honey Gingham","artOrdinal":4,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:722cfeba-683f-4025-a00b-057144c5e19c","type":"decor","category":"flower_vases","title":"Forest Ferns","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/09_Forest_Ferns.webp","ordinal":8,"renderer":"bundled","productId":"shop:flower_vases:722cfeba-683f-4025-a00b-057144c5e19c","bundledArtHash":"7b2ae6150cb32fe56541970b509e5abf0d035a8b8673329de4d4996a3493bbc0"},"metadata":{"artName":"Forest Ferns","artOrdinal":8,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:76471c9b-5117-4f92-9456-8f57d5e9e219","type":"decor","category":"flower_vases","title":"Blue Tulips","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/03_Blue_Tulips.webp","ordinal":3,"renderer":"bundled","productId":"shop:flower_vases:76471c9b-5117-4f92-9456-8f57d5e9e219","bundledArtHash":"7dc4f98028e8c6504bf83b6f70c78862eb069154e2ad5fe5da86224c3227e773"},"metadata":{"artName":"Blue Tulips","artOrdinal":3,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:7ce62bed-7b46-4779-835f-4d7a4ced10f0","type":"decor","category":"flower_vases","title":"Coastal Waves","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/06_Coastal_Waves.webp","ordinal":5,"renderer":"bundled","productId":"shop:flower_vases:7ce62bed-7b46-4779-835f-4d7a4ced10f0","bundledArtHash":"46a522ece0ef375fc732c64afdcc252acba80df3371c593f1dd03783e022112d"},"metadata":{"artName":"Coastal Waves","artOrdinal":5,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:7ee9df13-3f78-49e3-8f47-5dde5fc5560a","type":"decor","category":"flower_vases","title":"Daisy Meadow","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/02_Daisy_Meadow.webp","ordinal":2,"renderer":"bundled","productId":"shop:flower_vases:7ee9df13-3f78-49e3-8f47-5dde5fc5560a","bundledArtHash":"d8af781e0e250fdb582676f0de53ee608e544b4f01ea977d6f9c59e1b717a3aa"},"metadata":{"artName":"Daisy Meadow","artOrdinal":2,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:84c90a21-3002-42e2-8d91-96c0123116ea","type":"decor","category":"flower_vases","title":"Lemon Grove","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/20_Lemon_Grove.webp","ordinal":15,"renderer":"bundled","productId":"shop:flower_vases:84c90a21-3002-42e2-8d91-96c0123116ea","bundledArtHash":"8b1eefaeb0fd870c5dade291644254c39aa20ebdc4f618dce426b60538c9ca2b"},"metadata":{"artName":"Lemon Grove","artOrdinal":15,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:9dda4a22-170c-45f6-940a-455190baa24a","type":"decor","category":"flower_vases","title":"Cherry Bullseye","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/13_Cherry_Bullseye.webp","ordinal":12,"renderer":"bundled","productId":"shop:flower_vases:9dda4a22-170c-45f6-940a-455190baa24a","bundledArtHash":"c6cd77cfa2425f4f392871c8f0b404ead38bcc01e694d0dcf7ee0e31f997dbe5"},"metadata":{"artName":"Cherry Bullseye","artOrdinal":12,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:a3909c96-430b-454e-8fad-cee9874914b3","type":"decor","category":"flower_vases","title":"Sakura Petals","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/07_Sakura_Petals.webp","ordinal":6,"renderer":"bundled","productId":"shop:flower_vases:a3909c96-430b-454e-8fad-cee9874914b3","bundledArtHash":"4c454e35beb4c247be91fe0111251aa4a58a014d68c03026d314a5cfc68a4988"},"metadata":{"artName":"Sakura Petals","artOrdinal":6,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:b17f251b-95b5-40e6-91e0-4ec07afe6953","type":"decor","category":"flower_vases","title":"Tangerine Wiggles","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/11_Tangerine_Wiggles.webp","ordinal":10,"renderer":"bundled","productId":"shop:flower_vases:b17f251b-95b5-40e6-91e0-4ec07afe6953","bundledArtHash":"85e49fb76349174f195d3e5208c5f50d1bd1e1be31b2830b42992527c2ad34a5"},"metadata":{"artName":"Tangerine Wiggles","artOrdinal":10,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb","type":"decor","category":"flower_vases","title":"Default Vase","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/00_Default.webp","ordinal":1,"renderer":"bundled","productId":"shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb","bundledArtHash":"e722351f35aa34cb59b64639295c821d5881fea5c05814c1da0993488aeeeacb"},"metadata":{"artName":"Default Vase","artOrdinal":1,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb,
  $vase${"id":"shop:flower_vases:f095f106-8e7e-43c3-942b-9f19abca272f","type":"decor","category":"flower_vases","title":"Cobalt Ripples","description":"","status":"active","seed":{"price":100,"plusOnly":false,"tradable":true},"tags":["burrow","flower_vases"],"asset":{"artCategory":"flower_vases","file":"burrow-webp/room decoration/vase/14_Cobalt_Ripples.webp","ordinal":13,"renderer":"bundled","productId":"shop:flower_vases:f095f106-8e7e-43c3-942b-9f19abca272f","bundledArtHash":"4c4e467fed6caa2ce4da68063878988f7fab5eafb75fbf26743cd88c4beb712a"},"metadata":{"artName":"Cobalt Ripples","artOrdinal":13,"slot":"flower_vase","starter":false,"catalogManaged":true}}$vase$::jsonb
  );
  revision text;
  actual_digest text;
  product jsonb;
begin
  select value into revision from public.app_config where key = 'app_major_update_content_revision';
  if not exists(select 1 from public.content_revisions where id = revision and status = 'published')
    or not exists(select 1 from public.app_config where key = 'burrow_shop_active_release') then
    raise exception 'A published Shop baseline is required';
  end if;

  select encode(sha256(convert_to('[' || string_agg(to_json(product_id)::text, ',' order by product_id collate "C") || ']', 'UTF8')), 'hex')
    into actual_digest from public.burrow_shop_release_support where release = previous_release;
  if actual_digest is distinct from previous_digest then
    raise exception 'The published Shop capability differs from the reviewed baseline';
  end if;

  if exists(select 1 from public.burrow_shop_release_support where release = candidate_release)
    or exists(select 1 from public.catalog_items c where c.category = 'flower_vases' or exists(
      select 1 from jsonb_array_elements(products) p where p->>'id' = c.stable_id)) then
    raise exception 'Vase offers or candidate capability already exist';
  end if;

  for product in select value from jsonb_array_elements(products) loop
    insert into public.catalog_items(stable_id,revision_id,item_type,category,title,description,price,plus_only,tradable,tags,asset,metadata,is_placeholder,status)
    values(product->>'id',revision,'decor','flower_vases',product->>'title',product->>'description',
      100,false,(product->'seed'->>'tradable')::boolean,array(select jsonb_array_elements_text(product->'tags')),
      product->'asset',product->'metadata',false,'draft');
    insert into public.burrow_shop_product_identities(product_id,item_type,category,slot)
    values(product->>'id','decor','flower_vases','flower_vase');
  end loop;

  insert into public.burrow_shop_release_support(release,product_id)
    select candidate_release, product_id from public.burrow_shop_release_support where release = previous_release
    union all select candidate_release, p->>'id' from jsonb_array_elements(products) p;
  select encode(sha256(convert_to('[' || string_agg(to_json(product_id)::text, ',' order by product_id collate "C") || ']', 'UTF8')), 'hex')
    into actual_digest from public.burrow_shop_release_support where release = candidate_release;
  if actual_digest is distinct from candidate_release then
    raise exception 'Candidate capability differs from the supporting App bundle';
  end if;
end $migration$;

commit;
