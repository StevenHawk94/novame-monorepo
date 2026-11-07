-- App 1.0.30 version-only registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='c5688d79be994fb85a5e288d0e9ea503c69a74b9a94c9a6e49aa4ad992792838')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='c5688d79be994fb85a5e288d0e9ea503c69a74b9a94c9a6e49aa4ad992792838')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'Unexpected App 1.0.30 source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3'
 except select product_id from public.burrow_shop_release_support where release='c5688d79be994fb85a5e288d0e9ea503c69a74b9a94c9a6e49aa4ad992792838')
 then raise exception 'Unexpected App 1.0.30 target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select 'bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3',product_id
 from public.burrow_shop_release_support where release='c5688d79be994fb85a5e288d0e9ea503c69a74b9a94c9a6e49aa4ad992792838'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'App 1.0.30 capability verification failed';end if;
end $$;
commit;
