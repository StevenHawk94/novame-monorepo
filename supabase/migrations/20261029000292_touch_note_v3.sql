-- Approved local candidate: new 30s clips; legacy 60s stays readable/sendable.
-- History is latest RECEIVED ten per entitled recipient (Free one each).
-- No deployment-time pruning, quota reset, receipt rewrite or user data write.
begin;
set local lock_timeout='5s';set local statement_timeout='60s';

create function public.valid_plushie_touch_clip_v3(c jsonb) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
declare e jsonb;t int;k int;p int;x int;y int;previous int:=-1;n int:=0;held boolean[]:=array[false,false];next_tick int:=-1;steps int;begin
 if c->'version' in ('1'::jsonb,'2'::jsonb) then return valid_plushie_touch_clip_v2(c);end if;
 if jsonb_typeof(c) is distinct from 'object' or (select count(*) from jsonb_object_keys(c))<>4 or c->'version' is distinct from '3'::jsonb
  or c->'durationMs' is distinct from '30000'::jsonb or jsonb_typeof(c->'events') is distinct from 'array'
  or jsonb_array_length(c->'events') not between 1 and 8192 or octet_length(c::text)>262144
  or jsonb_typeof(c->'touches') is distinct from 'number' or c->>'touches'!~'^[0-9]{1,3}$' or (c->>'touches')::int not between 1 and 999 then return false;end if;
 for e in select value from jsonb_array_elements(c->'events') loop
  if jsonb_typeof(e)<>'array' or jsonb_array_length(e)<>5 or exists(select 1 from jsonb_array_elements(e) v where jsonb_typeof(v)<>'number' or v::text!~'^-?[0-9]{1,6}$') then return false;end if;
  t:=(e->>0)::int;k:=(e->>1)::int;p:=(e->>2)::int;x:=(e->>3)::int;y:=(e->>4)::int;
  if t<previous or t not between 0 and 30000 or k not between 0 and 5 or p not between 0 and 1 or x not between -1000 and 2000 or y not between -1000 and 2000 then return false;end if;
  if t=30000 and(k=0 or k>=4) then return false;end if;
  if previous=-1 and(t<>0 or k not in(0,4,5)) then return false;end if;previous:=t;
  if (held[1] or held[2]) and next_tick>=0 and next_tick<=least(t,29999) then
   steps:=((least(t,29999)-next_tick)/500)+1;n:=least(999,n+steps);next_tick:=next_tick+steps*500;
  end if;
  if k=0 then
   if held[p+1] or x not between 0 and 1000 or y not between 0 and 1000 then return false;end if;
   if not held[1] and not held[2] then n:=least(999,n+1);next_tick:=t+500;end if;held[p+1]:=true;
  elsif k<4 then
   if not held[p+1] then return false;end if;
   if k>=2 then held[p+1]:=false;if not held[1] and not held[2] then next_tick:=-1;end if;end if;
  else if p<>0 or x<>0 or y<>0 then return false;end if;n:=least(999,n+1);end if;
 end loop;
 return not held[1] and not held[2] and n=(c->>'touches')::int;
exception when others then return false;end $$;
-- Keep the original locked, immutable financial send writer and receipt.
create or replace function public.valid_plushie_touch_clip_v1(c jsonb) returns boolean
language sql immutable set search_path=public,pg_temp as $$select valid_plushie_touch_clip_v3(c)$$;

create or replace function public.prune_plushie_touch_v1(p_user uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare partner uuid;pv text;begin
 partner:=lock_burrow_pair(p_user);if partner is null then return;end if;pv:=burrow_pair_version_v1(p_user,partner);
 perform pg_advisory_xact_lock(hashtextextended('plushie-touch:'||least(p_user,partner)::text,0));
 perform pg_advisory_xact_lock(hashtextextended('plushie-touch:'||greatest(p_user,partner)::text,0));
 delete from plushie_touch_messages where id in (
  select id from (select id,sender_id,recipient_id,row_number() over(partition by recipient_id order by created_at desc,id desc) incoming_rank
   from plushie_touch_messages where pair_version=pv and least(sender_id,recipient_id)=least(p_user,partner)
    and greatest(sender_id,recipient_id)=greatest(p_user,partner)) ranked
  where incoming_rank>case when burrow_has_plus_v1(recipient_id) and burrow_pair_economy_allowed_v1(sender_id,recipient_id) then 10 else 1 end);
 update plushie_touch_messages set expires_at=null where pair_version=pv and least(sender_id,recipient_id)=least(p_user,partner)
  and greatest(sender_id,recipient_id)=greatest(p_user,partner) and expires_at is not null;
end $$;
create or replace function public.cleanup_plushie_touch_v1() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare u uuid;n int:=0;before_count int;after_count int;begin
 for u in select distinct recipient_id from
  (select m.*,row_number() over(partition by pair_version,sender_id,recipient_id order by created_at desc,id desc) incoming_rank from plushie_touch_messages m)v
  where expires_at is not null or incoming_rank>case when burrow_has_plus_v1(recipient_id) and burrow_pair_economy_allowed_v1(sender_id,recipient_id) then 10 else 1 end limit 100
 loop
  select count(*) into before_count from plushie_touch_messages where recipient_id=u or sender_id=u;
  perform prune_plushie_touch_v1(u);
  select count(*) into after_count from plushie_touch_messages where recipient_id=u or sender_id=u;n:=n+before_count-after_count;
 end loop;return n;
end $$;

-- Clone the CURRENT 291/285 authority, not an obsolete quota or domain body.
-- Then restrict old readers BEFORE seen can consume an unsupported clip.
do $readers$
declare original text;revised text;target regprocedure;old_name text;clause text;begin
 if to_regprocedure('public.economic_date_at_v2(uuid,timestamp with time zone)') is null
  or to_regprocedure('public.burrow_pair_economy_allowed_v1(uuid,uuid)') is null then raise exception 'Touch v3 requires calendar291 and pair285';end if;
 for target,old_name,clause in select * from (values
  ('public.plushie_touch_state_v2(uuid,text)'::regprocedure,'plushie_touch_state_v2','(m.recipient_id=p_user and m.sender_id=partner)'),
  ('public.read_plushie_touch_v2(uuid,text,uuid,boolean)'::regprocedure,'read_plushie_touch_v2','(recipient_id=p_user and sender_id=partner)')) v loop
  original:=pg_get_functiondef(target);
  if (length(original)-length(replace(original,clause,'')))/length(clause)<>1
    or regexp_count(original,'''version''\s*,\s*2')<>1
    or (old_name='plushie_touch_state_v2' and (position('economic_date_at_v2' in original)=0 or position('''sendAllowed''' in original)=0))
   then raise exception 'Unexpected current Touch reader: %',target;end if;
  revised:=regexp_replace(original,'(FUNCTION public\.)'||old_name||'(\()','\1'||replace(old_name,'_v2','_v3')||'\2','i');
  revised:=regexp_replace(revised,'''version''\s*,\s*2','''version'',3','g');
  if revised=original then raise exception 'Touch v3 reader clone failed';end if;execute revised;
  revised:=replace(original,clause,case when old_name='plushie_touch_state_v2'
   then '(m.recipient_id=p_user and m.sender_id=partner and (m.clip->>''version'')::int<=2)'
   else '(recipient_id=p_user and sender_id=partner and (clip->>''version'')::int<=2)' end);
  execute revised;
 end loop;
end $readers$;
revoke all on function valid_plushie_touch_clip_v3(jsonb),plushie_touch_state_v3(uuid,text),read_plushie_touch_v3(uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function plushie_touch_state_v3(uuid,text),read_plushie_touch_v3(uuid,text,uuid,boolean) to service_role;
notify pgrst,'reload schema';
commit;
