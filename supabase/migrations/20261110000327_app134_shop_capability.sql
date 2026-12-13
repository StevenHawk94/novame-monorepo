-- App 1.0.34 version-only compatibility registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'Unexpected App 1.0.34 source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622'
 except select product_id from public.burrow_shop_release_support where release='e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c')
 then raise exception 'Unexpected App 1.0.34 target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select '37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622',product_id
 from public.burrow_shop_release_support where release='e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='37abfee93811fd89671a3c890ea78878799b1cde7660d210e5a9f4af61fed622')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'App 1.0.34 capability verification failed';end if;
end $$;
commit;
