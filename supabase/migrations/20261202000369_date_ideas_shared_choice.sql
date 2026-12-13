begin;

-- Legacy clients keep their revision check. New clients persist the time of the
-- explicit choice (adjusted to the room's server clock) alongside the receipt key.
alter table public.date_ideas_tracks add column mode_selected_at timestamptz;

do $migration$
declare
  body text := pg_get_functiondef('public.burrow_date_ideas_v1(uuid,text,text,jsonb)'::regprocedure);
  lookup text := '    select * into cached from burrow_command_receipts where actor_id=p_user and command_key=cmd;';
  first_line text := '    if coalesce(track.revision,0)<>(p_input->>''version'')::integer then';
  last_line text := '    response:=jsonb_build_object(''mode'',track.mode,''revision'',track.revision);';
  start_pos integer := strpos(body,first_line);
  end_pos integer := strpos(body,last_line);
begin
  if strpos(body,lookup)=0 or start_pos=0 or end_pos<=start_pos then
    raise exception 'Unexpected Date Ideas mode implementation';
  end if;
  body := overlay(body placing $mode$
    if p_input ? 'selectedAt' and (p_input->>'selectedAt' is null or
      p_input->>'selectedAt' !~ '^[0-9]{1,15}$' or (p_input->>'selectedAt')::bigint not between 1 and 253402300799999) then
      return '{"error":"invalid_request"}'::jsonb;
    end if;
    if not (p_input ? 'selectedAt') and coalesce(track.revision,0)<>(p_input->>'version')::integer then
      return '{"error":"mode_changed"}'::jsonb;
    end if;
    -- A delayed offline choice cannot supersede a later one. Never store a
    -- client timestamp in the future. Equal timestamps are ordered by the pair lock.
    stamp := least(stamp,coalesce(to_timestamp((p_input->>'selectedAt')::bigint / 1000.0),stamp));
    if track.mode_selected_at is null or stamp>=track.mode_selected_at
      or track.revision=(p_input->>'version')::integer then
      insert into date_ideas_tracks as t(pair_low,pair_high,pair_version,mode,mode_selected_at)
        values(lo,hi,p_pair,p_input->>'mode',greatest(stamp,track.mode_selected_at))
        on conflict(pair_low,pair_high,pair_version) do update set mode=excluded.mode,
          mode_selected_at=excluded.mode_selected_at,revision=t.revision+1 returning * into track;
    end if;
$mode$ from start_pos for end_pos-start_pos);
  -- Bind the timestamp to the original immutable request before checking its receipt.
  body := overlay(body placing $request$    if p_input ? 'selectedAt' then
      request:=request||jsonb_build_object('selectedAt',p_input->'selectedAt');
    end if;
$request$ from strpos(body,lookup) for 0);
  execute body;
end $migration$;

-- Transport carries only an invalidation. Each recipient re-reads the usual
-- pair-scoped RPC, which withholds the partner's picks until settlement.
create function public.notify_date_ideas_changed_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    begin
      perform realtime.send('{}'::jsonb,'date_ideas_changed','burrow:'||new.pair_low::text,true);
      perform realtime.send('{}'::jsonb,'date_ideas_changed','burrow:'||new.pair_high::text,true);
    exception when others then null; -- The normal refresh reconciles missed signals.
    end;
  end if;
  return new;
end $$;
revoke all on function public.notify_date_ideas_changed_v1() from public,anon,authenticated;
create trigger date_ideas_shared_choice_notify after insert or update of mode on public.date_ideas_tracks
  for each row execute function public.notify_date_ideas_changed_v1();
create trigger date_ideas_picks_notify after update of low_picks,high_picks on public.date_ideas_rounds
  for each row when (old.low_picks is distinct from new.low_picks or old.high_picks is distinct from new.high_picks)
  execute function public.notify_date_ideas_changed_v1();

commit;
