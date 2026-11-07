-- App 1.0.31 version-only registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'Unexpected App 1.0.31 source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='1c4c9383540894a4c7691acb158921e24469dc2a4af559741bb00982ce9d73da'
 except select product_id from public.burrow_shop_release_support where release='bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3')
 then raise exception 'Unexpected App 1.0.31 target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select '1c4c9383540894a4c7691acb158921e24469dc2a4af559741bb00982ce9d73da',product_id
 from public.burrow_shop_release_support where release='bbd4d3a3ad19f5affba826f9aee29b5c7158856d31c60e1dd5c36f0a25438de3'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='1c4c9383540894a4c7691acb158921e24469dc2a4af559741bb00982ce9d73da')<>571
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='1c4c9383540894a4c7691acb158921e24469dc2a4af559741bb00982ce9d73da')<>'db51870b8dc3abdad5f51f41b9f368a4'
 then raise exception 'App 1.0.31 capability verification failed';end if;
end $$;
commit;
