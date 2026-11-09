-- Plushie portrait art art-only compatibility registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='6bbe1f559d781e574422a0d307cb16d508b2c95aef31877e6981f61f3e1e1724')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='6bbe1f559d781e574422a0d307cb16d508b2c95aef31877e6981f61f3e1e1724')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'Unexpected Plushie portrait art source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137'
 except select product_id from public.burrow_shop_release_support where release='6bbe1f559d781e574422a0d307cb16d508b2c95aef31877e6981f61f3e1e1724')
 then raise exception 'Unexpected Plushie portrait art target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select '23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137',product_id
 from public.burrow_shop_release_support where release='6bbe1f559d781e574422a0d307cb16d508b2c95aef31877e6981f61f3e1e1724'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='23ba8ee3410ab41e1d17f44c835a0bbba3daf35f7237277705f98593af653137')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'Plushie portrait art capability verification failed';end if;
end $$;
commit;
