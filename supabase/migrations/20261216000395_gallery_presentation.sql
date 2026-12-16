begin;
set local lock_timeout='5s';

-- An explicit JSON null ratio restores Original even over a legacy local frame.
alter table public.gallery_exhibits add column presentation jsonb not null default '{}';
create table public.gallery_style_receipts (
 actor_id uuid not null references public.profiles(id) on delete cascade,
 operation uuid not null, exhibit uuid not null references public.gallery_exhibits(id) on delete cascade,
 patch jsonb not null, primary key(actor_id,operation)
);
alter table public.gallery_style_receipts enable row level security;
revoke all on public.gallery_style_receipts from public,anon,authenticated;

-- Extend the existing service-only RPC after its mutual-pair and exhibit checks.
-- Keep the upload, handoff, source lifetime, date receipts and quota code intact.
do $$
declare body text:=pg_get_functiondef('public.gallery_action(uuid,jsonb)'::regprocedure);
begin
 if position('select id,source,taken,width,height,published from gallery_exhibits' in body)=0
 or position('return jsonb_build_object(''datesById'',(' in body)=0
 or position('if act=''photoDate'' then' in body)=0 then raise exception 'Unexpected Gallery contract'; end if;
 body:=replace(body,'select id,source,taken,width,height,published from gallery_exhibits',
    'select id,source,taken,width,height,published,presentation from gallery_exhibits');
 -- Fresh clients also need markers to suppress projections from Home/Recap.
 -- Legacy lists continue to exclude all removed rows.
 if position('and published is not null and not removed' in body)=0 then raise exception 'Unexpected Gallery list'; end if;
 body:=replace(body,'and published is not null and not removed',
   $list$and published is not null and (not removed or
     (input->>'includeWithdrawn'='true' and presentation @> '{"hidden":true}'))$list$);
 body:=replace(body,'return jsonb_build_object(''datesById'',(', $read$
  return jsonb_build_object('stylesById',(
   select jsonb_object_agg(g.id,g.presentation) from gallery_exhibits g
    where g.generation=gen and actor in(g.owner_id,g.peer) and not g.removed and g.published is not null
      and gen=(select public.burrow_pair_version_v1(actor,a.partner_user_id)
        from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id
        where a.user_id=actor)
      and g.presentation<>'{}' and g.id in (select value::uuid from jsonb_array_elements_text(input->'ids'))
  ),'datesById',($read$);
 body:=replace(body,'if act=''photoDate'' then',$write$
 if act='photoStyle' then
  if actor=partner then return '{"error":"pair_changed"}'; end if;
  if item.id is null and input->'patch'='{"hidden":true}' and exists(
   select 1 from gallery_exhibits where id=(input->>'id')::uuid and generation=gen and actor in(owner_id,peer)
     and removed and presentation @> '{"hidden":true}'
  ) then return '{"presentation":{"hidden":true}}'; end if;
  if item.published is null then return '{"error":"unavailable"}'; end if;
  if jsonb_typeof(input->'patch') is distinct from 'object' or input->'patch'='{}'
    or (input->'patch'<>'{"hidden":true}' and (input->'patch') - 'ratio' - 'crop' <> '{}')
    then return '{"error":"invalid_request"}'; end if;
  insert into gallery_style_receipts(actor_id,operation,exhibit,patch)
    values(actor,(input->>'key')::uuid,item.id,input->'patch') on conflict do nothing;
  if found then
   update gallery_exhibits set presentation=presentation||(input->'patch'),
     removed=(input->'patch'='{"hidden":true}')
    where id=item.id and generation=gen and not removed returning presentation into item.presentation;
   if not found then raise exception 'gallery_exhibit_changed'; end if;
  elsif not exists(select 1 from gallery_style_receipts where actor_id=actor and operation=(input->>'key')::uuid
    and exhibit=item.id and patch=input->'patch') then
   return '{"error":"conflict"}';
  end if;
  return jsonb_build_object('presentation',item.presentation);
 end if;
 if act='photoDate' then$write$);
 execute body;
end $$;

-- Only invalidate the two private caches. Clients re-read through the verified RPC.
create function public.signal_gallery_presentation_v1() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare recipient uuid;
begin
 if new.owner_id<>new.peer and new.generation=public.burrow_pair_version_v1(new.owner_id,new.peer)
    and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
  foreach recipient in array array[new.owner_id,new.peer] loop
   begin
    perform realtime.send('{}'::jsonb,'gallery_changed','burrow:'||recipient::text,true);
   exception when others then
    raise warning 'gallery refresh deferred (%)',sqlstate;
   end;
  end loop;
 end if;
 return new;
end $$;
revoke all on function public.signal_gallery_presentation_v1() from public,anon,authenticated;
create trigger gallery_presentation_signal after update of presentation,taken on public.gallery_exhibits
 for each row when (old.presentation is distinct from new.presentation or old.taken is distinct from new.taken)
 execute function public.signal_gallery_presentation_v1();
commit;
