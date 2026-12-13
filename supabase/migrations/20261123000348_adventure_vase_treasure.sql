-- Swap the botanical category for newly drawn Adventure chests. Existing
-- reservations and results keep the exact reward they already recorded.
begin;

do $migration$
declare
  selector text := pg_get_functiondef('public.prepare_adventure_encounters_v2(uuid)'::regprocedure);
  publisher text := pg_get_functiondef('public.publish_burrow_shop_catalog_v1(jsonb)'::regprocedure);
  old_selector constant text := 'and c.category in(''windows'',''lamps'',''vases'',''cushions'',''tables'',''rugs'',''cabinets'',''music_players'',';
  new_selector constant text := replace(old_selector, '''vases''', '''flower_vases''');
  old_policy constant text := $old$
 if p_release->'categories' is distinct from categories or p_release->'treasureCategories' is distinct from
  '["cushions","tables","rugs","vases","lamps","windows","cabinets","music_players","frames","dresser_plants","light_strings","ladders","shelves"]'::jsonb
  then raise exception 'Invalid Shop category policy'; end if;
 select payload into previous from burrow_shop_catalog_releases where release=p_release->>'release';
 if found then
  if previous is distinct from p_release then raise exception 'Release hash already published with different content'; end if;
  return jsonb_build_object('applied',false,'release',p_release->>'release');
 end if;$old$;
  new_policy constant text := $new$
 select payload into previous from burrow_shop_catalog_releases where release=p_release->>'release';
 if found then
  if previous is distinct from p_release then raise exception 'Release hash already published with different content'; end if;
  return jsonb_build_object('applied',false,'release',p_release->>'release');
 end if;
 if p_release->'categories' is distinct from categories or p_release->'treasureCategories' is distinct from (
  select jsonb_agg(category order by ordinal)
  from jsonb_array_elements_text(categories) with ordinality as entry(category,ordinal)
  where category not in('outfits','wallpapers','couple_dolls','vases','games','surprises'))
  then raise exception 'Invalid Shop category policy'; end if;$new$;
begin
  if length(selector) - length(replace(selector, old_selector, '')) <> length(old_selector)
    or length(publisher) - length(replace(publisher, old_policy, '')) <> length(old_policy)
    or strpos(publisher, 'Invalid flower vase default or ownership policy') = 0 then
    raise exception 'Review Adventure treasure and Shop publication definitions before swapping Flowers and Vases';
  end if;

  execute replace(selector, old_selector, new_selector);
  execute replace(publisher, old_policy, new_policy);
end $migration$;

commit;
