begin;
-- Published schedules cannot overlap in local wall time. All merchandise retains
-- its real equipment slot and remains active for ownership, gifts and rendering.
create table public.burrow_shop_events (
 slug text primary key check(slug ~ '^[a-z0-9_-]{1,64}$'),
 title text not null check(length(trim(title)) between 1 and 80),
 starts_local timestamp not null, ends_local timestamp not null,
 published boolean not null default false, check(ends_local>starts_local),
 exclude using gist (tsrange(starts_local,ends_local,'[)') with &&) where (published)
);
create table public.burrow_shop_event_items (
 item_id text primary key references public.catalog_items(stable_id) check(left(item_id,8)='limited:'),
 event_slug text not null references public.burrow_shop_events(slug),
 position integer not null check(position>=0), unique(event_slug,position)
);
create table public.burrow_shop_event_zones (
 user_id uuid not null references public.profiles(id) on delete cascade,
 event_slug text not null references public.burrow_shop_events(slug), zone text not null,
 primary key(user_id,event_slug)
);
alter table public.burrow_shop_events enable row level security;
alter table public.burrow_shop_event_items enable row level security;
alter table public.burrow_shop_event_zones enable row level security;
revoke all on public.burrow_shop_events,public.burrow_shop_event_items,public.burrow_shop_event_zones from public,anon,authenticated;
grant select,insert,update on public.burrow_shop_events,public.burrow_shop_event_items,public.burrow_shop_event_zones to service_role;

create function public.limited_shop_schedule_v1(p_user uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
begin
 insert into burrow_shop_event_zones(user_id,event_slug,zone)
 select p_user,e.slug,coalesce((select timezone_name from account_economic_calendars where user_id=p_user),
 (select z.name from profiles p join pg_timezone_names z on z.name=p.timezone_name where p.id=p_user),'UTC')
 from burrow_shop_events e where e.published and e.ends_local > (now() at time zone 'UTC')-interval '2 days'
 and not exists(select 1 from burrow_shop_event_zones z where z.event_slug=e.slug and z.user_id=p_user)
 order by e.slug on conflict do nothing;
 return coalesce((select jsonb_agg(jsonb_build_object('id',slug,'title',title,'startsAt',starts_local at time zone zone,
  'endsAt',ends_local at time zone zone,'items',(select jsonb_agg(item_id order by position) from burrow_shop_event_items where event_slug=slug))
  order by starts_local desc) from burrow_shop_events e join burrow_shop_event_zones z on z.event_slug=e.slug and z.user_id=p_user
  where published and ends_local at time zone zone>now() and exists(select 1 from burrow_shop_event_items i where i.event_slug=e.slug)),'[]');
end $$;

create function public.limited_shop_available_v1(p_user uuid,p_item text) returns boolean
language sql volatile security definer set search_path=public as $$
 -- Different pinned zones can briefly overlap when adjacent themes roll over.
 -- Match the first active theme in the client's newest-first schedule.
 with moment as (select clock_timestamp() as at_time),
 current_theme as (
   select e.slug from burrow_shop_events e
   join burrow_shop_event_zones z on z.event_slug=e.slug and z.user_id=p_user
   cross join moment
   where e.published and at_time>=e.starts_local at time zone z.zone
     and at_time<e.ends_local at time zone z.zone
     and exists(select 1 from burrow_shop_event_items i where i.event_slug=e.slug)
   order by e.starts_local desc limit 1
 )
 select exists(select 1 from burrow_shop_event_items i
   join current_theme t on t.slug=i.event_slug where i.item_id=p_item);
$$;
revoke all on function public.limited_shop_schedule_v1(uuid),public.limited_shop_available_v1(uuid,text) from public,anon,authenticated;
grant execute on function public.limited_shop_schedule_v1(uuid),public.limited_shop_available_v1(uuid,text) to service_role;

-- Only the scoped personal checkout and paired gift checkout may admit a new
-- limited purchase. All entry points converge on these three priced writers.
do $migration$
declare spec record; body text; anchor text; guard text;
begin
 for spec in select * from (values
 ('public.purchase_catalog_item_v1(uuid,uuid,text,text)','v_item','p_buyer_id'),
 ('public.solo_burrow_purchase_v1(uuid,text,text)','item','p_user_id'),
 ('public.purchase_room_loadout_v1(uuid,jsonb,text,text)','item','p_user_id')) s(signature,variable,actor) loop
  body:=pg_get_functiondef(spec.signature::regprocedure);
  anchor:='if public.burrow_shop_price_error_v1('||spec.variable||'.stable_id';
  if strpos(body,anchor)=0 then raise exception 'Review price guard in %',spec.signature; end if;
  guard:=format('if left(%1$s.stable_id,8)=''limited:'' and (current_setting(''burrow.limited_sales'',true) is distinct from ''1'' or not limited_shop_available_v1(%2$s,%1$s.stable_id)) then return jsonb_build_object(''error'',''not_for_sale''); end if;',spec.variable,spec.actor);
  execute replace(body,anchor,guard||E'\n  '||anchor);
 end loop;
 for spec in select * from (values
 ('public.purchase_personal_room_changes_v1(uuid,jsonb,jsonb,integer,text,text)'),
 ('public.purchase_catalog_item_scoped_v1(uuid,uuid,text,uuid,text,integer,text,text)')) s(signature) loop
  body:=pg_get_functiondef(spec.signature::regprocedure);
  anchor:=E'\nbegin\n';
  if strpos(body,anchor)=0 then raise exception 'Review scoped checkout'; end if;
  execute regexp_replace(body,anchor,anchor||'  perform set_config(''burrow.limited_sales'',case when right(p_catalog_release,9)='':limited1'' then ''1'' else ''0'' end,true);'||E'\n');
 end loop;
 body:=pg_get_functiondef('public.prepare_adventure_encounters_v2(uuid)'::regprocedure);
 anchor:='and c.category in(''windows'',''lamps''';
 if strpos(body,anchor)=0 then raise exception 'Review Adventure draw'; end if;
 execute replace(body,anchor,'and left(c.stable_id,8)<>''limited:'' '||anchor);
end $migration$;

alter function public.burrow_shop_item_supported_v1(text,text) rename to burrow_base_shop_item_supported_v1;
create function public.burrow_shop_item_supported_v1(p_item text,p_release text default null) returns boolean
language sql stable security definer set search_path=public as $$
 select case when left(p_item,8)='limited:' then coalesce(right(p_release,9)=':limited1',false)
 else burrow_base_shop_item_supported_v1(p_item,regexp_replace(p_release,':limited1$','')) end;
$$;
revoke all on function public.burrow_shop_item_supported_v1(text,text) from public,anon,authenticated;
grant execute on function public.burrow_shop_item_supported_v1(text,text) to service_role;

insert into burrow_shop_events values('holiday-2026','Holiday Limited','2026-11-28 12:00','2026-12-28 12:00',true);
with art(id,title,category,slot,digest,w,h,bounds,pos) as (values
 ('limited:holiday26:cushion','Holly Cushion','cushions','cushion','946106432382aa383613c440be00c563560acd769c95e5e3dd389139ab95c701',800,400,'[50, 12, 750, 400]'::jsonb,0),
 ('limited:holiday26:light_string','Lantern Garland','light_strings','light_string','9c9411af27ffaea19525c698cb7b40239b97b5274d6ed31003dd81dc641560f9',625,187,'[0, 24, 625, 153]'::jsonb,1),
 ('limited:holiday26:ladder','Berry Ladder','ladders','ladder','35f32e8ec07ffa4046ed0133df41982f9962ebac1ddc440fa16370ec62e08757',600,600,'[120, 12, 500, 600]'::jsonb,2),
 ('limited:holiday26:shelf','Cranberry Shelf','shelves','shelf','b99c9011777c396f517b6e52c34ffb1c385dfa01af63d26d9579651d911450cd',625,187,'[38, 41, 584, 166]'::jsonb,3),
 ('limited:holiday26:cabinet','Evergreen Cabinet','cabinets','cabinet','8c8d6eb37b7d8917d2f1e1c34a4cdf55313990833b59dedcb71d1fae5fd74676',500,330,'[6, 0, 492, 327]'::jsonb,4),
 ('limited:holiday26:rug','Holiday Tartan','rugs','rug','cd9e67bf388b198ae9f7d9086724a4f81326d80a8118540eb4ffdaf94e75fd56',800,150,'[41, 12, 765, 141]'::jsonb,5),
 ('limited:holiday26:table','Starlight Table','tables','table','d15178e668d14ff86be19d4c841a11b27c5a753b4a55858d0c80efc9262d55ad',500,300,'[20, 0, 461, 286]'::jsonb,6),
 ('limited:holiday26:window','Yuletide Window','windows','window','a7614f58ffa55844a11f3640e0e4f07d6881e032b142a4799d5580b1a84c88d6',512,512,'[28, 61, 484, 512]'::jsonb,7),
 ('limited:holiday26:lamp','Holly Floor Lamp','lamps','lamp','19afac0104f20819840a4275d7582c1cc88e162e72d2b62ea75703ff0d62a053',300,600,'[30, 66, 274, 600]'::jsonb,8),
 ('limited:holiday26:frame','Holiday Frame','frames','frame','136590102673a93be8e2dd2afb4a50df20b56fd785dcb268ef3bae211221d44d',500,500,'[91, 0, 413, 476]'::jsonb,9),
 ('limited:holiday26:music_player','Fireside Radio','music_players','music_player','916c9099981bfb2ac3803456d75366c92b1c10bf0a76d3e899fd087613d306d2',600,600,'[25, 112, 577, 600]'::jsonb,10),
 ('limited:holiday26:vase','Poinsettia Bouquet','vases','vase','d8bf582c48bcbda7248d5cc07e57c4bb9e92702f2f192fe676adde895ce74175',500,500,'[71, 33, 461, 485]'::jsonb,11),
 ('limited:holiday26:flower_vase','Holly Vase','flower_vases','flower_vase','c35f5df3353f80abce6fbcafef49a13e5ff759bb72ead1bdeced48007c115bcb',500,500,'[42, 280, 345, 500]'::jsonb,12)
), seeded as (
 insert into catalog_items(stable_id,revision_id,item_type,category,title,price,plus_only,tradable,tags,metadata,asset)
 select id,(select value from app_config where key='app_major_update_content_revision'),'decor',category,title,100,false,true,
 array['burrow','limited_shop'],jsonb_build_object('slot',slot),jsonb_build_object('renderer','limited-webp','sha256',digest,'width',w,'height',h,'bounds',bounds)
 from art returning stable_id
)
insert into burrow_shop_event_items select id,'holiday-2026',pos from art join seeded on stable_id=id;
alter table public.burrow_shop_events add column version integer not null default 1;

create function public.save_limited_shop_event_v1(p_admin uuid,p_email text,p_event jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 key text:=p_event->>'slug'; old burrow_shop_events%rowtype;
 start_at timestamp:=(p_event->>'starts_local')::timestamp; end_at timestamp:=(p_event->>'ends_local')::timestamp;
 products jsonb:=p_event->'items'; prices jsonb; price_result jsonb;
begin
 if key is null or start_at is null or end_at is null or end_at<=start_at or
  jsonb_typeof(products) is distinct from 'array' or jsonb_array_length(products)>200 or
  ((p_event->>'published')::boolean and jsonb_array_length(products)=0)
  then return jsonb_build_object('error','invalid_event'); end if;
 perform pg_advisory_xact_lock(hashtextextended('limited-shop-events',0));
 select * into old from burrow_shop_events where slug=key for update;
 if coalesce(old.version,0) is distinct from (p_event->>'version')::integer then return jsonb_build_object('error','version_conflict'); end if;
 if (old.starts_local<>start_at or old.ends_local<>end_at) and exists(select 1 from burrow_shop_event_zones where event_slug=key)
 then return jsonb_build_object('error','schedule_already_assigned'); end if;
 if exists(select 1 from jsonb_array_elements(products) p left join catalog_items c on c.stable_id=p->>'id'
   left join burrow_shop_event_items i on i.item_id=c.stable_id
   where c.stable_id is null or left(c.stable_id,8)<>'limited:' or c.status<>'active' or c.asset->>'renderer' is distinct from 'limited-webp'
   or i.event_slug<>key) then return jsonb_build_object('error','invalid_product'); end if;
 select jsonb_agg(p) into prices from jsonb_array_elements(products) p join catalog_items c on c.stable_id=p->>'id'
 where c.price is distinct from (p->>'price')::integer or c.plus_only is distinct from (p->>'plus_only')::boolean;
 if prices is not null then
   price_result:=set_burrow_shop_prices_v1(p_admin,p_email,prices,'Limited shop: '||key);
   if price_result->>'error' is not null then return price_result; end if;
 end if;
 insert into burrow_shop_events(slug,title,starts_local,ends_local,published)
 values(key,p_event->>'title',start_at,end_at,(p_event->>'published')::boolean)
 on conflict(slug) do update set title=excluded.title, starts_local=excluded.starts_local, ends_local=excluded.ends_local,
 published=excluded.published,version=burrow_shop_events.version+1;
 delete from burrow_shop_event_items where event_slug=key;
 insert into burrow_shop_event_items(item_id,event_slug,position)
 select p->>'id',key,ord-1 from jsonb_array_elements(products) with ordinality a(p,ord);
 return jsonb_build_object('saved',true);
exception when exclusion_violation then return jsonb_build_object('error','overlapping_event');
end $$;
revoke all on function public.save_limited_shop_event_v1(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_limited_shop_event_v1(uuid,text,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
