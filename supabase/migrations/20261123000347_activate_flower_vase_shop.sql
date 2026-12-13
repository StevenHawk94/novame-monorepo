-- Apply after the API that recognizes the new category and matching Admin UI
-- are deployed in the same environment. Only the staged Vase offers go live.
begin;
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
select pg_advisory_xact_lock(hashtextextended('burrow-shop-prices',0));

do $migration$
declare
  candidate_release constant text := '7db733d7466cf0eaacdf5d1ad9bdc4d7faea891a00eec92f68b4301958970092';
  actual_digest text;
  activated integer;
begin
  select encode(sha256(convert_to('[' || string_agg(to_json(product_id)::text, ',' order by product_id collate "C") || ']', 'UTF8')), 'hex')
    into actual_digest from public.burrow_shop_release_support where release = candidate_release;
  if actual_digest is distinct from candidate_release then
    raise exception 'Candidate bundle capability changed since staging';
  end if;
  if (select count(*) from public.catalog_items where category = 'flower_vases') <> 15 then
    raise exception 'The staged Vase catalog differs from the reviewed scope';
  end if;
  update public.catalog_items c set status = 'active', updated_at = now()
    where c.category = 'flower_vases' and c.status = 'draft'
      and c.revision_id = (select value from public.app_config where key = 'app_major_update_content_revision')
      and c.item_type = 'decor' and c.price = 100 and c.plus_only = false
      and c.metadata->>'slot' = 'flower_vase' and c.metadata->>'starter' = 'false'
      and exists(select 1 from public.burrow_shop_release_support s
        where s.release = candidate_release and s.product_id = c.stable_id);
  get diagnostics activated = row_count;
  if activated <> 15 then raise exception 'Vase offers or bundle capability changed since staging'; end if;
end $migration$;

commit;
