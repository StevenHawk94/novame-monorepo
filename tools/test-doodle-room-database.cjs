const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require(process.env.BURROW_PGLITE_MODULE??'@electric-sql/pglite');

const read=name=>fs.readFileSync('supabase/migrations/'+name,'utf8');
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const [a,b,c]=[1,2,3].map(uuid);
const pair='a'.repeat(32);
const drawing=brush=>JSON.stringify({version:1,strokes:[{brush,color:'#ff5577',width:4,seed:1,points:[[200,300,0],[700,900,290]]}]});

test('Doodle transaction, economic resets, separate history directions, receipt retries and pair privacy',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table profiles(id uuid primary key, timezone_name text, created_at timestamptz default now(), last_active_at timestamptz, plus boolean default false, domain text default 'production');
      create table pairings(user_id uuid primary key,partner_user_id uuid);
      create table account_economic_calendars(user_id uuid primary key,timezone_name text);
      create table wallets(user_id uuid primary key,carrot_balance int,version bigint default 0,updated_at timestamptz);
      create function can_read_burrow_pair(a uuid,b uuid) returns boolean language sql as $$
        select exists(select 1 from pairings x join pairings y on y.user_id=x.partner_user_id
          where x.user_id=a and y.user_id=b and y.partner_user_id=a)
      $$;
      create function burrow_pair_version_v1(a uuid,b uuid) returns text language sql as $$
        select case when can_read_burrow_pair(a,b) then repeat('a',32) end
      $$;
      create function burrow_has_plus_v1(a uuid) returns boolean language sql as $$select plus from profiles where id=a$$;
      create function burrow_pair_economy_allowed_v1(a uuid,b uuid) returns boolean language sql as $$
        select x.domain=y.domain from profiles x,profiles y where x.id=a and y.id=b
      $$;
    `);
    const foundation=read('20260920000116_app_major_update_foundation.sql');
    const start=foundation.indexOf('create or replace function public.lock_burrow_pair');
    const end=foundation.indexOf('grant execute on function public.lock_burrow_inventory(uuid,uuid) to service_role;',start);
    await db.exec(foundation.slice(start,end)+'grant execute on function public.lock_burrow_inventory(uuid,uuid) to service_role;');
    await db.exec(foundation.slice(foundation.indexOf('create table if not exists public.currency_ledger'),
      foundation.indexOf('create table if not exists public.user_inventory')));
    await db.exec(read('20261029000291_device_economic_calendar.sql').split('-- Keep indexed sender/time scans bounded.')[0]+'commit;');
    await db.exec(read('20261117000336_doodle_room.sql'));
    const value=async(sql,args=[]) => (await db.query(sql,args)).rows[0].value;
    const send=(from,to,n,price,brush=0,photo=null,digest=String(n))=>value(
      'select send_burrow_doodle_v1($1,$2,$3,$4,$5,$6,$7,$8) value',[from,to,pair,uuid(n),price,digest,drawing(brush),photo]);
    const room=(user,id=null,open=false)=>value('select read_burrow_doodle_v1($1,$2,$3,$4) value',[user,pair,id,open]);
    const wallet=user=>value('select carrot_balance value from wallets where user_id=$1',[user]);
    const debitCount=user=>value("select count(*)::int value from currency_ledger where user_id=$1 and reason='doodle_send'",[user]);
    await db.query("insert into profiles(id,timezone_name) values($1,'America/Los_Angeles'),($2,'Asia/Shanghai'),($3,'UTC')",[a,b,c]);
    await db.query('insert into wallets(user_id,carrot_balance) values($1,1000),($2,1000),($3,1000)',[a,b,c]);
    await db.query('insert into pairings values($1,$2),($2,$1)',[a,b]);
    for(const role of ['anon','authenticated']){
      assert.equal(await value("select has_table_privilege($1,'burrow_doodles','SELECT') value",[role]),false);
      assert.equal(await value("select has_function_privilege($1,'read_burrow_doodle_v1(uuid,text,uuid,boolean)','EXECUTE') value",[role]),false);
    }
    assert.equal((await room(c)).error,'pair_changed');
    assert.equal((await room(a)).quote.price,0);
    assert.equal((await send(a,b,9,0,1)).error,'plus_required');
    assert.equal((await send(a,b,10,0)).price,0);
    assert.equal(await wallet(a),1000);
    assert.equal((await room(a)).quote.price,100);
    assert.equal((await send(a,b,11,0)).error,'price_changed');
    assert.equal(await debitCount(a),0);
    assert.equal((await send(a,b,11,100,0,'iamphoto')).wallet.balance,900);
    assert.equal(await debitCount(a),1);
    assert.equal((await send(a,b,11,100,0,'iamphoto')).wallet.balance,900);
    assert.equal((await send(a,b,11,100,0,'other','changed')).error,'idempotency_conflict');
    assert.equal(await debitCount(a),1);
    assert.equal((await room(b,uuid(10))).error,'not_found');
    assert.equal((await room(b,uuid(11))).photo,'iamphoto');
    assert.deepEqual(await room(b,uuid(11),true),{seen:true});
    assert.equal((await room(b)).items[0].unread,false);
    assert.equal((await send(a,b,10,0)).id,uuid(10),'pruning media does not prune economic receipts');
    assert.equal((await send(b,a,12,0)).price,0);
    assert.equal((await send(b,a,13,100)).price,100);
    assert.deepEqual((await room(a)).items.map(item=>item.direction).sort(),['received','sent']);
    assert.deepEqual((await room(b)).items.map(item=>item.direction).sort(),['received','sent']);

    const fakeDay='2026-11-15';
    await db.query("update burrow_doodle_receipts set local_date=$1 where sender_id=$2",[fakeDay,a]);
    const quote=(date,plus)=>value('select burrow_doodle_price_v1($1,$2,$3) value',[a,date,plus]);
    assert.equal(await quote('2026-11-15',false),100);
    assert.equal(await quote('2026-11-16',false),0);
    assert.equal(await value("select economic_date_at_v2($1,'2026-11-16T07:59:59Z')::text value",[a]),'2026-11-15');
    assert.equal(await value("select economic_date_at_v2($1,'2026-11-16T08:00:00Z')::text value",[a]),'2026-11-16');
    assert.equal(await quote('2026-11-16',true),0);
    await db.query('update profiles set plus=true where id=$1',[a]);
    assert.equal((await send(a,b,20,0,12)).price,0,'first Plus send after previous local day');
    for(let n=21;n<=25;n++)assert.equal((await send(a,b,n,100,12)).price,100);
    assert.equal((await room(a)).items.filter(item=>item.direction==='sent').length,5);
    assert.equal((await room(b)).items.filter(item=>item.direction==='received').length,1);
    assert.equal((await room(b,uuid(24))).error,'not_found');
    assert.equal((await room(a,uuid(21))).drawing.strokes[0].brush,12);
    assert.equal((await room(a,uuid(20))).error,'not_found');
    assert.equal((await room(b,uuid(25))).drawing.strokes[0].brush,12,'Free recipients can play a Plus brush');
    await db.query('update wallets set carrot_balance=50 where user_id=$1',[a]);
    const before=await debitCount(a);
    assert.equal((await send(a,b,26,100)).error,'insufficient_balance');
    assert.equal(await debitCount(a),before);
    assert.equal((await room(b,uuid(26))).error,'not_found');
    await db.query("update profiles set domain='sandbox' where id=$1",[b]);
    assert.equal((await send(a,b,27,100)).error,'economy_not_available');
    await db.query('delete from pairings where user_id=$1',[b]);
    assert.equal((await room(a,uuid(25))).error,'pair_changed');
    assert.equal(await value('select count(*)::int value from burrow_doodles'),0);
    assert.ok(await value('select count(*)::int value from burrow_doodle_receipts')>0);

    await db.exec(read('20261118000337_doodle_room_v2.sql'));
    await db.query("update profiles set domain='production',plus=false,last_active_at=now()");
    await db.query('insert into pairings values($1,$2)',[b,a]);
    await db.query('update wallets set carrot_balance=1000 where user_id=$1',[a]);
    await db.query("update burrow_doodle_receipts set local_date=local_date-60");
    const v2=(from,to,n,mode,price=0,digest=String(n))=>value(
      'select send_burrow_doodle_v2($1,$2,$3,$4,$5,$6,$7,$8) value',
      [from,to,pair,uuid(n),price,digest,JSON.stringify({version:2,mode,aspect:420,background:'#ffefaa',strokes:JSON.parse(drawing(0)).strokes}),null]);
    const room2=(user,id=null,open=false)=>value('select read_burrow_doodle_v2($1,$2,$3,$4,true) value',[user,pair,id,open]);

    assert.equal(await value("select has_function_privilege('authenticated','read_burrow_doodle_v2(uuid,text,uuid,boolean,boolean)','EXECUTE') value"),false);
    assert.equal((await room2(a)).quote.liveAvailable,true);
    assert.equal((await v2(a,b,100,'live')).price,0);
    assert.equal((await room2(a)).quote.price,0,'Live does not consume weekly still allowance');
    assert.equal((await room2(a)).quote.liveAvailable,false);
    assert.equal((await v2(a,b,101,'live',100)).error,'live_limit_reached');
    assert.equal((await v2(a,b,100,'live')).id,uuid(100));
    assert.equal((await v2(a,b,100,'live',0,'changed')).error,'idempotency_conflict');
    assert.equal(await wallet(a),1000);
    assert.equal((await room2(b,uuid(100))).drawing.mode,'live');
    assert.deepEqual(await room2(b,uuid(100),true),{seen:true});
    assert.equal((await room(b,uuid(100))).error,'not_found','Old clients never receive a v2 payload');
    assert.equal((await room(b)).items.length,0);
    assert.equal((await send(a,b,102,0)).price,0,'A 336 writer still works with the same wallet and free allowance');
    assert.equal((await room2(b,uuid(102))).drawing.version,1);
    assert.equal((await room(b,uuid(102))).drawing.version,1);
    assert.equal((await v2(a,b,103,'doodle',100)).wallet.balance,900);
    assert.equal((await room(c)).error,'pair_changed');
    assert.equal((await room2(c,uuid(103))).error,'pair_changed');

    await db.query("update burrow_doodle_receipts set local_date='2026-11-15' where command_id=$1",[uuid(100)]);
    const available=(day,plus)=>value('select burrow_doodle_live_available_v2($1,$2,$3) value',[a,day,plus]);
    assert.equal(await available('2026-11-30',false),false);
    assert.equal(await available('2026-12-01',false),true);
    assert.equal(await available('2026-11-15',true),false);
    assert.equal(await available('2026-11-16',true),true);

    await db.query("update profiles set last_active_at=now()-interval '31 days' where id=$1",[a]);
    await db.query("update burrow_doodles set sent_at=now()-interval '31 days' where id=$1",[uuid(103)]);
    assert.equal((await room2(a,uuid(103))).error,'not_found');
    assert.equal((await room2(b,uuid(103))).drawing.version,2);
    await db.query('update profiles set last_active_at=now() where id=$1',[a]);
    assert.equal((await room2(a,uuid(103))).error,'not_found','Returning before the sweep cannot revive purged access');
    assert.equal((await room2(b,uuid(103))).drawing.version,2);
    await db.query("update profiles set last_active_at=now()-interval '31 days',plus=true where id=$1",[b]);
    assert.equal(await value('select cleanup_burrow_doodle_v2() value'),0);
    assert.equal((await room2(b,uuid(103))).drawing.version,2,'Plus history remains available');
    await db.query("update profiles set plus=false where id=$1",[b]);
    assert.equal(await value('select cleanup_burrow_doodle_v2() value'),1);
    assert.equal((await room2(b,uuid(103))).error,'not_found');
    assert.equal((await v2(a,b,103,'doodle',100)).id,uuid(103),'Cleanup retains the original receipt');
    assert.equal(await wallet(a),900);

    await db.exec(read('20261121000341_doodle_delivery.sql'));
    await db.exec("update burrow_doodle_receipts set local_date=local_date-60");
    const sync=user=>value('select burrow_doodle_sync_v3($1,$2,null,null) value',[user,pair]);
    const stage=(user,n,digest='d'.repeat(64))=>value('select stage_burrow_doodle_v3($1,$2,$3) value',[user,uuid(n),digest]);
    const send3=(n,mode='drawing',duration=0,digest='d'.repeat(64))=>value(
      'select send_burrow_doodle_v3($1,$2,$3,$4,$5,$6,$7,false,false) value',[a,b,pair,uuid(n),digest,mode,duration]);
    const deliver=(user,n,action)=>value('select read_burrow_doodle_delivery_v3($1,$2,$3,$4) value',[user,pair,uuid(n),action]);
    assert.equal((await sync(a)).quote.drawingRemaining,5);
    assert.equal((await sync(b)).quote.drawingRemaining,5);
    for(let n=301;n<=305;n++){
      assert.match((await stage(a,n)).path,/\.json$/);
      assert.equal((await send3(n)).id,uuid(n));
    }
    assert.equal((await send3(301)).id,uuid(301),'Retry returns the committed receipt');
    assert.equal((await send3(301,'drawing',0,'e'.repeat(64))).error,'idempotency_conflict');
    assert.equal((await send3(306)).error,'doodle_limit_reached');
    await assert.rejects(v2(a,b,307,'doodle',0),/doodle_limit_reached/);
    assert.equal((await room2(a)).quote.price,0);
    assert.equal(await wallet(a),900);
    await stage(a,310);
    assert.equal((await send3(310,'replay',30_001)).error,'doodle_too_long');
    assert.equal((await send3(310,'replay',30_000)).id,uuid(310));
    assert.equal((await send3(311,'replay',20)).error,'doodle_limit_reached');
    assert.equal((await sync(b)).items.length,6);
    assert.equal((await deliver(c,301,'read')).error,'pair_changed');
    assert.equal((await deliver(a,301,'read')).error,'not_found');
    const downloaded=await deliver(b,301,'read');
    assert.ok(downloaded.path);
    assert.deepEqual(await deliver(b,301,'downloaded'),{downloaded:true});
    assert.deepEqual(await deliver(b,301,'downloaded'),{downloaded:true});
    assert.equal((await deliver(b,301,'read')).error,'not_found');
    assert.equal((await sync(b)).items.length,5);
    const due=await value('select collect_doodle_objects_v3() value');
    assert.deepEqual(due,[downloaded.path]);
    assert.equal(await value('select finish_doodle_objects_v3($1) value',[due]),1);
    assert.equal((await send3(301)).id,uuid(301));
    await db.query('delete from pairings where user_id=$1',[b]);
    assert.equal((await deliver(b,302,'read')).error,'pair_changed');
    assert.equal((await value('select collect_doodle_objects_v3() value')).length,5);

    await db.exec(`
      create table store_subscription_states(user_id uuid,environment text,snapshot jsonb);
      create schema auth;
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      create table subscriptions(user_id uuid,plan text,status text,current_period_end timestamptz,
        store_environment text,apple_original_transaction_id text,google_purchase_token text);
      create function economic_domain_v1(a uuid) returns text language sql as $$select domain from profiles where id=a$$;
      create function same_economic_domain_v1(a uuid,b uuid) returns boolean language sql as $$
        select economic_domain_v1(a)=economic_domain_v1(b)
      $$;
      create function has_own_active_plus(a uuid) returns boolean language sql as $$
        select exists(select 1 from subscriptions where user_id=a and plan='plus'
          and status in ('active','cancelled') and current_period_end>now())
      $$;
      create or replace function burrow_has_plus_v1(a uuid) returns boolean language sql as $$
        select has_own_active_plus(a) or exists(select 1 from pairings p
          where p.user_id=a and can_read_burrow_pair(a,p.partner_user_id) and has_own_active_plus(p.partner_user_id))
      $$;
    `);
    await db.exec(read('20261121000342_doodle_backups.sql'));
    await db.exec(read('20261121000343_doodle_live.sql'));
    await db.query('insert into pairings values($1,$2)',[b,a]);
    await db.query("insert into subscriptions(user_id,plan,status,current_period_end) values($1,'plus','cancelled',now()+interval '5 days')",[a]);
    await db.exec('update burrow_doodle_receipts set local_date=local_date-60');
    const backup=(user,action,n=null)=>value('select burrow_doodle_backup_v3($1,$2,$3,null,null,null,null) value',[user,n===null?null:uuid(n),action]);
    assert.equal((await sync(b)).quote.plus,true);
    assert.equal((await sync(a)).quote.drawingRemaining,10);
    assert.equal((await sync(a)).quote.canDrawLive,true);
    await stage(a,315);
    await send3(315);
    assert.equal((await backup(a,'list')).access.saving,true,'cancel only disables auto-renew');
    assert.equal((await backup(a,'list')).items[0].id,uuid(315));
    assert.equal((await backup(b,'list')).items[0].id,uuid(315));
    assert.equal((await backup(c,'read',315)).error,'not_found');
    assert.equal((await deliver(b,315,'downloaded')).downloaded,true);
    assert.ok(!(await value('select collect_doodle_objects_v3() value')).includes((await backup(a,'read',315)).path),
      'one physical file is retained by both owners');
    assert.equal((await backup(a,'delete',315)).deleted,true);
    assert.equal((await backup(a,'check',315)).excluded,true);
    assert.ok((await backup(b,'read',315)).path);

    const seat=(user)=>user===a?uuid(501):uuid(502);
    const live=(user,action,n=400,payload=null)=>value('select doodle_live_command_v3($1,$2,$3,$4,$5,$6) value',
      [user,pair,seat(user),uuid(n),action,payload]);
    const board=JSON.stringify({aspect:500,background:'#ffefaa',template:'pink',photo:null});
    const first=JSON.stringify({brush:0,color:'#ff5588',width:4,seed:123,points:[[200,300,0]]});
    assert.equal((await live(a,'invite',400,board)).error,'doodle_room_inactive');
    await live(a,'ping');
    assert.equal((await live(a,'invite',400,board)).phase,'invited');
    assert.equal((await live(a,'first',400,first)).error,'doodle_partner_inactive');
    assert.equal((await sync(a)).quote.replayRemaining,1,'unjoined invite never consumes an allowance');
    await live(b,'ping');
    assert.equal((await live(b,'join')).phase,'joined');
    assert.equal((await live(a,'first',400,first)).error,'doodle_live_not_ready');
    await stage(a,316);
    await assert.rejects(send3(316,'replay',10_000),/doodle_live_reserved/);
    assert.equal((await live(b,'ready')).phase,'ready');
    assert.equal((await live(a,'first',400,first)).phase,'first');
    assert.equal((await sync(a)).quote.replayRemaining,1);
    assert.equal((await live(c,'ack')).error,'pair_changed');
    assert.equal((await live(b,'ack')).phase,'active');
    assert.equal((await live(b,'ack')).phase,'active');
    assert.equal((await sync(a)).quote.replayRemaining,0);
    assert.equal((await sync(a)).quote.drawingRemaining,9,'Live and Replay do not debit Drawing');
    assert.equal(await value("select count(*)::int value from burrow_doodle_receipts where command_id=$1",[uuid(400)]),1);
    assert.equal((await deliver(a,400,'receipt')).receipt,null,'first-ink allowance is distinct from an archived Replay');
    await live(b,'leave');
    assert.equal((await live(a,'ping')).session.peerReady,false);
    await live(b,'ping');
    assert.equal((await live(a,'ping')).session.peerReady,true);
    await stage(a,400);
    const finish=()=>value('select finish_doodle_live_v3($1,$2,$3,$4,false) value',[a,pair,uuid(400),'d'.repeat(64)]);
    assert.equal((await finish()).id,uuid(400));
    assert.equal((await finish()).id,uuid(400));
    assert.equal((await send3(316,'replay',10_000)).error,'doodle_limit_reached');
    assert.equal((await deliver(b,400,'read')).mode,'live');
    await deliver(b,400,'downloaded');
    assert.equal((await deliver(a,400,'receipt')).receipt.id,uuid(400));
    assert.equal((await deliver(b,400,'receipt')).receipt,null,'only the author may read the sent receipt');

    await db.exec(`create schema realtime;
      create table realtime.messages(extension text);
      alter table realtime.messages enable row level security;
      insert into realtime.messages values('broadcast');
      grant usage on schema realtime to authenticated;
      grant select,insert on realtime.messages to authenticated;
      create function realtime.topic() returns text language sql stable as $$select current_setting('test.topic')$$;
      create table realtime.test_messages(payload jsonb,event text,topic text);
      create function realtime.send(jsonb,text,text,boolean) returns void language sql as
        $$insert into realtime.test_messages values($1,$2,$3)$$;`);
    await db.exec(read('20261122000344_doodle_real_time.sql'));
    await db.exec('update burrow_doodle_receipts set local_date=local_date-60');
    const together=(user,action,n=701,body=null)=>value(
      'select doodle_together_command_v1($1,$2,$3,$4,$5,$6) value',
      [user,pair,user===a&&n!==701?uuid(n+100):seat(user),uuid(n),action,body]);
    assert.equal((await together(a,'enter')).peerPresent,false);
    assert.equal((await together(a,'ready')).phase,'waiting');
    assert.equal((await together(a,'leave')).phase,'finished','no partner arrives before cancellation');
    assert.equal((await sync(a)).quote.replayRemaining,1);
    assert.equal((await together(a,'enter',704)).phase,'waiting');
    const real=(user,action,body=null)=>together(user,action,704,body);
    const canConnect=async user=>{
      await value("select set_config('request.jwt.claim.sub',$1,false) value",[user]);
      return value('select doodle_together_topic_v1($1) value',['doodle-together:'+uuid(704)]);
    };
    assert.equal(await canConnect(a),true);
    assert.equal(await canConnect(b),false,'partner must opt in before receiving shared ink');
    assert.equal(await canConnect(c),false);
    assert.equal((await together(c,'enter')).error,'pair_changed');
    assert.equal((await together(b,'enter',702)).id,uuid(704),'two independent starts share the first session');
    assert.equal(await canConnect(b),true);
    await real(a,'ready');
    assert.equal((await real(b,'ready')).phase,'drawing');
    assert.equal((await sync(a)).quote.replayRemaining,1);
    assert.equal((await sync(b)).quote.replayRemaining,1);
    await real(b,'first',JSON.stringify({seed:123}));
    assert.equal((await real(a,'ack',JSON.stringify({seed:124}))).error,'doodle_live_not_ready');
    assert.equal((await real(a,'ack',JSON.stringify({seed:123}))).charged,true);
    assert.equal((await real(a,'ack',JSON.stringify({seed:123}))).charged,true);
    assert.equal((await sync(a)).quote.replayRemaining,0);
    assert.equal((await sync(b)).quote.replayRemaining,0);
    assert.equal(await value('select count(*)::int value from burrow_doodle_receipts where command_id=$1',[uuid(704)]),2);
    assert.equal((await real(b,'leave')).phase,'drawing');
    assert.equal((await real(a,'ping')).ready,false);
    assert.equal((await real(b,'ready')).ready,true);
    const final=JSON.stringify([JSON.parse(first)]);
    assert.equal((await real(a,'finish',final)).phase,'finishing');
    const done=await real(b,'finish','[]');
    assert.equal(done.phase,'finished');
    assert.deepEqual(done.peerFinal,JSON.parse(final));
    assert.deepEqual((await real(a,'ping')).peerFinal,[]);
    assert.equal(await canConnect(a),false,'finished ink channels cannot reopen');
    assert.equal((await deliver(a,704,'receipt')).receipt,null,'Real Time does not create a Replay delivery');
    assert.equal((await together(a,'enter',703)).error,'doodle_limit_reached');

    await db.exec(read('20261201000365_doodle_time_budget.sql'));
    await db.exec(read('20261201000366_doodle_invitations.sql'));
    await db.exec(read('20261202000370_doodle_replay_floor.sql'));
    const budget=user=>value('select burrow_doodle_sync_budget($1,$2) value',[user,pair]);
    assert.equal((await budget(a)).quote.replayMillis,0,'legacy charge still covers the current day');
    await db.exec("update burrow_doodle_receipts set local_date=local_date-60");
    assert.equal((await budget(a)).quote.replayMillis,120000,'older V3 partner can read two minutes');
    await budget(b);
    assert.equal((await budget(a)).quote.replayMillis,300000);
    await stage(a,801);
    assert.equal((await send3(801,'replay',300000)).id,uuid(801));
    assert.equal((await send3(801,'replay',300000)).id,uuid(801));
    const left=user=>value('select doodle_budget_left_ms($1,economic_date_at_v2($1),true) value',[user]);
    assert.equal(await left(a),1200000,'five minutes uses 100 of 500 points once');
    const meterSeat=user=>user===a?uuid(802):uuid(803);
    const metered=(user,action,body=null)=>value('select doodle_together_command_v1($1,$2,$3,$4,$5,$6) value',
      [user,pair,meterSeat(user),uuid(804),action,body]);
    const setup={setup:{revision:1,clock:false,strokes:[]}};
    await metered(a,'enter',{budget:true});
    const invitation=(user,id=null,seat=null)=>value('select doodle_invitation_v1($1,$2,$3,$4) value',[user,pair,id,seat]);
    assert.equal((await invitation(a)).invite,null);
    assert.equal((await invitation(b)).invite.id,uuid(804));
    assert.equal((await invitation(b,uuid(888),meterSeat(b))).error,'doodle_live_ended');
    assert.equal((await invitation(b,uuid(804),meterSeat(b))).metered,true);
    assert.equal((await invitation(b,uuid(804),meterSeat(b))).id,uuid(804));
    assert.equal((await invitation(b)).invite,null);
    await metered(a,'ready',setup);await metered(b,'ready',setup);
    const inkTopic='doodle-ink:'+uuid(804);
    await value("select set_config('test.topic',$1,false) value",[inkTopic]);
    for(const [account,expected] of [[a,1],[b,1],[c,0]]){
      await value("select set_config('request.jwt.claim.sub',$1,false) value",[account]);
      await db.exec('set role authenticated');
      assert.equal(await value('select count(*)::int value from realtime.messages'),expected);
      await assert.rejects(db.exec("insert into realtime.messages values('broadcast')"),/row-level security/);
      await db.exec('reset role');
    }
    const frame=(seq)=>({kind:'batch',seq,deltas:[{index:seq-1,offset:0,stroke:JSON.parse(first)}]});
    const publish=(user,seq,data=frame(seq))=>value('select doodle_publish_batch($1,$2,$3,$4,$5,$6) value',
      [user,pair,meterSeat(user),uuid(804),seq,data]);
    assert.equal((await publish(a,1)).seq,1);
    assert.equal((await publish(a,1)).seq,1);
    assert.equal((await publish(a,1,{...frame(1),deltas:[]})).error,'idempotency_conflict');
    assert.equal(await left(a),1197000);
    assert.equal(await left(b),1500000,'receiving ink is free');
    assert.equal(await value("select count(*)::int value from realtime.test_messages where event='doodle-budget-ink'"),1);
    await db.exec("update burrow_doodle_together_v1 set low_until=now()-interval '30 seconds',high_until=now()-interval '30 seconds' where id='"+uuid(804)+"'");
    assert.equal((await publish(a,2)).error,'doodle_partner_inactive');
    await metered(a,'wake');await metered(b,'ready',setup);
    assert.deepEqual((await metered(b,'recover')).recovery.frames,[frame(1)]);
    assert.equal(await left(a),1197000,'wake and recovery are free');
    await db.query('update doodle_batch_usage set batches=399 where owner_id=$1',[a]);
    assert.equal((await publish(a,2)).canContinue,false);
    assert.equal((await publish(a,2)).canContinue,false);
    assert.equal((await publish(a,3)).error,'doodle_limit_reached');
    assert.equal((await publish(b,1)).canContinue,true);
    assert.equal((await budget(a)).quote.togetherAvailable,false);
    assert.equal((await budget(b)).quote.drawingRemaining,10);
    await metered(a,'finish',[]);
    assert.equal((await publish(b,2)).seq,2,'peer can flush while closing');
    assert.equal((await publish(a,3)).error,'doodle_live_ended');
    await metered(b,'finish',[]);
    await db.exec(read('20261202000371_doodle_peer_exit.sql'));
    await db.exec(read('20261202000372_doodle_peer_sequence.sql'));
    await db.exec('begin');
    await db.exec('delete from doodle_batch_usage');
    const command371=(user,seat,id,action,body=null)=>value(
      'select doodle_together_command_v1($1,$2,$3,$4,$5,$6) value',[user,pair,uuid(seat),uuid(id),action,body]);
    await command371(a,910,912,'enter',{budget:true});
    await invitation(b,uuid(912),uuid(911));
    await command371(a,910,912,'ready',setup);await command371(b,911,912,'ready',setup);
    const ink371=JSON.parse(first);
    const sent=await value('select doodle_publish_batch($1,$2,$3,$4,1,$5) value',[a,pair,uuid(910),uuid(912),frame(1)]);
    assert.equal(sent.seq,1);assert.equal((await command371(b,911,912,'ping')).peerSeq,1);
    await command371(a,910,912,'finish',[ink371]);
    const solitary=await command371(b,911,912,'ping');
    assert.equal(solitary.peerExited,true);assert.deepEqual(solitary.peerFinal,[ink371]);
    const remaining=await left(b);
    const late=await value('select doodle_publish_batch($1,$2,$3,$4,1,$5) value',[b,pair,uuid(911),uuid(912),frame(1)]);
    assert.equal(late.error,'doodle_live_ended');assert.equal(await left(b),remaining);
    await command371(b,911,912,'finish',[]);
    await command371(a,913,914,'enter',{budget:true});
    await invitation(b,uuid(914),uuid(911));
    await command371(a,913,914,'ready',setup);await command371(b,911,914,'ready',setup);
    assert.deepEqual((await command371(a,913,914,'recover')).restored,{author:a,strokes:[ink371]});
    assert.equal(await left(b),remaining);
    await command371(a,913,914,'finish',[ink371]);await command371(b,911,914,'finish',[]);
    await command371(a,915,917,'enter',{budget:true});await invitation(b,uuid(917),uuid(916));
    await command371(a,915,917,'ready',setup);await command371(b,916,917,'ready',setup);
    assert.equal((await command371(a,915,917,'recover')).restored,undefined,'two new seats open a fresh session');
    await db.exec('rollback');
    await db.exec("update burrow_doodle_receipts set local_date=local_date-8; update subscriptions set status='expired'");
    assert.equal((await budget(a)).quote.replayMillis,300000);
    for(const plus of [false,true]){
      await db.exec('begin');
      if(plus){
        await db.exec("update subscriptions set status='active'");
        await db.query('update doodle_batch_usage set batches=400 where owner_id=$1',[a]);
      }
      for(const [id,duration,limit] of [[830,190000,120000],[831,50000,120000],[832,120000,0]]){
        await stage(a,id);
        assert.equal((await send3(id,'replay',duration)).id,uuid(id));
        assert.equal((await send3(id,'replay',duration)).id,uuid(id));
        assert.equal((await budget(a)).quote.replayMillis,limit);
      }
      assert.equal(await value('select replay_ms value from burrow_doodle_receipts where command_id=$1',[uuid(832)]),60000);
      await db.exec('rollback');
    }
    await stage(a,811);await stage(a,812);
    assert.equal((await send3(811,'replay',10001)).id,uuid(811));
    assert.equal((await send3(811,'replay',10001)).id,uuid(811));
    assert.equal((await budget(a)).quote.replayMillis,289999);
    assert.equal((await send3(812,'replay',290000)).error,'doodle_limit_reached');
    assert.equal((await budget(a)).quote.replayMillis,289999,'unsent work consumes nothing');
    assert.equal((await send3(812,'replay',289999)).id,uuid(812));
    assert.equal((await budget(a)).quote.replayMillis,0);
    await db.exec("update burrow_doodle_receipts set local_date=local_date-7; update subscriptions set status='active'");

    await db.exec('begin');
    for(let i=901;i<=910;i++){
      await stage(a,i);
      assert.equal((await send3(i,'replay',1000)).id,uuid(i));
    }
    assert.equal((await send3(910,'replay',1000)).id,uuid(910));
    assert.equal((await budget(a)).quote.replayMillis,0);
    assert.equal((await budget(a)).quote.togetherAvailable,true,'10 short messages only exhaust the message count');
    assert.equal((await send3(911,'replay',1000)).error,'doodle_limit_reached');
    const resume=(user,action,params)=>value('select doodle_together_command_v1($1,$2,$3,$4,$5,$6) value',
      [user,pair,user===a?uuid(971):uuid(972),uuid(970),action,params]);
    await resume(a,'enter',{budget:true});await resume(b,'enter',{budget:true});
    await resume(a,'ready',setup);
    assert.equal((await resume(b,'ready',setup)).phase,'drawing');
    const afterTen=await value('select doodle_publish_batch($1,$2,$3,$4,$5,$6) value',
      [a,pair,uuid(971),uuid(970),1,frame(1)]);
    assert.equal(afterTen.canContinue,true,'author can actually draw after sending the tenth clip');
    await db.exec('rollback');

    const expiredAt=await value("select (now()-interval '1 day')::text value");
    await db.query('update subscriptions set current_period_end=$1 where user_id=$2',[expiredAt,a]);
    await db.query('update burrow_doodle_backup_access_v3 set verified_end=$1',[expiredAt]);
    const grace=(await backup(b,'list')).access;
    assert.equal(grace.saving,false);
    assert.equal(grace.readable,true);
    assert.ok(Math.abs(Date.parse(grace.graceUntil)-Date.parse(expiredAt)-30*86_400_000)<1_000);
    assert.ok((await backup(b,'read',400)).path);
    await db.query("update subscriptions set status='active',current_period_end=now()+interval '5 days' where user_id=$1",[a]);
    assert.equal((await backup(b,'list')).access.generation,grace.generation);
    await db.query('delete from pairings where user_id=$1',[b]);
    assert.equal((await backup(b,'list')).access.saving,false);
    assert.ok((await backup(b,'read',400)).path,'already downloaded archive survives the relationship');
    await db.query("update burrow_doodle_backup_access_v3 set grace_end=now()-interval '1 second' where user_id=$1",[b]);
    assert.equal((await backup(b,'read',400)).error,'not_found');
    assert.ok((await backup(a,'read',400)).path,'one owner losing access must not delete the other owner copy');
  }finally{await db.close();}
});
