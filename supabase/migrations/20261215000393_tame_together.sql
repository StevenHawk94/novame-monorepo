-- Tame Together. One active check-in per relationship generation. There is no
-- expiry/cancel transition. A new pairing has a different authorization scope.
begin;
create table public.tame_sessions (
 id uuid primary key, pair_version text not null,
 initiator uuid not null references profiles(id) on delete cascade,
 partner uuid not null references profiles(id) on delete cascade,
 scene text not null check(scene ~ '^(OT|LD|NR|LB|DT|FB)-(0[1-9]|10)$'),
 started_day date not null, created_at timestamptz not null default now(),
 phase text not null check(phase in ('waiting','chat','more','done')),
 rev integer not null default 1, round_no integer not null default 1,
 a_unread integer not null default 0, b_unread integer not null default 1,
 a_saved boolean not null default false, b_saved boolean not null default false,
 ended_at timestamptz, cleared boolean not null default false,
 check(initiator<>partner), check((ended_at is null)=(phase<>'done'))
);
create unique index tame_pair_active on public.tame_sessions(pair_version) where ended_at is null;
create index tame_pair_history on public.tame_sessions(pair_version,ended_at desc) where not cleared;
create index tame_daily on public.tame_sessions(initiator,started_day);
create index tame_partner on public.tame_sessions(partner);
create table public.tame_messages (
 session_id uuid not null references tame_sessions on delete cascade, seq integer not null,
 client_id uuid not null, by_a boolean not null, comfort boolean not null,
 body text not null check(length(body) between 1 and 180),
 primary key(session_id,seq)
);
-- No free text in receipts, notifications, moments or ledger.
create table public.tame_receipts (
 actor uuid references profiles on delete cascade, key uuid, fingerprint text not null,
 session_id uuid not null references tame_sessions on delete cascade, primary key(actor,key)
);
create table public.tame_rewards (
 actor uuid references profiles on delete cascade, session_id uuid references tame_sessions on delete cascade,
 day date not null,primary key(actor,session_id)
);
create index tame_rewards_day on public.tame_rewards(actor,day);
alter table public.device_push_tokens add column if not exists tame_version integer not null default 0;
alter table public.tame_sessions enable row level security;
alter table public.tame_messages enable row level security;
alter table public.tame_receipts enable row level security;
alter table public.tame_rewards enable row level security;
revoke all on public.tame_sessions,public.tame_messages,public.tame_receipts,public.tame_rewards from public,anon,authenticated;

create function public.tame_unpair_v1() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.version is distinct from old.version then
  with gone as (
   update tame_sessions set cleared=true where not cleared and new.user_id in (initiator,partner) returning id
  ) delete from tame_messages where session_id in (select id from gone);
 end if;
 return new;
end $$;
create trigger tame_unpair after update of version on public.burrow_pair_versions for each row execute function public.tame_unpair_v1();

-- New invitations and per-person rewards have separate budgets. Old clients
-- consume one of each. Keep the legacy RPC idempotent on already accepted keys.
create function public.tame_used_v1(u uuid,d date,kind text) returns integer
language sql stable security definer set search_path=public,pg_temp as $$
 select (select count(*) from kit_completions where user_id=u and kit='tame_enemy' and local_date=d
   and not coalesce(payload ? 'together',false))::int +
 case kind when 'start' then (select count(*)::int from tame_sessions where initiator=u and started_day=d)
 else (select count(*)::int from tame_rewards where actor=u and day=d) end
$$;
do $migration$
declare f record; src text; fragment text:='select count(*) into used from kit_completions where user_id=p_user_id and kit=''tame_enemy'' and local_date=today;';
begin
 for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in ('release_room_status_v1','submit_release_room_v1') loop
  src:=pg_get_functiondef(f.oid);
  if strpos(src,fragment)=0 then raise exception 'Check legacy release quota before upgrade';end if;
  if f.proname='submit_release_room_v1' then
   src:=replace(src,fragment,'if exists(select 1 from public.tame_sessions where pair_version=p_pair_version and ended_at is null) then return jsonb_build_object(''error'',''active_session'');end if; '||fragment);
  end if;
  execute replace(src,fragment,'used:=greatest(public.tame_used_v1(p_user_id,today,''start''),public.tame_used_v1(p_user_id,today,''reward''));');
 end loop;
end $migration$;

create function public.tame_together_v1(u uuid,p text,op text,j jsonb) returns jsonb
 language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v uuid; sid uuid; k uuid; old_key text; fingerprint_value text;
 s tame_sessions%rowtype; a boolean; d date; cap int; used int; msg text;
 who uuid; rd date; credit jsonb; topic text; keep int; result jsonb; granted boolean:=false;
begin
 v:=lock_burrow_pair(u);
 if v is null or p is null or p is distinct from burrow_pair_version_v1(u,v) then return '{"error":"pair_changed"}';end if;
 if burrow_pair_economy_allowed_v1(u,v) is not true then return '{"error":"economy_not_available"}';end if;
 -- lock_burrow_pair also takes the two inventory locks in canonical order.
 perform pg_advisory_xact_lock(hashtextextended('tame:'||p,0));
 d:=economic_date_at_v2(u);
 cap:=case when burrow_has_plus_v1(u) then 2 else 1 end;
 if op='sync' then
  -- Delivery is only acknowledged after the client has durably archived the
  -- complete transcript. Opening the page is a separate, revision-bound fact.
  if jsonb_array_length(coalesce(j->'saved','[]'))>0 then
   update tame_sessions set a_saved=a_saved or initiator=u,b_saved=b_saved or partner=u
    where pair_version=p and u in (initiator,partner) and not cleared and ended_at is not null
     and id in (select value::uuid from jsonb_array_elements_text(j->'saved'))
     and not (case when initiator=u then a_saved else b_saved end);
  end if;
  keep:=case when burrow_has_plus_v1(u) or burrow_has_plus_v1(v) then 10 else 0 end;
  with expired as (
   update tame_sessions set cleared=true where id in (
    select id from (select id,a_saved,b_saved,row_number() over(order by ended_at desc,id) as n
     from tame_sessions where pair_version=p and not cleared and ended_at is not null) h
     where h.n>keep and h.a_saved and h.b_saved
   ) returning id
  ) delete from tame_messages where session_id in (select id from expired);
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'scene',t.scene,'initiator',t.initiator=u,
   'phase',t.phase,'rev',t.rev,'round',t.round_no,'ended',t.ended_at,
   'unread',case when t.initiator=u then t.a_unread else t.b_unread end,
   'saved',case when t.initiator=u then t.a_saved else t.b_saved end,
   'since',case when t.id::text=j->>'current' and (j->>'rev')::int<t.rev then (j->>'rev')::int end,
   'messages',case when t.id::text=j->>'current' and t.rev=(j->>'rev')::int then null else
    (select coalesce(jsonb_agg(jsonb_build_object('key',m.client_id,'byA',m.by_a,'comfort',m.comfort,'text',m.body) order by seq),'[]')
     from tame_messages m where m.session_id=t.id and
       (t.id::text is distinct from j->>'current' or (j->>'rev')::int>=t.rev or m.seq>(j->>'rev')::int)) end) order by t.ended_at desc),'[]') into result
   from tame_sessions t where t.pair_version=p and u in (t.initiator,t.partner) and not t.cleared
    and (t.ended_at is null or not (case when t.initiator=u then t.a_saved else t.b_saved end)
      or (keep>0 and coalesce((j->>'backup')::boolean,false)));
  return jsonb_build_object('sessions',result,'day',d,'limit',cap,'used',tame_used_v1(u,d,'start'),'pair',p);
 end if;
 sid:=(j->>'id')::uuid;
 if op='seen' then
  update tame_sessions set a_unread=case when u=initiator then 0 else a_unread end,
    b_unread=case when u=partner then 0 else b_unread end
   where id=sid and pair_version=p and u in (initiator,partner) and rev=(j->>'rev')::int;
  return '{"accepted":true}';
 end if;
 k:=(j->>'key')::uuid;
 if sid is null or k is null then return '{"error":"invalid_request"}';end if;
 fingerprint_value:=md5(jsonb_build_array(p,op,j)::text);
 select fingerprint into old_key from tame_receipts where actor=u and key=k;
 if found then
  if old_key<>fingerprint_value then return '{"error":"idempotency_conflict"}';end if;
  return '{"accepted":true,"replay":true}';
 end if;
 if op='start' then
  if exists(select 1 from tame_sessions where pair_version=p and ended_at is null) then return '{"error":"active_session"}';end if;
  if coalesce(j->>'scene','') !~ '^(OT|LD|NR|LB|DT|FB)-(0[1-9]|10)$' then return '{"error":"invalid_request"}';end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,0));
  if tame_used_v1(u,d,'start')>=cap then return '{"error":"daily_limit"}';end if;
  insert into tame_sessions(id,pair_version,initiator,partner,scene,started_day,phase)
   values(sid,p,u,v,j->>'scene',d,'waiting') returning * into s;
 else
  select * into s from tame_sessions where id=sid and pair_version=p and u in (initiator,partner) and not cleared for update;
  if not found or s.ended_at is not null then return '{"error":"closed"}';end if;
  a:=s.initiator=u;
  if op in ('chat','comfort') then
   msg:=btrim(j->>'text');
   if msg is null or msg !~ '[^[:space:]]' or length(msg)>180 then return '{"error":"invalid_request"}';end if;
   if op='comfort' then
    if a or s.phase not in ('waiting','more') or (j->>'round')::int is distinct from s.round_no
     or (j->>'hits')::int is distinct from 20 then return '{"error":"not_requested"}';end if;
    s.phase:='chat';
   elsif s.phase='waiting' then return '{"error":"wait_for_comfort"}';end if;
   insert into tame_messages values(sid,s.rev+1,k,a,op='comfort',msg);
  elsif op='more' then
   if not a or s.phase<>'chat' or (j->>'round')::int is distinct from s.round_no then return '{"error":"not_ready"}';end if;
   s.phase:='more';s.round_no:=s.round_no+1;
  elsif op='resolve' then
   if not a or s.phase not in ('chat','more') then return '{"error":"not_ready"}';end if;
   s.phase:='done';s.ended_at:=now();
   topic:='together_'||lower(split_part(s.scene,'-',1));
   foreach who in array array[least(u,v),greatest(u,v)] loop
    perform pg_advisory_xact_lock(hashtextextended(who::text,0));
    rd:=economic_date_at_v2(who);
    if tame_used_v1(who,rd,'reward') < (case when burrow_has_plus_v1(who) then 2 else 1 end) then
     insert into tame_rewards values(who,sid,rd);
     credit:=change_carrot_balance_v1(who,10,'release_room_completed','tame_together',sid::text,'together:'||sid::text||':'||who::text);
     if credit->>'error' is not null or (credit->>'delta')::int is distinct from 10 then raise exception 'tame credit failed';end if;
     insert into monster_battle_progress(user_id,monster_id,points) values(who,topic,50)
      on conflict(user_id,monster_id) do update set points=monster_battle_progress.points+50,updated_at=now();
     if who=u then granted:=true;end if;
    end if;
   end loop;
   -- One completion/moment for the shared experience. Do not count B's reply as an initiation.
   insert into kit_completions(user_id,kit,period_key,local_date,payload) values(u,'tame_enemy','together:'||sid,d,
    jsonb_build_object('monster_id',topic,'economy','carrots','together',true,'hits',20));
  else return '{"error":"invalid_request"}';end if;
  update tame_sessions set phase=s.phase,round_no=s.round_no,ended_at=s.ended_at,rev=rev+1,
   a_unread=case when not a then rev+1 else a_unread end,b_unread=case when a then rev+1 else b_unread end
   where id=sid returning * into s;
 end if;
 insert into tame_receipts values(u,k,fingerprint_value,sid);
 if op<>'resolve' then
  insert into notification_outbox(recipient_user_id,event_type,event_key,payload,expires_at) values
   (v,'tame_update','tame:'||sid||':'||s.rev,jsonb_build_object('sessionId',sid,'pairVersion',p,'kind',op,'rev',s.rev),now()+interval '1 day')
   on conflict(recipient_user_id,event_key) do nothing;
 end if;
 if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
  begin
   perform realtime.send('{}','tame_changed','burrow:'||v::text,true);
   perform realtime.send('{}','tame_changed','burrow:'||u::text,true);
  exception when others then null;end;
 end if;
 return jsonb_build_object('accepted',true,'granted',granted);
end $$;
create function public.tame_push_context_v1(u uuid,p jsonb,queued timestamptz) returns jsonb
 language plpgsql stable security definer set search_path=public,pg_temp as $$
declare s tame_sessions%rowtype; v uuid;
begin
 select * into s from tame_sessions where id=(p->>'sessionId')::uuid and pair_version=p->>'pairVersion'
 and u in (initiator,partner) and ended_at is null and not cleared;
 if not found or (case when u=s.initiator then s.a_unread else s.b_unread end) is distinct from (p->>'rev')::int
 or notification_category_enabled_v1(u,'game_invite') is not true or queued<notification_event_since_v1(u,'game_invite')
 then return '{"allowed":false}';end if;
 v:=case when u=s.initiator then s.partner else s.initiator end;
 if burrow_pair_version_v1(u,v) is distinct from s.pair_version or not exists(select 1 from pairings where user_id=u and partner_user_id=v)
 or not exists(select 1 from pairings where user_id=v and partner_user_id=u) or burrow_pair_economy_allowed_v1(u,v) is not true
 then return '{"allowed":false}';end if;
 return jsonb_build_object('allowed',true,'partnerName',(select display_name from profiles where id=v));
end $$;
revoke all on function public.tame_push_context_v1(uuid,jsonb,timestamptz),public.tame_unpair_v1(),
 public.tame_together_v1(uuid,text,text,jsonb),public.tame_used_v1(uuid,date,text) from public,anon,authenticated;
grant execute on function public.tame_push_context_v1(uuid,jsonb,timestamptz),public.tame_together_v1(uuid,text,text,jsonb) to service_role;
commit;
