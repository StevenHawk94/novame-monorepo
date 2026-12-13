-- App 1.0.33 art-only compatibility registration; no catalogue publication or user writes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'Unexpected App 1.0.33 source capability set';end if;
 if exists(select product_id from public.burrow_shop_release_support where release='e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c'
 except select product_id from public.burrow_shop_release_support where release='ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece')
 then raise exception 'Unexpected App 1.0.33 target capability set';end if;
end $$;
insert into public.burrow_shop_release_support(release,product_id)
 select 'e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c',product_id
 from public.burrow_shop_release_support where release='ea30da0c0da350d88288130359e1a152bfe2d1ddab91666abe9ca5beb0c22ece'
 on conflict(release,product_id) do nothing;
do $$begin
 if (select count(*) from public.burrow_shop_release_support where release='e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c')<>580
 or (select md5(string_agg(product_id,E'\n' order by product_id collate "C")) from public.burrow_shop_release_support where release='e1470ef6c98e36ba06ee506fe26b89baafdbaffe716c710fcbbde599fe73c52c')<>'13979b60614fecbb5ade72be6d1e967e'
 then raise exception 'App 1.0.33 capability verification failed';end if;
end $$;
commit;
