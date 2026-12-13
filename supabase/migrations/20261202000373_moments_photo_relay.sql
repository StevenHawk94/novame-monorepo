begin;
update adventure_journal_grants set grace_end=grace_end+interval '15 days' where grace_end is not null;
create or replace function journal_refresh_grant(p_photo uuid,p_user uuid,p_create boolean) returns boolean
language plpgsql set search_path=public,pg_temp as $$
declare expiry timestamptz; g adventure_journal_grants%rowtype; stamp timestamptz:=now();
begin
 select * into g from adventure_journal_grants where photo_id=p_photo and beneficiary=p_user for update;
 if g.grace_end<=stamp then
   delete from adventure_journal_grants where photo_id=p_photo and beneficiary=p_user;
   g.photo_id:=null;
 end if;
 if g.photo_id is null and not p_create then return false; end if;
 if burrow_has_plus_v1(p_user) then
   select max(e) into expiry from (
    select doodle_own_plus_end_v3(p_user) e where has_own_active_plus(p_user)
    union all select doodle_own_plus_end_v3(a.partner_user_id) from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
      where a.user_id=p_user
      and same_economic_domain_v1(p_user,a.partner_user_id) and has_own_active_plus(a.partner_user_id)
   ) periods;
   insert into adventure_journal_grants values(p_photo,p_user,coalesce(expiry,'infinity'),null)
    on conflict(photo_id,beneficiary) do update set verified_end=excluded.verified_end,grace_end=null;
   return true;
 end if;
 if g.photo_id is null then return false; end if;
 expiry:=coalesce(g.grace_end,least(stamp,g.verified_end)+interval '30 days');
 if expiry<=stamp then
   delete from adventure_journal_grants where photo_id=p_photo and beneficiary=p_user;
   return false;
 end if;
 update adventure_journal_grants set grace_end=expiry where photo_id=p_photo and beneficiary=p_user and grace_end is null;
 return true;
end$$;

create or replace function public.adventure_photo_action(p_user uuid,p_photo uuid,p_action text,p_digest text default null,p_device uuid default null,p_archived boolean default false)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare d adventure_journal_details%rowtype; o adventure_journal_objects%rowtype; peer_ok boolean; backup boolean;
begin
 select * into d from adventure_journal_details where photo_id=p_photo for update;
 if not found then return jsonb_build_object('error','not_found'); end if;
 peer_ok:=coalesce(journal_peer_visible(d),false);
 if p_user<>d.owner_id and not (peer_ok and p_user=d.recipient) then return jsonb_build_object('error','not_found'); end if;
 select * into o from adventure_journal_objects where photo_id=p_photo for update;
 if p_action in ('stage','commit') then
   if p_archived and (d.archived_digest is null or p_digest is distinct from d.archived_digest) then return jsonb_build_object('error','not_found'); end if;
   if p_user<>d.owner_id and (d.archived_digest is null or p_digest is distinct from d.archived_digest or not burrow_has_plus_v1(p_user))
     then return jsonb_build_object('error','not_found'); end if;
   -- A retry renews only the original, still-undelivered attachment.
   if d.sent_at <= now()-interval '7 days' and d.delivered_at is null and peer_ok and p_user=d.owner_id then
     if p_digest is distinct from d.archived_digest then return jsonb_build_object('error','upload_conflict'); end if;
     if o.state='ready' or p_action='commit' and o.state='staged' and o.digest=p_digest then
       update adventure_journal_details set sent_at=now(),lease=null,lease_end=null where photo_id=p_photo;
     end if;
   end if;
   if o.state='ready' then return jsonb_build_object('done',true); end if;
   if d.sent_at is not null and not burrow_has_plus_v1(p_user) and not (peer_ok and p_user=d.owner_id and d.delivered_at is null and d.sent_at <= now()-interval '7 days') then return jsonb_build_object('done',true); end if;
   if not peer_ok and not burrow_has_plus_v1(p_user) then return jsonb_build_object('done',true); end if;
   if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','invalid_request'); end if;
   if p_action='stage' and o.photo_id is null then
     insert into adventure_journal_objects(photo_id,path,digest,state)
       values(p_photo,p_user::text||'/'||gen_random_uuid()::text||'.jpg',p_digest,'staged') returning * into o;
   end if;
   if o.state is distinct from 'staged' or o.digest is distinct from p_digest then return jsonb_build_object('error','upload_conflict'); end if;
   if p_action='stage' then return jsonb_build_object('path',o.path); end if;
   update adventure_journal_objects set state='ready' where photo_id=p_photo;
   update adventure_journal_details set sent_at=coalesce(sent_at,now()),archived_digest=p_digest where photo_id=p_photo;
   perform journal_refresh_grant(p_photo,d.owner_id,true);
   if peer_ok then perform journal_refresh_grant(p_photo,d.recipient,true); end if;
   return jsonb_build_object('done',true);
 end if;
 if p_action='ack' and p_user=d.recipient and peer_ok and d.sent_at is not null then
   if o.state='ready' and d.delivered_at is null and d.sent_at+interval '7 days'>now() then
     perform journal_refresh_grant(p_photo,d.owner_id,true);
     perform journal_refresh_grant(p_photo,d.recipient,true);
   end if;
   if d.lease is not null and p_device is distinct from d.lease then return jsonb_build_object('error','not_found'); end if;
   update adventure_journal_details set delivered_at=coalesce(delivered_at,now()) where photo_id=p_photo;
   return jsonb_build_object('done',true);
 end if;
 if p_action='read' and o.state='ready' then
   backup:=journal_refresh_grant(p_photo,p_user,d.delivered_at is null and d.sent_at+interval '7 days'>now());
   if not backup and peer_ok and p_user=d.recipient and d.delivered_at is null and d.sent_at+interval '7 days'>now() then
     if p_device is null or (d.lease_end>now() and d.lease is distinct from p_device)
       then return jsonb_build_object('error','not_found'); end if;
     update adventure_journal_details set lease=p_device,lease_end=now()+interval '3 minutes' where photo_id=p_photo;
   end if;
   if backup or (peer_ok and p_user=d.recipient and d.delivered_at is null and d.sent_at+interval '7 days'>now())
     then return jsonb_build_object('path',o.path,'digest',o.digest); end if;
 end if;
 return jsonb_build_object('error','not_found');
end$$;

create or replace function public.journal_photo_inbox(p_user uuid) returns setof uuid
language sql stable security definer set search_path=public,pg_temp as $$
 select d.photo_id from adventure_journal_details d join adventure_journal_objects o using(photo_id)
 where recipient=p_user and delivered_at is null and o.state='ready' and journal_peer_visible(d)
 and (sent_at+interval '7 days'>now() or exists(select 1 from adventure_journal_grants g where g.photo_id=d.photo_id
 and beneficiary=p_user and coalesce(grace_end,verified_end+interval '30 days')>now()))
 order by sent_at limit 24
$$;
create or replace function public.journal_photo_work(p_user uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('receive',array(select journal_photo_inbox(p_user)),
   'moments', (select coalesce(jsonb_object_agg(d.photo_id::text,jsonb_build_object(
      'scope',p_user::text||':'||d.owner_id::text||':'||d.pair_version,
      'row',jsonb_build_object('id',e.id,'actor_id',e.actor_id,'created_at',e.created_at,'localDate',e.created_at::date,
        'reference_id',e.reference_id,'reference_type','reflect','event_type',e.event_type,'payload',e.payload,
        'record',burrow_shared_record_v1(p_user,e.reference_id,e.pair_low,e.pair_high)))),'{}')
      from journal_photo_inbox(p_user) inbox(id)
      join adventure_journal_details d on d.photo_id=inbox.id
      join moment_events e on e.reference_type='reflect' and e.reference_id=d.record_id::text and e.actor_id=d.owner_id
        and e.event_type='adventure_record_saved' and e.visibility='pair'
        and e.pair_low=least(p_user,d.owner_id) and e.pair_high=greatest(p_user,d.owner_id)),
   'send',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'received',received)),'[]') from (select d.photo_id as id,recipient=p_user as received from adventure_journal_details d left join adventure_journal_objects o using(photo_id)
   where d.photo_id is not null and ((owner_id=p_user and delivered_at is null and sent_at<=now()-interval '7 days' and journal_peer_visible(d) and o.state is distinct from 'deleting') or ((o.state is null or o.state='staged') and (
     (owner_id=p_user and ((sent_at is null and journal_peer_visible(d)) or burrow_has_plus_v1(p_user)))
     or (recipient=p_user and archived_digest is not null and journal_peer_visible(d) and burrow_has_plus_v1(p_user)))))
   order by record_id) pending))
$$;
commit;
