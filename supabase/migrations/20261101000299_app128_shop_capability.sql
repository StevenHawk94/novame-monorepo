-- App 1.0.28 version-only registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'Unexpected App 1.0.28 source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='69b716caf95b5a019424583d0c9f726ba250a4d3bf7d7ab4c45e010b5a4b5c0d'
 except select product_id from public.burrow_shop_release_support where release='74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920')
 then raise exception 'Unexpected App 1.0.28 target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select '69b716caf95b5a019424583d0c9f726ba250a4d3bf7d7ab4c45e010b5a4b5c0d',product_id
 from public.burrow_shop_release_support where release='74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='69b716caf95b5a019424583d0c9f726ba250a4d3bf7d7ab4c45e010b5a4b5c0d')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='69b716caf95b5a019424583d0c9f726ba250a4d3bf7d7ab4c45e010b5a4b5c0d')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'App 1.0.28 capability verification failed';end if;
end $$;
commit;
