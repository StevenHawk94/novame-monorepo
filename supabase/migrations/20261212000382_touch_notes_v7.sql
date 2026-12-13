-- Pending transport is separate from the ten delivered cloud copies.
create table public.touch7_clients (
 uid uuid primary key references public.profiles(id) on delete cascade,
 last_seen timestamptz not null, period date not null, ticket uuid not null default gen_random_uuid(),
 previous_ticket uuid, previous_period date
);
create table public.touch7_mail (
 id uuid primary key, sender uuid not null references public.profiles(id) on delete cascade,
 recipient uuid not null references public.profiles(id) on delete cascade, pair text not null,
 created timestamptz not null default clock_timestamp(), delivered boolean not null default false,
 seen boolean not null default false, note jsonb not null
);
create index touch7_mailbox on public.touch7_mail(recipient,pair,created desc,id desc);
alter table public.touch7_clients enable row level security;
alter table public.touch7_mail enable row level security;
revoke all on public.touch7_clients,public.touch7_mail from public,anon,authenticated,service_role;

alter table public.plushie_touch_sends add column touch_cost_ms integer;
create function public.touch7_budget(u uuid, period_start date) returns integer
language sql stable security definer set search_path=public,pg_temp as $$
 select greatest(0,(case when burrow_has_plus_v1(u) then 1000000 else 60000 end) -
 coalesce(sum(coalesce(s.touch_cost_ms,(s.receipt->>'ms')::int,(m.clip->>'durationMs')::int,
 case when s.receipt?'startedAt' or s.created_at<'2026-10-29' then 60000 else 30000 end)),0))::integer
 from plushie_touch_sends s left join plushie_touch_messages m on m.id=(s.receipt->>'messageId')::uuid
 where s.user_id=u and s.local_date>=period_start and s.local_date<(period_start+interval '1 month')
$$;

-- Do not let old clients spend the same time twice.
create function public.touch7_guard() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare cost integer; first_day date:=date_trunc('month',new.local_date)::date;
begin
 if new.receipt?'ms' then return new; end if;
 select (clip->>'durationMs')::int into cost from plushie_touch_messages where id=(new.receipt->>'messageId')::uuid;
 cost:=coalesce(cost,60000);
 if exists(select 1 from plushie_touch_sends where user_id=new.user_id and local_date>=first_day and local_date<first_day+interval '1 month' and receipt->>'version'='7')
 and touch7_budget(new.user_id,first_day)<cost then raise exception 'touch_quota_used'; end if;
 new.touch_cost_ms:=cost;
 return new;
end $$;
create trigger touch7_guard before insert on public.plushie_touch_sends for each row execute function public.touch7_guard();

create function public.touch7_rpc(u uuid,p text,a text,b jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare peer uuid; stamp timestamptz:=clock_timestamp(); day date; m date; id7 uuid:=(b->>'id')::uuid;
 c touch7_clients%rowtype; plus boolean; n jsonb:=b->'note'; ms integer; hash7 text;
 prior plushie_touch_sends%rowtype; receipt7 jsonb; list jsonb; enabled boolean; was_new boolean;
begin
 peer:=lock_burrow_pair(u);
 if peer is null or p is null or burrow_pair_version_v1(u,peer) is distinct from p or burrow_pair_version_v1(peer,u) is distinct from p then return '{"error":"pair_changed"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended('plushie-touch:'||least(u,peer)::text,0));
 perform pg_advisory_xact_lock(hashtextextended('plushie-touch:'||greatest(u,peer)::text,0));
 day:=economic_date_at_v2(u,stamp);m:=date_trunc('month',day)::date;plus:=burrow_has_plus_v1(u);
 select * into c from touch7_clients where uid=u;
 if a='state' then
  was_new:=not found or c.last_seen<stamp-interval '30 days';
  if was_new or c.period<>m or c.last_seen<stamp-interval '1 hour' then
   insert into touch7_clients as x(uid,last_seen,period) values(u,stamp,m)
   on conflict(uid) do update set last_seen=stamp,period=m,
    previous_ticket=case when x.period<>m then x.ticket else x.previous_ticket end,
    previous_period=case when x.period<>m then x.period else x.previous_period end,
    ticket=case when x.period<>m then gen_random_uuid() else x.ticket end returning * into c;
   if was_new then perform touch_live_signal(peer,u,'plushie_touch_changed');end if;
  end if;
 elsif a='send' then
  hash7:=md5(jsonb_build_array(p,peer,b)::text);
  select * into prior from plushie_touch_sends where user_id=u and command_key=id7;
  if found then
   if prior.request_hash<>hash7 then return '{"error":"idempotency_conflict"}';end if;
   return prior.receipt;
  end if;
  if not burrow_pair_economy_allowed_v1(u,peer) and not plushie_touch_test_pair_allowed_v1(u,peer,p) then return '{"error":"economic_domain_conflict"}';end if;
  if not exists(select 1 from touch7_clients where uid=peer and last_seen>stamp-interval '30 days') then return '{"error":"partner_update"}';end if;
  if not personal_burrow_toy_photo_target_allowed_v1(u,u,b->>'toy',peer) or not exists(select 1 from room_photos where id=(b->>'photo')::uuid and owner_id=u and kind='doll' and toy_id=b->>'toy') then return '{"error":"touch_toy_unavailable"}';end if;
  if c.ticket=(b->>'ticket')::uuid then m:=c.period;
  elsif c.previous_ticket=(b->>'ticket')::uuid then m:=c.previous_period;
  else return '{"error":"touch_period_expired"}';end if;
  if m<date_trunc('month',day)-interval '1 month' or m>day or (day>=m+interval '1 month' and (b->>'start')::timestamptz not between stamp-interval '32 days' and stamp) or date_trunc('month',economic_date_at_v2(u,(b->>'start')::timestamptz))::date is distinct from m then return '{"error":"touch_period_expired"}';end if;
  ms:=(n->>'ms')::int;
  if id7 is null or ms is null or ms not between 1 and 1000000 or (n->>'mood')::int not between 0 and 5 or not (n ?& array['mood','beats']) or jsonb_array_length(n->'beats') not between 1 and 64000 or exists(
   select from (select v,lag((v->>0)::int) over(order by ord) prev from jsonb_array_elements(n->'beats') with ordinality t(v,ord)) q
   where jsonb_array_length(v)<>4 or (v->>0)::int not between coalesce(prev,0) and ms or (v->>1)::int not between 0 and 3 or (v->>2)::int not between 0 and 1 or (v->>3)::int not between 0 and ms
  ) then return '{"error":"invalid_request"}';end if;
  if ms>touch7_budget(u,m) then return '{"error":"touch_quota_used"}';end if;
  insert into touch7_mail(id,sender,recipient,pair,note) values(id7,u,peer,p,n);
  receipt7:=jsonb_build_object('version',7,'id',id7,'ms',ms,'success',true);
  insert into plushie_touch_sends(user_id,command_key,local_date,request_hash,receipt) values(u,id7,economic_date_at_v2(u,(b->>'start')::timestamptz),hash7,receipt7);
  insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at) values(peer,'touch7:'||id7,'plushie_touch',jsonb_build_object('messageId',id7,'pairVersion',p,'note7',true,'senderId',u),stamp+interval '1 day') on conflict do nothing;
  perform touch_live_signal(peer,id7,'plushie_touch_changed');
  return receipt7;
 elsif a='get' then
  return coalesce((select jsonb_build_object('id',id,'note',note) from touch7_mail where id=id7 and recipient=u and pair=p and sender=peer),'{"error":"not_found"}'::jsonb);
 elsif a='ack' then
  update touch7_mail set delivered=true,seen=seen or coalesce((b->>'seen')::boolean,false) where id=id7 and recipient=u and pair=p and sender=peer;
 else return '{"error":"invalid_request"}';end if;
 delete from touch7_mail where id in(select id from touch7_mail where recipient=u and delivered order by created desc,id desc offset case when plus and burrow_pair_economy_allowed_v1(peer,u) then 10 else 0 end);
 if a='ack' then return '{"success":true}';end if;
 select coalesce(jsonb_agg(x),'[]') into list from (select id,created,seen,delivered from touch7_mail where recipient=u and sender=peer and pair=p order by created desc,id desc limit 50)x;
 enabled:=exists(select 1 from touch7_clients where uid=peer and last_seen>stamp-interval '30 days');
 return jsonb_build_object('period',m,'ticket',c.ticket,'plus',plus,'enabled',enabled,'left',touch7_budget(u,m),'items',list,'now',stamp,
 'reset',(m+interval '1 month') at time zone economic_timezone_v1(u));
end $$;

create function public.touch7_push(u uuid,p jsonb,q timestamptz) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('allowed',exists(select 1 from plushie_touch_sends s where s.user_id=(p->>'senderId')::uuid and s.command_key=(p->>'messageId')::uuid and s.receipt->>'version'='7'
 and burrow_pair_version_v1(u,s.user_id)=p->>'pairVersion' and burrow_pair_version_v1(s.user_id,u)=p->>'pairVersion'
 and notification_category_enabled_v1(u,'plushie_touch') and q>=coalesce(notification_event_since_v1(u,'plushie_touch'),q)),
 'touchVersion',7,'partnerName',(select display_name from profiles where id=(p->>'senderId')::uuid))
$$;
revoke all on function public.touch7_budget(uuid,date),public.touch7_guard(),public.touch7_rpc(uuid,text,text,jsonb),public.touch7_push(uuid,jsonb,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.touch7_rpc(uuid,text,text,jsonb),public.touch7_push(uuid,jsonb,timestamptz) to service_role;
