-- QA only. Requires a same-domain Plus pair with one equipped doll photo and
-- less than 60 seconds spent this month. Supply QA identifiers as session settings.
-- The test uses transaction-local copies of the RPC to exercise both plans.
begin;
do $tests$
declare x uuid;y uuid;f room_photos%rowtype;z jsonb; v jsonb; a1 int; rem int; testpair text:=current_setting('qa.touch_pair');k uuid; cloud int;prior7 date;original int;
begin
select * into strict f from room_photos where owner_id in (current_setting('qa.touch_sender')::uuid,current_setting('qa.touch_recipient')::uuid) and kind='doll' limit 1;
x:=f.owner_id;y:=case when x=current_setting('qa.touch_sender')::uuid then current_setting('qa.touch_recipient')::uuid else current_setting('qa.touch_sender')::uuid end;
if burrow_pair_version_v1(x,y) is distinct from testpair then raise exception 'wrong pair';end if;
perform touch7_rpc(y,testpair,'state','{}');z:=touch7_rpc(x,testpair,'state','{}');
if not (z->>'enabled')::boolean then raise exception 'disabled';end if;
original:=(z->>'left')::int;
-- Same QA functions under session-local names. Model alternate plan states without editing any account.
execute 'create function pg_temp.qa_plus(uuid) returns boolean language sql as ''select current_setting(''''qa.istestplus'''')::boolean''';
execute replace(replace(pg_get_functiondef('public.touch7_budget(uuid,date)'::regprocedure),'public.touch7_budget','pg_temp.test_budget'),'burrow_has_plus_v1(u)','pg_temp.qa_plus(u)');
execute replace(replace(replace(pg_get_functiondef('public.touch7_rpc(uuid,text,text,jsonb)'::regprocedure),'public.touch7_rpc','pg_temp.test_notes'),'burrow_has_plus_v1(u)','pg_temp.qa_plus(u)'),'touch7_budget(u,','pg_temp.test_budget(u,');
for a1 in 0..1 loop
 perform set_config('qa.istestplus',case when a1=1 then 'true' else 'false' end,true);
 z:=pg_temp.test_notes(x,testpair,'state','{}');

 rem:=(z->>'left')::int;
 if rem<>(case when a1=0 then 60000-(1000000-original) else 940000 end) then raise exception 'unexpected start balance %',rem;end if;
 k:=gen_random_uuid();
 v:=jsonb_build_object('id',k,'photo',f.id,'toy',f.toy_id,'ticket',z->>'ticket','start',clock_timestamp(),'note',jsonb_build_object('mood',a1,'ms',rem,'beats',jsonb_build_array(jsonb_build_array(rem-1,3,0,0))));
 if pg_temp.test_notes(x,testpair,'send',v)->>'success' is distinct from 'true' then raise exception 'cap';end if;
 if pg_temp.test_notes(x,testpair,'send',v)->>'success' is distinct from 'true' then raise exception 'duplicate';end if;
 if pg_temp.test_notes(x,testpair,'send',jsonb_set(v,'{note,mood}','5'))->>'error' is distinct from 'idempotency_conflict' then raise exception 'conflict';end if;
 if pg_temp.test_notes(x,testpair,'send',jsonb_set(v,'{id}',to_jsonb(gen_random_uuid())))->>'error' is distinct from 'touch_quota_used' then raise exception 'overdraw';end if;
 if pg_temp.test_notes(x,testpair,'get',v)->>'error' is distinct from 'not_found' then raise exception 'wrong recipient';end if;
 if pg_temp.test_notes(y,testpair,'get',v)->'note' is distinct from v->'note' then raise exception 'delivery';end if;
 perform pg_temp.test_notes(y,testpair,'ack',v);
 if exists(select from touch7_mail where id=k) is distinct from (a1=1 and burrow_pair_economy_allowed_v1(x,y)) then raise exception 'retention';end if;
 insert into touch7_mail(id,sender,recipient,pair,note,delivered)
 select gen_random_uuid(),x,y,testpair,v->'note',true from generate_series(1,12);
 perform pg_temp.test_notes(y,testpair,'state','{}');
 select count(*) into cloud from touch7_mail where recipient=y and delivered;
 if cloud<>a1*10 then raise exception 'delivered count %',cloud;end if;
end loop;
if pg_temp.test_notes(y,'wrong','get',v)->>'error' is distinct from 'pair_changed' then raise exception 'wrong pair';end if;
prior7:=((z->>'period')::date-interval '1 month')::date;
update touch7_clients set period=prior7,ticket=gen_random_uuid() where uid=x returning ticket into k;
perform pg_temp.test_notes(x,testpair,'state','{}');
v:=v||jsonb_build_object('id',gen_random_uuid(),'ticket',k,'start',prior7+interval '14 days','note','{"mood":2,"ms":10000,"beats":[[0,2,0,0]]}'::jsonb);
if pg_temp.test_notes(x,testpair,'send',v)->>'success' is distinct from 'true' then raise exception 'rollover';end if;
if (pg_temp.test_notes(x,testpair,'state','{}')->>'left')::int<>0 then raise exception 'current month changed';end if;
end $tests$;
select 'ok' as scenarios,burrow_pair_economy_allowed_v1(current_setting('qa.touch_sender')::uuid,current_setting('qa.touch_recipient')::uuid) as same_domain, (select count(*) from touch7_mail where pair=current_setting('qa.touch_pair') and delivered) as delivered;
rollback;
