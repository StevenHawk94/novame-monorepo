begin;
set local lock_timeout='5s';

create table public.date_ideas_catalog (
  id text primary key,
  body text not null check (length(body) between 1 and 320),
  available boolean not null default true
);

insert into public.date_ideas_catalog(id,body) values
  ('thrift-album','Pick each other’s thrift-store outfits. Today’s theme: our debut album cover.'),
  ('snack-tasting','Choose three snacks each and hold a blind taste test. Give every snack an overly fancy score.'),
  ('color-walk','Pick a color before you leave. Take photos of five things you spot in that color and compare your favorites.'),
  ('breakfast-dinner','Make your favorite breakfast foods for dinner. Give your little diner a name.'),
  ('postcard-swap','Draw or write a postcard from your day and swap it. A terrible doodle is highly encouraged.'),
  ('playlist-liner-notes','Make each other a three-song playlist and write one line about why you chose each song.'),
  ('mini-picnic','Pack one sweet thing and one salty thing, then have a little picnic somewhere you usually pass by.'),
  ('menu-mystery','At a café or takeout spot, each pick something new for the other from a menu you both like.'),
  ('window-table','Take your favorite drinks to the best window in the house and watch the world go by together.'),
  ('midnight-museum','Give each other a museum tour of three ordinary objects you own. Make up a dramatic title for every exhibit.'),
  ('tiny-adventure','Use a coin flip to choose left or right on a walk. See where three flips take you, then find a spot to pause.'),
  ('comfort-movie','Each pitch a comfort movie in one sentence. Pick a winner and make a snack to match.'),
  ('old-photo-stories','Find a photo from before you met. Tell each other what was happening just outside the frame.'),
  ('dessert-detour','Share a dessert somewhere new. If you’re apart, pick the same treat and eat it on a video call.'),
  ('bookshop-picks','In a library or bookshop, find a cover that feels like the other person. Reveal your picks at the same time.'),
  ('living-room-camp','Build a blanket camp in the living room, dim the lights and tell each other a story by flashlight.'),
  ('remote-cookalong','Choose a simple recipe you can both make. Cook together in person or set up a video call and compare plates.'),
  ('swap-routines','Introduce each other to one small part of your day you love. Take turns being the tour guide.'),
  ('paper-airplane','Fold paper airplanes, name them and run three races. Award a bonus point for the silliest landing.'),
  ('sunset-call','Watch the sky change together or send each other one sunset photo. End with one good thing from today.');

create table public.date_ideas_calendars (
  pair_low uuid references public.profiles(id) on delete cascade,
  pair_high uuid references public.profiles(id) on delete cascade,
  zone text not null,
  primary key (pair_low,pair_high)
);
create table public.date_ideas_rounds (
  id uuid primary key default gen_random_uuid(),
  pair_low uuid not null references public.profiles(id) on delete cascade,
  pair_high uuid not null references public.profiles(id) on delete cascade,
  pair_version text not null,
  day date not null,
  turnover_at timestamptz not null,
  expires_at timestamptz not null,
  cards jsonb not null,
  low_picks text[],
  high_picks text[],
  settled_at timestamptz,
  low_seen_at timestamptz,
  high_seen_at timestamptz,
  low_coins integer not null default 0,
  high_coins integer not null default 0,
  unique (pair_low,pair_high,pair_version,day)
);
create table public.date_ideas_list (
  id uuid primary key default gen_random_uuid(),
  pair_low uuid not null references public.profiles(id) on delete cascade,
  pair_high uuid not null references public.profiles(id) on delete cascade,
  pair_version text not null,
  idea_id text not null,
  body text not null,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  rewarded_at timestamptz,
  version integer not null default 1,
  unique (pair_low,pair_high,pair_version,idea_id)
);
create index date_ideas_list_page on public.date_ideas_list(pair_low,pair_high,pair_version,created_at desc,id desc);
alter table public.date_ideas_catalog enable row level security;
alter table public.date_ideas_calendars enable row level security;
alter table public.date_ideas_rounds enable row level security;
alter table public.date_ideas_list enable row level security;
revoke all on public.date_ideas_catalog,public.date_ideas_calendars,public.date_ideas_rounds,public.date_ideas_list from public,anon,authenticated;

alter table public.device_push_tokens add column date_ideas_version smallint not null default 0;

create function public.date_ideas_round_view(p_round public.date_ideas_rounds,p_user uuid,p_now timestamptz)
returns jsonb language sql stable set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'id',p_round.id,'day',p_round.day,'expiresAt',p_round.expires_at,'turnoverAt',p_round.turnover_at,
    'cards',p_round.cards,
    'mine',case when p_user=p_round.pair_low then p_round.low_picks else p_round.high_picks end,
    'partnerSubmitted',case when p_user=p_round.pair_low then p_round.high_picks is not null else p_round.low_picks is not null end,
    'settled',p_round.settled_at is not null,
    'expired',p_round.settled_at is null and p_now>=p_round.expires_at,
    'seen',case when p_user=p_round.pair_low then p_round.low_seen_at is not null else p_round.high_seen_at is not null end,
    'partnerPicks',case when p_round.settled_at is not null
      then case when p_user=p_round.pair_low then p_round.high_picks else p_round.low_picks end end,
    'coins',case when p_round.settled_at is not null
      then case when p_user=p_round.pair_low then p_round.low_coins else p_round.high_coins end end
  )
$$;

create function public.date_ideas_push_context_v1(p_user uuid,p_type text,p_payload jsonb)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
  r date_ideas_rounds%rowtype;
  partner uuid;
  can_notify boolean;
begin
  if p_user is null or p_type is null or p_type not in ('date_ideas_invite','date_ideas_result')
    then return '{"allowed":false}'::jsonb; end if;
  select * into r from date_ideas_rounds where id=(p_payload->>'roundId')::uuid;
  if not found or p_user not in (r.pair_low,r.pair_high)
    or r.pair_version is distinct from p_payload->>'pairVersion'
    or burrow_relation_row_matches_v1(r.pair_low,r.pair_high,r.pair_version) is not true
    or notification_category_enabled_v1(p_user,'game_invite') is not true
    or nullif(p_payload->>'_queuedAt','')::timestamptz < notification_event_since_v1(p_user,'game_invite')
    then return '{"allowed":false}'::jsonb; end if;
  partner:=case when p_user=r.pair_low then r.pair_high else r.pair_low end;
  if p_type='date_ideas_invite' then
    can_notify:=r.settled_at is null and now()<r.expires_at
      and case when p_user=r.pair_low then r.low_picks is null and r.high_picks is not null
               else r.high_picks is null and r.low_picks is not null end;
  else
    can_notify:=r.settled_at is not null and case when p_user=r.pair_low then r.low_seen_at is null else r.high_seen_at is null end;
  end if;
  return jsonb_build_object('allowed',can_notify,'partnerName',(select display_name from profiles where id=partner));
exception when invalid_text_representation then return '{"allowed":false}'::jsonb;
end $$;

create function public.burrow_date_ideas_v1(p_user uuid,p_pair text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  partner uuid;
  lo uuid;
  hi uuid;
  zone_name text;
  stamp timestamptz;
  today date;
  r date_ideas_rounds%rowtype;
  item date_ideas_list%rowtype;
  cached burrow_command_receipts%rowtype;
  deck jsonb;
  rounds jsonb;
  picks text[];
  previous_picks text[];
  common_ids text[];
  amount integer;
  credit_low jsonb;
  credit_high jsonb;
  target uuid;
  event_type text;
  request jsonb;
  response jsonb;
  cmd text;
  done boolean;
  before_id uuid;
  before_time timestamptz;
  todo_count integer;
  done_count integer;
  wallet jsonb;
begin
  if p_user is null or p_pair is null or p_action is null or p_action not in ('today','round','submit','seen','list','done','reschedule')
    then return '{"error":"invalid_request"}'::jsonb; end if;

  partner:=lock_burrow_pair(p_user);
  if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair then
    return '{"error":"pair_changed"}'::jsonb;
  end if;
  lo:=least(p_user,partner);
  hi:=greatest(p_user,partner);
  stamp:=clock_timestamp();

  if p_action='today' then
    select zone into zone_name from date_ideas_calendars where pair_low=lo and pair_high=hi;
    if not found then
      select p.timezone_name into zone_name
      from profiles p join pg_timezone_names t on t.name=p.timezone_name where p.id=lo;
      zone_name:=coalesce(zone_name,'UTC');
      insert into date_ideas_calendars values(lo,hi,zone_name);
    end if;
    today:=(stamp at time zone zone_name)::date;
    select * into r from date_ideas_rounds where pair_low=lo and pair_high=hi and pair_version=p_pair and day=today;
    if not found then
      -- A stable, per-pair rotation covers all complete five-card decks before repeating.
      with available as (
        select id,body,row_number() over(order by md5(lo::text||hi::text||id),id)-1 as slot,
          count(*) over() as total
        from date_ideas_catalog where available
      )
      select jsonb_agg(jsonb_build_object('id',id,'body',body) order by position) into deck from (
        select id,body,mod(slot-mod((today-date '2000-01-01')::bigint*5,total)+total,total) as position
        from available where total>=5
      ) slots where position<5;
      if coalesce(jsonb_array_length(deck),0)<>5 then return '{"error":"deck_unavailable"}'::jsonb; end if;
      insert into date_ideas_rounds(pair_low,pair_high,pair_version,day,turnover_at,expires_at,cards)
        values(lo,hi,p_pair,today,(today+1)::timestamp at time zone zone_name,
          (today+2)::timestamp at time zone zone_name,deck)
      returning * into r;
    end if;
    select coalesce(jsonb_agg(date_ideas_round_view(s,p_user,stamp) order by s.day desc),'[]'::jsonb)
    into rounds from (
      select t.* from date_ideas_rounds t where t.pair_low=lo and t.pair_high=hi and t.pair_version=p_pair and t.day<today
      and ((t.settled_at is not null and case when p_user=lo then t.low_seen_at is null else t.high_seen_at is null end)
        or (t.settled_at is null and t.expires_at>stamp))
      order by t.day desc limit 12
    ) s;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return jsonb_build_object('round',date_ideas_round_view(r,p_user,stamp),'earlier',rounds,'serverNow',stamp,'wallet',wallet);
  end if;

  if p_action='list' then
    if jsonb_typeof(p_input->'done') is distinct from 'boolean' then return '{"error":"invalid_request"}'::jsonb; end if;
    done:=(p_input->>'done')::boolean;
    if p_input->>'before' is not null then
      before_id:=(p_input->>'before')::uuid;
      select created_at into before_time from date_ideas_list
        where id=before_id and pair_low=lo and pair_high=hi and pair_version=p_pair;
      if not found then return '{"error":"invalid_request"}'::jsonb; end if;
    end if;
    select count(*) filter(where done_at is null),count(*) filter(where done_at is not null)
      into todo_count,done_count from date_ideas_list where pair_low=lo and pair_high=hi and pair_version=p_pair;
    select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'body',s.body,'version',s.version,'done',s.done_at is not null)
      order by s.created_at desc,s.id desc),'[]'::jsonb)
      into rounds from (
        select t.* from date_ideas_list t where t.pair_low=lo and t.pair_high=hi and t.pair_version=p_pair
          and (t.done_at is not null)=done
          and (before_id is null or (t.created_at,t.id)<(before_time,before_id))
        order by t.created_at desc,t.id desc limit 21
      ) s;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return jsonb_build_object('items',rounds,'todoCount',todo_count,'doneCount',done_count,'wallet',wallet);
  end if;

  if p_action in ('round','submit','seen') then
    select * into r from date_ideas_rounds where id=(p_input->>'id')::uuid
      and pair_low=lo and pair_high=hi and pair_version=p_pair;
    if not found then return '{"error":"round_not_found"}'::jsonb; end if;
    if p_action='round' then return date_ideas_round_view(r,p_user,stamp); end if;
    if p_action='seen' then
      if r.settled_at is null then return '{"error":"result_not_ready"}'::jsonb; end if;
      if p_user=lo then update date_ideas_rounds set low_seen_at=coalesce(low_seen_at,stamp) where id=r.id;
      else update date_ideas_rounds set high_seen_at=coalesce(high_seen_at,stamp) where id=r.id; end if;
      return '{"seen":true}'::jsonb;
    end if;

    if jsonb_typeof(p_input->'votes') is distinct from 'array' then return '{"error":"invalid_request"}'::jsonb; end if;
    if jsonb_array_length(p_input->'votes')<>5
      or exists(select 1 from jsonb_array_elements(p_input->'votes') v where jsonb_typeof(v)<>'boolean')
      then return '{"error":"invalid_request"}'::jsonb; end if;
    select coalesce(array_agg(c.value->>'id' order by c.ordinality),'{}') into picks
    from jsonb_array_elements(r.cards) with ordinality c
    where (p_input->'votes'->((c.ordinality-1)::integer))='true'::jsonb;
    previous_picks:=case when p_user=lo then r.low_picks else r.high_picks end;
    if previous_picks is not null then
      if previous_picks<>picks then return '{"error":"choices_already_submitted"}'::jsonb; end if;
      return date_ideas_round_view(r,p_user,stamp);
    end if;
    if stamp>=r.expires_at then return '{"error":"round_expired"}'::jsonb; end if;
    if not burrow_pair_economy_allowed_v1(p_user,partner) then return '{"error":"economy_not_available"}'::jsonb; end if;
    if p_user=lo then r.low_picks:=picks; else r.high_picks:=picks; end if;
    if r.low_picks is not null and r.high_picks is not null then
      select coalesce(array_agg(id),'{}') into common_ids from unnest(r.low_picks) id where id=any(r.high_picks);
      amount:=case when cardinality(common_ids)>0 or cardinality(r.low_picks)+cardinality(r.high_picks)=0 then 10 else 5 end;
      -- A reconnect creates a new private scope, but cannot award the same pair twice for the shared day.
      if not exists(select 1 from date_ideas_rounds prior where prior.pair_low=lo and prior.pair_high=hi
          and prior.day=r.day and prior.id<>r.id and prior.settled_at is not null) then
        credit_low:=change_carrot_balance_v1(lo,amount,'date_ideas_round','date_ideas',r.id::text,'date-ideas-round:'||r.id);
        credit_high:=change_carrot_balance_v1(hi,amount,'date_ideas_round','date_ideas',r.id::text,'date-ideas-round:'||r.id);
        if credit_low->>'error' is not null or credit_high->>'error' is not null then raise exception 'date_ideas_wallet_unavailable'; end if;
        r.low_coins:=(credit_low->>'delta')::integer;
        r.high_coins:=(credit_high->>'delta')::integer;
      end if;
      r.settled_at:=stamp;
      insert into date_ideas_list(pair_low,pair_high,pair_version,idea_id,body)
        select lo,hi,p_pair,c->>'id',c->>'body' from jsonb_array_elements(r.cards) c where (c->>'id')=any(common_ids)
        on conflict(pair_low,pair_high,pair_version,idea_id) do nothing;
      event_type:='date_ideas_result';
    else
      event_type:='date_ideas_invite';
    end if;
    update date_ideas_rounds set low_picks=r.low_picks,high_picks=r.high_picks,settled_at=r.settled_at,
      low_coins=r.low_coins,high_coins=r.high_coins where id=r.id;
    target:=partner;
    insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
      values(target,event_type||':'||r.id,event_type,jsonb_build_object('roundId',r.id,'pairVersion',p_pair),
        case when r.settled_at is null then r.expires_at else stamp+interval '24 hours' end)
      on conflict(recipient_user_id,event_key) do nothing;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return date_ideas_round_view(r,p_user,stamp)||jsonb_build_object('wallet',wallet);
  end if;

  if p_input->>'key' is null or p_input->>'id' is null or p_input->>'version' is null then
    return '{"error":"invalid_request"}'::jsonb;
  end if;
  cmd:='date-ideas:'||(p_input->>'key')::uuid;
  request:=jsonb_build_object('action',p_action,'pair',p_pair,'id',p_input->>'id','version',p_input->>'version');
  select * into cached from burrow_command_receipts where actor_id=p_user and command_key=cmd;
  if found then
    if cached.request is distinct from request then return '{"error":"idempotency_conflict"}'::jsonb; end if;
    return cached.response;
  end if;
  select * into item from date_ideas_list where id=(p_input->>'id')::uuid
    and pair_low=lo and pair_high=hi and pair_version=p_pair;
  if not found then return '{"error":"idea_not_found"}'::jsonb; end if;
  done:=p_action='done';
  amount:=0;
  if item.version<>(p_input->>'version')::integer then return '{"error":"idea_changed"}'::jsonb; end if;
  if (item.done_at is not null)<>done then
    if done and item.rewarded_at is null then
      if not burrow_pair_economy_allowed_v1(p_user,partner) then return '{"error":"economy_not_available"}'::jsonb; end if;
      credit_low:=change_carrot_balance_v1(lo,5,'date_ideas_done','date_ideas',item.id::text,'date-ideas-done:'||item.id);
      credit_high:=change_carrot_balance_v1(hi,5,'date_ideas_done','date_ideas',item.id::text,'date-ideas-done:'||item.id);
      if credit_low->>'error' is not null or credit_high->>'error' is not null then raise exception 'date_ideas_wallet_unavailable'; end if;
      amount:=((case when p_user=lo then credit_low else credit_high end)->>'delta')::integer;
      item.rewarded_at:=stamp;
    end if;
    update date_ideas_list set done_at=case when done then stamp end,rewarded_at=item.rewarded_at,version=version+1
      where id=item.id returning * into item;
  end if;
  select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
  response:=jsonb_build_object('id',item.id,'done',item.done_at is not null,'version',item.version,'coins',amount,'wallet',wallet);
  insert into burrow_command_receipts(actor_id,command_key,request,response) values(p_user,cmd,request,response);
  return response;
exception when invalid_text_representation or numeric_value_out_of_range then return '{"error":"invalid_request"}'::jsonb;
end $$;

revoke all on function public.date_ideas_round_view(public.date_ideas_rounds,uuid,timestamptz),
  public.date_ideas_push_context_v1(uuid,text,jsonb),public.burrow_date_ideas_v1(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.burrow_date_ideas_v1(uuid,text,text,jsonb),
  public.date_ideas_push_context_v1(uuid,text,jsonb) to service_role;

commit;
