begin;
set local lock_timeout='5s';

-- Reporting only. No change to profiles, economic domains, receipts, pairing
-- eligibility, subscription recovery or access. An expired test exception is
-- still evidence of an internal account. Never infer a tester from their peer.
create view public.admin_real_profiles_v1 as
select p.id,p.created_at,p.subscription_tier
from public.profiles p
where not exists (select 1 from pg_catalog.pg_namespace where nspname='burrow_qa_private')
  and coalesce(current_setting('burrow.environment',true),'') <> 'qa'
  and not exists (
    select 1 from (
      select user_id from public.account_economic_domains where domain='sandbox'
      union all select user_id from public.subscriptions where store_environment='sandbox'
      union all select user_id from public.store_subscription_states where environment='sandbox'
      union all select user_id from public.burrow_coin_transactions where environment='sandbox'
      union all select user_id from public.burrow_sandbox_coin_transactions
      union all select user_id from public.burrow_coin_sandbox_testers
      union all select pair_low from public.burrow_temporary_test_pair
      union all select pair_high from public.burrow_temporary_test_pair
      union all select pair_low from public.plushie_touch_test_pair
      union all select pair_high from public.plushie_touch_test_pair
    ) excluded where excluded.user_id=p.id
  );

create view public.admin_real_paywall_events_v1 as
select e.id,e.variant_id,e.event_type from public.marketing_paywall_events e
join public.admin_real_profiles_v1 r on r.id=e.user_id;
revoke all on public.admin_real_profiles_v1,public.admin_real_paywall_events_v1 from public,anon,authenticated,service_role;
grant select on public.admin_real_profiles_v1,public.admin_real_paywall_events_v1 to service_role;

-- Same fields as the existing admin list and CSV. Batch the auth email fallback.
create function public.admin_real_users_v1() returns jsonb
language sql stable security definer set search_path='' as $$
  with eligible as materialized (select * from public.admin_real_profiles_v1)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'email',coalesce(nullif(p.email,''),u.email),'display_name',p.display_name,
    'created_at',r.created_at,'subscription_tier',r.subscription_tier,
    'paired',exists(select from public.pairings a join eligible b on b.id=a.partner_user_id
      join public.pairings back_link on back_link.user_id=b.id and back_link.partner_user_id=a.user_id
      where a.user_id=r.id)
  ) order by r.created_at desc,r.id),'[]'::jsonb)
  from eligible r join public.profiles p using(id) left join auth.users u using(id);
$$;
revoke all on function public.admin_real_users_v1() from public,anon,authenticated;
grant execute on function public.admin_real_users_v1() to service_role;

-- Refuse new analytics records at the entry points. Keep the original event
-- validation, immutable open IDs and transaction processing intact.
do $patch$
declare
  f text;
  anchor text;
begin
  f:=pg_get_functiondef('public.record_growth_opens_v1(uuid,jsonb)'::regprocedure);
  anchor:='insert into growth_opens(user_id,event_id,opened_at)';
  if strpos(f,anchor)=0 then raise exception 'unexpected open writer';end if;
  execute replace(f,anchor,'if not exists(select from public.admin_real_profiles_v1 where id=p_user) then return 0; end if;
 '||anchor);

  f:=pg_get_functiondef('public.growth_pair_v1()'::regprocedure);
  anchor:='insert into growth_pairs(a,b,paired_at)';
  if strpos(f,anchor)=0 then raise exception 'unexpected pair writer';end if;
  execute replace(f,anchor,'if (select count(*) from public.admin_real_profiles_v1 where id in (new.user_id,new.partner_user_id))<>2 then return new;end if;
 '||anchor);

  f:=pg_get_functiondef('public.growth_trial_v1()'::regprocedure);
  anchor:='key_hash:=sha256(';
  if strpos(f,anchor)=0 then raise exception 'unexpected trial writer';end if;
  execute replace(f,anchor,'if not exists(select from public.admin_real_profiles_v1 where id=new.user_id) then return new;end if;
 '||anchor);

  -- Keep the deployed category list, pricing and legacy item rules.
  f:=pg_get_functiondef('public.admin_shop_sales_v1(timestamptz,timestamptz,text)'::regprocedure);
  anchor:='from public.catalog_purchases p';
  if strpos(f,anchor)=0 then raise exception 'unexpected shop sales query';end if;
  execute replace(f,anchor,anchor||'
    join public.admin_real_profiles_v1 buyer on buyer.id=p.buyer_id
    join public.admin_real_profiles_v1 recipient on recipient.id=p.recipient_id');
end $patch$;

-- Recheck membership at read time as well: an account can be identified as
-- a tester only after its first purchase. Historical reports must follow suit.
create or replace function public.admin_growth_v1(p_days integer) returns jsonb language plpgsql stable
security definer set search_path=public,pg_temp set timezone='UTC' as $$
declare t timestamptz:=statement_timestamp(); lo timestamptz; report jsonb;
begin
 if p_days is null or p_days not in (1,3,7,15,30) then raise exception 'invalid period';end if;
 lo:=t-p_days*interval '24 hours';
 with
 eligible as materialized (select id,created_at from public.admin_real_profiles_v1),
 users_new as materialized (select id,created_at from eligible where created_at>=lo and created_at<t),
 pairs as materialized (select g.* from growth_pairs g join eligible x on x.id=g.a join eligible y on y.id=g.b where paired_at>=lo and paired_at<t),
 members as (select a as id from pairs union select b from pairs),
 subs as materialized (
  select b.user_id,min(b.created_at) as started from store_credential_bindings b
  join store_subscription_states s using(store,credential,user_id)
  join eligible r on r.id=b.user_id
  where s.environment='production' group by b.user_id having min(b.created_at)>=lo and min(b.created_at)<t
 ),
 coins as materialized (
  select c.user_id,c.credited,l.purchased from burrow_coin_transactions c join eligible r on r.id=c.user_id
  cross join lateral (select min(created_at) purchased from currency_ledger
   where user_id=c.user_id and reason='coin_purchase' and reference_type='store_transaction'
    and reference_id=c.store||':production:'||c.credential and delta>0) l
  where c.environment='production' and c.credited>0 and l.purchased>=lo and l.purchased<t
 ),
 trials as (select user_id,bool_or(paid_at<t) converted from growth_trials join eligible r on r.id=user_id
  where trial_end>=lo and trial_end<t group by user_id),
 frequency as (select user_id,count(*) as n30,count(*) filter(where opened_at>=t-interval '7 days') n7
   from growth_opens join eligible r on r.id=user_id where opened_at>=t-interval '30 days' and opened_at<t group by user_id),
 -- The selected interval covers completed anniversary windows. A new account
 -- cannot depress D30 before its full 30th day has elapsed.
 cohorts as (select d,p.id,p.created_at+d*interval '24 hours' as day_start
   from (values(7),(30)) v(d) join eligible p on
   p.created_at>=lo-(d+1)*interval '24 hours' and p.created_at<t-(d+1)*interval '24 hours'
   where exists(select from growth_opens o where o.user_id=p.id and o.opened_at>=p.created_at-interval '5 minutes'
     and o.opened_at<p.created_at+interval '24 hours')),
 retention as (select d,count(*) eligible,count(*) filter(where exists(
   select from growth_opens o where o.user_id=c.id and o.opened_at>=day_start and o.opened_at<day_start+interval '24 hours'
  )) retained from cohorts c group by d),
 series as (select i,lo+i*interval '24 hours' bucket from generate_series(0,p_days-1) i)
 select jsonb_build_object(
 'from',lo,'until',t,'since',since,'firstOpen',(select min(o.received_at) from growth_opens o join eligible r on r.id=o.user_id),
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
notify pgrst,'reload schema';
commit;
