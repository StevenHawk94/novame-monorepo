-- User reauthorized BWYHYJ / VPRWNG on 2026-11-05: original scope, NEW 168-hour window.
-- Exact current mutual relationship only. No own Plus, domains, wallets or quota writes.
begin;
set local lock_timeout='5s';set local statement_timeout='60s';
lock table public.burrow_temporary_test_pair,public.burrow_test_transfer_admissions in access exclusive mode;
do $release$
declare v_start timestamptz:=statement_timestamp();v_expiry timestamptz:=statement_timestamp()+interval '168 hours';
begin
 perform 1 from profiles where id in('3cdcf395-007a-458e-a42c-0159f42722a5','3eaecb50-42c5-41cd-a687-7cf103fb4cfb') order by id for share;
 perform 1 from pairings where user_id in('3cdcf395-007a-458e-a42c-0159f42722a5','3eaecb50-42c5-41cd-a687-7cf103fb4cfb') order by user_id for share;
 if not exists(select 1 from profiles a join profiles b on b.id='3eaecb50-42c5-41cd-a687-7cf103fb4cfb'
  join pairings pa on pa.user_id=a.id and pa.partner_user_id=b.id
  join pairings pb on pb.user_id=b.id and pb.partner_user_id=a.id
  where a.id='3cdcf395-007a-458e-a42c-0159f42722a5' and a.invite_code='VPRWNG' and b.invite_code='BWYHYJ') then raise exception 'Approved replacement relationship changed';end if;
 if (select count(*) from burrow_temporary_test_pair)<>4
  or not exists(select 1 from burrow_temporary_test_pair where pair_low='72e948f4-fb1e-4fb5-a57e-072df6bcfac0' and pair_high='7e46b974-e2d1-4066-89b8-1657591efa0d' and enabled and expires_at='2026-11-04 16:29:48.916233Z')
  or exists(select 1 from burrow_temporary_test_pair where pair_low<>'72e948f4-fb1e-4fb5-a57e-072df6bcfac0' and enabled)
 then raise exception 'Reviewed old test configuration changed';end if;
 alter table public.burrow_temporary_test_pair drop constraint burrow_temporary_test_pair_check;
 update public.burrow_temporary_test_pair set enabled=false where enabled;
 -- Materialize the absolute deadline in the CHECK: no later UPDATE can renew it.
 execute format($ddl$alter table public.burrow_temporary_test_pair add constraint burrow_temporary_test_pair_check check(
 (pair_low='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and pair_high='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid and not enabled)
 or (pair_low='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid and pair_high='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and not enabled)
 or (pair_low='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28'::uuid and pair_high='e6edb360-3cce-4d4f-acab-48c2bd614b63'::uuid and not enabled)
 or (pair_low='72e948f4-fb1e-4fb5-a57e-072df6bcfac0'::uuid and pair_high='7e46b974-e2d1-4066-89b8-1657591efa0d'::uuid and not enabled)
 or (pair_low='3cdcf395-007a-458e-a42c-0159f42722a5'::uuid and pair_high='3eaecb50-42c5-41cd-a687-7cf103fb4cfb'::uuid and expires_at<=%L::timestamptz))$ddl$,v_expiry);
 insert into public.burrow_temporary_test_pair(pair_low,pair_high,pair_version,enabled_at,expires_at)
 values('3cdcf395-007a-458e-a42c-0159f42722a5','3eaecb50-42c5-41cd-a687-7cf103fb4cfb',burrow_pair_version_v1('3cdcf395-007a-458e-a42c-0159f42722a5','3eaecb50-42c5-41cd-a687-7cf103fb4cfb'),v_start,v_expiry);
end $release$;
-- Old immutable transaction admissions remain usable for their original completion only.
alter table public.burrow_test_transfer_admissions drop constraint burrow_test_transfer_admissions_check;
alter table public.burrow_test_transfer_admissions add constraint burrow_test_transfer_admissions_check check(
 (least(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and greatest(sender_id,recipient_id)='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid)
 or (least(sender_id,recipient_id)='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid and greatest(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid)
 or (least(sender_id,recipient_id)='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28'::uuid and greatest(sender_id,recipient_id)='e6edb360-3cce-4d4f-acab-48c2bd614b63'::uuid)
 or (least(sender_id,recipient_id)='72e948f4-fb1e-4fb5-a57e-072df6bcfac0'::uuid and greatest(sender_id,recipient_id)='7e46b974-e2d1-4066-89b8-1657591efa0d'::uuid)
 or (least(sender_id,recipient_id)='3cdcf395-007a-458e-a42c-0159f42722a5'::uuid and greatest(sender_id,recipient_id)='3eaecb50-42c5-41cd-a687-7cf103fb4cfb'::uuid));
comment on table public.burrow_temporary_test_pair is
 'User reauthorized BWYHYJ/VPRWNG current mutual relationship for 168 hours from activation. Previous configurations disabled, historical admissions retained. No automatic renewal, re-pair inheritance, own Plus or economy changes.';
commit;
