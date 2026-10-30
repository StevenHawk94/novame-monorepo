// Generate only the user-approved 2026-10-30 material/price delta. No runtime
// catalog publication RPC: frozen and unstarted Adventure reservations stay put.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [dir]=process.argv.slice(2);assert.ok(dir?.startsWith('/private/tmp/burrow-shop293.'));
const before=JSON.parse(fs.readFileSync(dir+'/before.json')),old=JSON.parse(fs.readFileSync('outputs/shop-art-refresh-2026-10-30/before-products.json')),
 next=JSON.parse(fs.readFileSync('catalog/burrow-shop-products.json')),release=JSON.parse(fs.readFileSync('catalog/generated/shop-catalog-release.json'));
const prior=new Map(old.products.map(p=>[p.id,p])),quote=s=>"'"+s.replaceAll("'","''")+"'",hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const changed=next.products.filter(p=>!prior.has(p.id)||JSON.stringify(p)!==JSON.stringify(prior.get(p.id))),existing=changed.filter(p=>prior.has(p.id)),added=changed.filter(p=>!prior.has(p.id));
assert.equal(existing.length,70);assert.equal(added.length,75);
for(const p of changed)assert.ok(['cabinets','light_strings','couple_dolls'].includes(p.category));
for(const p of added)assert.ok(['cabinets','light_strings'].includes(p.category)&&!p.metadata.starter&&p.seed.price===200&&!p.seed.plusOnly);
const expected=existing.map(p=>{const row=before.products.find(r=>r.id===p.id);assert.ok(row);assert.equal(row.row.category,p.category);return{id:p.id,digest:row.digest,price:row.row.price,plus:row.row.plus_only,version:row.row.shop_price_version};});
const selected=release.products.filter(p=>changed.some(c=>c.id===p.id));
const approval={date:'2026-10-30',confirmation:'User requested new Cabinets/Light String materials at 200/non-Plus; explicitly kept starter defaults free, approved same-name IDs, new IDs and retirement with retained historical art for missing styles; authorized 292 and necessary new migration plus API/Admin deployment.',
 release:release.release,baselineRelease:before.activeRelease,oldClients:JSON.parse(fs.readFileSync('outputs/shop-art-refresh-2026-10-30/before-release.json')).clients,
 existing:expected,newIds:added.map(p=>p.id),retiredIds:existing.filter(p=>p.status==='retired').map(p=>p.id),
 baselineProducts:old.products.map(p=>({id:p.id,category:p.category,title:p.title,seed:p.seed,hash:hash(p)})),
 products:changed.map(p=>({id:p.id,category:p.category,status:p.status,title:p.title,price:p.seed.price,plusOnly:p.seed.plusOnly,file:p.art.file,hash:hash(p)}))};
fs.writeFileSync('catalog/approvals/shop-art-refresh-2026-10-30.json',JSON.stringify(approval,null,2)+'\n');
const declarations=`-- AUDIT SETUP
create temporary table shop293_existing(id text primary key,digest text,price integer,plus boolean,version bigint) on commit drop;
insert into shop293_existing select id,digest,price,plus,version from jsonb_to_recordset(${quote(JSON.stringify(expected))}::jsonb) as r(id text,digest text,price integer,plus boolean,version bigint);
create temporary table shop293_new(id text primary key) on commit drop;
insert into shop293_new select jsonb_array_elements_text(${quote(JSON.stringify(approval.newIds))}::jsonb);
create temporary table shop293_release(release text,payload jsonb,products jsonb) on commit drop;
insert into shop293_release values(${quote(release.release)},${quote(JSON.stringify(release))}::jsonb,${quote(JSON.stringify(selected))}::jsonb);
`;
const body=`-- APPLY CHANGES
select c.stable_id from catalog_items c join shop293_existing e on c.stable_id=e.id order by c.stable_id for update of c;
do $guard$begin
if (select value from app_config where key='burrow_shop_active_release') is distinct from ${quote(before.activeRelease)} then raise exception 'Shop publication changed after review';end if;
if exists(select 1 from shop293_existing e left join catalog_items c on c.stable_id=e.id where c.stable_id is null or md5(to_jsonb(c)::text)<>e.digest) then raise exception 'Concurrent target catalog change';end if;
if exists(select 1 from catalog_items where stable_id in(select id from shop293_new)) then raise exception 'New permanent ID collision';end if;
if exists(select 1 from burrow_shop_catalog_releases where release=(select release from shop293_release)) or exists(select 1 from burrow_shop_release_support where release=(select release from shop293_release)) then raise exception 'Candidate already registered';end if;
end $guard$;
select set_config('burrow.price_admin','{"batch":"b2930000-0000-4000-8000-000000000001","reason":"User-approved Cabinets/Light String 200 coins non-Plus; initial defaults stay free 2026-10-30"}',true);
do $apply$declare p jsonb;revision text;begin
select value into revision from app_config where key='app_major_update_content_revision';
if not exists(select 1 from content_revisions where id=revision and status='published') then raise exception 'Published revision missing';end if;
for p in select value from jsonb_array_elements((select products from shop293_release)) loop
if exists(select 1 from shop293_new where id=p->>'id') then
 insert into catalog_items(stable_id,revision_id,item_type,category,title,description,price,plus_only,tradable,tags,asset,metadata,is_placeholder,status)
 values(p->>'id',revision,p->>'type',p->>'category',p->>'title',coalesce(p->>'description',''),(p->'seed'->>'price')::int,false,(p->'seed'->>'tradable')::boolean,array(select jsonb_array_elements_text(p->'tags')),p->'asset',p->'metadata',false,p->>'status');
 insert into burrow_shop_product_identities(product_id,item_type,category,slot) values(p->>'id',p->>'type',p->>'category',p->'metadata'->>'slot');
else
 update catalog_items set asset=p->'asset',status=p->>'status',updated_at=now() where stable_id=p->>'id';
 if p->>'category' in('cabinets','light_strings') and p->>'status'='active' then
  update catalog_items set price=(p->'seed'->>'price')::int,plus_only=false where stable_id=p->>'id' and (price,plus_only) is distinct from ((p->'seed'->>'price')::int,false);
 end if;
end if;
end loop;
insert into burrow_shop_release_support select r.release,jsonb_array_elements_text(r.payload->'clients'->r.release) from shop293_release r;
insert into burrow_shop_catalog_releases(release,app_version,payload) select release,payload->>'appVersion',payload from shop293_release;
update app_config set value=(select release from shop293_release) where key='burrow_shop_active_release';
end $apply$;
do $verify$begin
if exists(select 1 from shop293_existing e join catalog_items c on c.stable_id=e.id
 where (c.price,c.plus_only,c.shop_price_version) is distinct from
 (case when c.category in('cabinets','light_strings') and c.status='active' then case when c.metadata->>'starter'='true' then 0 else 200 end else e.price end,
  case when c.category in('cabinets','light_strings') and c.status='active' then false else e.plus end,
  e.version+case when c.category in('cabinets','light_strings') and c.status='active' and (e.price,e.plus) is distinct from (case when c.metadata->>'starter'='true' then 0 else 200 end,false) then 1 else 0 end))
then raise exception 'Unexpected price/version changes: %',(select jsonb_agg(jsonb_build_array(e.id,e.price,e.plus,e.version,c.price,c.plus_only,c.shop_price_version)) from shop293_existing e join catalog_items c on c.stable_id=e.id);end if;
if exists(select 1 from jsonb_array_elements((select products from shop293_release)) p left join catalog_items c on c.stable_id=p->>'id' where c.stable_id is null or c.asset is distinct from p->'asset' or c.status is distinct from p->>'status') then raise exception 'Incomplete artwork delta';end if;
end $verify$;
`;
fs.writeFileSync('supabase/migrations/20261030000293_shop_art_refresh.sql','-- Generated by tools/build-shop-refresh293.cjs from explicit user approval and read-only CAS baseline.\n-- Preserves all existing non-target settings, identities, receipts, wallets and Adventure reservations.\nbegin;\nset local lock_timeout=\'5s\';set local statement_timeout=\'60s\';\nselect pg_advisory_xact_lock(hashtextextended(\'burrow-shop-publication\',0));\nselect pg_advisory_xact_lock(hashtextextended(\'burrow-shop-prices\',0));\n'+declarations+body+'commit;\n');
console.log(JSON.stringify({release:release.release,existing:existing.length,new:added.length,retired:approval.retiredIds.length}));
