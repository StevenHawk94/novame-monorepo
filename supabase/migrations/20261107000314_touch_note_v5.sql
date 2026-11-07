-- Touch Note v5 adds explicit 200ms held-Tap beats and cyclic feedback. No data, quota, or retention changes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

create function public.valid_plushie_touch_clip_v5(c jsonb) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
declare
 e jsonb;t int;k int;p int;x int;y int;previous int:=-1;n int:=0;rub_ms int:=0;
 held boolean[]:=array[false,false];rub_at int[]:=array[-1,-1];tapped int[]:=array[-1,-1];rub_pointer int:=-1;down_at int[]:=array[0,0];held_tick int[]:=array[0,0];auto_tapped boolean[]:=array[false,false];tick int;
begin
 if c->'version' in ('1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb) then return valid_plushie_touch_clip_v4(c);end if;
 if jsonb_typeof(c) is distinct from 'object' or (select count(*) from jsonb_object_keys(c))<>4
   or c->'version' is distinct from '5'::jsonb or c->'durationMs' is distinct from '30000'::jsonb
   or jsonb_typeof(c->'events') is distinct from 'array' or jsonb_array_length(c->'events') not between 1 and 8192
   or octet_length(c::text)>262144 or jsonb_typeof(c->'touches') is distinct from 'number'
   or c->>'touches'!~'^[0-9]{1,3}$' or (c->>'touches')::int not between 1 and 999 then return false;end if;
 for e in select value from jsonb_array_elements(c->'events') loop
  if jsonb_typeof(e)<>'array' or jsonb_array_length(e)<>5
    or exists(select 1 from jsonb_array_elements(e) v where jsonb_typeof(v)<>'number' or v::text!~'^-?[0-9]{1,6}$') then return false;end if;
  t:=(e->>0)::int;k:=(e->>1)::int;p:=(e->>2)::int+1;x:=(e->>3)::int;y:=(e->>4)::int;
  if t<previous or t not between 0 and 30000 or k not between 0 and 8 or p not between 1 and 2
    or x< -1000 or x>(case when k=7 then 30000 else 2000 end) or y not between -1000 and 2000
    or (t=30000 and(k=0 or k>=4)) or (previous=-1 and(t<>0 or k not in(0,4,5))) then return false;end if;
  previous:=t;
  if k=0 then
   if held[p] or x not between 0 and 1000 or y not between 0 and 1000 then return false;end if;
   held[p]:=true;rub_at[p]:=t;tapped[p]:=-1;down_at[p]:=t;held_tick[p]:=0;auto_tapped[p]:=false;
  elsif k<4 then
   if not held[p] or (tapped[p]>=0 and (k<>2 or t<>tapped[p])) then return false;end if;
   if k>=2 then held[p]:=false;if rub_pointer=p then rub_pointer:=-1;end if;end if;
  elsif k<6 then
   if p<>1 or x<>0 or y<>0 then return false;end if;
   n:=n+1;
  elsif k=6 then
   if not held[p] or tapped[p]>=0 or rub_pointer=p or auto_tapped[p] then return false;end if;
   tapped[p]:=t;n:=n+1;
  elsif k=7 then
   if not held[p] or tapped[p]>=0 or (rub_pointer>0 and rub_pointer<>p) or x<1 or x>t-rub_at[p] or y<>0 then return false;end if;
   rub_pointer:=p;rub_at[p]:=t;rub_ms:=rub_ms+x;
  else
   tick:=(t-down_at[p])/200;
   if not held[p] or tapped[p]>=0 or rub_pointer>0 or tick<=held_tick[p] then return false;end if;
   held_tick[p]:=tick;auto_tapped[p]:=true;rub_at[p]:=t;n:=n+1;
  end if;
 end loop;
 return not held[1] and not held[2] and least(999,n+(case when rub_ms>0 then greatest(1,rub_ms/700) else 0 end))=(c->>'touches')::int;
exception when others then return false;end $$;

-- Keep the existing locked sender and its immutable receipts.
create or replace function public.valid_plushie_touch_clip_v1(c jsonb) returns boolean
language sql immutable set search_path=public,pg_temp as $$select valid_plushie_touch_clip_v5(c)$$;

-- Clone the current authoritative readers, then reject v5 in legacy readers
-- before they can reveal a message or mark one as seen.
do $readers$
declare original text;revised text;target regprocedure;old_name text;clause text;filtered text;
begin
 for target,old_name,clause,filtered in select * from (values
  ('public.plushie_touch_state_v4(uuid,text)'::regprocedure,'plushie_touch_state_v4',
   '(m.recipient_id=p_user and m.sender_id=partner)','(m.recipient_id=p_user and m.sender_id=partner and (m.clip->>''version'')::int<=4)'),
  ('public.read_plushie_touch_v4(uuid,text,uuid,boolean)'::regprocedure,'read_plushie_touch_v4',
   '(recipient_id=p_user and sender_id=partner)','(recipient_id=p_user and sender_id=partner and (clip->>''version'')::int<=4)')) v loop
  original:=pg_get_functiondef(target);
  if (length(original)-length(replace(original,clause,'')))/length(clause)<>1
    or regexp_count(original,'''version''\s*,\s*4')<>1 then raise exception 'Unexpected current Touch reader: %',target;end if;
  revised:=regexp_replace(original,'(FUNCTION public\.)'||old_name||'(\()','\1'||replace(old_name,'_v4','_v5')||'\2','i');
  revised:=regexp_replace(revised,'''version''\s*,\s*4','''version'',5');
  execute revised;
  execute replace(original,clause,filtered);
 end loop;
end $readers$;
revoke all on function public.valid_plushie_touch_clip_v5(jsonb),public.plushie_touch_state_v5(uuid,text),public.read_plushie_touch_v5(uuid,text,uuid,boolean) from public,anon,authenticated;
-- Production default privileges also grant service_role on new functions.
-- The validator is internal; only the two reader RPCs are exposed to the API.
revoke all on function public.valid_plushie_touch_clip_v5(jsonb) from service_role;
grant execute on function public.plushie_touch_state_v5(uuid,text),public.read_plushie_touch_v5(uuid,text,uuid,boolean) to service_role;
notify pgrst,'reload schema';
commit;
