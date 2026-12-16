const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require(process.env.BURROW_PGLITE_MODULE ?? '@electric-sql/pglite');

const read = name => fs.readFileSync('supabase/migrations/' + name, 'utf8');
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [a, b, outsider] = [1, 2, 3].map(uid);
const pair = 'a'.repeat(32);
const otherPair = 'b'.repeat(32);
const pass = [false, false, false, false, false];
const first = [true, false, false, false, false];
const second = [false, true, false, false, false];

async function loadFixture(db) {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
    $$;
    create table profiles(id uuid primary key, display_name text, timezone_name text, games boolean default true, since timestamptz);
    create table pairings(user_id uuid primary key,partner_user_id uuid,revision text not null,created_at timestamptz default now());
    create table wallets(user_id uuid primary key,carrot_balance int default 0,version bigint default 0,updated_at timestamptz);
    create table device_push_tokens(id uuid primary key);
    create table notification_outbox(recipient_user_id uuid,event_type text,event_key text,payload jsonb,
      expires_at timestamptz,created_at timestamptz default clock_timestamp(),unique(recipient_user_id,event_key));
    create function burrow_pair_version_v1(a uuid,b uuid) returns text language sql as $$
      select revision from pairings where user_id=a and partner_user_id=b
    $$;
    create function burrow_pair_economy_allowed_v1(a uuid,b uuid) returns boolean language sql as $$select true$$;
    create function notification_category_enabled_v1(a uuid,event text) returns boolean language sql as $$
      select event='game_invite' and games from profiles where id=a
    $$;
    create function notification_event_since_v1(a uuid,event text) returns timestamptz language sql as $$
      select since from profiles where id=a and event='game_invite'
    $$;
  `);
  const foundation = read('20260920000116_app_major_update_foundation.sql');
  await db.exec(foundation.slice(foundation.indexOf('create or replace function public.can_read_burrow_pair'),
    foundation.indexOf('-- ---- Versioned, replaceable content')));
  await db.exec(foundation.slice(foundation.indexOf('create table if not exists public.currency_ledger'),
    foundation.indexOf('create table if not exists public.user_inventory')));
  const relation = read('20261014000233_burrow_repair_history_isolation.sql');
  await db.exec(relation.slice(relation.indexOf('create function public.burrow_relation_started_at_v1'),
    relation.indexOf('create function public.stamp_burrow_relation_row_v1')));
  const wallet = read('20260920000139_burrow_coin_purchases.sql');
  const start = wallet.indexOf('create or replace function public.change_carrot_balance_v1');
  await db.exec(wallet.slice(start, wallet.indexOf('end;\n$$;', start) + 'end;\n$$;'.length));
  await db.exec(read('20261120000339_burrow_date_ideas.sql'));
  await db.query("insert into profiles(id,display_name,timezone_name) values($1,'Alex','America/Los_Angeles'),($2,'Sam','Asia/Shanghai'),($3,'Third','UTC')", [a, b, outsider]);
  await db.query('insert into pairings values($1,$2,$3),($2,$1,$3)', [a, b, pair]);
  await db.query('insert into wallets(user_id,carrot_balance) values($1,100),($2,100),($3,100)', [a, b, outsider]);
}

test('Date Ideas daily decks, delayed submission, rewards, notifications and current-pair isolation', async () => {
  const db = new PGlite();
  try {
    await loadFixture(db);
    const readValue = async (sql, params = []) => (await db.query(sql, params)).rows[0].value;
    const request = (owner, action, body = {}, version = pair) =>
      readValue('select burrow_date_ideas_v1($1,$2,$3,$4) value', [owner, version, action, JSON.stringify(body)]);
    const submit = (owner, id, votes) => request(owner, 'submit', { id, votes });
    const push = (owner, kind, id) => readValue(`select date_ideas_push_context_v1($1,$2,
      jsonb_build_object('roundId',$3::text,'pairVersion',$4::text,'_queuedAt',now())) value`, [owner, kind, id, pair]);
    const balance = owner => readValue('select carrot_balance value from wallets where user_id=$1', [owner]);
    const queueCount = () => readValue('select count(*)::int value from notification_outbox');
    const rotate = id => db.query(`update date_ideas_rounds set day=day-1 where id=$1`, [id]);

    assert.equal(await readValue('select count(*)::int value from date_ideas_catalog'), 20);
    for (const role of ['anon', 'authenticated']) {
      assert.equal(await readValue("select has_table_privilege($1,'date_ideas_rounds','SELECT') value", [role]), false);
      assert.equal(await readValue("select has_function_privilege($1,'burrow_date_ideas_v1(uuid,text,text,jsonb)','EXECUTE') value", [role]), false);
    }
    assert.equal((await request(outsider, 'today')).error, 'pair_changed');
    const { round } = await request(a, 'today');
    assert.equal(round.cards.length, 5);
    assert.equal(new Set(round.cards.map(card => card.id)).size, 5);
    assert.deepEqual((await request(b, 'today')).round, round);
    assert.equal(await readValue('select zone value from date_ideas_calendars'), 'America/Los_Angeles');
    assert.ok(Date.parse(round.expiresAt) > Date.parse(round.turnoverAt));
    assert.equal((await submit(a, round.id, [1, false, true, true, true])).error, 'invalid_request');
    const waiting = await submit(a, round.id, first);
    assert.equal(waiting.settled, false);
    assert.equal(waiting.partnerPicks, null);
    const reader = await request(b, 'round', { id: round.id });
    assert.equal(reader.partnerSubmitted, true);
    assert.equal(reader.partnerPicks, null);
    assert.equal((await request(b, 'seen', { id: round.id })).error, 'result_not_ready');
    assert.equal((await push(b, 'date_ideas_invite', round.id)).allowed, true);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [outsider]);
    assert.equal((await push(b, 'date_ideas_invite', round.id)).allowed, true);
    await db.query("select set_config('request.jwt.claim.sub','',false)");
    await db.query('delete from pairings where user_id=$1', [b]);
    assert.equal((await push(b, 'date_ideas_invite', round.id)).allowed, false);
    assert.equal((await push(null, 'date_ideas_invite', round.id)).allowed, false);
    await db.query('insert into pairings(user_id,partner_user_id,revision) values($1,$2,$3)', [b, a, pair]);
    await db.query('update profiles set games=false where id=$1', [b]);
    assert.equal((await push(b, 'date_ideas_invite', round.id)).allowed, false);
    await db.query("update profiles set games=true,since=now()+interval '1 day' where id=$1", [b]);
    assert.equal((await push(b, 'date_ideas_invite', round.id)).allowed, false);
    assert.equal(await balance(a), 100);
    await rotate(round.id);
    const today = await request(a, 'today');
    assert.notEqual(today.round.id, round.id);
    assert.equal(today.earlier[0].id, round.id);
    const result = await submit(b, round.id, first);
    assert.deepEqual(result.partnerPicks, [round.cards[0].id]);
    assert.equal(result.coins, 10);
    assert.equal((await submit(b, round.id, first)).coins, 10);
    assert.equal((await submit(b, round.id, pass)).error, 'choices_already_submitted');
    assert.equal(await balance(a), 110);
    assert.equal(await balance(b), 110);
    assert.equal(await queueCount(), 2);
    assert.equal((await push(b, 'date_ideas_invite', round.id)).allowed, false);
    assert.equal((await push(a, 'date_ideas_result', round.id)).allowed, true);
    assert.equal((await request(a, 'seen', { id: round.id })).seen, true);
    assert.equal((await push(a, 'date_ideas_result', round.id)).allowed, false);
    const list = await request(a, 'list', { done: false });
    assert.equal(list.todoCount, 1);
    assert.equal(list.items[0].body, round.cards[0].body);
    const { id, version } = list.items[0];
    const done = { id, version, key: uid(11) };
    assert.equal((await request(b, 'done', done)).coins, 5);
    assert.equal((await request(b, 'done', done)).coins, 5);
    assert.equal((await request(a, 'done', { ...done, key: uid(12) })).error, 'idea_changed');
    assert.equal((await request(b, 'reschedule', { id, version: 2, key: uid(13) })).coins, 0);
    assert.equal((await request(a, 'done', { id, version: 3, key: uid(14) })).coins, 0);
    assert.equal(await balance(a), 115);
    assert.equal(await balance(b), 115);
    assert.equal(await queueCount(), 2);
    assert.equal((await request(b, 'list', { done: true })).doneCount, 1);
    const current = today.round;
    await submit(a, current.id, pass);
    assert.equal((await submit(b, current.id, pass)).coins, 10);
    assert.equal(await balance(a), 125);
    assert.equal((await request(b, 'list', { done: true })).doneCount, 1);
    await db.query('delete from date_ideas_rounds where id=$1', [current.id]);
    const { round: split } = await request(a, 'today');
    await submit(a, split.id, first);
    const different = await submit(b, split.id, second);
    assert.equal(different.coins, 5);
    assert.deepEqual(different.partnerPicks, [split.cards[0].id]);
    assert.equal(await balance(a), 130);
    assert.equal((await request(b, 'list', { done: false })).todoCount, 0);

    await db.query('update date_ideas_rounds set day=day-3 where id=$1', [split.id]);
    const { round: pending } = await request(a, 'today');
    await db.query("update date_ideas_rounds set day=day-2,expires_at=now()-interval '1 minute' where id=$1", [pending.id]);
    assert.equal((await submit(a, pending.id, first)).error, 'round_expired');
    assert.equal((await request(a, 'today')).earlier.some(entry => entry.id === pending.id), false);
    await db.query('delete from date_ideas_rounds where id=$1', [(await request(a, 'today')).round.id]);
    await db.query('update date_ideas_rounds set day=day+3 where id=$1', [split.id]);
    await db.query('update pairings set revision=$1', [otherPair]);
    assert.equal((await request(a, 'round', { id: round.id })).error, 'pair_changed');
    assert.equal((await request(a, 'round', { id: round.id }, otherPair)).error, 'round_not_found');
    assert.equal((await request(a, 'list', { done: true }, otherPair)).doneCount, 0);
    const fresh = (await request(a, 'today', {}, otherPair)).round.id;
    await request(a, 'submit', { id: fresh, votes: first }, otherPair);
    assert.equal((await request(b, 'submit', { id: fresh, votes: first }, otherPair)).coins, 0);
    assert.equal(await balance(a), 130);
    assert.equal(await balance(outsider), 100);
  } finally { await db.close(); }
});

test('340 keeps a shared incomplete deck across midnight and rotates after the settlement day', async () => {
  const db = new PGlite();
  try {
    await loadFixture(db);
    const rpc = async (owner, action, input = {}) => (await db.query(
      'select burrow_date_ideas_v1($1,$2,$3,$4) value', [owner, pair, action, JSON.stringify(input)],
    )).rows[0].value;
    const old = (await rpc(a, 'today')).round;
    await db.exec(read('20261120000340_date_ideas_carry_over.sql'));
    const adopted = (await rpc(a, 'today')).round;
    assert.equal(adopted.id, old.id);
    assert.deepEqual(adopted.cards, old.cards);
    await db.query("update date_ideas_rounds set day=day-3,turnover_at=now()-interval '2 days' where id=$1", [old.id]);
    const acrossMidnight = (await rpc(b, 'today')).round;
    assert.equal(acrossMidnight.id, old.id);
    assert.equal(acrossMidnight.expired, false);
    assert.ok(Date.parse(acrossMidnight.turnoverAt) > Date.now());
    await rpc(a, 'submit', { id: old.id, votes: first });
    assert.equal((await rpc(b, 'today')).round.id, old.id);
    const settled = await rpc(b, 'submit', { id: old.id, votes: first });
    assert.equal(settled.coins, 10);
    assert.equal((await rpc(a, 'today')).round.id, old.id);
    assert.equal((await rpc(b, 'submit', { id: old.id, votes: first })).coins, 10);
    const item = (await rpc(a, 'list', { done: false })).items[0];
    assert.ok(Number.isFinite(Date.parse(item.createdAt)));
    await db.query("update date_ideas_rounds set settled_at=now()-interval '2 days' where id=$1", [old.id]);
    const fresh = (await rpc(a, 'today')).round;
    assert.notEqual(fresh.id, old.id);
    assert.notDeepEqual(fresh.cards, old.cards);
    assert.equal((await rpc(b, 'today')).round.id, fresh.id);
    assert.equal((await rpc(a, 'round', { id: old.id })).settled, true);
    const grants = (await db.query("select count(*)::integer as count from currency_ledger where reason='date_ideas_round'")).rows[0];
    assert.equal(grants.count, 2);
  } finally { await db.close(); }
});

test('358 scopes settings and both workbook cursors to one pairing and preserves issued rounds', async () => {
  const db = new PGlite();
  try {
    await loadFixture(db);
    await db.exec(read('20261120000340_date_ideas_carry_over.sql'));
    const rpc = async (owner, action, input = {}, revision = pair) => (await db.query(
      'select burrow_date_ideas_v1($1,$2,$3,$4) value', [owner, revision, action, JSON.stringify(input)],
    )).rows[0].value;
    const legacy = (await rpc(a, 'today')).round;
    await db.exec(read('20261126000358_date_ideas_tracks.sql'));
    const today = owner => rpc(owner, 'today', { deckVersion: 2 });
    const set = (owner, mode, version, key) => rpc(owner, 'mode', { id: uid(key), mode, version });
    const age = async id => {
      // Make room for the next simulated day without colliding with earlier fixtures.
      await db.query("update date_ideas_rounds set day=(select min(day)-1 from date_ideas_rounds),settled_at=now()-interval '30 hours' where id=$1", [id]);
    };
    const advance = async round => {
      const votes = round.cards.map((_, i) => i === 0);
      await rpc(a, 'submit', { id: round.id, votes });
      assert.equal((await rpc(b, 'submit', { id: round.id, votes })).settled, true);
      assert.equal((await today(b)).round.id, round.id);
      await age(round.id);
      return (await today(a)).round;
    };
    const catalogue = (await db.query('select mode,count(*)::int n,count(distinct group_no)::int groups from date_ideas_group_cards group by mode')).rows;
    assert.equal(catalogue.length, 2);
    assert.ok(catalogue.every(track => track.n === 300 && track.groups === 100));
    assert.equal((await today(b)).round, null);
    assert.equal((await set(outsider, 'often', 0, 20)).error, 'pair_changed');
    const [firstChoice, concurrent] = await Promise.all([set(a, 'often', 0, 21), set(b, 'ldr', 0, 22)]);
    assert.deepEqual(firstChoice, { mode: 'often', revision: 1 });
    assert.equal(concurrent.error, 'mode_changed');
    assert.equal((await today(b)).mode, 'often');
    assert.deepEqual((await today(a)).round.cards, legacy.cards);
    assert.equal((await rpc(b, 'today')).round.id, legacy.id);
    const group1 = await advance(legacy);
    assert.deepEqual(group1.cards.map(card => card.id), ['often-1-1', 'often-1-2', 'often-1-3']);
    assert.equal((await rpc(b, 'today')).error, 'client_upgrade_required');
    assert.equal((await rpc(b, 'submit', { id: group1.id, votes: pass })).error, 'invalid_request');
    await rpc(a, 'submit', { id: group1.id, votes: [true, false, false] });
    await db.query("update date_ideas_rounds set day=day-7, turnover_at=now()-interval '6 days' where id=$1", [group1.id]);
    assert.equal((await set(b, 'ldr', 1, 23)).revision, 2);
    assert.deepEqual(await set(a, 'often', 0, 21), firstChoice);
    assert.equal((await today(a)).mode, 'ldr');
    assert.deepEqual((await today(b)).round.cards, group1.cards);
    const result = await rpc(b, 'submit', { id: group1.id, votes: [true, true, false] });
    assert.equal(result.settled, true);
    assert.deepEqual(result.partnerPicks, ['often-1-1']);
    assert.ok((await rpc(a, 'list', { done: false })).items.some(item => item.body === group1.cards[0].body));
    await age(group1.id);
    const [left, right] = await Promise.all([today(b), today(a)]);
    assert.equal(left.round.id, right.round.id);
    assert.equal(left.round.cards[0].id, 'ldr-1-1');
    assert.equal((await set(a, 'often', 2, 24)).mode, 'often');
    const second = await advance(left.round);
    assert.equal(second.cards[0].id, 'often-2-1');
    await db.exec('update date_ideas_tracks set next_ldr=100');
    assert.equal((await set(b, 'ldr', 3, 25)).mode, 'ldr');
    const last = await advance(second);
    assert.equal(last.cards[2].id, 'ldr-100-3');
    const wrapped = await advance(last);
    assert.deepEqual(wrapped.cards, left.round.cards);
    const beforeRepeat = await rpc(a, 'list', { done: false });
    await advance(wrapped);
    const afterRepeat = await rpc(b, 'list', { done: false });
    assert.deepEqual(afterRepeat.items.map(item => item.id), beforeRepeat.items.map(item => item.id));
    await db.query('update pairings set revision=$1', [otherPair]);
    assert.equal((await today(a)).error, 'pair_changed');
    const reset = await rpc(b, 'today', { deckVersion: 2 }, otherPair);
    assert.equal(reset.mode, null);
    assert.equal(reset.round, null);
    assert.equal(reset.revision, 0);
    assert.equal((await rpc(a, 'mode', { id: uid(26), mode: 'ldr', version: 0 }, otherPair)).revision, 1);
    const firstNewPair = await rpc(b, 'today', { deckVersion: 2 }, otherPair);
    assert.deepEqual(firstNewPair.round.cards, left.round.cards);
    assert.notEqual(firstNewPair.round.id, left.round.id);
    assert.equal((await rpc(b, 'list', { done: false }, otherPair)).todoCount, 0);
  } finally { await db.close(); }
});

test('398 preserves the old assignment, list and cursors, then deduplicates by V6 ID', async()=>{
  const db=new PGlite();
  try{
    await loadFixture(db);
    for(const migration of ['20261120000340_date_ideas_carry_over.sql','20261126000358_date_ideas_tracks.sql','20261202000369_date_ideas_shared_choice.sql'])await db.exec(read(migration));
    const rpc=async(user,action,input)=>(await db.query('select burrow_date_ideas_v1($1,$2,$3,$4) value',[user,pair,action,JSON.stringify(input)])).rows[0].value;
    const today=async owner=>(await rpc(owner,'today',{deckVersion:2})).round;
    const submit=(owner,round)=>rpc(owner,'submit',{id:round.id,votes:[true,false,false]});
    const repeatGroup=async round=>{
      await db.query("update date_ideas_rounds set day=(select min(day)-1 from date_ideas_rounds),settled_at=now()-interval '30 hours' where id=$1",[round.id]);
      await db.exec('update date_ideas_tracks set next_often=1');
      return today(a);
    };
    await rpc(a,'mode',{id:uid(510),mode:'often',version:0});
    const old=await today(a);
    await submit(a,old);
    const tracks=async()=>(await db.query('select * from date_ideas_tracks')).rows;
    const before=await tracks();
    await db.exec(read('20261216000398_date_ideas_v6.sql'));
    assert.deepEqual(await tracks(),before);
    assert.deepEqual((await today(b)).cards,old.cards);
    assert.equal((await submit(b,old)).settled,true);
    const next=await repeatGroup(old);
    assert.equal(next.cards[0].id,'v6-often-1-1');
    assert.notEqual(next.cards[0].body,old.cards[0].body);
    await submit(a,next);await submit(b,next);
    const duplicate=await repeatGroup(next);
    await submit(a,duplicate);await submit(b,duplicate);
    const list=(await db.query('select idea_id,body from date_ideas_list order by idea_id')).rows;
    assert.deepEqual(list,[old,next].map(r=>({idea_id:r.cards[0].id,body:r.cards[0].body})));
  }finally{await db.close();}
});

test('369 converges two partners, delayed writes and retries without replacing the open deck', async()=>{
  const db=new PGlite();
  try{
    await loadFixture(db);
    for(const migration of ['20261120000340_date_ideas_carry_over.sql','20261126000358_date_ideas_tracks.sql','20261202000369_date_ideas_shared_choice.sql'])await db.exec(read(migration));
    const rpc=async(user,action,input)=>(await db.query('select burrow_date_ideas_v1($1,$2,$3,$4) value',[user,pair,action,JSON.stringify(input)])).rows[0].value;
    const time=Date.now()-10000;
    const choice=(mode,offset,key)=>({id:uid(key),mode,version:0,selectedAt:time+offset});
    const first=choice('often',0,301),last=choice('ldr',2000,302),delayed=choice('often',1000,303);
    assert.equal((await rpc(a,'mode',first)).revision,1);
    const today=owner=>rpc(owner,'today',{deckVersion:2});
    const assigned=await today(b);
    assert.equal(assigned.mode,'often');
    assert.equal((await rpc(b,'mode',last)).revision,2);
    assert.deepEqual(await rpc(a,'mode',delayed),{mode:'ldr',revision:2});
    assert.deepEqual(await rpc(a,'mode',first),{mode:'often',revision:1});
    assert.equal((await rpc(a,'mode',{...first,selectedAt:time+4})).error,'idempotency_conflict');
    for(const owner of [a,b]){const current=await today(owner);assert.equal(current.mode,'ldr');assert.equal(current.round.id,assigned.round.id);}
    const submit=owner=>rpc(owner,'submit',{id:assigned.round.id,votes:[true,false,true]});
    assert.equal((await submit(a)).settled,false);
    const open=(await today(b)).round;
    assert.equal(open.partnerSubmitted,true);assert.equal(open.partnerPicks,null);
    assert.equal((await submit(b)).settled,true);
    await db.query("update date_ideas_rounds set day=day-1,settled_at=now()-interval '30 hours' where id=$1",[open.id]);
    for(const owner of [b,a])assert.equal((await today(owner)).round.cards[0].id,'ldr-1-1');
  }finally{await db.close();}
});
