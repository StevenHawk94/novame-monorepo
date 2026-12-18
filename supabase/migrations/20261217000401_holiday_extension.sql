begin;
set local lock_timeout='5s';
-- One approved extension. Do not relax the ordinary schedule lock or repin zones.
do $holiday$
begin
 perform pg_advisory_xact_lock(hashtextextended('limited-shop-events',0));
 update public.burrow_shop_events set ends_local=timestamp '2027-01-04 12:00', version=version+1
 where slug='holiday-2026' and title='Holiday Limited' and published
 and ends_local=timestamp '2026-12-28 12:00';
 if not found and not exists(select from public.burrow_shop_events
    where slug='holiday-2026' and published and ends_local=timestamp '2027-01-04 12:00') then
   raise exception 'unexpected Holiday Limited schedule';
 end if;
end $holiday$;
commit;
