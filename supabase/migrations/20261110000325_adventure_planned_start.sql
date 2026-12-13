begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Create a separate protocol from the installed, guarded 324 transaction.
-- Keep the receipt namespace shared so the same intent cannot open two trips.
do $migration$
declare
  original text := pg_get_functiondef('public.start_adventure_v5(uuid,uuid,text,text,uuid,text)'::regprocedure);
  signature constant text := 'FUNCTION public.start_adventure_v5(p_user_id uuid, p_record_id uuid, p_idempotency_key text, p_catalog_release text, p_partner_id uuid, p_pair_version text)';
  receipt_plan constant text := '''pairVersion'',p_pair_version);';
  eligibility constant text := 'and p.follower_id is null and a.status=''in_progress'' and p.ends_at>accepted_at+interval ''10 minutes''';
  clause text;
  revised text;
begin
  foreach clause in array array[signature, receipt_plan, eligibility] loop
    if length(original)-length(replace(original,clause,'')) <> length(clause) then
      raise exception 'Unexpected Adventure v5 definition at %', clause;
    end if;
  end loop;
  if strpos(original, 'burrow_pair_economy_allowed_v1(p_user_id,partner)') = 0
    or strpos(original, 'adventure-nudge:') = 0 then
    raise exception 'Adventure migration 324 must be applied first';
  end if;
  revised := replace(original,signature,
    'FUNCTION public.start_adventure_planned_v1(p_user_id uuid, p_record_id uuid, p_idempotency_key text, p_catalog_release text, p_partner_id uuid, p_pair_version text, p_join_target uuid)');
  revised := replace(revised,receipt_plan,'''pairVersion'',p_pair_version,''joinTarget'',p_join_target);');
  revised := replace(revised,eligibility,
    'and p.id=p_join_target and p.follower_id is null and a.status=''in_progress'' and p.ends_at>accepted_at+interval ''20 minutes''');
  execute revised;
end $migration$;

revoke all on function public.start_adventure_planned_v1(uuid,uuid,text,text,uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.start_adventure_planned_v1(uuid,uuid,text,text,uuid,text,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
