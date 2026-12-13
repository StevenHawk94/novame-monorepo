begin;
-- Replace offers in the existing event. Historical IDs remain active for
-- owned inventory, rooms and gifts, while the event no longer sells them.
select pg_advisory_xact_lock(hashtextextended('limited-shop-events',0));
do $migration$
begin
  if (select array_agg(item_id order by item_id collate "C") from public.burrow_shop_event_items
      where event_slug='holiday-2026') is distinct from array[
    'limited:holiday26:cabinet',
    'limited:holiday26:cushion',
    'limited:holiday26:flower_vase',
    'limited:holiday26:frame',
    'limited:holiday26:ladder',
    'limited:holiday26:lamp',
    'limited:holiday26:light_string',
    'limited:holiday26:music_player',
    'limited:holiday26:rug',
    'limited:holiday26:shelf',
    'limited:holiday26:table',
    'limited:holiday26:vase',
    'limited:holiday26:window'
  ] then raise exception 'Review Holiday Limited offers before applying this migration'; end if;
end $migration$;
create temporary table holiday26_replacement(
  id text primary key, title text, category text, metadata jsonb, plus_only boolean, asset jsonb, position integer
) on commit drop;
insert into holiday26_replacement values
  ('limited:holiday26-red-gold:wallpaper', 'Red Gold Wallpaper', 'wallpapers', '{"slot":"wallpaper","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"926cfd174754e8c918ad658aa5b22cf21679f179deb59c13a9fe8c3bfbc696aa","width":543,"height":724,"bounds":[0,0,543,724]}'::jsonb, 0),
  ('limited:holiday26-red-gold:window', 'Red Gold Window', 'windows', '{"slot":"window","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"7ad4333dc47357d96ebfbe8e499e649b1aac48d095ac0034d3dca6c07bc94cd0","width":512,"height":512,"bounds":[30,64,482,511],"windowFrameKey":"Holiday_Red_Gold"}'::jsonb, 1),
  ('limited:holiday26-red-gold:cabinet', 'Red Gold Cabinet', 'cabinets', '{"slot":"cabinet","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"6d2a32ed5168680a00a468e577a7c0b7a871866874dad2e9d4cbf48885a1f6b5","width":500,"height":330,"bounds":[9,0,491,326]}'::jsonb, 2),
  ('limited:holiday26-red-gold:shelf', 'Red Gold Book Shelves', 'shelves', '{"slot":"shelf","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"9364114e6487d4e4520cb6757279567ede6c963d879b26d74b4217a122b2e1a8","width":625,"height":187,"bounds":[40,43,583,164]}'::jsonb, 3),
  ('limited:holiday26-red-gold:light_string', 'Red Gold String Light', 'light_strings', '{"slot":"light_string","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"9fea59d62e612c93350594621aa639b6b52003b841b954004d50f2b8a3f49e11","width":625,"height":187,"bounds":[0,26,625,150]}'::jsonb, 4),
  ('limited:holiday26-red-gold:lamp', 'Red Gold Floor Lamp', 'lamps', '{"slot":"lamp","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"6b077473f8d135e18513f94ccf49bccfb894e6ecd272c7b47f6b45fbd0e31624","width":300,"height":600,"bounds":[32,70,271,599]}'::jsonb, 5),
  ('limited:holiday26-red-gold:ladder', 'Red Gold Ladder', 'ladders', '{"slot":"ladder","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"adb7e8198460da78efee718900498df604eeecdc57ef6d69cb1866f0b490783f","width":600,"height":600,"bounds":[121,12,499,600]}'::jsonb, 6),
  ('limited:holiday26-red-gold:rug', 'Red Gold Rug', 'rugs', '{"slot":"rug","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"90a93addc1013397da3293abeab884740ccd221944be822e99d1cfb380114486","width":800,"height":150,"bounds":[43,14,763,139]}'::jsonb, 7),
  ('limited:holiday26-red-gold:cushion', 'Red Gold Cushion', 'cushions', '{"slot":"cushion","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"0a378128d2208add34a7f8314e464405c7a8903612d20aa5ff8d2f2d94deb701","width":800,"height":400,"bounds":[58,15,746,399]}'::jsonb, 8),
  ('limited:holiday26-red-gold:table', 'Red Gold Table', 'tables', '{"slot":"table","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"be2aff34fc413eac8760f65918fe59c69b661e24b188c8f9d6ffc1fbfdeb5a5d","width":500,"height":300,"bounds":[44,0,455,278]}'::jsonb, 9),
  ('limited:holiday26-red-gold:music_player', 'Red Gold Music Player', 'music_players', '{"slot":"music_player","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"811c37fd6bc13b206de8caa3e414a985888063261e9ca036f832dd59f012353d","width":600,"height":600,"bounds":[25,112,577,600]}'::jsonb, 10),
  ('limited:holiday26-red-gold:frame', 'Red Gold Photo Frame', 'frames', '{"slot":"frame","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"e290977e5500e45e7f7714e3ffc56215b80bbb3f7e1e545e80530cb2ff16a483","width":500,"height":500,"bounds":[96,2,403,473],"photoBounds":[151,143,349,418]}'::jsonb, 11),
  ('limited:holiday26-red-gold:vase', 'Red Gold Flower', 'vases', '{"slot":"vase","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"f0bba408108f89bd4c68a5cc7334f7df3548c290ed1cfe27b2b2fae0075a944f","width":500,"height":500,"bounds":[72,35,417,435]}'::jsonb, 12),
  ('limited:holiday26-red-gold:flower_vase', 'Red Gold Vase', 'flower_vases', '{"slot":"flower_vase","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"7b06a51b1251731adcaebc79578255015e6a8f58d70f313bda416b1292d5887c","width":500,"height":500,"bounds":[156,289,343,500]}'::jsonb, 13),
  ('limited:holiday26-red-gold:couple_doll', 'Red Gold Santa Plushie', 'couple_dolls', '{"slot":"couple_doll","limitedGroup":"Red Gold"}'::jsonb, false, '{"renderer":"limited-webp","sha256":"f447ec15a8a8e15cc32de2e067830bc616fc283749ea798d1a80b5d777cd6cb6","width":512,"height":768,"bounds":[121,224,420,703],"skinMaskSha256":"b6240a6df801a5b88e242445281eb163db5c06656c820993c094eefaeed43172"}'::jsonb, 14),
  ('limited:holiday26-gingerbread:wallpaper', 'Gingerbread Wallpaper', 'wallpapers', '{"slot":"wallpaper","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"c0d80019b7383e86c13a3bbe4630fd0508d6e00bcbe344719d8167737ded77f3","width":543,"height":724,"bounds":[0,0,543,724]}'::jsonb, 15),
  ('limited:holiday26-gingerbread:window', 'Gingerbread Window', 'windows', '{"slot":"window","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"85733486c65daefa034d78cdec075d4937ceb9271e5103dfd707f3ae4db649f8","width":512,"height":512,"bounds":[30,64,482,511],"windowFrameKey":"Holiday_Gingerbread"}'::jsonb, 16),
  ('limited:holiday26-gingerbread:cabinet', 'Gingerbread Cabinet', 'cabinets', '{"slot":"cabinet","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"228d2fe50e6ef5f31680ed49d2824c628d53d13450f169c2868d1c92472e502b","width":500,"height":330,"bounds":[9,0,491,326]}'::jsonb, 17),
  ('limited:holiday26-gingerbread:shelf', 'Gingerbread Book Shelves', 'shelves', '{"slot":"shelf","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"024c92caaf832be2aea2493958db66851dfe86d6b23a581dcf8ae8323043fe8e","width":625,"height":187,"bounds":[40,43,583,164]}'::jsonb, 18),
  ('limited:holiday26-gingerbread:light_string', 'Gingerbread String Light', 'light_strings', '{"slot":"light_string","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"81009f9cdf8e32e4db7b4aebc1709d06776ad9dda402e93a8bc9a651ec391dec","width":625,"height":187,"bounds":[0,26,625,150]}'::jsonb, 19),
  ('limited:holiday26-gingerbread:lamp', 'Gingerbread Floor Lamp', 'lamps', '{"slot":"lamp","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"90a2b0a739c54191308558750f9e3eeb8fac7569affd77480bad892143a7029a","width":300,"height":600,"bounds":[32,69,271,599]}'::jsonb, 20),
  ('limited:holiday26-gingerbread:ladder', 'Gingerbread Ladder', 'ladders', '{"slot":"ladder","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"7d471acc86a80e93d6449eaa52531dabdcf65f30559b46a8211acb175417821b","width":600,"height":600,"bounds":[121,12,499,600]}'::jsonb, 21),
  ('limited:holiday26-gingerbread:rug', 'Gingerbread Rug', 'rugs', '{"slot":"rug","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"1325d02510d741493124ff5e8a8340f3800c482317baf88ee40a3505b2b47b16","width":800,"height":150,"bounds":[43,14,763,139]}'::jsonb, 22),
  ('limited:holiday26-gingerbread:cushion', 'Gingerbread Cushion', 'cushions', '{"slot":"cushion","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"944bed6491a4a663e56f35de890a31ed45d645d7c8502537460e33cafb816cac","width":800,"height":400,"bounds":[58,15,746,399]}'::jsonb, 23),
  ('limited:holiday26-gingerbread:table', 'Gingerbread Table', 'tables', '{"slot":"table","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"2f8c31bb8a2a679e898966d8199052845c202fdd315b3392f1b11cd6257f5c3d","width":500,"height":300,"bounds":[44,0,455,277]}'::jsonb, 24),
  ('limited:holiday26-gingerbread:music_player', 'Gingerbread Music Player', 'music_players', '{"slot":"music_player","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"28806e03f0f4e7a992cb3f44cdd03eacc31134626925057c0a1889cadeab84a9","width":600,"height":600,"bounds":[25,112,577,600]}'::jsonb, 25),
  ('limited:holiday26-gingerbread:frame', 'Gingerbread Photo Frame', 'frames', '{"slot":"frame","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"3e643038f3002d43af903ec844beaa5fa3e147fe034bebc86c6e50a15b39ea46","width":500,"height":500,"bounds":[96,2,404,473],"photoBounds":[156,136,344,409]}'::jsonb, 26),
  ('limited:holiday26-gingerbread:vase', 'Gingerbread Flower', 'vases', '{"slot":"vase","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"074a903a7b8ad96668bf0baa1ac558ce9d7fe6ca625e68ba64d10987a5e9df7d","width":500,"height":500,"bounds":[72,35,417,435]}'::jsonb, 27),
  ('limited:holiday26-gingerbread:flower_vase', 'Gingerbread Vase', 'flower_vases', '{"slot":"flower_vase","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"0e0c74af1f18317da3ec024cead33141323b8aac38645f04526dc3221818f0ee","width":500,"height":500,"bounds":[156,289,343,500]}'::jsonb, 28),
  ('limited:holiday26-gingerbread:couple_doll', 'Gingerbread Reindeer Plushie', 'couple_dolls', '{"slot":"couple_doll","limitedGroup":"Gingerbread"}'::jsonb, true, '{"renderer":"limited-webp","sha256":"79bc7f130ad66ecca18b6d672b04d4ae096f5c8d36e7cd85c03ec741b2e4ec1a","width":512,"height":768,"bounds":[76,232,427,705],"skinMaskSha256":"c8d5c63ddc260ceed47dced6dcb8c027c98ca08f58ac9a5548b2749e5754813a"}'::jsonb, 29);
insert into public.catalog_items(stable_id,revision_id,item_type,category,title,price,plus_only,tradable,tags,metadata,asset,status)
select id,(select value from public.app_config where key='app_major_update_content_revision'),
  'decor',category,title,100,plus_only,true,array['burrow','limited_shop'],metadata,asset,'active'
from holiday26_replacement;
delete from public.burrow_shop_event_items where event_slug='holiday-2026';
insert into public.burrow_shop_event_items(item_id,event_slug,position)
select id,'holiday-2026',position from holiday26_replacement;
update public.burrow_shop_events set version=version+1 where slug='holiday-2026';
commit;
