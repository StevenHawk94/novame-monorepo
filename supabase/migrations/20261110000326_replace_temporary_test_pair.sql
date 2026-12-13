-- User-approved replacement HP6SB7 <-> XX7MZF; current mutual relationship only.
-- Preserve the existing permission's absolute expiry and original scope. No own Plus, domain or balance changes.
begin;
set local lock_timeout='5s';set local statement_timeout='60s';
lock table public.burrow_temporary_test_pair,public.burrow_test_transfer_admissions in access exclusive mode;
do $guard$begin
 perform 1 from profiles where id in('43488635-a2d7-41a5-a443-daaf662a16e4','6e57c9e5-fcea-4806-9b11-44a05ee8f25b') order by id for share;
 perform 1 from pairings where user_id in('43488635-a2d7-41a5-a443-daaf662a16e4','6e57c9e5-fcea-4806-9b11-44a05ee8f25b') order by user_id for share;
 if not exists(select 1 from profiles a join profiles b on b.id='6e57c9e5-fcea-4806-9b11-44a05ee8f25b'
  join pairings pa on pa.user_id=a.id and pa.partner_user_id=b.id
  join pairings pb on pb.user_id=b.id and pb.partner_user_id=a.id
  where a.id='43488635-a2d7-41a5-a443-daaf662a16e4' and a.invite_code='HP6SB7' and b.invite_code='XX7MZF') then raise exception 'Approved replacement relationship changed';end if;
 if (select count(*) from burrow_temporary_test_pair)<>10
  or not exists(select 1 from burrow_temporary_test_pair where pair_low='1ade3fff-c0f3-4610-8276-bfb737aaeb06' and pair_high='96c4d9b2-7878-4fda-8b3a-5062353a871a' and enabled and expires_at='2026-11-12T15:01:59.318797Z')
  or exists(select 1 from burrow_temporary_test_pair where pair_low<>'1ade3fff-c0f3-4610-8276-bfb737aaeb06' and enabled)
  then raise exception 'Reviewed old test configuration changed';end if;
 if statement_timestamp()>='2026-11-12T15:01:59.318797Z'::timestamptz then raise exception 'Original permission already expired';end if;
end $guard$;
alter table public.burrow_temporary_test_pair drop constraint burrow_temporary_test_pair_check;
update public.burrow_temporary_test_pair set enabled=false where enabled;
alter table public.burrow_temporary_test_pair add constraint burrow_temporary_test_pair_check check(
 (pair_low='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid and pair_high='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and not enabled)
 or (pair_low='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and pair_high='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid and not enabled)
 or (pair_low='3cdcf395-007a-458e-a42c-0159f42722a5'::uuid and pair_high='3eaecb50-42c5-41cd-a687-7cf103fb4cfb'::uuid and not enabled)
 or (pair_low='72e948f4-fb1e-4fb5-a57e-072df6bcfac0'::uuid and pair_high='7e46b974-e2d1-4066-89b8-1657591efa0d'::uuid and not enabled)
 or (pair_low='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28'::uuid and pair_high='e6edb360-3cce-4d4f-acab-48c2bd614b63'::uuid and not enabled)
 or (pair_low='234bb88e-642d-48c7-a7b1-203c99ce874f'::uuid and pair_high='7422bd97-dfb1-4262-a880-070174e80110'::uuid and not enabled)
 or (pair_low='12e29ce8-a4fa-4677-9e29-b2b2215b813d'::uuid and pair_high='93740b0b-e736-4276-8302-904f662379ac'::uuid and not enabled)
 or (pair_low='b75b7b56-2f88-47ab-94e9-b5b2a5a610e7'::uuid and pair_high='c132c7af-9369-49a0-8a4a-c68b40c67a3d'::uuid and not enabled)
 or (pair_low='72fdad7b-1288-4876-bec2-6f004e1ced27'::uuid and pair_high='8e2c5021-e626-4b47-8fea-85cd844cdfec'::uuid and not enabled)
 or (pair_low='1ade3fff-c0f3-4610-8276-bfb737aaeb06'::uuid and pair_high='96c4d9b2-7878-4fda-8b3a-5062353a871a'::uuid and not enabled)
 or (pair_low='43488635-a2d7-41a5-a443-daaf662a16e4'::uuid and pair_high='6e57c9e5-fcea-4806-9b11-44a05ee8f25b'::uuid and expires_at<='2026-11-12T15:01:59.318797Z'::timestamptz));
insert into public.burrow_temporary_test_pair(pair_low,pair_high,pair_version,enabled_at,expires_at)
values('43488635-a2d7-41a5-a443-daaf662a16e4','6e57c9e5-fcea-4806-9b11-44a05ee8f25b',burrow_pair_version_v1('43488635-a2d7-41a5-a443-daaf662a16e4','6e57c9e5-fcea-4806-9b11-44a05ee8f25b'),statement_timestamp(),'2026-11-12T15:01:59.318797Z');
-- Preserve every historic immutable transaction admission for original completion.
alter table public.burrow_test_transfer_admissions drop constraint burrow_test_transfer_admissions_check;
alter table public.burrow_test_transfer_admissions add constraint burrow_test_transfer_admissions_check check(
 (least(sender_id,recipient_id)='08bf6e16-663e-465a-9641-1327a37cacb9'::uuid and greatest(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid)
 or (least(sender_id,recipient_id)='36b75655-a89b-45dd-b232-a35db4efe502'::uuid and greatest(sender_id,recipient_id)='4d95e1b8-09e9-4904-aaaa-5e564dabb603'::uuid)
 or (least(sender_id,recipient_id)='3cdcf395-007a-458e-a42c-0159f42722a5'::uuid and greatest(sender_id,recipient_id)='3eaecb50-42c5-41cd-a687-7cf103fb4cfb'::uuid)
 or (least(sender_id,recipient_id)='72e948f4-fb1e-4fb5-a57e-072df6bcfac0'::uuid and greatest(sender_id,recipient_id)='7e46b974-e2d1-4066-89b8-1657591efa0d'::uuid)
 or (least(sender_id,recipient_id)='d1e57fa6-4746-4ac2-8ef4-9e2eb3a32a28'::uuid and greatest(sender_id,recipient_id)='e6edb360-3cce-4d4f-acab-48c2bd614b63'::uuid)
 or (least(sender_id,recipient_id)='234bb88e-642d-48c7-a7b1-203c99ce874f'::uuid and greatest(sender_id,recipient_id)='7422bd97-dfb1-4262-a880-070174e80110'::uuid)
 or (least(sender_id,recipient_id)='12e29ce8-a4fa-4677-9e29-b2b2215b813d'::uuid and greatest(sender_id,recipient_id)='93740b0b-e736-4276-8302-904f662379ac'::uuid)
 or (least(sender_id,recipient_id)='b75b7b56-2f88-47ab-94e9-b5b2a5a610e7'::uuid and greatest(sender_id,recipient_id)='c132c7af-9369-49a0-8a4a-c68b40c67a3d'::uuid)
 or (least(sender_id,recipient_id)='72fdad7b-1288-4876-bec2-6f004e1ced27'::uuid and greatest(sender_id,recipient_id)='8e2c5021-e626-4b47-8fea-85cd844cdfec'::uuid)
 or (least(sender_id,recipient_id)='1ade3fff-c0f3-4610-8276-bfb737aaeb06'::uuid and greatest(sender_id,recipient_id)='96c4d9b2-7878-4fda-8b3a-5062353a871a'::uuid)
 or (least(sender_id,recipient_id)='43488635-a2d7-41a5-a443-daaf662a16e4'::uuid and greatest(sender_id,recipient_id)='6e57c9e5-fcea-4806-9b11-44a05ee8f25b'::uuid));
comment on table public.burrow_temporary_test_pair is
 'Approved HP6SB7/XX7MZF frozen current mutual relationship; original 2026-11-12T15:01:59.318797Z expiry retained. Previous configurations disabled and retained. No automatic renewal, re-pair inheritance, own Plus or economy changes.';
commit;
