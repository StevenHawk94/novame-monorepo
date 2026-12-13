-- Rename in place so existing inventory, room slots and gift references resolve the new titles.
begin;
do $rename$
declare
  matched integer;
begin
  update public.catalog_items as c
  set title = names.title
  from (values
  ('limited:holiday26-red-gold:wallpaper', 'Evergreen Starlight'),
  ('limited:holiday26-red-gold:window', 'Velvet Curtain Window'),
  ('limited:holiday26-red-gold:cabinet', 'Gilt-Edge Dresser'),
  ('limited:holiday26-red-gold:shelf', 'Berry Sprig Shelf'),
  ('limited:holiday26-red-gold:light_string', 'Little Wreath Lights'),
  ('limited:holiday26-red-gold:lamp', 'Crimson Petal Lamp'),
  ('limited:holiday26-red-gold:ladder', 'Golden Rung Ladder'),
  ('limited:holiday26-red-gold:rug', 'Golden Rosette Rug'),
  ('limited:holiday26-red-gold:cushion', 'Laurel Leaf Cushion'),
  ('limited:holiday26-red-gold:table', 'Golden Blossom Table'),
  ('limited:holiday26-red-gold:music_player', 'Scarlet Cassette Player'),
  ('limited:holiday26-red-gold:frame', 'Gilt-Trim Frame'),
  ('limited:holiday26-red-gold:vase', 'Winterberry Bouquet'),
  ('limited:holiday26-red-gold:flower_vase', 'Amber Bud Vase'),
  ('limited:holiday26-gingerbread:wallpaper', 'Frosted Fir Wallpaper'),
  ('limited:holiday26-gingerbread:window', 'Cookie Star Window'),
  ('limited:holiday26-gingerbread:cabinet', 'Candy Button Dresser'),
  ('limited:holiday26-gingerbread:shelf', 'Sugar Icing Shelf'),
  ('limited:holiday26-gingerbread:light_string', 'Peppermint Star Lights'),
  ('limited:holiday26-gingerbread:lamp', 'Cherry Check Lamp'),
  ('limited:holiday26-gingerbread:ladder', 'Iced Biscuit Ladder'),
  ('limited:holiday26-gingerbread:rug', 'Peppermint Vine Rug'),
  ('limited:holiday26-gingerbread:cushion', 'Strawberry Check Cushion'),
  ('limited:holiday26-gingerbread:table', 'Shortbread Table'),
  ('limited:holiday26-gingerbread:music_player', 'Peppermint Stereo'),
  ('limited:holiday26-gingerbread:frame', 'Piped Icing Frame'),
  ('limited:holiday26-gingerbread:vase', 'Scarlet Poinsettias'),
  ('limited:holiday26-gingerbread:flower_vase', 'Pink Frosting Vase')
  ) as names(stable_id, title)
  where c.stable_id = names.stable_id;
  get diagnostics matched = row_count;
  if matched <> 28 then
    raise exception 'Expected 28 Holiday Limited furnishings, found %', matched;
  end if;
  update public.catalog_items as c
  set asset = c.asset || art.patch
  from (values
    ('limited:holiday26-red-gold:music_player', '{"sha256":"86bc657f4609d3a186b81dba633067914c9169fb32c02ed334d13fcef91e0e62","width":600,"height":600,"bounds":[20,180,580,600]}'::jsonb),
    ('limited:holiday26-gingerbread:music_player', '{"sha256":"ef4b12efb9d0cc39355959d16c7412ce4db90f9a88f902e519baf1ff85554f92","width":600,"height":600,"bounds":[14,129,584,600]}'::jsonb)
  ) as art(stable_id, patch)
  where c.stable_id = art.stable_id;
end $rename$;
commit;
