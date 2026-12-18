begin;
set local lock_timeout='5s';
-- Reporting data never authorizes an entitlement. Session events are independent
-- from the 15 minute presence debounce and from the economic calendar.
create table public.growth_opens (
 user_id uuid not null references public.profiles on delete cascade,
 event_id uuid not null, opened_at timestamptz not null, received_at timestamptz not null default now(),
 primary key(user_id,event_id)
);
create index growth_opens_time on public.growth_opens(opened_at,user_id);
create index growth_opens_account on public.growth_opens(user_id,opened_at);
create table public.growth_pairs (
 a uuid references public.profiles on delete cascade,
 b uuid references public.profiles on delete cascade,
 paired_at timestamptz not null, primary key(a,b,paired_at),check(a<b)
);
create index growth_pairs_time on public.growth_pairs(paired_at);
create table public.growth_trials (
 chain bytea primary key, user_id uuid not null references public.profiles on delete cascade,
 trial_end timestamptz not null, paid_at timestamptz
);
create index growth_trial_end on public.growth_trials(trial_end);
create table public.growth_coverage (
 singleton boolean primary key default true check(singleton), since timestamptz not null default now(),
 first_open timestamptz
);
insert into public.growth_coverage default values;
alter table public.growth_opens enable row level security;
alter table public.growth_pairs enable row level security;
alter table public.growth_trials enable row level security;
alter table public.growth_coverage enable row level security;
revoke all on public.growth_opens,public.growth_pairs,public.growth_trials,public.growth_coverage from public,anon,authenticated,service_role;

-- Only real reciprocal relationships can be reconstructed from earlier versions.
create function public.growth_pair_v1() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into growth_pairs(a,b,paired_at)
 select least(new.user_id,new.partner_user_id), greatest(new.user_id,new.partner_user_id),
 greatest(new.created_at,p.created_at) from pairings p
 where p.user_id=new.partner_user_id and p.partner_user_id=new.user_id and new.user_id<>new.partner_user_id
 on conflict do nothing;
 return new;
exception when others then raise warning 'growth pair not recorded %',sqlstate;return new;
end $$;
create trigger record_growth_pair after insert or update of partner_user_id on public.pairings
 for each row execute function public.growth_pair_v1();
insert into growth_pairs(a,b,paired_at)
 select x.user_id,y.user_id,greatest(x.created_at,y.created_at) from pairings x join pairings y
 on y.user_id=x.partner_user_id and y.partner_user_id=x.user_id where x.user_id<y.user_id on conflict do nothing;

-- Only store-verified production phases, never a UI trial offer, elapsed time,
-- partner access or a change to the profile's tier. No duplicate receipt vault.
create function public.growth_trial_v1() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare key_hash bytea; phase text:=new.snapshot->>'growthPhase';
begin
 if new.user_id is null or new.environment<>'production' or phase is null then return new;end if;
 key_hash:=sha256(convert_to(new.store||':'||new.credential,'UTF8'));
 if phase='trial' then
   insert into growth_trials(chain,user_id,trial_end)
   values(key_hash,new.user_id,(new.snapshot->>'periodEnd')::timestamptz)
   on conflict(chain) do nothing;
 elsif phase='paid' then
   update growth_trials set paid_at=new.observed_at
    where chain=key_hash and user_id=new.user_id and paid_at is null
    and new.observed_at>=trial_end and (new.snapshot->>'periodEnd')::timestamptz>trial_end;
 end if;
 return new;
exception when others then raise warning 'growth phase not recorded %',sqlstate;return new;
end $$;
create trigger record_growth_trial after insert or update of snapshot on public.store_subscription_states
 for each row when(new.environment='production' and new.snapshot ? 'growthPhase')
 execute function public.growth_trial_v1();

create function public.record_growth_opens_v1(p_user uuid,p_events jsonb) returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 if p_user is null or jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 64 then
  raise exception 'invalid events';
 end if;
 insert into growth_opens(user_id,event_id,opened_at)
 select p_user,e.id,least(e.at,now()) from jsonb_to_recordset(p_events) e(id uuid,at timestamptz)
 where e.at between now()-interval '60 days' and now()+interval '5 minutes'
 on conflict do nothing;
 get diagnostics n=row_count;
 if n>0 then
  update growth_coverage set first_open=now() where first_open is null;
  -- Keep bounded history for the 30-day report and late sync.
  delete from growth_opens where (user_id,event_id) in
    (select user_id,event_id from growth_opens where opened_at<now()-interval '62 days' limit 128);
 end if;
 return n;
end $$;

create function public.admin_growth_v1(p_days integer) returns jsonb language plpgsql stable
security definer set search_path=public,pg_temp set timezone='UTC' as $$
declare t timestamptz:=statement_timestamp(); lo timestamptz; report jsonb;
begin
 if p_days is null or p_days not in (1,3,7,15,30) then raise exception 'invalid period';end if;
 lo:=t-p_days*interval '24 hours';
 with
 users_new as materialized (select id,created_at from profiles where created_at>=lo and created_at<t),
 pairs as materialized (select * from growth_pairs where paired_at>=lo and paired_at<t),
 members as (select a as id from pairs union select b from pairs),
 subs as materialized (
  select b.user_id,min(b.created_at) as started from store_credential_bindings b
  join store_subscription_states s using(store,credential,user_id)
  where s.environment='production' group by b.user_id having min(b.created_at)>=lo and min(b.created_at)<t
 ),
 coins as materialized (
  select c.user_id,c.credited,l.purchased from burrow_coin_transactions c
  cross join lateral (select min(created_at) purchased from currency_ledger
   where user_id=c.user_id and reason='coin_purchase' and reference_type='store_transaction'
    and reference_id=c.store||':production:'||c.credential and delta>0) l
  where c.environment='production' and c.credited>0 and l.purchased>=lo and l.purchased<t
 ),
 trials as (select user_id,bool_or(paid_at<t) converted from growth_trials
  where trial_end>=lo and trial_end<t group by user_id),
 frequency as (select user_id,count(*) as n30,count(*) filter(where opened_at>=t-interval '7 days') n7
   from growth_opens where opened_at>=t-interval '30 days' and opened_at<t group by user_id),
 -- The selected interval covers completed anniversary windows. A new account
 -- cannot depress D30 before its full 30th day has elapsed.
 cohorts as (select d,p.id,p.created_at+d*interval '24 hours' as day_start
   from (values(7),(30)) v(d) join profiles p on
   p.created_at>=lo-(d+1)*interval '24 hours' and p.created_at<t-(d+1)*interval '24 hours'
   where exists(select from growth_opens o where o.user_id=p.id and o.opened_at>=p.created_at-interval '5 minutes'
     and o.opened_at<p.created_at+interval '24 hours')),
 retention as (select d,count(*) eligible,count(*) filter(where exists(
   select from growth_opens o where o.user_id=c.id and o.opened_at>=day_start and o.opened_at<day_start+interval '24 hours'
  )) retained from cohorts c group by d),
 series as (select i,lo+i*interval '24 hours' bucket from generate_series(0,p_days-1) i)
 select jsonb_build_object(
 'from',lo,'until',t,'since',since,'firstOpen',first_open,
 'newUsers',(select count(*) from users_new),'pairs',(select count(*) from pairs),
 'pairedUsers',(select count(*) from members),'pairedNew',(select count(*) from users_new join members using(id)),
 'subscriptions',(select count(*) from subs),'coinOrders',(select count(*) from coins),
 'coinBuyers',(select count(distinct user_id) from coins),'coins',(select coalesce(sum(credited),0) from coins),
 'trials',(select count(*) from trials),'converted',(select count(*) from trials where converted),
 'repeat7',(select count(*) from frequency where n7>=3),'repeat30',(select count(*) from frequency where n30>=3),
 'retention',coalesce((select jsonb_object_agg(d,jsonb_build_object('eligible',eligible,'retained',retained)) from retention),'{}'::jsonb),
 'series',(select jsonb_agg(jsonb_build_object('at',bucket,
   'newUsers',(select count(*) from users_new where created_at>=bucket and created_at<bucket+interval '24 hours'),
   'pairs',(select count(*) from pairs where paired_at>=bucket and paired_at<bucket+interval '24 hours'),
   'subscriptions',(select count(*) from subs where started>=bucket and started<bucket+interval '24 hours'),
   'coinOrders',(select count(*) from coins where purchased>=bucket and purchased<bucket+interval '24 hours')) order by i) from series)
 ) into report from growth_coverage;
 return report;
end $$;
revoke all on function public.growth_pair_v1(),public.growth_trial_v1(),public.record_growth_opens_v1(uuid,jsonb),public.admin_growth_v1(integer) from public,anon,authenticated;
grant execute on function public.record_growth_opens_v1(uuid,jsonb),public.admin_growth_v1(integer) to service_role;
notify pgrst,'reload schema';
commit;
