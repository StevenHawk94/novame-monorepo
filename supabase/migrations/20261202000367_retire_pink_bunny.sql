-- The onboarding choice is the new user's only initial plushie.
begin;
set local lock_timeout='5s';
do $retire$
declare
  publisher text := pg_get_functiondef('public.publish_burrow_shop_catalog_v1(jsonb)'::regprocedure);
  anchor constant text := 'entry->''metadata''->>''starter''=''true'')<>1)';
begin
  if strpos(publisher,anchor)=0 then raise exception 'Review catalog starter validation'; end if;
  execute replace(publisher,anchor,
    'entry->''metadata''->>''starter''=''true'')<>case when c=''couple_dolls'' then 0 else 1 end)');
  update public.catalog_items set status='retired', metadata=metadata||'{"starter":false}'::jsonb,updated_at=now()
    where stable_id='placeholder_couple_dolls_01' and category='couple_dolls' and title='Pink Bunny';
  if not found then raise exception 'Expected Pink Bunny catalog identity'; end if;
end $retire$;
alter table public.catalog_items add constraint burrow_pink_bunny_retired
  check (stable_id<>'placeholder_couple_dolls_01' or (status='retired' and metadata->>'starter' is distinct from 'true'));
commit;
