begin;
alter table burrow_current_moods drop constraint burrow_current_moods_emotion_check;
create function public.journal_mood_valid(m text) returns boolean language sql immutable as $$
 select m=any(array['Hungry','Happy','Romantic','Flirtatious','Cuddly','Cute','Loving','Grateful','Silly','Excited','Energetic','Amazing','Okay','Focused','Calm','Relaxed','Hopeful','Confident','Content','Sleepy','Lazy','Tired','Bored','Unsure','Worried','Lonely','Sad','Frustrated','Stressed','Anxious','Grumpy','Angry'])
$$;
alter table burrow_current_moods add check(journal_mood_valid(emotion));
create table public.adventure_journal_details(
 record_id uuid primary key references reflects(id) on delete cascade,
 owner_id uuid not null references profiles(id) on delete cascade,
 recipient uuid, pair_version text, mood text not null check(journal_mood_valid(mood)),
 photo_id uuid unique, archived_digest text, lease uuid, lease_end timestamptz, delivered_at timestamptz, sent_at timestamptz
);
create trigger journal_photo_available after update of sent_at on adventure_journal_details
 for each row when (new.sent_at is distinct from old.sent_at) execute function broadcast_burrow_change();
create index adventure_journal_incoming on adventure_journal_details(recipient,sent_at) where photo_id is not null and delivered_at is null;
create table public.adventure_journal_objects(
 photo_id uuid primary key, path text not null unique, digest text not null,
 state text not null check(state in ('staged','ready','deleting')), staged_at timestamptz not null default now()
);
create table public.adventure_journal_grants(
 photo_id uuid references adventure_journal_objects(photo_id) on delete cascade,
 beneficiary uuid references profiles(id) on delete cascade, verified_end timestamptz not null,
 grace_end timestamptz, primary key(photo_id,beneficiary)
);
alter table adventure_journal_details enable row level security;
alter table adventure_journal_objects enable row level security;
alter table adventure_journal_grants enable row level security;
revoke all on adventure_journal_details,adventure_journal_objects,adventure_journal_grants from public,anon,authenticated;
grant select on adventure_journal_details to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('adventure-journal','adventure-journal',false,262144,array['image/jpeg']);

-- Bind the snapshot and attachment to the same permanent daily receipt.
alter function public.begin_saved_reflect(uuid,jsonb,jsonb,integer,text) rename to begin_saved_reflect_pre_journal356;
create function public.begin_saved_reflect(p_user_id uuid,p_payload jsonb,p_memories jsonb,p_xp integer,p_week text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; rid uuid; peer uuid; generation text;
begin
 if p_payload->>'journal_mood' is null then
   return begin_saved_reflect_pre_journal356(p_user_id,p_payload,p_memories,p_xp,p_week);
 end if;
 if not journal_mood_valid(p_payload->>'journal_mood') or p_payload->>'journal_kind' is distinct from 'tap_your_day'
 then return jsonb_build_object('error','invalid_journal'); end if;
 peer:=lock_burrow_pair(p_user_id);
 if exists(select 1 from reflect_drafts where user_id=p_user_id and idempotency_key=p_payload->>'idempotency_key'
    and coalesce(saved_reflect_id,finalized_reflect_id) is not null) then
   return begin_saved_reflect_pre_journal356(p_user_id,p_payload,p_memories,p_xp,p_week);
 end if;
 if peer is not null then generation:=burrow_pair_version_v1(p_user_id,peer); end if;
 if generation is distinct from p_payload->>'journal_pair' then return jsonb_build_object('error','pair_changed'); end if;
 result:=begin_saved_reflect_pre_journal356(p_user_id,p_payload,p_memories,p_xp,p_week);
 rid:=coalesce(result->'draft'->>'saved_reflect_id',result->'draft'->>'finalized_reflect_id')::uuid;
 if rid is not null and result->>'error' is null then
   insert into adventure_journal_details(record_id,owner_id,recipient,pair_version,mood,photo_id)
    values(rid,p_user_id,case when exists(select 1 from burrow_record_sharing where record_id=rid and shared)
      then peer end,generation,p_payload->>'journal_mood',(p_payload->>'journal_photo')::uuid)
    on conflict(record_id) do nothing;
 end if;
 return result;
end$$;
create function public.journal_peer_visible(d adventure_journal_details) returns boolean
language sql stable set search_path=public,pg_temp as $$
 select d.recipient is not null and d.pair_version=burrow_pair_version_v1(d.owner_id,d.recipient)
   and exists(select 1 from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
     where a.user_id=d.owner_id and a.partner_user_id=d.recipient)
   and exists(select 1 from burrow_record_sharing s where s.record_id=d.record_id and s.shared and s.author_id=d.owner_id)
$$;
create function public.journal_record_details(p_viewer uuid,p_record uuid) returns jsonb
language sql stable set search_path=public,pg_temp as $$
 select jsonb_strip_nulls(jsonb_build_object('mood',mood,'photoId',photo_id)) from adventure_journal_details d
 where record_id=p_record and (owner_id=p_viewer or (recipient=p_viewer and journal_peer_visible(d)))
$$;
alter function burrow_moment_record_v1(uuid,text,uuid,uuid) rename to burrow_moment_record_pre_journal356;
create function burrow_moment_record_v1(p_viewer uuid,p_reference text,p_low uuid,p_high uuid) returns jsonb
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare r jsonb;
begin
 r:=burrow_moment_record_pre_journal356(p_viewer,p_reference,p_low,p_high);
 if r->>'id' is null then return r; end if;
 return r||coalesce(journal_record_details(p_viewer,(r->>'id')::uuid),'{}');
end$$;

-- Paired Moments history reads the shared record directly, whereas detail and
-- solo history read burrow_moment_record_v1. Preserve the original visibility
-- check before adding any private journal metadata.
alter function public.burrow_shared_record_v1(uuid,text,uuid,uuid) rename to burrow_shared_record_pre_journal356;
create function public.burrow_shared_record_v1(p_viewer uuid,p_reference text,p_low uuid,p_high uuid) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select record || coalesce(journal_record_details(p_viewer,(record->>'id')::uuid),'{}'::jsonb)
 from (select burrow_shared_record_pre_journal356(p_viewer,p_reference,p_low,p_high) as record) visible
$$;
revoke all on function public.burrow_shared_record_v1(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.burrow_shared_record_v1(uuid,text,uuid,uuid) to service_role;

-- A grant belongs to an account even when its entitlement comes from a partner.
create function journal_refresh_grant(p_photo uuid,p_user uuid,p_create boolean) returns boolean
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
 expiry:=coalesce(g.grace_end,least(stamp,g.verified_end)+interval '15 days');
 if expiry<=stamp then
   delete from adventure_journal_grants where photo_id=p_photo and beneficiary=p_user;
   return false;
 end if;
 update adventure_journal_grants set grace_end=expiry where photo_id=p_photo and beneficiary=p_user and grace_end is null;
 return true;
end$$;

create function public.adventure_photo_action(p_user uuid,p_photo uuid,p_action text,p_digest text default null,p_device uuid default null,p_archived boolean default false)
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
   if o.state='ready' then return jsonb_build_object('done',true); end if;
   if d.sent_at is not null and not burrow_has_plus_v1(p_user) then return jsonb_build_object('done',true); end if;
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

create function public.journal_photo_inbox(p_user uuid) returns setof uuid
language sql stable security definer set search_path=public,pg_temp as $$
 select d.photo_id from adventure_journal_details d join adventure_journal_objects o using(photo_id)
 where recipient=p_user and delivered_at is null and o.state='ready' and journal_peer_visible(d)
 and (sent_at+interval '7 days'>now() or exists(select 1 from adventure_journal_grants g where g.photo_id=d.photo_id
 and beneficiary=p_user and coalesce(grace_end,verified_end+interval '15 days')>now()))
 order by sent_at limit 24
$$;
create function public.journal_photo_work(p_user uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('receive',array(select journal_photo_inbox(p_user)),
   'send',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'received',received)),'[]') from (select d.photo_id as id,recipient=p_user as received from adventure_journal_details d left join adventure_journal_objects o using(photo_id)
   where d.photo_id is not null and (o.state is null or o.state='staged') and (
     (owner_id=p_user and ((sent_at is null and journal_peer_visible(d)) or burrow_has_plus_v1(p_user)))
     or (recipient=p_user and archived_digest is not null and journal_peer_visible(d) and burrow_has_plus_v1(p_user)))
   order by record_id) pending))
$$;
create function public.journal_collect_photos(p_only uuid default null) returns setof text
language plpgsql security definer set search_path=public,pg_temp as $$
declare o adventure_journal_objects%rowtype; d adventure_journal_details%rowtype; g uuid; keep boolean;
begin
 for o in select * from adventure_journal_objects where (p_only is null or photo_id=p_only)
    order by staged_at limit 200 for update skip locked loop
   select * into d from adventure_journal_details where photo_id=o.photo_id;
   keep:=false;
   if o.state='staged' and d.record_id is not null and o.staged_at>now()-interval '2 hours' then continue; end if;
   if o.state='ready' and d.record_id is not null then
     -- A still-undelivered Free relay can gain shared Plus before anyone opens Moments.
     if d.delivered_at is null and d.sent_at+interval '7 days'>now() and journal_peer_visible(d) then
       perform journal_refresh_grant(o.photo_id,d.owner_id,true);
       perform journal_refresh_grant(o.photo_id,d.recipient,true);
     end if;
     for g in select beneficiary from adventure_journal_grants where photo_id=o.photo_id loop
       if g=d.owner_id or (g=d.recipient and journal_peer_visible(d)) then
         keep:=journal_refresh_grant(o.photo_id,g,false) or keep;
       else delete from adventure_journal_grants where photo_id=o.photo_id and beneficiary=g;
       end if;
     end loop;
     keep:=keep or coalesce(d.delivered_at is null and d.sent_at+interval '7 days'>now() and journal_peer_visible(d),false);
   end if;
   if keep then update adventure_journal_objects set staged_at=now() where photo_id=o.photo_id;
   else update adventure_journal_objects set state='deleting' where photo_id=o.photo_id; return next o.path;
   end if;
 end loop;
end$$;
create function public.journal_finish_cleanup(p_paths text[]) returns void language sql security definer set search_path=public,pg_temp as $$
 delete from adventure_journal_objects where state='deleting' and path=any(p_paths)
$$;
do $$declare f regprocedure;
begin
 foreach f in array array['begin_saved_reflect(uuid,jsonb,jsonb,integer,text)'::regprocedure,'burrow_moment_record_v1(uuid,text,uuid,uuid)'::regprocedure,
 'journal_refresh_grant(uuid,uuid,boolean)'::regprocedure,'journal_peer_visible(adventure_journal_details)'::regprocedure,
 'journal_record_details(uuid,uuid)'::regprocedure,'adventure_photo_action(uuid,uuid,text,text,uuid,boolean)'::regprocedure,
 'journal_photo_work(uuid)'::regprocedure,'journal_photo_inbox(uuid)'::regprocedure,'journal_collect_photos(uuid)'::regprocedure,'journal_finish_cleanup(text[])'::regprocedure] loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
