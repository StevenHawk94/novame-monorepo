-- User-approved replacement RC82ZF <-> 4FX5MV, current mutual relationship only.
-- Original expiry preserved. No own Plus, economics, balances or quota writes.
begin;
set local lock_timeout='5s';set local statement_timeout='60s';
lock table public.burrow_temporary_test_pair,public.burrow_test_transfer_admissions in access exclusive mode;
do $guard$begin
 perform 1 from profiles where id in('72e948f4-fb1e-4fb5-a57e-072df6bcfac0','7e46b974-e2d1-4066-89b8-1657591efa0d') order by id for share;
 perform 1 from pairings where user_id in('72e948f4-fb1e-4fb5-a57e-072df6bcfac0','7e46b974-e2d1-4066-89b8-1657591efa0d') order by user_id for share;
 if not exists(select 1 from profiles a join profiles b on b.id='7e46b974-e2d1-4066-89b8-1657591efa0d'
  join pairings pa on pa.user_id=a.id and pa.partner_user_id=b.id
  join pairings pb on pb.user_id=b.id and pb.partner_user_id=a.id
  where a.id='72e948f4-fb1e-4fb5-a57e-072df6bcfac0' and a.invite_code='RC82ZF' and b.invite_code='4FX5MV') then raise exception 'Approved replacement relationship changed';end if;
 if (select count(*) from burrow_temporary_test_pair)<>3
  or not exists(select 1 from burrow_temporary_test_pair where pair_low='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28' and pair_high='e6edb360-3cce-4d4f-acab-48c2bd614b63' and enabled and expires_at='2026-11-04 16:29:48.916233Z')
  or exists(select 1 from burrow_temporary_test_pair where pair_low<>'d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28' and enabled)
  then raise exception 'Reviewed old test configuration changed';end if;
 if statement_timestamp()>='2026-11-04 16:29:48.916233Z'::timestamptz then raise exception 'Original permission already expired';end if;
end $guard$;
alter table public.burrow_temporary_test_pair drop constraint burrow_temporary_test_pair_check;
update public.burrow_temporary_test_pair set enabled=false where enabled;
alter table public.burrow_temporary_test_pair add constraint burrow_temporary_test_pair_check check(
 (pair_low='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and pair_high='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid and not enabled)
 or (pair_low='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid and pair_high='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and not enabled)
 or (pair_low='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28'::uuid and pair_high='e6edb360-3cce-4d4f-acab-48c2bd614b63'::uuid and not enabled)
 or (pair_low='72e948f4-fb1e-4fb5-a57e-072df6bcfac0'::uuid and pair_high='7e46b974-e2d1-4066-89b8-1657591efa0d'::uuid and expires_at<='2026-11-04 16:29:48.916233Z'::timestamptz));
insert into public.burrow_temporary_test_pair(pair_low,pair_high,pair_version,enabled_at,expires_at)
values('72e948f4-fb1e-4fb5-a57e-072df6bcfac0','7e46b974-e2d1-4066-89b8-1657591efa0d',burrow_pair_version_v1('72e948f4-fb1e-4fb5-a57e-072df6bcfac0','7e46b974-e2d1-4066-89b8-1657591efa0d'),statement_timestamp(),'2026-11-04 16:29:48.916233Z');
-- Retain old immutable transaction admissions for completion, not new authority.
alter table public.burrow_test_transfer_admissions drop constraint burrow_test_transfer_admissions_check;
alter table public.burrow_test_transfer_admissions add constraint burrow_test_transfer_admissions_check check(
 (least(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and greatest(sender_id,recipient_id)='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid)
 or (least(sender_id,recipient_id)='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid and greatest(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid)
 or (least(sender_id,recipient_id)='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28'::uuid and greatest(sender_id,recipient_id)='e6edb360-3cce-4d4f-acab-48c2bd614b63'::uuid)
 or (least(sender_id,recipient_id)='72e948f4-fb1e-4fb5-a57e-072df6bcfac0'::uuid and greatest(sender_id,recipient_id)='7e46b974-e2d1-4066-89b8-1657591efa0d'::uuid));
comment on table public.burrow_temporary_test_pair is
 'Approved RC82ZF/4FX5MV frozen current relationship only; original 2026-11-04T16:29:48.916233Z expiry retained. Previous configurations disabled and preserved for receipt recovery; no automatic renewal or re-pair inheritance.';
commit;
