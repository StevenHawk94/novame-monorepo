begin;

-- Personal cosmetics have no furniture/catalog rows and no relation to mood selection time.
create table public.burrow_jar_styles (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  shape integer not null default 1 check (shape in (1,3,7,10)),
  lid integer not null default 0 check (lid between 0 and 10),
  shapes integer[] not null default '{1}',
  lids integer[] not null default '{0}',
  revision bigint not null default 0,
  check (shape=any(shapes) and lid=any(lids))
);
alter table public.burrow_jar_styles enable row level security;
revoke all on public.burrow_jar_styles from public,anon,authenticated;
grant all on public.burrow_jar_styles to service_role;

create or replace function public.read_burrow_moods_v1(p_user uuid) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
  with relationship as (
    select a.partner_user_id peer,burrow_pair_version_v1(p_user,a.partner_user_id) version
    from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=p_user
    where a.user_id=p_user
  )
  select jsonb_build_object('owner',p_user,'partnerId',r.peer,'pairVersion',r.version,
    'mine',case when m.owner_id is not null then jsonb_build_object('name',m.emotion,'at',m.selected_ms) end,
    'partner',case when p.owner_id is not null then jsonb_build_object('name',p.emotion,'at',p.selected_ms) end,
    'jar',jsonb_build_object('shape',coalesce(j.shape,1),'lid',coalesce(j.lid,0),
        'shapes',coalesce(j.shapes,'{1}'),'lids',coalesce(j.lids,'{0}'),'revision',coalesce(j.revision,0)),
    'partnerJar',case when r.peer is not null then jsonb_build_object('shape',coalesce(k.shape,1),'lid',coalesce(k.lid,0)) end)
  from (values(1)) anchor(i) left join relationship r on true
  left join burrow_current_moods m on m.owner_id=p_user
  left join burrow_current_moods p on p.owner_id=r.peer and p.shared_pair=r.version
  left join burrow_jar_styles j on j.owner_id=p_user
  left join burrow_jar_styles k on k.owner_id=r.peer;
$$;

create function public.checkout_burrow_jar_v1(p_user uuid,p_id uuid,p_shape integer,p_lid integer,p_total integer,p_revision bigint)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  item burrow_jar_styles%rowtype;
  saved burrow_shop_checkout_receipts%rowtype;
  receipt_key text:='jar:'||p_id;
  intent jsonb:=jsonb_build_object('kind','jar','shape',p_shape,'lid',p_lid,'total',p_total,'revision',p_revision);
  charge integer;
  debit jsonb;
begin
  if p_id is null or p_shape is null or p_shape not in (1,3,7,10) or p_lid is null or p_lid not between 0 and 10
    or p_total is null or p_total not in (0,100,200) or p_revision is null or p_revision<0 then
    return jsonb_build_object('error','invalid_selection');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('shop-checkout:'||p_user::text,0));
  select * into saved from burrow_shop_checkout_receipts where user_id=p_user and idempotency_key=receipt_key;
  if found then
    if saved.request<>intent then return jsonb_build_object('error','idempotency_conflict'); end if;
  else
    insert into burrow_jar_styles(owner_id) values(p_user) on conflict do nothing;
    select * into strict item from burrow_jar_styles where owner_id=p_user for update;
    if item.revision<>p_revision then return jsonb_build_object('error','jar_changed'); end if;
    charge:=100*((not p_shape=any(item.shapes))::int+(not p_lid=any(item.lids))::int);
    if charge<>p_total then return jsonb_build_object('error','price_changed'); end if;
    if charge>0 then
      debit:=change_carrot_balance_v1(p_user,-charge,'jar_purchase','emotion_jar',p_id::text,receipt_key);
      if debit->>'error' is not null then return debit; end if;
    end if;
    update burrow_jar_styles set shape=p_shape,lid=p_lid,revision=revision+1,
      shapes=case when p_shape=any(shapes) then shapes else array_append(shapes,p_shape) end,
      lids=case when p_lid=any(lids) then lids else array_append(lids,p_lid) end where owner_id=p_user;
    insert into burrow_shop_checkout_receipts(user_id,idempotency_key,request,result)
      values(p_user,receipt_key,intent,jsonb_build_object('id',p_id,'total',charge));
  end if;
  -- On replay return the current style. A later equip must never be undone.
  return read_burrow_moods_v1(p_user)||jsonb_build_object('checkoutId',p_id,'wallet',
    (select jsonb_build_object('balance',carrot_balance,'version',version) from wallets where user_id=p_user));
end $$;

do $$
declare body text:=pg_get_functiondef('public.burrow_reward_wallet_state_v1(uuid)'::regprocedure);
  anchor text:='r.request->>''kind'' in(''room'',''personal-room'')';
begin
  if strpos(body,anchor)=0 then raise exception 'Review wallet spend keys'; end if;
  execute replace(body,anchor,'r.request->>''kind'' in(''room'',''personal-room'',''jar'')');
end $$;
revoke all on function public.checkout_burrow_jar_v1(uuid,uuid,integer,integer,integer,bigint) from public,anon,authenticated;
grant execute on function public.checkout_burrow_jar_v1(uuid,uuid,integer,integer,integer,bigint) to service_role;
notify pgrst,'reload schema';
commit;
