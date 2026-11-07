// Generate only the explicitly reviewed Plushie material/name/price publication.
const fs=require('fs'),assert=require('node:assert/strict');
const dir=process.argv[2];assert.ok(dir?.startsWith('/private/tmp/burrow-plushie315-release.'));
const raw=JSON.parse(fs.readFileSync(dir+'/database-before.json')),before=(Array.isArray(raw)?raw:raw.rows)[0].inspection;
const approval=require('../catalog/approvals/plushie-art-refresh-2026-11-07.json'),payload=require('../catalog/generated/shop-catalog-release.json');
assert.equal(before.migrations.at(-1).version,'20261107000314');assert.equal(before.products.length,33);assert.equal(payload.release,approval.release);
const selected=payload.products.filter(p=>p.category==='couple_dolls'),existing=selected.filter(p=>before.products.some(x=>x.id===p.id)),added=selected.filter(p=>!before.products.some(x=>x.id===p.id));
assert.equal(existing.length,33);assert.equal(added.length,23);assert.equal(selected.filter(p=>p.status==='active').length,45);
for(const p of existing){const b=before.products.find(x=>x.id===p.id).row;assert.equal(p.seed.plusOnly,b.plus_only);assert.equal(p.seed.tradable,b.tradable);if(p.status==='active')assert.equal(p.seed.price,p.metadata.starter?0:200);}
for(const p of added)assert.ok(p.seed.price===200&&!p.seed.plusOnly&&!p.metadata.starter);
const q=s=>"'"+s.replaceAll("'","''")+"'",expected=before.products.map(p=>({id:p.id,digest:p.digest,price:p.row.price,plus:p.row.plus_only,version:p.row.shop_price_version}));
const source=`-- User-approved Plushie-only refresh: no broad catalog RPC, no wallet/history/Adventure rewrite.
begin;
set local lock_timeout='5s';set local statement_timeout='60s';
select pg_advisory_xact_lock(hashtextextended('burrow-shop-publication',0));
select pg_advisory_xact_lock(hashtextextended('burrow-shop-prices',0));
-- AUDIT SETUP
create temporary table plushie315_existing(id text primary key,digest text,price integer,plus boolean,version bigint) on commit drop;
insert into plushie315_existing select * from jsonb_to_recordset(${q(JSON.stringify(expected))}::jsonb) as r(id text,digest text,price integer,plus boolean,version bigint);
create temporary table plushie315_new(id text primary key) on commit drop;
insert into plushie315_new select jsonb_array_elements_text(${q(JSON.stringify(approval.newIds))}::jsonb);
create temporary table plushie315_release(release text,payload jsonb,products jsonb) on commit drop;
insert into plushie315_release values(${q(payload.release)},${q(JSON.stringify(payload))}::jsonb,${q(JSON.stringify(selected))}::jsonb);
-- APPLY CHANGES
select c.stable_id from catalog_items c join plushie315_existing e on c.stable_id=e.id order by stable_id for update of c;
do $guard$begin
 if (select value from app_config where key='burrow_shop_active_release') is distinct from ${q(before.activeRelease)} then raise exception 'Shop publication changed after Plushie review';end if;
 if exists(select 1 from plushie315_existing e left join catalog_items c on c.stable_id=e.id where c.stable_id is null or md5(to_jsonb(c)::text)<>e.digest) then raise exception 'Concurrent Plushie catalog change';end if;
 if exists(select 1 from catalog_items where stable_id in(select id from plushie315_new)) or exists(select 1 from burrow_shop_product_identities where product_id in(select id from plushie315_new)) then raise exception 'New Plushie permanent ID collision';end if;
 if exists(select 1 from burrow_shop_catalog_releases where release=(select release from plushie315_release)) or exists(select 1 from burrow_shop_release_support where release=(select release from plushie315_release)) then raise exception 'Plushie candidate already registered';end if;
end $guard$;
select set_config('burrow.price_admin','{"batch":"b3150000-0000-4000-8000-000000000001","reason":"Approved Plushie refresh 200 coins, default free; existing Plus unchanged 2026-11-07"}',true);
do $apply$declare p jsonb;revision text;begin
 select value into revision from app_config where key='app_major_update_content_revision';
 if not exists(select 1 from content_revisions where id=revision and status='published') then raise exception 'Published revision missing';end if;
 for p in select value from jsonb_array_elements((select products from plushie315_release)) loop
  if p->>'category'<>'couple_dolls' then raise exception 'Non-Plushie publication';end if;
  if exists(select 1 from plushie315_new where id=p->>'id') then
   insert into catalog_items(stable_id,revision_id,item_type,category,title,description,price,plus_only,tradable,tags,asset,metadata,is_placeholder,status)
   values(p->>'id',revision,p->>'type',p->>'category',p->>'title',coalesce(p->>'description',''),200,false,(p->'seed'->>'tradable')::boolean,array(select jsonb_array_elements_text(p->'tags')),p->'asset',p->'metadata',false,p->>'status');
   insert into burrow_shop_product_identities(product_id,item_type,category,slot) values(p->>'id',p->>'type',p->>'category',p->'metadata'->>'slot');
  else
   update catalog_items set title=p->>'title',asset=p->'asset',metadata=p->'metadata',status=p->>'status',updated_at=now() where stable_id=p->>'id';
   if p->>'status'='active' then update catalog_items set price=(p->'seed'->>'price')::int where stable_id=p->>'id' and price is distinct from (p->'seed'->>'price')::int;end if;
  end if;
 end loop;
 insert into burrow_shop_release_support select r.release,jsonb_array_elements_text(r.payload->'clients'->r.release) from plushie315_release r;
 insert into burrow_shop_catalog_releases(release,app_version,payload) select release,payload->>'appVersion',payload from plushie315_release;
 update app_config set value=(select release from plushie315_release) where key='burrow_shop_active_release';
end $apply$;
do $verify$begin
 if exists(select 1 from plushie315_existing e join catalog_items c on c.stable_id=e.id where (c.price,c.plus_only,c.shop_price_version) is distinct from
 (case when c.status='active' then case when c.metadata->>'starter'='true' then 0 else 200 end else e.price end,e.plus,e.version+case when c.status='active' and e.price<>case when c.metadata->>'starter'='true' then 0 else 200 end then 1 else 0 end)) then raise exception 'Unexpected Plushie price/Plus/version changes';end if;
 if exists(select 1 from jsonb_array_elements((select products from plushie315_release)) p left join catalog_items c on c.stable_id=p->>'id' where c.stable_id is null or c.title is distinct from p->>'title' or c.asset is distinct from p->'asset' or c.metadata is distinct from p->'metadata' or c.status is distinct from p->>'status') then raise exception 'Incomplete Plushie presentation';end if;
 if (select count(*) from catalog_items where category='couple_dolls' and status='active')<>45 then raise exception 'Unexpected active Plushies';end if;
end $verify$;
commit;
`;
fs.writeFileSync('supabase/migrations/20261107000315_plushie_art_refresh.sql',source);approval.expected=expected;approval.productionBaselineRelease=before.activeRelease;fs.writeFileSync('catalog/approvals/plushie-art-refresh-2026-11-07.json',JSON.stringify(approval,null,2)+'\n');console.log(JSON.stringify({existing:33,new:23,retired:11,active:45,release:payload.release,supported:payload.clients[payload.release].length}));
