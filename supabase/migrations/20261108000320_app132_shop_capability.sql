-- App 1.0.32 art-only compatibility registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'Unexpected App 1.0.32 source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece'
 except select product_id from public.burrow_shop_release_support where release='23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137')
 then raise exception 'Unexpected App 1.0.32 target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select 'ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece',product_id
 from public.burrow_shop_release_support where release='23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'App 1.0.32 capability verification failed';end if;
end $$;
commit;
