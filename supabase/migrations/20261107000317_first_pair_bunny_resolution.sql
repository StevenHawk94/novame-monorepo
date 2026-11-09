-- Approved first-pair identity repair. No economic/room/inventory changes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
alter table public.bunny_identities add column pair_resolved boolean not null default false;
-- Preserve historical/rematched identities; never recolour existing pairs globally.
update public.bunny_identities b set pair_resolved=true where exists(
 select 1 from public.friendships f where b.user_id in(f.user_a,f.user_b) and f.accepted_at is not null
) or exists(select 1 from public.pairings p where p.user_id=b.user_id);
create or replace function public.assign_pair_bunnies_v1(p_actor uuid,p_partner uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare a bunny_identities%rowtype; b bunny_identities%rowtype; chosen text;
begin
 if p_actor=p_partner or not exists(select 1 from pairings x join pairings y
  on y.user_id=x.partner_user_id and y.partner_user_id=x.user_id
  where x.user_id=p_actor and x.partner_user_id=p_partner) then raise exception 'pair_changed'; end if;
 perform pg_advisory_xact_lock(hashtextextended('bunny:'||least(p_actor,p_partner)::text,0));
 perform pg_advisory_xact_lock(hashtextextended('bunny:'||greatest(p_actor,p_partner)::text,0));
 select * into a from bunny_identities where user_id=p_actor;
 select * into b from bunny_identities where user_id=p_partner;
 -- Solo finalization locks manual selection, but does not resolve a first pair.
 if not coalesce(a.pair_resolved,false) and not coalesce(b.pair_resolved,false) then
  chosen:=coalesce(a.variant,'biscuit');
  insert into bunny_identities(user_id,variant,finalized,pair_resolved) values(p_actor,chosen,true,true)
  on conflict(user_id) do update set finalized=true,pair_resolved=true,
   revision=bunny_identities.revision+1,updated_at=now();
  insert into bunny_identities(user_id,variant,finalized,pair_resolved)
  values(p_partner,case chosen when 'biscuit' then 'pinky' else 'biscuit' end,true,true)
  on conflict(user_id) do update set
   variant=case when bunny_identities.variant<>chosen then bunny_identities.variant else excluded.variant end,
   finalized=true,pair_resolved=true,revision=bunny_identities.revision+1,updated_at=now();
  return;
 end if;
 -- Previously paired accounts retain the existing rematch policy.
 if coalesce(a.finalized,false) and coalesce(b.finalized,false) then
  update bunny_identities set pair_resolved=true where user_id in(p_actor,p_partner) and not pair_resolved;
  return;
 end if;
 chosen:=coalesce(a.variant,'biscuit');
 if coalesce(b.finalized,false) and not coalesce(a.finalized,false) then
  chosen:=case b.variant when 'biscuit' then 'pinky' else 'biscuit' end;
 end if;
 insert into bunny_identities(user_id,variant,finalized) values(p_actor,chosen,true)
 on conflict(user_id) do update set variant=excluded.variant,finalized=true,
  revision=bunny_identities.revision+1,updated_at=now() where not bunny_identities.finalized;
 insert into bunny_identities(user_id,variant,finalized)
 values(p_partner,case chosen when 'biscuit' then 'pinky' else 'biscuit' end,true)
 on conflict(user_id) do update set
  variant=case when bunny_identities.variant<>chosen then bunny_identities.variant else excluded.variant end,
  finalized=true,revision=bunny_identities.revision+1,updated_at=now() where not bunny_identities.finalized;
 update bunny_identities set pair_resolved=true where user_id in(p_actor,p_partner) and not pair_resolved;
end $$;

-- Repair only the user-authorized, currently mutual first-pair test case.
-- Read the recorded initiator; do not guess from UUID order.
do $$declare a uuid; b uuid;begin
 select f.requested_by,case when f.requested_by=f.user_a then f.user_b else f.user_a end into a,b
 from public.friendships f join public.pairings x on x.user_id=f.user_a and x.partner_user_id=f.user_b
 join public.pairings y on y.user_id=f.user_b and y.partner_user_id=f.user_a
 where f.user_a=least('12e29ce8-a4fa-4677-9e29-b2b2215b813d'::uuid,'93740b0b-e736-4276-8302-904f662379ac'::uuid)
 and f.user_b=greatest('12e29ce8-a4fa-4677-9e29-b2b2215b813d'::uuid,'93740b0b-e736-4276-8302-904f662379ac'::uuid)
 and f.status='accepted' and f.requested_by in(f.user_a,f.user_b)
 and public.burrow_pair_version_v1(f.user_a,f.user_b)='61d87d602ee9ee47ad55953b21178cce';
 if a is not null and exists(select 1 from public.bunny_identities x join public.bunny_identities y on y.user_id=b
   where x.user_id=a and x.variant=y.variant) then
  update public.bunny_identities set pair_resolved=false where user_id in(a,b);
  perform public.assign_pair_bunnies_v1(a,b);
 end if;
end $$;
notify pgrst,'reload schema';
commit;
