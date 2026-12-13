-- Switch the starter offer by permanent product ID, preserving individual ownership.
begin;
do $radio$
declare
  affected integer;
begin
  -- Keep established personal rooms on their former implicit starter. A saved
  -- selection always wins. New accounts have no Candy starter inventory row.
  insert into public.room_loadouts(room_type,owner_id,slot,item_id,updated_by)
    select 'home',i.owner_id,'music_player',i.item_id,i.owner_id
    from public.user_inventory i
    join public.catalog_items c on c.stable_id=i.item_id and c.metadata->>'starter'='true'
    where i.item_id='placeholder_music_players_01' and i.source='starter'
    on conflict(owner_id,slot) where room_type='home' do nothing;

  perform set_config('burrow.price_admin','{"batch":"b3630000-0000-4000-8000-000000000001","reason":"Cocoa becomes the starter radio; Candy becomes the 120-carrot Plus offer"}',true);
  update public.catalog_items c
  set asset=c.asset||jsonb_build_object('file',v.file,'ordinal',v.ordinal,'bundledArtHash',v.hash),
      metadata=c.metadata||jsonb_build_object('artOrdinal',v.ordinal,'starter',v.ordinal=1),
      price=case c.stable_id when 'burrow_art_music_players_03' then 0 when 'placeholder_music_players_01' then 120 else c.price end,
      plus_only=case c.stable_id when 'burrow_art_music_players_03' then false when 'placeholder_music_players_01' then true else c.plus_only end,
      updated_at=now()
  from (values
      ('burrow_art_music_players_03', 'burrow-webp/room decoration/radio/Default-Cocoa.webp', 1, '3262a3260dc6e1e67ce6da1f1ad945b38220a54d044d39c9dca1a8287c279d12'),
      ('burrow_art_music_players_04', 'burrow-webp/room decoration/radio/Mixtape.webp', 4, 'f24d114dfd1b73f45ff56f811c7119063190cb92939bc10b945bfad3f8a30bd1'),
      ('burrow_art_music_players_05', 'burrow-webp/room decoration/radio/Beats.webp', 5, '218bc1452a1f909cdad6a752998dcbe0bcd33478d60e4624bc3091b2a5122c3c'),
      ('burrow_art_music_players_06', 'burrow-webp/room decoration/radio/Amber.webp', 6, '7e9451872845f86fbee1ad1fc30f4841d2364a09c616fce93bd0787cabce356e'),
      ('burrow_art_music_players_07', 'burrow-webp/room decoration/radio/Lavender.webp', 7, '212e855bbc07ceb620d3bdb72f544d952cd4e4b2e64728f3b882f0a0cce4a1a0'),
      ('burrow_art_music_players_08', 'burrow-webp/room decoration/radio/Fern.webp', 8, 'ba5ed808f46808b4ba16ac08b507fb4e900f5cb7355996955e6dc3beeeae63cb'),
      ('placeholder_music_players_01', 'burrow-webp/room decoration/radio/Candy.webp', 3, 'b0cd21e2a1205b03bc1ad67e3187505395106a7978f84633c14b4c91eff9f51b'),
      ('placeholder_music_players_02', 'burrow-webp/room decoration/radio/Matcha.webp', 2, '182e86ddddf60bedb06da9b8f7ad282c47365086468dd642d21596e640d5e22a')
  ) as v(id,file,ordinal,hash)
  where c.stable_id=v.id and c.category='music_players' and c.metadata->>'slot'='music_player'
    and c.status='active';
  get diagnostics affected=row_count;
  if affected<>8 then raise exception 'Expected eight active radio styles'; end if;
end $radio$;
commit;
