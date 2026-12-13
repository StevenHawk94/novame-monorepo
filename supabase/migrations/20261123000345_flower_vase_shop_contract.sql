-- Extend the existing service-only functions without changing their ACLs,
-- lock order, settlement, ownership checks, or legacy shared-room writers.
begin;

do $migration$
declare
  checkout text := pg_get_functiondef('public.purchase_personal_room_changes_v1(uuid,jsonb,jsonb,integer,text,text)'::regprocedure);
  pricing text := pg_get_functiondef('public.set_burrow_shop_prices_v1(uuid,text,jsonb,text)'::regprocedure);
  sales text := pg_get_functiondef('public.admin_shop_sales_v1(timestamptz,timestamptz,text)'::regprocedure);
  publisher text := pg_get_functiondef('public.publish_burrow_shop_catalog_v1(jsonb)'::regprocedure);
  category_anchor constant text := '''vases'',''lamps''';
  category_expansion constant text := '''vases'',''flower_vases'',''lamps''';
  category_check constant text := ' if p_release->''categories'' is distinct from categories or';
  starter_check constant text := 'where c not in(''games'',''surprises'') and';
begin
  if strpos(checkout, category_anchor) = 0 or strpos(checkout, 'not between 1 and 16') = 0
    or strpos(checkout, 'not between 0 and 16000000') = 0
    or strpos(pricing, category_anchor) = 0
    or (length(sales) - length(replace(sales, category_anchor, ''))) <> 2 * length(category_anchor)
    or strpos(publisher, category_check) = 0 or strpos(publisher, starter_check) = 0 then
    raise exception 'Review the changed Shop function definitions before enabling flower vases';
  end if;

  checkout := replace(checkout, category_anchor, category_expansion);
  checkout := replace(checkout, 'not between 1 and 16', 'not between 1 and 17');
  checkout := replace(checkout, 'not between 0 and 16000000', 'not between 0 and 17000000');
  execute checkout;
  execute replace(pricing, category_anchor, category_expansion);
  execute replace(sales, category_anchor, category_expansion);

  publisher := replace(publisher, category_check, $policy$
 if p_release->'categories' = replace(categories::text, '"vases",', '"vases", "flower_vases",')::jsonb then
  categories:=p_release->'categories';
  if exists(select 1 from jsonb_array_elements(p_release->'products') entry
    where entry->>'category'='flower_vases' and
      (entry->'metadata'->>'slot' is distinct from 'flower_vase'
       or entry->'metadata'->>'starter' is distinct from 'false'))
    or (select count(*) from jsonb_array_elements(p_release->'products') entry
        where entry->>'category'='flower_vases' and entry->>'status'='active'
          and entry->'metadata'->>'artOrdinal'='1')<>1 then
   raise exception 'Invalid flower vase default or ownership policy';
  end if;
 end if;
 if p_release->'categories' is distinct from categories or$policy$);
  execute replace(publisher, starter_check, 'where c not in(''games'',''surprises'',''flower_vases'') and');
end $migration$;

commit;
