begin;
-- Studio service products share the revision, audit trail and versioned Admin transaction
-- with the Shop. Keep their IDs separate from historical voice gifts and inventory.
insert into public.catalog_items(stable_id,revision_id,item_type,category,title,price,
 plus_only,tradable,drop_weight,metadata)
select 'studio:'||id,(select value from app_config where key='app_major_update_content_revision'),
 'surprise',case when id like 'F-%' then 'gift_frames' else 'gift_backgrounds' end,title,
 case when id like 'F-%' then 100 end,false,false,0,
 case when id like 'F-%' then '{"billing":"per_send"}'::jsonb else '{}'::jsonb end
from (values
 ('F-03','Jam Toast'),
 ('F-04','Cream Cheese Bagel'),
 ('F-05','Cherry Sparkling Water'),
 ('F-07','Milk Chocolate'),
 ('F-08','Cinnamon Roll'),
 ('F-09','Pretzel'),
 ('F-12','Taco'),
 ('F-13','Cup Noodles'),
 ('F-15','Iced Coffee'),
 ('F-16','Orange Juice'),
 ('F-17','Blueberry Smoothie'),
 ('F-18','Lemonade'),
 ('F-19','Chai Latte'),
 ('F-20','Cherry Slush'),
 ('F-25','Rose Bouquet'),
 ('F-26','Lilac Bouquet'),
 ('F-27','Anthurium Bouquet'),
 ('F-28','Lily Bouquet'),
 ('F-29','Daffodil Bouquet'),
 ('F-30','Sunflower Bouquet'),
 ('F-31','Birthday Cake'),
 ('F-32','Christmas Ornament'),
 ('F-33','Snow Globe'),
 ('F-34','Christmas Stocking'),
 ('F-35','Gingerbread Man'),
 ('F-36','Ice Cream'),
 ('F-37','Popcorn'),
 ('F-38','Pizza'),
 ('F-39','Lollipop'),
 ('F-40','Fried Egg'),
 ('F-41','Party Hat'),
 ('BG-002','Heart Wall'),
 ('BG-003','Question Cloud'),
 ('BG-004','Disco Check'),
 ('BG-006','Confetti Pop'),
 ('BG-008','Sticker Rain'),
 ('BG-009','Rainbow Hearts'),
 ('BG-012','Pixel Crush'),
 ('BG-013','Warp Check'),
 ('BG-014','Y2K Sparkle'),
 ('BG-017','Delulu Daisies'),
 ('BG-018','Side Eye'),
 ('BG-019','LOL Stream'),
 ('BG-020','Comic Burst'),
 ('BG-021','Silly Poop'),
 ('BG-022','Kiss Print'),
 ('BG-023','Jelly Hearts'),
 ('BG-024','Cosmic Crush'),
 ('BG-025','Cloud Nine'),
 ('BG-026','Groovy Bloom'),
 ('BG-027','Gummy Check'),
 ('BG-028','Bubble Trouble'),
 ('BG-031','Dreamy Doodles'),
 ('BG-032','Glitter Crush'),
 ('BG-033','Rainbow Stardust'),
 ('BG-034','Electric Bloom'),
 ('BG-035','Pastel Daydream'),
 ('BG-036','Pink Petal Party'),
 ('BG-037','Strawberry Haze'),
 ('BG-038','Soft Star Confetti'),
 ('BG-039','Rainbow Star Tunnel'),
 ('BG-040','Matcha Heart Glow'),
 ('BG-041','Ray Rush'),
 ('BG-042','Heart Burst'),
 ('BG-043','Star Burst'),
 ('BG-044','Money Burst'),
 ('BG-046','Pink Heart Haze'),
 ('BG-047','Pink Heart Bloom'),
 ('BG-048','Pink Check Slide'),
 ('BG-049','Lavender Fairy Dust'),
 ('BG-050','Neon Star Drift'),
 ('BG-051','Violet Twinkle'),
 ('BG-052','Orange Arc Flow'),
 ('BG-054','Glossy Heart Parade'),
 ('BG-055','Pink Petal Spin'),
 ('BG-056','Pink Light Rush'),
 ('BG-062','Neon Pink Flow'),
 ('BG-63','Red Grid Glide'),
 ('BG-64','Orchid Stardust'),
 ('BG-65','Rainbow Stripe Shine'),
 ('BG-66','Pink Ripple Tunnel'),
 ('BG-67','Pastel Cloud Twinkle'),
 ('BG-68','Coral Sparkle Bubbles'),
 ('BG-069','Disco Door Party'),
 ('BG-070','Pastel Heart Disco'),
 ('TPL-08','POV: You Miss Me'),
 ('TPL-10','Cuteness Overload'),
 ('TPL-18','Tree Topper'),
 ('TPL-23','Brain Full of You'),
 ('TPL-24','Win a Clingy Me'),
 ('TPL-27','Nyan Rainbow Ride'),
 ('TPL-28','Rainbow Spin'),
 ('TPL-29','This is fine'),
 ('TPL-45','Merry Christmas'),
 ('TPL-46','Under the Tree'),
 ('TPL-47','All I Want for Christmas'),
 ('TPL-52','You Are My Universe')
) as studio(id,title)
on conflict(stable_id) do nothing;

alter table public.catalog_items add constraint studio_catalog_offer_shape check (
 case category when 'gift_frames' then price is not null and price between 1 and 99999
 when 'gift_backgrounds' then price is null else true end);

do $migration$
declare
 pricing text := pg_get_functiondef('public.set_burrow_shop_prices_v1(uuid,text,jsonb,text)'::regprocedure);
 anchor constant text := '''games'',''surprises'')';
begin
 if strpos(pricing,anchor)=0 then raise exception 'Review Admin category list'; end if;
 execute replace(pricing,anchor,'''games'',''surprises'',''gift_frames'',''gift_backgrounds'')');
end $migration$;

alter table public.studio_gifts add column price_paid integer check(price_paid between 0 and 99999);
update public.studio_gifts set price_paid=case when starter then 0 else 100 end where sent_at is not null;

create function public.studio_gift_send_v2(p_user uuid,p_partner uuid,p_version text,p_key uuid,p_digest text,
 p_frame text,p_starter boolean,p_commit boolean,p_background text,p_expected_price integer) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare active_revision text; frame_price integer; frame_plus boolean; background_plus boolean;
 g studio_gifts%rowtype; o studio_gift_objects%rowtype; peer uuid; receipt jsonb; starter burrow_onboarding_gifts%rowtype;
begin
 perform pg_advisory_xact_lock_shared(hashtextextended('burrow-shop-prices',0));
 peer:=lock_burrow_pair(p_user);
 if peer is null or peer is distinct from p_partner or p_version is distinct from burrow_pair_version_v1(p_user,peer)
 then return jsonb_build_object('error','pair_changed'); end if;
 if p_starter is null or p_key is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_frame is null
 or p_frame !~ '^F-(03|04|05|07|08|09|12|13|15|16|17|18|19|20|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41)$'
 or (p_starter and p_frame not in ('F-08','F-15','F-26')) then return jsonb_build_object('error','invalid_request'); end if;
 select * into g from studio_gifts where sender_id=p_user and send_key=p_key for update;
 if found then
  if g.recipient_id<>peer or g.pair_version<>p_version or g.digest<>p_digest or g.starter<>p_starter or g.frame<>p_frame
  then return jsonb_build_object('error','idempotency_conflict'); end if;
  if g.sent_at is not null then return jsonb_build_object('id',g.id,'sentAt',g.sent_at); end if;
 end if;
 if not burrow_pair_economy_allowed_v1(p_user,peer) then return jsonb_build_object('error','economic_domain_mismatch'); end if;
 if p_starter then
  if p_expected_price is distinct from 0 or p_background is distinct from 'BG-002' then
   return jsonb_build_object('error','invalid_request'); end if;
  frame_price:=0;
  select * into starter from burrow_onboarding_gifts where owner_id=p_user for update;
  if not found or starter.toy_id is null or starter.surprise_key is not null then return jsonb_build_object('error','ineligible'); end if;
 else
  select r.id into active_revision from content_revisions r join app_config a on a.value=r.id
   where a.key='app_major_update_content_revision' and r.status='published';
  select price,plus_only into frame_price,frame_plus from catalog_items where stable_id='studio:'||p_frame
   and category='gift_frames' and revision_id=active_revision and status='active';
  if not found then return jsonb_build_object('error','not_for_sale'); end if;
  if p_background is null then
   -- A pre-upgrade API cannot identify the background. It may send only while all
   -- backgrounds are open, or when the sender has Plus.
   select bool_or(plus_only) into background_plus from catalog_items
    where category='gift_backgrounds' and revision_id=active_revision and status='active';
  else
   select plus_only into background_plus from catalog_items where stable_id='studio:'||p_background
    and category='gift_backgrounds' and revision_id=active_revision and status='active';
  end if;
  if background_plus is null then return jsonb_build_object('error','not_for_sale'); end if;
  if (frame_plus or background_plus) and not burrow_has_plus_v1(p_user) then
   return jsonb_build_object('error','plus_required'); end if;
  if frame_price is distinct from p_expected_price then
   return jsonb_build_object('error','price_changed','price',frame_price); end if;
 end if;
 if g.id is null then
  insert into studio_gifts(sender_id,recipient_id,pair_version,send_key,digest,starter,frame)
  values(p_user,peer,p_version,p_key,p_digest,p_starter,p_frame) returning * into g;
 end if;
 select * into o from studio_gift_objects where photo_id=g.id for update;
 if o.state='deleting' then return jsonb_build_object('error','retry_later'); end if;
 if not p_commit then
  if o.photo_id is null then insert into studio_gift_objects(photo_id,path,state)
   values(g.id,p_user::text||'/'||gen_random_uuid()::text||'.json','staged') returning * into o; end if;
  return jsonb_build_object('path',o.path);
 end if;
 if o.state is distinct from 'staged' or not exists(select 1 from storage.objects where bucket_id='surprise-studio' and name=o.path)
 then return jsonb_build_object('error','media_incomplete'); end if;
 if p_starter then update burrow_onboarding_gifts set surprise_key=p_key where owner_id=p_user;
 else
  receipt:=change_carrot_balance_v1(p_user,-frame_price,'surprise_sent','surprise',g.id::text,'surprise:'||g.id::text);
  if receipt->>'error' is not null then return receipt; end if;
 end if;
 update studio_gift_objects set state='ready' where photo_id=g.id;
 update studio_gifts set sent_at=now(),price_paid=frame_price where id=g.id;
 perform studio_refresh_grant(g.id,p_user,true);
 perform studio_refresh_grant(g.id,peer,true);
 if now()>=(select activated_at from system_notification_policy where id)
 then insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
  values(peer,'surprise-received:'||g.id,'surprise_received',
   jsonb_build_object('surpriseId',g.id,'senderId',p_user,'pairVersion',p_version,'studio',true),now()+interval '24 hours')
  on conflict(recipient_user_id,event_key) do nothing;
 end if;
 return jsonb_build_object('id',g.id,'sentAt',now());
end$$;

revoke all on function public.studio_gift_send_v2(uuid,uuid,text,uuid,text,text,boolean,boolean,text,integer)
 from public,anon,authenticated;
grant execute on function public.studio_gift_send_v2(uuid,uuid,text,uuid,text,text,boolean,boolean,text,integer)
 to service_role;

create or replace function public.studio_gift_send(p_user uuid,p_partner uuid,p_version text,p_key uuid,p_digest text,
 p_frame text,p_starter boolean,p_commit boolean) returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select studio_gift_send_v2(p_user,p_partner,p_version,p_key,p_digest,p_frame,p_starter,p_commit,
   case when p_starter then 'BG-002' end,case when p_starter then 0 else 100 end);
$$;
notify pgrst,'reload schema';
commit;
