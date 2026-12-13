-- Expanded room quests. Existing daily and milestone claim keys keep their meaning.
begin;
create table public.expanded_quest_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.expanded_quest_accounts enable row level security;
revoke all on public.expanded_quest_accounts from public,anon,authenticated,service_role;

create or replace function public.assign_daily_quests_v1(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  pool text[] := array['play_game','water_partner_flower','feed_partner_bunny','interact_with_toy'];
  n integer;
  v_local_date date;
  v_rotation text;
  v_required text[];
  v_result jsonb;
begin
  perform public.economic_timezone_v1(p_user_id) from public.profiles where id=p_user_id;
  if not found then return jsonb_build_object('error','profile_not_found'); end if;
  v_local_date := public.economic_date_at_v2(p_user_id);
  perform pg_advisory_xact_lock(hashtextextended('daily-quests:'||p_user_id::text||':'||v_local_date::text,0));
  if nullif(current_setting('request.headers',true),'')::jsonb->>'x-burrow-quests' = '2' then
    insert into public.expanded_quest_accounts(user_id) values(p_user_id) on conflict do nothing;
  end if;
  if exists(select 1 from public.expanded_quest_accounts where user_id=p_user_id) then
    pool := pool || array['send_meme','send_doodle'];
  end if;
  -- A client upgrade must not replace a task that was already issued today.
  select quest_id into v_rotation from public.daily_quest_assignments
    where user_id=p_user_id and local_date=v_local_date and quest_id=any(pool)
    order by assigned_at,id limit 1;
  if v_rotation is null then
    n := cardinality(pool);
    v_rotation := pool[1 + mod(mod(v_local_date-date '2026-01-01',n)+n,n)];
  end if;
  v_required := array['write_adventure_record','send_affection',v_rotation];

  insert into public.daily_quest_assignments(user_id,local_date,quest_id,target)
  select p_user_id,v_local_date,quest_id,1 from unnest(v_required) as q(quest_id)
  on conflict(user_id,local_date,quest_id) do nothing;

  insert into public.quest_progress_vnext(assignment_id)
  select id from public.daily_quest_assignments
  where user_id=p_user_id and local_date=v_local_date and quest_id=any(v_required)
  on conflict(assignment_id) do nothing;

  select coalesce(jsonb_agg(jsonb_build_object(
    'assignmentId',q.id,'questId',q.quest_id,'target',q.target,
    'progress',p.progress,'completedAt',p.completed_at,'claimedAt',p.claimed_at
  ) order by array_position(v_required,q.quest_id)),'[]'::jsonb)
  into v_result
  from public.daily_quest_assignments q
  join public.quest_progress_vnext p on p.assignment_id=q.id
  where q.user_id=p_user_id and q.local_date=v_local_date and q.quest_id=any(v_required);

  return jsonb_build_object('error',null,'localDate',v_local_date,'quests',v_result);
end $$;

-- Only committed outgoing media advances the sender's own assignment. Quotes,
-- uploads, live seat reservations, previews and recipient reads do not reach these triggers.
create function public.advance_sent_room_quest_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform public.assign_daily_quests_v1(new.sender_id);
  perform public.advance_daily_quest_v1(new.sender_id,tg_argv[0],1);
  return new;
end $$;
revoke all on function public.advance_sent_room_quest_v1() from public,anon,authenticated,service_role;
create trigger meme_daily_quest after update of sent_at on public.burrow_surprises
  for each row when (old.sent_at is null and new.sent_at is not null)
  execute function public.advance_sent_room_quest_v1('send_meme');
create trigger doodle_daily_quest after insert on public.burrow_doodle_deliveries_v3
  for each row execute function public.advance_sent_room_quest_v1('send_doodle');
create trigger legacy_doodle_daily_quest after insert on public.burrow_doodles
  for each row execute function public.advance_sent_room_quest_v1('send_doodle');

-- One answer per author/page, one durable first-Done ledger entry per person/date.
create index journal_answers_quest_author on public.couple_journal_answers(author_id);
create index date_done_quest_user on public.currency_ledger(user_id)
  where reason='date_ideas_done' and reference_type='date_ideas';
create or replace function public.burrow_special_quests_v1(p_user_id uuid)
returns jsonb language sql security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'questId',q.id,'stage',coalesce(s.claimed_stage,0)+1,
    'target',(coalesce(s.claimed_stage,0)+1)*q.step
      + case when q.id in ('memories_pages_written','dates_done') then greatest(coalesce(s.claimed_stage,0)-5,0)*5 else 0 end,
    'progress',q.progress,'reward',15
  ) order by q.id),'[]'::jsonb)
  from (values
    ('adventures_completed',5,(select count(*) from adventures where user_id=p_user_id and status='completed')),
    ('items_collected',10,(select count(*) from user_inventory where owner_id=p_user_id and source<>'starter')),
    ('friends_met',2,(select count(*) from user_friend_discoveries where user_id=p_user_id and interaction_completed_at is not null)),
    ('games_played',5,(select count(*) from burrow_game_sessions where completed_at is not null and p_user_id in(pair_low,pair_high))),
    ('memories_pages_written',5,(select count(*) from couple_journal_answers where author_id=p_user_id)),
    ('dates_done',5,(select count(*) from currency_ledger where user_id=p_user_id and reason='date_ideas_done' and reference_type='date_ideas'))
  ) q(id,step,progress)
  left join special_quest_progress_vnext s on s.user_id=p_user_id and s.quest_id=q.id;
$$;

-- Extend only the admission list in the existing locked, idempotent wallet claim.
do $migration$
declare previous text; updated text;
begin
  previous:=pg_get_functiondef('public.claim_special_quest_v1(uuid,text,integer)'::regprocedure);
  updated:=replace(previous,'''friends_met'',''games_played'')','''friends_met'',''games_played'',''memories_pages_written'',''dates_done'')');
  if updated=previous then raise exception 'Unexpected special quest claim definition'; end if;
  execute updated;
end $migration$;
notify pgrst,'reload schema';
commit;
