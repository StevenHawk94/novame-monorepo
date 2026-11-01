-- Explicitly approved replacement: YZEN9D <-> 88US9W only.
-- Retain the original 2026-11-04 16:29:48.916233Z expiry, not another 7 days.
-- Run through release-test-pair294.mjs after reviewing the current pair version.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
lock table public.burrow_temporary_test_pair,public.burrow_test_transfer_admissions in access exclusive mode;

do $guard$begin
 perform 1 from public.profiles where id in(
  '08bf6e16-663e-465a-9641-1327a37cacb9','36b75655-a89b-45dd-b232-a35db4efe502','4d95e1b8-09e9-4904-aaaa-5e564dabb603') order by id for share;
 perform 1 from public.pairings where user_id in(
  '08bf6e16-663e-465a-9641-1327a37cacb9','36b75655-a89b-45dd-b232-a35db4efe502','4d95e1b8-09e9-4904-aaaa-5e564dabb603') order by user_id for share;
 if not exists(select 1 from profiles a join profiles b
  on b.id='36b75655-a89b-45dd-b232-a35db4efe502'
  join pairings pa on pa.user_id=a.id and pa.partner_user_id=b.id
  join pairings pb on pb.user_id=b.id and pb.partner_user_id=a.id
  where a.id='08bf6e16-663e-465a-9641-1327a37cacb9' and a.invite_code='YZEN9D' and b.invite_code='88US9W')
  then raise exception 'Approved replacement relationship changed';end if;
 if (select count(*) from burrow_temporary_test_pair)<>1 or not exists(
  select 1 from burrow_temporary_test_pair where pair_low='36b75655-a89b-45dd-b232-a35db4efe502'
  and pair_high='4d95e1b8-09e9-4904-aaaa-5e564dabb603' and enabled
  and pair_version='598d48d14cda41f9d15e119f9fb62a15'
  and enabled_at='2026-10-28 16:29:48.916233Z' and expires_at='2026-11-04 16:29:48.916233Z')
  then raise exception 'Original temporary permission changed';end if;
 if statement_timestamp()>='2026-11-04 16:29:48.916233Z'::timestamptz
  then raise exception 'Original permission already expired';end if;
end $guard$;

-- Keep the disabled old row: existing Touch receipts and paid Surprise/gift
-- admissions still need their original identity, never new transfer authority.
alter table public.burrow_temporary_test_pair drop constraint burrow_temporary_test_pair_check;
update public.burrow_temporary_test_pair set enabled=false
 where pair_low='36b75655-a89b-45dd-b232-a35db4efe502' and pair_high='4d95e1b8-09e9-4904-aaaa-5e564dabb603';
alter table public.burrow_temporary_test_pair add constraint burrow_temporary_test_pair_check check(
 (pair_low='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and pair_high='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid and not enabled)
 or (pair_low='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid and pair_high='36b75655-a89b-45dd-b232-a35db4efe502'::uuid
  and expires_at<='2026-11-04 16:29:48.916233Z'::timestamptz));
insert into public.burrow_temporary_test_pair(pair_low,pair_high,pair_version,enabled_at,expires_at)
values('08bf6e16-663e-465a-9641-1327a37cacb9','36b75655-a89b-45dd-b232-a35db4efe502',
 public.burrow_pair_version_v1('08bf6e16-663e-465a-9641-1327a37cacb9','36b75655-a89b-45dd-b232-a35db4efe502'),
 statement_timestamp(),'2026-11-04 16:29:48.916233Z');

-- Existing admission rows are unchanged. Only new transfers authorized by the
-- unchanged live-pair/time predicate can insert admissions for the new pair.
alter table public.burrow_test_transfer_admissions drop constraint burrow_test_transfer_admissions_check;
alter table public.burrow_test_transfer_admissions add constraint burrow_test_transfer_admissions_check check(
 (least(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid
  and greatest(sender_id,recipient_id)='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid)
 or (least(sender_id,recipient_id)='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid
  and greatest(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid));
comment on table public.burrow_temporary_test_pair is
 'Approved replacement YZEN9D/88US9W frozen current relationship only, no later than 2026-11-04T16:29:48.916233Z. Old 24FAGF/88US9W row is permanently disabled for historical receipt recovery. No automatic renewal/re-pair inheritance.';
commit;
