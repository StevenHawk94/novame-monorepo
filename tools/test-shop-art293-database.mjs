// Actual guarded transaction and personal-room purchases in disposable SQL.
import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {personalRoomTestDb} from './personal-room-test-db.mjs';import {shop293Transaction} from './release-touch-shop292293.mjs';
const approval=JSON.parse(fs.readFileSync('catalog/approvals/shop-art-refresh-2026-10-30.json')),
 current=JSON.parse(fs.readFileSync('catalog/generated/shop-catalog-release.json')),
 before=JSON.parse(fs.readFileSync('tools/fixtures/shop293-before-catalog.json'));
const baseline={...current,release:approval.baselineRelease,clients:approval.oldClients,products:current.products.filter(p=>!approval.newIds.includes(p.id)).map(p=>{
 const b=before.find(r=>r.id===p.id)?.row;return b?{...p,status:b.status,asset:b.asset,metadata:b.metadata,seed:{price:b.price,plusOnly:b.plus_only,tradable:b.tradable}}:p;
})};
const h=await personalRoomTestDb({release:baseline}),{db,query:q,rpc}=h;let checks=0;const check=(x,msg)=>{assert.ok(x,msg);checks++;};
try{
 await h.migrate();await db.exec(fs.readFileSync('supabase/migrations/20261012000224_burrow_shop_plus_toggle.sql','utf8'));
 await db.exec('alter table catalog_items disable trigger burrow_shop_price_audit_trigger');
 for(const p of before)await q('update catalog_items set price=$2,plus_only=$3,shop_price_version=$4 where stable_id=$1',[p.id,p.row.price,p.row.plus_only,p.row.shop_price_version]);
 await db.exec('alter table catalog_items enable trigger burrow_shop_price_audit_trigger');
 await db.exec("create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations(version) values('20261029000292');");
 const A=randomUUID(),B=randomUUID();await q("insert into profiles(id,subscription_tier) values($1,'free'),($2,'plus')",[A,B]);await q('insert into wallets(user_id,carrot_balance) values($1,1000000),($2,1000000)',[A,B]);
 await q("insert into adventure_encounter_plans(user_id,status,snapshot) values($1,'reserved','{\"treasureReserved\":true,\"treasureSnapshot\":{\"keep\":true}}')",[A]);
 const plans=JSON.stringify(await q('select * from adventure_encounter_plans'));
 const support=JSON.stringify(await q('select * from burrow_shop_release_support order by release,product_id'));
 const functions=JSON.stringify(await q("select oid::text,proacl::text,pg_get_functiondef(oid) d from pg_proc where pronamespace='public'::regnamespace and prokind='f' order by oid"));
 const items=await q('select stable_id,price,plus_only,shop_price_version,asset,status from catalog_items order by stable_id');
 let sql=fs.readFileSync('supabase/migrations/20261030000293_shop_art_refresh.sql','utf8');
 for(const e of approval.existing){const digest=(await q('select md5(to_jsonb(c)::text) d from catalog_items c where stable_id=$1',[e.id]))[0].d;sql=sql.replace(e.digest,digest);}
 // A real changed quote invalidates the captured baseline. No partial catalog,
 // ownership or capability update is allowed; roll back the synthetic conflict.
 await db.exec('begin isolation level repeatable read');await q('update catalog_items set price=price+1 where stable_id=$1',[approval.existing[0].id]);
 await assert.rejects(()=>db.exec(shop293Transaction(sql).replace(/^begin isolation level repeatable read;/,'')),/Concurrent target catalog change/);await db.exec('rollback');checks++;
 await db.exec(shop293Transaction(sql));
 check(JSON.stringify(await q('select * from adventure_encounter_plans'))===plans,'even unstarted/frozen reservations unchanged');
 check(JSON.stringify(await q('select * from burrow_shop_release_support where release<>$1 order by release,product_id',[approval.release]))===support,'all historical capabilities exact');
 check(JSON.stringify(await q("select oid::text,proacl::text,pg_get_functiondef(oid) d from pg_proc where pronamespace='public'::regnamespace and prokind='f' order by oid"))===functions,'functions and ACL unchanged');
 for(const old of items){const p=current.products.find(p=>p.id===old.stable_id),row=(await q('select price,plus_only,shop_price_version,asset,status from catalog_items where stable_id=$1',[old.stable_id]))[0];
  const priceChange=p&&['cabinets','light_strings'].includes(p.category)&&p.status==='active';
  check(row.price===(priceChange?(p.metadata.starter?0:200):old.price),'exact scoped price '+old.stable_id);
  check(row.plus_only===(priceChange?false:old.plus_only),'exact scoped Plus '+old.stable_id);
  check(row.shop_price_version===(priceChange?old.shop_price_version+Number(old.price!==row.price||old.plus_only!==row.plus_only):old.shop_price_version),'one quote version '+old.stable_id);
 }
 const active=current.products.filter(p=>p.status==='active'&&['cabinets','light_strings'].includes(p.category));check(active.length===84,'84 current styles');
 for(const p of active)for(const user of [A,B]){
  const price=p.metadata.starter?0:200,key=randomUUID(),balance=async()=>(await q('select carrot_balance n from wallets where user_id=$1',[user]))[0].n,start=await balance();
  const args=[user,{[p.metadata.slot]:p.id},{[p.id]:price},price,key,approval.release];
  const result=await rpc('purchase_personal_room_changes_v1',args);check(!result.error,'actual purchase '+p.title+' '+JSON.stringify(result));
  check(await balance()===start-price,'exact debit '+p.title);check((await rpc('purchase_personal_room_changes_v1',args)).applied===false,'idempotent '+p.title);
 }
 for(const id of approval.retiredIds){check((await q('select status from catalog_items where stable_id=$1',[id]))[0].status==='retired','old identity retained');check(await rpc('burrow_shop_item_supported_v1',[id,approval.release]),'retired history capability retained');}
 await assert.rejects(()=>db.exec(shop293Transaction(sql)),/Unexpected 293 baseline/);await db.exec('rollback');checks++;
 console.log(JSON.stringify({checks,currentStyles:84,purchases:168,isolated:true,productionWrites:false}));
}finally{await db.close();}
