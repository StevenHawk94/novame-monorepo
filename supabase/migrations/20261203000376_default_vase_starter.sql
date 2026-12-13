-- The same permanent vase now belongs to every account at no charge.
begin;
set local lock_timeout = '5s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
select pg_advisory_xact_lock(hashtextextended('burrow-shop-prices',0));

do $vase$
declare
  vase_id constant text := 'shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb';
  publisher text := pg_get_functiondef('public.publish_burrow_shop_catalog_v1(jsonb)'::regprocedure);
  old_guard constant text := $old$  if exists(select 1 from jsonb_array_elements(p_release->'products') entry
    where entry->>'category'='flower_vases' and
      (entry->'metadata'->>'slot' is distinct from 'flower_vase'
       or entry->'metadata'->>'starter' is distinct from 'false'))
    or (select count(*) from jsonb_array_elements(p_release->'products') entry
        where entry->>'category'='flower_vases' and entry->>'status'='active'
          and entry->'metadata'->>'artOrdinal'='1')<>1 then
   raise exception 'Invalid flower vase default or ownership policy';
  end if;$old$;
  new_guard constant text := $new$  if not exists (select 1 from burrow_shop_catalog_releases
       where release=p_release->>'release' and payload=p_release) then
   if not exists(select 1 from jsonb_array_elements(p_release->'products') item
       where item->>'id'='shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb'
         and item->>'category'='flower_vases' and item->>'status'='active'
         and item->'metadata' @> '{"artOrdinal":1,"starter":true}'::jsonb
         and item->'seed' @> '{"price":0,"plusOnly":false,"tradable":false}'::jsonb)
      or exists(select 1 from jsonb_array_elements(p_release->'products') item
       where item->>'category'='flower_vases' and (item->'metadata'->>'slot' is distinct from 'flower_vase'
         or (item->>'id'<>'shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb'
           and (item->'metadata'->>'starter' is distinct from 'false'
             or (item->>'status'='active' and item->'metadata'->>'artOrdinal'='1'))))) then
    raise exception 'Invalid flower vase default or ownership policy';
   end if;
  end if;$new$;
begin
  if strpos(publisher,old_guard)=0 then raise exception 'Unexpected flower vase publication guard'; end if;
  execute replace(publisher,old_guard,new_guard);
  perform set_config('burrow.price_admin','{"batch":"b3760000-0000-4000-8000-000000000001","reason":"Default Vase is a free starter"}',true);
  update public.catalog_items set price=0, plus_only=false, tradable=false,
      metadata=metadata||'{"starter":true}'::jsonb, updated_at=now()
  where stable_id=vase_id and status='active' and category='flower_vases' and metadata->>'slot'='flower_vase';
  if not found then raise exception 'Default Vase missing from active catalog'; end if;

  -- Both personal and paired bootstraps grant active starter items to new users.
  -- Preserve prior acquisition source, receipts and equipped items for existing owners.
  insert into public.user_inventory(owner_id,item_id,source)
    select id,vase_id,'starter' from public.profiles
    on conflict(owner_id,item_id) do nothing;
end $vase$;

alter table public.catalog_items add constraint burrow_default_vase_starter
  check (stable_id<>'shop:flower_vases:c3ccfe58-bb63-4800-a0db-2031f2c1a0eb' or
    (price is not distinct from 0 and plus_only is false and tradable is false
     and metadata->'starter' is not distinct from 'true'::jsonb));
commit;
