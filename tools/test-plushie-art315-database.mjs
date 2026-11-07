// Actual guarded source SQL in disposable PostgreSQL. Never calls production.
import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {personalRoomTestDb} from './personal-room-test-db.mjs';import {plushie315Transaction,source} from './release-plushie315.mjs';
const m=JSON.parse(fs.readFileSync('tools/fixtures/plushie-refresh-before-manifest.json')),index=JSON.parse(fs.readFileSync('tools/fixtures/plushie-refresh-before-index.json')),a=JSON.parse(fs.readFileSync('catalog/approvals/plushie-art-refresh-2026-11-07.json')),
 current=JSON.parse(fs.readFileSync('catalog/generated/shop-catalog-release.json'));
const baseline={...current,release:index.release,clients:index.clients,products:m.products.map(p=>({id:p.id,type:p.type,category:p.category,title:p.title,description:p.description,status:p.status,seed:p.seed,tags:p.tags,asset:{...p.asset,productId:p.id,bundledArtHash:index.products[p.id].artHash},metadata:{...p.metadata,catalogManaged:true}}))};
const h=await personalRoomTestDb({release:baseline}),{db,query:q,rpc}=h;let checks=0;const check=(yes,msg)=>{assert.ok(yes,msg);checks++;};
try{
 await h.migrate();await q("update app_config set value=$1 where key='burrow_shop_active_release'",[a.productionBaselineRelease]);await db.exec(fs.readFileSync('supabase/migrations/20261012000224_burrow_shop_plus_toggle.sql','utf8'));
 await db.exec("create schema if not exists storage;create schema supabase_migrations;create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);insert into supabase_migrations.schema_migrations(version) values('20261107000314');");
 await db.exec('alter table catalog_items disable trigger burrow_shop_price_audit_trigger');
 for(const e of a.expected)await q('update catalog_items set price=$2,plus_only=$3,shop_price_version=$4 where stable_id=$1',[e.id,e.price,e.plus,e.version]);
 await db.exec('alter table catalog_items enable trigger burrow_shop_price_audit_trigger');
 const A=randomUUID(),B=randomUUID();await q("insert into profiles(id,subscription_tier) values($1,'free'),($2,'plus')",[A,B]);await q('insert into wallets(user_id,carrot_balance) values($1,1000000),($2,1000000)',[A,B]);
 await q("insert into adventure_encounter_plans(user_id,status,snapshot) values($1,'reserved','{\"treasureReserved\":true,\"treasureSnapshot\":{\"keep\":true}}')",[A]);
 const plans=JSON.stringify(await q('select * from adventure_encounter_plans')),wallets=JSON.stringify(await q('select * from wallets order by user_id')),support=JSON.stringify(await q('select * from burrow_shop_release_support order by release,product_id'));
 let sql=source;for(const e of a.expected){const d=(await q('select md5(to_jsonb(c)::text) d from catalog_items c where stable_id=$1',[e.id]))[0].d;sql=sql.replace(e.digest,d);}
 const run=()=>db.exec(plushie315Transaction(sql));
 await db.exec('begin');await q('update catalog_items set price=price+1 where stable_id=$1',[a.expected.find(e=>e.price>0).id]);await assert.rejects(()=>db.exec(plushie315Transaction(sql).replace(/^begin isolation level repeatable read;/,'')),/Concurrent Plushie catalog change/);await db.exec('rollback');checks++;
 await assert.rejects(()=>db.exec(plushie315Transaction(sql,{testInjection:"update wallets set carrot_balance=carrot_balance+1;"})),/315 protected data changed/);await db.exec('rollback');checks++;
 await run();check(JSON.stringify(await q('select * from adventure_encounter_plans'))===plans,'frozen and unstarted reservations unchanged');check(JSON.stringify(await q('select * from wallets order by user_id'))===wallets,'zero wallet changes');
 check(JSON.stringify(await q('select * from burrow_shop_release_support where release<>$1 order by release,product_id',[a.release]))===support,'old bundle capabilities unchanged');
 const active=current.products.filter(p=>p.category==='couple_dolls'&&p.status==='active');check(active.length===45,'45 active Plushies');
 for(const p of active){const row=(await q('select title,price,plus_only,asset from catalog_items where stable_id=$1',[p.id]))[0];check(row.title===p.title&&row.price===(p.metadata.starter?0:200)&&row.plus_only===p.seed.plusOnly,'scoped name/price/Plus '+p.title);check(row.asset.bundledArtHash===p.asset.bundledArtHash,'exact artwork '+p.title);
  const user=p.seed.plusOnly?B:A,price=p.metadata.starter?0:200,key=randomUUID(),start=(await q('select carrot_balance n from wallets where user_id=$1',[user]))[0].n,args=[user,{couple_doll:p.id},{[p.id]:price},price,key,a.release],result=await rpc('purchase_personal_room_changes_v1',args);check(!result.error,'real purchase '+p.title+' '+JSON.stringify(result));check((await q('select carrot_balance n from wallets where user_id=$1',[user]))[0].n===start-price,'exact debit '+p.title);check((await rpc('purchase_personal_room_changes_v1',args)).applied===false,'idempotent purchase '+p.title);
 }
 for(const id of a.retiredIds)check((await q('select status from catalog_items where stable_id=$1',[id]))[0].status==='retired','retired identity retained '+id);
 await assert.rejects(run,/Unexpected315 baseline/);await db.exec('rollback');checks++;
 console.log(JSON.stringify({checks,active:45,purchases:45,protectedRollbackTest:true,isolated:true,productionWrites:false}));
}finally{await db.close();}
