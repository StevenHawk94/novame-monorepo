-- WW6SU6 / 8N84EF, current mutual relationship only, original expiry.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
set local search_path=public,pg_temp;

lock table burrow_temporary_test_pair, burrow_test_transfer_admissions in access exclusive mode;

do $grant$
declare
 new_low constant uuid := '072ad585-12d5-4df7-a1c5-944ad18f4e29';
 new_high constant uuid := 'e01e98da-b044-4002-98b1-9ef20208e053';
 old_low constant uuid := '28cc6ce2-de59-4a95-80bf-590173588db7';
 old_high constant uuid := 'bca10d90-926e-42d1-9b8d-7f37a761cc40';
 activation constant timestamptz := statement_timestamp();
 deadline constant timestamptz := '2026-11-22T09:11:16.618116Z';
 relationship text;
begin
 perform 1 from profiles where id in (new_low,new_high) order by id for share;
 perform 1 from pairings where user_id in (new_low,new_high) order by user_id for share;
 if not exists (
  select 1 from profiles a join profiles b on b.id=new_high
  join pairings pa on pa.user_id=a.id and pa.partner_user_id=b.id
  join pairings pb on pb.user_id=b.id and pb.partner_user_id=a.id
  where a.id=new_low and a.invite_code='WW6SU6' and b.invite_code='8N84EF'
 ) then raise exception 'Approved mutual test relationship changed'; end if;

 relationship := burrow_pair_version_v1(new_low,new_high);
 if relationship is distinct from '09899160e178c0fb27982b276beb253e' then
  raise exception 'Reviewed test relationship changed';
 end if;

 if (select count(*) from burrow_temporary_test_pair)<>12
  or not exists (select 1 from burrow_temporary_test_pair
    where pair_low=old_low and pair_high=old_high and enabled
      and pair_version='65212fe7bfc5e9699450ea722c81ffcb'
      and expires_at=deadline and expires_at>activation)
  or exists (select 1 from burrow_temporary_test_pair where enabled and pair_low<>old_low)
 then raise exception 'Reviewed test configuration changed'; end if;

 update burrow_temporary_test_pair set enabled=false where pair_low=old_low and pair_high=old_high;
 alter table burrow_temporary_test_pair drop constraint burrow_temporary_test_pair_check;
 execute format($constraint$
 alter table burrow_temporary_test_pair add constraint burrow_temporary_test_pair_check check (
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
 or (pair_low='43488635-a2d7-41a5-a443-daaf662a16e4'::uuid and pair_high='6e57c9e5-fcea-4806-9b11-44a05ee8f25b'::uuid and not enabled)
 or (pair_low='28cc6ce2-de59-4a95-80bf-590173588db7'::uuid and pair_high='bca10d90-926e-42d1-9b8d-7f37a761cc40'::uuid and not enabled)
 or (pair_low=%L::uuid and pair_high=%L::uuid and expires_at<=%L::timestamptz)
 )
 $constraint$,new_low,new_high,deadline);
 insert into burrow_temporary_test_pair(pair_low,pair_high,pair_version,enabled_at,expires_at)
 values(new_low,new_high,relationship,activation,deadline);

 -- Keep original transaction admissions so previously accepted work can finish.
 alter table burrow_test_transfer_admissions drop constraint burrow_test_transfer_admissions_check;
 alter table burrow_test_transfer_admissions add constraint burrow_test_transfer_admissions_check check (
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
 or (least(sender_id,recipient_id)='43488635-a2d7-41a5-a443-daaf662a16e4'::uuid and greatest(sender_id,recipient_id)='6e57c9e5-fcea-4806-9b11-44a05ee8f25b'::uuid)
 or (least(sender_id,recipient_id)='28cc6ce2-de59-4a95-80bf-590173588db7'::uuid and greatest(sender_id,recipient_id)='bca10d90-926e-42d1-9b8d-7f37a761cc40'::uuid)
 or (least(sender_id,recipient_id)='072ad585-12d5-4df7-a1c5-944ad18f4e29'::uuid and greatest(sender_id,recipient_id)='e01e98da-b044-4002-98b1-9ef20208e053'::uuid)
 );

 if burrow_test_pair_allowed_v1(new_low,new_high) is distinct from true
  or burrow_test_pair_allowed_v1(new_high,new_low) is distinct from true
  or burrow_test_pair_allowed_v1(old_low,old_high) is distinct from false
  or burrow_test_pair_allowed_v1(old_high,old_low) is distinct from false
  or (select count(*) from burrow_temporary_test_pair where enabled)<>1
 then raise exception 'Test pair verification failed'; end if;
end $grant$;

comment on table public.burrow_temporary_test_pair is
 'WW6SU6/8N84EF current mutual relationship only. Prior configurations disabled and retained. Original fixed expiry, with no changes to account domains or own Plus.';

commit;
