begin;
set local lock_timeout='5s';
-- Support cases are not entitlements. Only verified server handlers call these
-- routines. A digest locates existing credentials; no new receipt/token vault.
create table public.subscription_recovery_cases(
 id uuid primary key default gen_random_uuid(),
 store text not null check(store in ('apple','google')),
 environment text not null check(environment in ('production','sandbox')),
 digest text not null, requester uuid not null, prior_owner uuid, signed_owner uuid,
 transaction_digest text not null, scope_digest text not null,
 reason text not null check(reason in ('ownership','domain','unbound','deleted','family')),
 state text not null default 'review' check(state in
 ('review','endorsed','approved','checking','confirming','blocked','completed','rejected')),
 reviewer uuid, approver uuid, evidence text, valid_until timestamptz,
 lease uuid, retry_at timestamptz not null default now(), attempts integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(approver is null or approver<>reviewer)
);
create unique index subscription_recovery_open on public.subscription_recovery_cases(store,environment,digest)
 where state not in ('completed','rejected');
create index subscription_recovery_user on public.subscription_recovery_cases(requester,created_at desc);
create table public.subscription_recovery_events(
 id bigint generated always as identity primary key, case_id uuid not null references public.subscription_recovery_cases,
 actor uuid, action text not null, occurred_at timestamptz not null default now()
);
create table public.subscription_recovery_alerts(
 store text not null, environment text not null, digest text not null, reason text not null,
 failures int not null default 1, first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
 primary key(store,environment,digest)
);
alter table public.subscription_recovery_cases enable row level security;
alter table public.subscription_recovery_events enable row level security;
alter table public.subscription_recovery_alerts enable row level security;
revoke all on public.subscription_recovery_cases, public.subscription_recovery_events, public.subscription_recovery_alerts from public,anon,authenticated,service_role;
grant select on public.subscription_recovery_cases, public.subscription_recovery_events, public.subscription_recovery_alerts to service_role;

create function public.recovery_hash_v1(p_value text) returns text language sql immutable strict
 set search_path=pg_catalog as $$ select encode(sha256(convert_to(p_value,'UTF8')),'hex') $$;

-- Fingerprint stable business state, not the timestamps of periodic polls.
create function public.recovery_scope_v1(p_users uuid[]) returns text language sql stable
 set search_path=public,pg_temp as $$
 select recovery_hash_v1(coalesce(jsonb_agg(jsonb_build_array(u.id,u.is_anonymous,p.partner_user_id,p.created_at,
 economic_domain_v1(u.id),s.apple_original_transaction_id,s.apple_transaction_id,s.google_purchase_token,
 s.plan,s.status,s.current_period_end,s.pending_plan,s.pending_product_id,
 (select jsonb_agg(jsonb_build_array(v.store,v.environment,v.credential,v.snapshot->>'transactionId',
  v.snapshot->>'productId',v.snapshot->>'state',v.snapshot->>'periodEnd') order by v.store,v.environment,v.credential)
  from store_subscription_states v where v.user_id=u.id)) order by u.id)::text,'[]'))
 from auth.users u left join pairings p on p.user_id=u.id left join subscriptions s on s.user_id=u.id where u.id=any(p_users)
$$;

-- Read-only counterpart of 271 admission. A fresh account has no fixed
-- domain. A reviewed exception already recorded there takes precedence.
create function public.recovery_domain_conflict_v1(p_user uuid,p_env text) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select domain<>p_env from account_economic_domains where user_id=p_user),
   exists(select 1 from store_subscription_states where user_id=p_user and environment<>p_env)
   or exists(select 1 from burrow_coin_transactions where user_id=p_user and environment<>p_env)
   or exists(select 1 from subscriptions where user_id=p_user and
    case when p_env='production' then store_environment='sandbox'
     else store_environment is distinct from 'sandbox' and
      (apple_original_transaction_id is not null or google_purchase_token is not null) end))
$$;

create function public.subscription_recovery_status_v1(p_user uuid) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('own',has_own_active_plus(p_user),'plus',burrow_has_plus_v1(p_user),
 'domain',economic_domain_v1(p_user),
 'sandboxBlocked',recovery_domain_conflict_v1(p_user,'sandbox'),
 'productionBlocked',recovery_domain_conflict_v1(p_user,'production'),
 'case',(select jsonb_build_object('id',id,'state',state) from subscription_recovery_cases
 where requester=p_user and state not in ('completed','rejected') order by created_at desc limit 1))
$$;

-- Only return actionable flags, the caller's own public code and no other account details.
create function public.diagnose_subscription_review_v1(p_user uuid,p_store text,p_env text,p_credential text,
 p_signed_owner uuid,p_family boolean) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('destination',p.invite_code,'guest',u.is_anonymous,'own',has_own_active_plus(p_user),
  'domain',recovery_domain_conflict_v1(p_user,p_env),
  'same',coalesce(b.user_id=p_user and p_signed_owner=p_user and not recovery_domain_conflict_v1(p_user,p_env) and not p_family,false),
  'login',coalesce(not p_family and b.user_id<>p_user and b.user_id=p_signed_owner and not original.is_anonymous,false))
 from profiles p join auth.users u on u.id=p.id
 left join store_credential_bindings b on b.store=p_store and b.credential=p_credential
 left join auth.users original on original.id=b.user_id where p.id=p_user
$$;

create function public.request_subscription_review_v1(p_user uuid,p_store text,p_env text,p_credential text,
 p_transaction text,p_signed_owner uuid,p_family boolean) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare prior uuid; why text; ticket uuid; h text:=recovery_hash_v1(p_credential);
begin
 if auth.role() is distinct from 'service_role' then raise insufficient_privilege; end if;
 if nullif(p_credential,'') is null or nullif(p_transaction,'') is null or not exists(select 1 from profiles where id=p_user)
 then raise exception 'invalid_review';end if;
 perform pg_advisory_xact_lock(hashtextextended('review:'||h,0));
 select id into ticket from subscription_recovery_cases where store=p_store and environment=p_env and digest=h
 and state not in ('completed','rejected') and requester=p_user;
 if found then return ticket;end if;
 select user_id into prior from store_credential_bindings where store=p_store and credential=p_credential;
 why:=case when p_family then 'family' when not found then 'unbound' when prior is null then 'deleted'
 when recovery_domain_conflict_v1(p_user,p_env) then 'domain' else 'ownership' end;
 if p_store='apple' and why='ownership' and prior=p_user and p_signed_owner=p_user then raise exception 'no_conflict';end if;
 insert into subscription_recovery_cases(store,environment,digest,requester,prior_owner,signed_owner,
 transaction_digest,scope_digest,reason) values(p_store,p_env,h,p_user,prior,p_signed_owner,
 recovery_hash_v1(p_transaction),recovery_scope_v1(array[p_user,prior,p_signed_owner]),why)
 on conflict do nothing returning id into ticket;
 if ticket is null then raise exception 'review_unavailable';end if;
 insert into subscription_recovery_events(case_id,actor,action) values(ticket,p_user,'requested');
 return ticket;
end $$;

-- Two different authenticated operators must confirm an external evidence
-- reference. No user-facing method accepts an owner or transfer destination.
create function public.review_subscription_case_v1(p_case uuid,p_admin uuid,p_action text,p_evidence text)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare c subscription_recovery_cases; next_state text;
begin
 if auth.role() is distinct from 'service_role' or p_admin is null then raise insufficient_privilege;end if;
 select * into strict c from subscription_recovery_cases where id=p_case for update;
 if p_admin=c.requester or p_admin=c.prior_owner or p_admin=c.signed_owner then raise insufficient_privilege;end if;
 if p_action='reject' and c.state in ('review','endorsed','approved') then next_state:='rejected';
 elsif p_action='endorse' and c.state='review' and p_evidence ~ '^[A-Za-z0-9_-]{6,64}$'
 and c.store='apple' and c.reason='ownership' and c.prior_owner<>c.requester and c.signed_owner is not null
 and exists(select 1 from auth.users where id=c.requester and not is_anonymous and last_sign_in_at>now()-interval '24 hours')
 and not has_own_active_plus(c.requester) then next_state:='endorsed';
 elsif p_action='approve' and c.state='endorsed' and c.reviewer<>p_admin and c.evidence=p_evidence
 and c.valid_until>now() and exists(select 1 from auth.users where id=c.requester and not is_anonymous
 and last_sign_in_at>now()-interval '24 hours') then next_state:='approved';
 else raise exception 'ineligible_review'; end if;
 if next_state<>'rejected' and c.scope_digest<>recovery_scope_v1(array[c.requester,c.prior_owner,c.signed_owner])
 then raise exception 'scope_changed';end if;
 update subscription_recovery_cases set state=next_state,updated_at=now(),
 reviewer=case when next_state='endorsed' then p_admin else reviewer end,
 evidence=case when next_state='endorsed' then p_evidence else evidence end,
 valid_until=case when next_state='endorsed' then now()+interval '24 hours' else valid_until end,
 approver=case when next_state='approved' then p_admin else approver end where id=c.id;
 insert into subscription_recovery_events(case_id,actor,action) values(c.id,p_admin,next_state);
 return next_state;
end $$;

-- confirming is persisted BEFORE sending a PUT. Reclaiming the lease can
-- only read Apple and finish the local commit, never send a second PUT.
create function public.claim_subscription_recovery_v1(p_env text,p_allow_write boolean) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare c subscription_recovery_cases; k text;
begin
 if auth.role() is distinct from 'service_role' then raise insufficient_privilege;end if;
 select * into c from subscription_recovery_cases where store='apple' and environment=p_env
 and (state='confirming' or (state in ('approved','checking') and p_allow_write))
 and retry_at<=now() order by retry_at for update skip locked limit 1;
 if not found then return null;end if;
 select credential into k from store_credential_bindings where store='apple' and user_id=c.prior_owner and recovery_hash_v1(credential)=c.digest;
 update subscription_recovery_cases set state=case when state='approved' then 'checking' else state end,
 attempts=attempts+1,lease=gen_random_uuid(),retry_at=now()+interval '2 minutes',updated_at=now() where id=c.id returning * into c;
 return to_jsonb(c)||jsonb_build_object('credential',k);
end $$;

create function public.advance_subscription_recovery_v1(p_case uuid,p_lease uuid,p_step text,p_snapshot jsonb default null)
returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare c subscription_recovery_cases; ids uuid[]; uid uuid; k text; result jsonb; next_state text;
begin
 if auth.role() is distinct from 'service_role' then raise insufficient_privilege;end if;
 select * into strict c from subscription_recovery_cases where id=p_case for update;
 if c.state='completed' then return c.state;end if;
 if c.lease is null or c.lease is distinct from p_lease or c.retry_at<=now() or c.state not in ('checking','confirming')
 then raise exception 'stale_lease';end if;
 if p_step='block' then next_state:='blocked';
 elsif (p_step='prepare' and c.state='checking') or (p_step='commit' and c.state='confirming') then
  ids:=array[c.requester,c.prior_owner,c.signed_owner];
  for uid in select unnest(ids) union select partner_user_id from pairings where user_id=any(ids) order by 1 loop
   perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  end loop;
  k:=p_snapshot->>'credential';
  perform pg_advisory_xact_lock(hashtextextended('store-state:apple:'||c.environment||':'||k,0));
  perform 1 from subscriptions where user_id=any(ids) order by user_id for update;
  perform 1 from store_credential_bindings where store='apple' and credential=k and user_id=c.prior_owner for update;
  if not found or c.reviewer is null or c.approver is null or c.reason<>'ownership' or c.store<>'apple'
   or c.prior_owner=c.requester or not exists(select 1 from auth.users where id=c.requester and not is_anonymous)
   or (p_step='prepare' and (c.valid_until is null or c.valid_until<=now() or not exists(select 1 from auth.users
    where id=c.requester and last_sign_in_at>now()-interval '24 hours')))
   or not exists(select 1 from store_subscription_states where user_id=c.prior_owner and store='apple'
    and credential=k and environment=c.environment and observed_at<=(p_snapshot->>'observedAt')::timestamptz
    and event_at<=(p_snapshot->>'eventAt')::timestamptz)
   or c.scope_digest<>recovery_scope_v1(ids)
   or (p_snapshot->>'store') is distinct from 'apple' or p_snapshot->>'environment' is distinct from c.environment
   or recovery_hash_v1(k) is distinct from c.digest
   or recovery_hash_v1(p_snapshot->>'transactionId') is distinct from c.transaction_digest
   or coalesce(p_snapshot->>'state','') not in ('active','grace_period','cancelled')
   or not coalesce((p_snapshot->>'periodEnd')::timestamptz>now(),false)
   or not coalesce((p_snapshot->>'observedAt')::timestamptz between now()-interval '3 minutes' and now()+interval '10 seconds',false)
   or economic_domain_v1(c.requester)<>c.environment or economic_domain_v1(c.prior_owner)<>c.environment
   or recovery_domain_conflict_v1(c.requester,c.environment) or recovery_domain_conflict_v1(c.prior_owner,c.environment)
   or has_own_active_plus(c.requester)
   or not exists(select 1 from subscriptions where user_id=c.prior_owner and apple_original_transaction_id=k and store_environment=c.environment)
   or exists(select 1 from subscriptions where user_id in(c.requester,c.prior_owner) and
     (google_purchase_token is not null or pending_plan is not null or pending_product_id is not null))
   or exists(select 1 from store_subscription_states where user_id in(c.requester,c.prior_owner) and (store<>'apple' or credential<>k or environment<>c.environment)
    and snapshot->>'state' in ('active','grace_period','cancelled') and (snapshot->>'periodEnd')::timestamptz>now())
   then raise exception 'recovery_guard';end if;
  if p_step='prepare' then next_state:='confirming';
  else
   update store_credential_bindings set user_id=c.requester where store='apple' and credential=k and user_id=c.prior_owner;
   update store_subscription_states set user_id=c.requester,lease_id=null,lease_until=null
    where store='apple' and environment=c.environment and credential=k and user_id=c.prior_owner;
   if not found then raise exception 'recovery_guard';end if;
   update subscriptions set plan='free',status='expired',apple_transaction_id=null,apple_original_transaction_id=null,
    apple_product_id=null,updated_at=now() where user_id=c.prior_owner and apple_original_transaction_id=k;
   result:=reconcile_store_subscription_v3(c.requester,p_snapshot-'purchaseDate');
   if result->>'tier' is distinct from 'plus' or result ? 'stale' then raise exception 'reconciliation_failed';end if;
   update subscriptions set current_period_start=(p_snapshot->>'purchaseDate')::timestamptz
    where user_id=c.requester and apple_original_transaction_id=k and (p_snapshot->>'purchaseDate')::timestamptz<current_period_end;
   if not found then raise exception 'recovery_guard';end if;
   perform refresh_economic_entitlements_v1(c.prior_owner);
   perform refresh_economic_entitlements_v1(c.requester);
   if has_own_active_plus(c.prior_owner) or not has_own_active_plus(c.requester) then raise exception 'reconciliation_failed';end if;
   next_state:='completed';
  end if;
 else raise exception 'invalid_transition';end if;
 update subscription_recovery_cases set state=next_state,updated_at=now(),
 lease=case when next_state='confirming' then lease end where id=c.id;
 insert into subscription_recovery_events(case_id,action) values(c.id,next_state);
 return next_state;
end $$;

create function public.note_subscription_incident_v1(p_store text,p_env text,p_credential text,p_reason text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare h text:=recovery_hash_v1(p_credential);
begin
 if auth.role() is distinct from 'service_role' then raise insufficient_privilege;end if;
 if p_reason='clear' then
  delete from subscription_recovery_alerts where store=p_store and environment=p_env and digest=h;
  return;
 end if;
 insert into subscription_recovery_alerts(store,environment,digest,reason) values(p_store,p_env,h,p_reason)
 on conflict(store,environment,digest) do update set failures=subscription_recovery_alerts.failures+1,last_seen=now(),reason=p_reason;
 if p_reason in ('purchase_account_conflict','production_account_conflict','sandbox_account_conflict') then
  update store_subscription_states set next_check_at=greatest(next_check_at,now()+interval '1 hour')
   where store=p_store and environment=p_env and credential=p_credential and lease_id is null;
 end if;
end $$;

do $$declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace and proname in
 ('recovery_hash_v1','recovery_scope_v1','recovery_domain_conflict_v1','subscription_recovery_status_v1','request_subscription_review_v1',
 'diagnose_subscription_review_v1','review_subscription_case_v1','claim_subscription_recovery_v1','advance_subscription_recovery_v1','note_subscription_incident_v1') loop
  execute format('revoke all on function %s from public, anon, authenticated',f);
  execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
commit;
