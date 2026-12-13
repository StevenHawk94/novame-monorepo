begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Keep the installed v5 transaction and its relationship, cutoff and reward
-- rules. The same event key also deduplicates a Nudge from an older client.
do $migration$
declare
  original text := pg_get_functiondef('public.start_adventure_v5(uuid,uuid,text,text,uuid,text)'::regprocedure);
  receipt_write constant text := 'insert into burrow_command_receipts(actor_id,command_key,request,response)';
  replay_return constant text := 'return old.response;';
  declaration constant text := 'accepted_at timestamptz;';
  revised text;
begin
  if strpos(original, 'burrow_pair_economy_allowed_v1(p_user_id,partner)') = 0
    or strpos(original, 'adventure-nudge:') > 0
    or (length(original)-length(replace(original, receipt_write, ''))) <> length(receipt_write)
    or (length(original)-length(replace(original, replay_return, ''))) <> length(replay_return)
    or (length(original)-length(replace(original, declaration, ''))) <> length(declaration) then
    raise exception 'Unexpected Adventure v5 definition';
  end if;
  revised := replace(original, declaration, declaration || ' current_team jsonb;');
  revised := replace(revised, replay_return, $replay$
    current_team := adventure_team_json_v1((old.response->'team'->>'id')::uuid);
    if (current_team->>'version')::integer > (old.response->'team'->>'version')::integer then
      return old.response || jsonb_build_object('team', current_team, 'endsAt', current_team->'endsAt');
    end if;
    return old.response;
  $replay$);
  revised := replace(revised, receipt_write, $receipt$
    receipt := receipt || jsonb_build_object('startedAt', accepted_at);
    if candidate.id is null and partner is not null then
      -- Delivery revalidates the recipient's preferences, current pair, trip
      -- and invitation window. Start never waits on a device or push provider.
      insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
        values(partner,'adventure-nudge:'||party,'adventure_invite',
          jsonb_build_object('partyId',party,'senderId',p_user_id,'pairVersion',version),
          deadline-interval '10 minutes')
        on conflict(recipient_user_id,event_key) do nothing;
    end if;
    $receipt$ || receipt_write);
  execute revised;
end $migration$;

commit;
