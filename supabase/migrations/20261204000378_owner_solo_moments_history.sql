-- Expand only the paired Moments page. Keep the existing relation generation,
-- visibility, record-sharing, date and cursor filters before the page limit.
do $$
declare
  signature regprocedure := 'public.burrow_history_v1(uuid,uuid,text,timestamptz,uuid,date)'::regprocedure;
  definition text := pg_get_functiondef(signature);
  pair_filter constant text := 'from moment_events where public.burrow_relation_row_matches_v1(pair_low,pair_high,pair_version) and pair_low=lo and pair_high=hi';
  paired_record constant text := 'burrow_shared_record_v1(p_user_id,reference_id,lo,hi)';
begin
  if position(pair_filter in definition)=0 or position(paired_record in definition)=0 then
    raise exception 'Unexpected paired Moments history definition';
  end if;
  definition := replace(definition, pair_filter,
    'from moment_events where ((pair_low=lo and pair_high=hi and public.burrow_relation_row_matches_v1(pair_low,pair_high,pair_version))
      or (pair_low=p_user_id and pair_high=p_user_id and actor_id=p_user_id))');
  definition := replace(definition, paired_record,
    'case when pair_low=pair_high then public.burrow_moment_record_v1(p_user_id,reference_id,pair_low,pair_high)
          else public.burrow_shared_record_v1(p_user_id,reference_id,lo,hi) end');
  execute definition;
end $$;
