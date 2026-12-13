begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create index store_subscription_states_environment_due_idx
 on public.store_subscription_states(environment, next_check_at)
 where user_id is not null;

-- The v1 endpoints remain available during deployment and rollback.
create function public.claim_subscription_checks_v2(p_environment text, p_limit integer)
returns setof public.store_subscription_states
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
 if p_environment is null or p_environment not in ('production','sandbox') then
  raise invalid_parameter_value;
 end if;
 insert into public.store_subscription_states(store,environment,credential,user_id,snapshot,observed_at,event_at,next_check_at)
 select 'apple',s.store_environment,s.apple_original_transaction_id,s.user_id,
  jsonb_build_object('recovery',true,'transactionId',s.apple_transaction_id),'-infinity','-infinity',now()
 from public.subscriptions s where s.apple_original_transaction_id is not null and s.store_environment=p_environment
 on conflict do nothing;
 insert into public.store_subscription_states(store,environment,credential,user_id,snapshot,observed_at,event_at,next_check_at)
 select 'google',s.store_environment,s.google_purchase_token,s.user_id,
  '{"recovery":true}', '-infinity','-infinity',now()
 from public.subscriptions s where s.google_purchase_token is not null and s.store_environment=p_environment
 on conflict do nothing;

 return query update public.store_subscription_states s
 set lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 where (s.store,s.environment,s.credential) in (
  select j.store,j.environment,j.credential from public.store_subscription_states j
  where j.environment=p_environment and j.user_id is not null
   and j.next_check_at<=now() and (j.lease_until is null or j.lease_until<now())
  order by j.next_check_at
  limit least(greatest(coalesce(p_limit,1),1),5) for update skip locked
 )
 returning s.*;
end $$;

-- Settlement already schedules the next check using the verified period end.
create function public.complete_subscription_check_v2(
 p_store text,p_env text,p_credential text,p_lease uuid,p_observed_at timestamptz,p_success boolean
)
returns void language sql security definer set search_path=public,pg_temp as $$
 update public.store_subscription_states
 set lease_id=null,lease_until=null,
     next_check_at=case when p_success or observed_at is distinct from p_observed_at
                        then greatest(next_check_at,now()+interval '5 minutes')
                        else now()+interval '5 minutes' end
 where store=p_store and environment=p_env and credential=p_credential and lease_id=p_lease;
$$;

revoke all on function public.claim_subscription_checks_v2(text,integer),
 public.complete_subscription_check_v2(text,text,text,uuid,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.claim_subscription_checks_v2(text,integer),
 public.complete_subscription_check_v2(text,text,text,uuid,timestamptz,boolean) to service_role;

commit;
