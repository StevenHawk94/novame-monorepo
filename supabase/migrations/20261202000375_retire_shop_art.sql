-- Retire only the audited legacy artwork. Inventory, receipts and media remain owned.
begin;
set local lock_timeout = '5s';
create temporary table retire375(id text primary key) on commit drop;
insert into retire375 values
('burrow_art_cabinets_04'),
('burrow_art_cabinets_06'),
('burrow_art_cabinets_07'),
('burrow_art_cabinets_08'),
('burrow_art_cabinets_09'),
('burrow_art_cabinets_11'),
('burrow_art_cabinets_12'),
('burrow_art_cabinets_13'),
('burrow_art_cabinets_14'),
('burrow_art_cabinets_15'),
('burrow_art_cabinets_19'),
('burrow_art_cabinets_20'),
('burrow_art_cabinets_21'),
('burrow_art_cabinets_22'),
('burrow_art_cabinets_23'),
('burrow_art_couple_dolls_04'),
('burrow_art_couple_dolls_13'),
('burrow_art_couple_dolls_20'),
('burrow_art_couple_dolls_21'),
('burrow_art_couple_dolls_23'),
('burrow_art_couple_dolls_25'),
('burrow_art_couple_dolls_29'),
('burrow_art_couple_dolls_30'),
('burrow_art_couple_dolls_32'),
('burrow_art_couple_dolls_33'),
('burrow_art_light_strings_02'),
('burrow_art_light_strings_05'),
('burrow_art_light_strings_07'),
('burrow_art_light_strings_08'),
('placeholder_couple_dolls_02'),
('shop:cabinets:094231da-7fba-44cc-9bf0-5747c6668a66'),
('shop:cabinets:1f5120fa-05ea-404c-9206-d4deb16d9cd3'),
('shop:cabinets:1f5be4aa-50f7-4ab8-8f22-ba68736e0905'),
('shop:cabinets:33e03146-0450-4904-a6b1-76db0f19c069'),
('shop:cabinets:3a3157eb-d439-4ee8-9eeb-5627d7e17da0'),
('shop:cabinets:793367e5-49e9-4812-b7ac-bd664373124f'),
('shop:cabinets:82ede10b-ecd5-475b-9e5c-c881a1f95b91'),
('shop:cabinets:94ff0cb9-413e-41f6-8396-c51ee276916e'),
('shop:cabinets:b642741b-0a26-4b58-b54b-8abcd53105a1'),
('shop:cabinets:fb2ef8b4-49ec-4ad1-b43c-efecdcee26d1'),
('shop:light_strings:0cff1a91-f39d-48bc-a957-79024f98b81f'),
('shop:light_strings:680b459f-0135-4fdc-adfc-4623ec3af952'),
('surprise:head_all_i_want_for_christmas'),
('surprise:head_all_my_love_for_you'),
('surprise:head_all_the_thanks'),
('surprise:head_bedazzled'),
('surprise:head_brain_full_of_you'),
('surprise:head_cake_jump_scare'),
('surprise:head_charm_drop'),
('surprise:head_cuteness_overload'),
('surprise:head_deeply_in_love_with_you'),
('surprise:head_default_setting_is_you'),
('surprise:head_disco_bae'),
('surprise:head_falling_for_you'),
('surprise:head_find_my_love'),
('surprise:head_gem_reveal'),
('surprise:head_gloss_pass'),
('surprise:head_good_morning'),
('surprise:head_goodnight_kiss'),
('surprise:head_gratitude_receipt'),
('surprise:head_heart_catch'),
('surprise:head_holo_crush'),
('surprise:head_i_heart_you'),
('surprise:head_i_like_you_this_much'),
('surprise:head_i_love_you_all_day'),
('surprise:head_inside_and_out'),
('surprise:head_little_love_delivery'),
('surprise:head_looking_for_love'),
('surprise:head_love_is_chasing_you'),
('surprise:head_love_receipt'),
('surprise:head_merry_christmas'),
('surprise:head_missing_you_forecast'),
('surprise:head_most_thankful_for_you'),
('surprise:head_nyan_rainbow_ride'),
('surprise:head_open_for_a_kiss'),
('surprise:head_peace_offering'),
('surprise:head_photo_booth_fail'),
('surprise:head_pillow_peek'),
('surprise:head_pov_you_miss_me'),
('surprise:head_rainbow_spin'),
('surprise:head_reaction_stack'),
('surprise:head_roll_model'),
('surprise:head_santa_side_quest'),
('surprise:head_side_quest'),
('surprise:head_sleigh_mode'),
('surprise:head_sorry'),
('surprise:head_starfall'),
('surprise:head_stealing_my_heart'),
('surprise:head_this_is_fine'),
('surprise:head_tree_topper'),
('surprise:head_under_the_tree'),
('surprise:head_win_a_clingy_me'),
('surprise:head_you_are_my_universe'),
('surprise:head_you_on_every_channel'),
('surprise:head_you_recharge_me'),
('window_frame_cross_green'),
('window_frame_cross_light_wood'),
('window_frame_cross_navy'),
('window_frame_cross_orange'),
('window_frame_cross_pink'),
('window_frame_cross_purple'),
('window_frame_cross_white'),
('window_frame_curtain_dark_wood'),
('window_frame_curtain_green'),
('window_frame_curtain_light_wood'),
('window_frame_curtain_navy'),
('window_frame_curtain_orange'),
('window_frame_curtain_pink'),
('window_frame_curtain_purple'),
('window_frame_curtain_white'),
('window_frame_pattern_clouds'),
('window_frame_pattern_flowers'),
('window_frame_pattern_gingham'),
('window_frame_pattern_hearts'),
('window_frame_pattern_polka_dots'),
('window_frame_pattern_rainbow'),
('window_frame_pattern_stars'),
('window_frame_pattern_waves'),
('window_frame_theme_christmas'),
('window_frame_theme_gingerbread'),
('window_frame_theme_halloween'),
('window_frame_theme_mushroom'),
('window_frame_theme_snowman'),
('window_frame_theme_sunflower'),
('window_frame_theme_sweetheart'),
('window_frame_valance_dark_wood'),
('window_frame_valance_green'),
('window_frame_valance_light_wood'),
('window_frame_valance_navy'),
('window_frame_valance_orange'),
('window_frame_valance_pink'),
('window_frame_valance_purple'),
('window_frame_valance_white');
do $check$
begin
 if (select count(*) from public.catalog_items c join retire375 t on t.id=c.stable_id
     where (c.category='surprises' and c.item_type='surprise') or
     (c.category in ('cabinets','windows','couple_dolls','light_strings') and c.status='retired'))<>133
 then raise exception 'Retired catalog baseline differs'; end if;
end $check$;
update public.catalog_items c set status='retired',asset=c.asset-'file'-'bundledArtHash',updated_at=now()
from retire375 t where c.stable_id=t.id;
-- Restore only the affected placements. An account does not gain a new toy.
with replacements as (
 select l.owner_id,l.slot,l.item_id,case when l.slot='couple_doll' then coalesce(
  (select g.toy_id from public.burrow_onboarding_gifts g join public.catalog_items c on c.stable_id=g.toy_id and c.status='active'
   join public.user_inventory i on i.item_id=g.toy_id and i.owner_id=g.owner_id where g.owner_id=l.owner_id),
  (select i.item_id from public.user_inventory i where i.owner_id=l.owner_id and i.item_id='placeholder_couple_dolls_01'))
 else (select c.stable_id from public.catalog_items c where c.status='active' and c.metadata->>'starter'='true'
   and c.category=old.category and c.metadata->>'slot'=l.slot) end as replacement
 from public.room_loadouts l join retire375 t on t.id=l.item_id
 join public.catalog_items old on old.stable_id=l.item_id where l.room_type='home'
)
update public.room_loadouts l set item_id=r.replacement,updated_at=now()
 from replacements r where l.room_type='home' and l.owner_id=r.owner_id and l.slot=r.slot and l.item_id=r.item_id and r.replacement is not null;
delete from public.room_loadouts l using retire375 t where l.item_id=t.id and l.room_type='home';
insert into public.burrow_shop_release_support(release,product_id)
 select '2aab068f94942d240130ebee9a12f2414d9c4cc5d1bffa56b656bcf58c2e08d1',product_id
 from public.burrow_shop_release_support where release='760a8940025cf548969fc95a4092fe195e2a731e3a13bab922cbae1dfbbc28d7'
 and not exists(select 1 from retire375 t where t.id=product_id) on conflict do nothing;
do $verify$
declare digest text;
begin
 select encode(sha256(convert_to('['||string_agg(to_json(product_id)::text,',' order by product_id collate "C")||']','UTF8')),'hex')
 into digest from public.burrow_shop_release_support where release='2aab068f94942d240130ebee9a12f2414d9c4cc5d1bffa56b656bcf58c2e08d1';
 if digest is distinct from '2aab068f94942d240130ebee9a12f2414d9c4cc5d1bffa56b656bcf58c2e08d1' then raise exception 'Invalid new capability'; end if;
end $verify$;
commit;
