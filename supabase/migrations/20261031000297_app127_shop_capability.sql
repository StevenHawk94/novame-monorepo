-- App 1.0.27 version-only registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='820c2e8f360291bab390f9d0ce7100b892eafb3fc75946185f0a7d6b33efc269')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='820c2e8f360291bab390f9d0ce7100b892eafb3fc75946185f0a7d6b33efc269')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'Unexpected App 1.0.27 source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920'
 except select product_id from public.burrow_shop_release_support where release='820c2e8f360291bab390f9d0ce7100b892eafb3fc75946185f0a7d6b33efc269')
 then raise exception 'Unexpected App 1.0.27 target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select '74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920',product_id
 from public.burrow_shop_release_support where release='820c2e8f360291bab390f9d0ce7100b892eafb3fc75946185f0a7d6b33efc269'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='74b95183db350d90292be24b6d8538536177fac66a3a2be7aed1ad5368db6920')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'App 1.0.27 capability verification failed';end if;
end $$;
commit;
