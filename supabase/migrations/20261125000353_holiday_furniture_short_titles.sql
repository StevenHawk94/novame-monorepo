-- Display names only. Evergreen Starlight and Scarlet Poinsettias are already style names.
begin;
do $rename$
declare
  matched integer;
begin
  update public.catalog_items as c
  set title = names.title
  from (values
    ('limited:holiday26-red-gold:window', 'Velvet Curtain Window', 'Velvet Curtain'),
    ('limited:holiday26-red-gold:cabinet', 'Gilt-Edge Dresser', 'Gilt-Edge'),
    ('limited:holiday26-red-gold:shelf', 'Berry Sprig Shelf', 'Berry Sprig'),
    ('limited:holiday26-red-gold:light_string', 'Little Wreath Lights', 'Little Wreath'),
    ('limited:holiday26-red-gold:lamp', 'Crimson Petal Lamp', 'Crimson Petal'),
    ('limited:holiday26-red-gold:ladder', 'Golden Rung Ladder', 'Golden Rung'),
    ('limited:holiday26-red-gold:rug', 'Golden Rosette Rug', 'Golden Rosette'),
    ('limited:holiday26-red-gold:cushion', 'Laurel Leaf Cushion', 'Laurel Leaf'),
    ('limited:holiday26-red-gold:table', 'Golden Blossom Table', 'Golden Blossom'),
    ('limited:holiday26-red-gold:music_player', 'Scarlet Cassette Player', 'Scarlet Rewind'),
    ('limited:holiday26-red-gold:frame', 'Gilt-Trim Frame', 'Gilt-Trim'),
    ('limited:holiday26-red-gold:vase', 'Winterberry Bouquet', 'Winterberry'),
    ('limited:holiday26-red-gold:flower_vase', 'Amber Bud Vase', 'Amber Bud'),
    ('limited:holiday26-gingerbread:wallpaper', 'Frosted Fir Wallpaper', 'Frosted Fir'),
    ('limited:holiday26-gingerbread:window', 'Cookie Star Window', 'Cookie Star'),
    ('limited:holiday26-gingerbread:cabinet', 'Candy Button Dresser', 'Candy Button'),
    ('limited:holiday26-gingerbread:shelf', 'Sugar Icing Shelf', 'Sugar Icing'),
    ('limited:holiday26-gingerbread:light_string', 'Peppermint Star Lights', 'Peppermint Star'),
    ('limited:holiday26-gingerbread:lamp', 'Cherry Check Lamp', 'Cherry Check'),
    ('limited:holiday26-gingerbread:ladder', 'Iced Biscuit Ladder', 'Iced Biscuit'),
    ('limited:holiday26-gingerbread:rug', 'Peppermint Vine Rug', 'Peppermint Vine'),
    ('limited:holiday26-gingerbread:cushion', 'Strawberry Check Cushion', 'Strawberry Check'),
    ('limited:holiday26-gingerbread:table', 'Shortbread Table', 'Shortbread'),
    ('limited:holiday26-gingerbread:music_player', 'Peppermint Stereo', 'Peppermint Swirl'),
    ('limited:holiday26-gingerbread:frame', 'Piped Icing Frame', 'Piped Icing'),
    ('limited:holiday26-gingerbread:flower_vase', 'Pink Frosting Vase', 'Pink Frosting')
  ) as names(stable_id, previous_title, title)
  where c.stable_id = names.stable_id and c.title in (names.previous_title, names.title);
  get diagnostics matched = row_count;
  if matched <> 26 then
    raise exception 'Expected 26 holiday furniture titles to shorten, found %', matched;
  end if;
end $rename$;
commit;
