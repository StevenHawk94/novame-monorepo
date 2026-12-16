const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const A = '11111111-1111-4111-8111-111111111111',
  B = '22222222-2222-4222-8222-222222222222',
  C = '33333333-3333-4333-8333-333333333333';
const sql = (name) => fs.readFileSync(`supabase/migrations/${name}.sql`, 'utf8');
let db;
const query = async (text, args = []) => (await db.query(text, args)).rows;
const rpc = async (name, args) =>
  (await query(`select ${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args))[0].result;
const version = () => rpc('burrow_pair_version_v1', [A, B]);
const submit = async (key, extra = {}) =>
  rpc('submit_release_room_v1', [
    extra.user ?? A,
    extra.monster ?? 'overthinking',
    extra.dialogue ?? 'r01',
    extra.choice ?? 0,
    key,
    Object.hasOwn(extra, 'partner') ? extra.partner : B,
    Object.hasOwn(extra, 'version') ? extra.version : await version(),
  ]);
before(async () => {
  db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,timezone_name text default 'UTC',subscription_tier text default 'free');
 create table pairings(user_id uuid primary key,partner_user_id uuid,created_at timestamptz default now());
 create table app_config(key text primary key,value text);
 insert into app_config values('app_major_update_enabled','true');
 create table kit_completions(id uuid primary key default gen_random_uuid(),user_id uuid,kit text,period_key text,payload jsonb,local_date date,created_at timestamptz default now(),unique(user_id,kit,period_key));
 create table monster_battle_progress(user_id uuid,monster_id text,points bigint,updated_at timestamptz default now(),primary key(user_id,monster_id));
 create table burrow_command_receipts(actor_id uuid,command_key text,request jsonb,response jsonb,created_at timestamptz default now(),primary key(actor_id,command_key));
 create table wallets(user_id uuid primary key,carrot_balance int default 0,version bigint default 0,updated_at timestamptz default now());
 create table currency_ledger(user_id uuid,requested_delta int,delta int,balance_after int,reason text,reference_type text,reference_id text,idempotency_key text,created_at timestamptz default now(),unique(user_id,idempotency_key));
 create function lock_burrow_inventory(uuid,uuid) returns void language plpgsql as $$begin return; end$$;
 create function burrow_pair_version_v1(a uuid,b uuid) returns text language sql as $$select md5(string_agg(user_id::text||created_at::text,',' order by user_id)) from pairings where user_id in(a,b) having count(*)=2$$;
 create function burrow_relation_started_at_v1(a uuid,b uuid) returns timestamptz language sql as $$select max(created_at) from pairings where user_id in(a,b)$$;`);
  const foundation = sql('20260920000116_app_major_update_foundation');
  await db.exec(
    foundation.slice(
      foundation.indexOf('create or replace function public.lock_burrow_pair'),
      foundation.indexOf('revoke all on function public.lock_burrow_pair'),
    ),
  );
  const entitlements = sql('20261013000227_burrow_service_catalog_permissions');
  await db.exec(
    entitlements.slice(
      entitlements.indexOf('create function public.burrow_has_plus_v1'),
      entitlements.indexOf('create function public.burrow_service_offer_v1'),
    ),
  );
  const wallet = sql('20260920000139_burrow_coin_purchases');
  await db.exec(
    wallet.slice(
      wallet.indexOf('create or replace function public.change_carrot_balance_v1'),
      wallet.indexOf("notify pgrst,'reload schema'"),
    ),
  );
  await db.exec(sql('20261014000237_release_room'));
  await db.exec(`alter table profiles add column display_name text;
 create table burrow_pair_versions(user_id uuid primary key,version uuid);
 create table device_push_tokens(id uuid);
 create table notification_outbox(recipient_user_id uuid,event_type text,event_key text,payload jsonb,expires_at timestamptz,unique(recipient_user_id,event_key));
 create function burrow_pair_economy_allowed_v1(uuid,uuid) returns boolean language sql as $$select true$$;
 create function economic_date_at_v2(uuid) returns date language sql as $$select current_date$$;
 create function notification_category_enabled_v1(uuid,text) returns boolean language sql as $$select true$$;
 create function notification_event_since_v1(uuid,text) returns timestamptz language sql as $$select '-infinity'::timestamptz$$;`);
  await db.exec(sql('20261215000393_tame_together'));
  await db.exec(sql('20261215000394_tame_reply_ideas'));
  await db.exec(sql('20261216000399_pouty_monsters_start_limit'));
  await query('insert into profiles(id)values($1),($2),($3)', [A, B, C]);
  await query('insert into pairings(user_id,partner_user_id)values($1,$2),($2,$1)', [A, B]);
});
beforeEach(() => db.exec('begin;'));
afterEach(() => db.exec('rollback;'));
after(() => db.close());

const { randomUUID } = require('node:crypto');
const call = async (u, op, j, p) =>
  rpc('tame_together_v1', [u, p || (await version()), op, JSON.stringify(j)]);
const start = () => ({ key: randomUUID(), id: randomUUID(), scene: 'OT-01' });
const hit = (id) => ({ id, round: 1, key: randomUUID(), hits: 20, text: 'I’m here.' });
test('independent QA exempts only selected pairs from starts, never the lock or reward cap', async () => {
  const overlay = fs
    .readFileSync('supabase/qa/tame-together-unlimited.sql', 'utf8')
    .replace(/^begin;$/m, '')
    .replace(/^commit;$/m, '');
  await db.exec(`create schema burrow_qa_private;
    create table burrow_qa_private.environment(project_ref text,purpose text);
    savepoint wrong_project;`);
  await assert.rejects(db.exec(overlay), /Independent QA marker required/);
  await db.exec(`rollback to wrong_project;
    insert into burrow_qa_private.environment values ('gutuvsmuyxspgeaqgajh','qa');`);
  await db.exec(overlay);
  await db.exec(overlay);
  await db.exec(
    sql('20261215000394_tame_reply_ideas')
      .replace(/^begin;$/m, '')
      .replace(/^commit;$/m, ''),
  );
  const p = await version();
  await query('insert into burrow_qa_private.tame_unlimited values ($1)', [p]);
  for (let i = 0; i < 4; i++) {
    const x = start();
    assert.equal((await call(A, 'start', x)).accepted, true);
    assert.equal((await call(B, 'start', start())).error, 'active_session');
    assert.equal((await call(B, 'comfort', hit(x.id))).accepted, true);
    assert.equal((await call(A, 'resolve', { id: x.id, key: randomUUID() })).granted, i === 0);
    assert.equal((await call(A, 'sync', { saved: [], backup: false })).used, 0);
  }
  assert.equal((await query('select actor from tame_rewards')).length, 2);
  await query('delete from burrow_qa_private.tame_unlimited where pair_version=$1', [p]);
  assert.equal((await call(A, 'start', start())).error, 'daily_limit');
  assert.equal((await call(A, 'sync', { saved: [], backup: false })).used, 4);
});
test('opening and finishing swipes signal once each without push, old replies cannot consume fresh requests', async () => {
  await db.exec(`create schema realtime;
    create table signals(payload jsonb,event text,topic text);
    create function realtime.send(jsonb,text,text,boolean) returns void language sql as
    $$insert into signals values ($1,$2,$3)$$;`);
  const x = start(),
    { id } = x;
  await call(A, 'start', x);
  await db.exec('truncate signals');
  const progress = { current: id, rev: 1, weakened: true };
  for (const rev of [2, 1, 1]) await call(B, 'seen', { id, rev });
  for (const rev of [2, 1, 1]) await call(B, 'sync', { ...progress, rev });
  const signals = await query('select * from signals');
  assert.equal(signals.length, 2);
  for (const signal of signals)
    assert.deepEqual(signal, { payload: {}, event: 'tame_changed', topic: 'burrow:' + A });
  assert.equal((await query('select * from notification_outbox')).length, 1);
  assert.equal((await call(B, 'chat', hit(id))).error, 'wait_for_comfort');
  await call(B, 'comfort', hit(id));
  const phase = async () => (await call(A, 'sync', {})).sessions[0].phase;
  for (let round = 2; round <= 5; round++) {
    assert.ok((await call(A, 'more', { ...hit(id), round: round - 1 })).accepted);
    assert.ok((await call(B, 'chat', { ...hit(id), round: round - 1 })).accepted);
    assert.equal(await phase(), 'more');
    assert.ok((await call(A, 'chat', { ...hit(id), round })).accepted);
    assert.equal(await phase(), 'more');
    const reply = { id, round, key: randomUUID(), text: 'Here for you' };
    assert.ok((await call(B, 'chat', reply)).accepted);
    assert.ok((await call(B, 'chat', reply)).replay);
    assert.equal(await phase(), 'chat');
  }
  assert.equal((await call(A, 'sync', {})).used, 1);
});
test('simultaneous starts, response gates, continued chat, resolution, receipts and per-person caps', async () => {
  const x = start(),
    { id } = x;
  const attempts = await Promise.all([call(A, 'start', x), call(B, 'start', start())]);
  assert.equal(attempts[0].accepted, true);
  assert.equal(attempts[1].error, 'active_session');
  assert.equal((await submit('legacy', { user: B, partner: A })).error, 'active_session');
  assert.equal((await call(A, 'start', x)).replay, true);
  assert.equal((await call(A, 'start', { ...x, scene: 'FB-01' })).error, 'idempotency_conflict');
  assert.equal((await call(A, 'comfort', hit(id))).error, 'not_requested');
  assert.equal((await call(B, 'chat', hit(id))).error, 'wait_for_comfort');
  assert.equal((await call(B, 'comfort', { ...hit(id), hits: 19 })).error, 'not_requested');
  assert.equal((await call(A, 'resolve', hit(id))).error, 'not_ready');
  const payload = (await query('select payload from notification_outbox'))[0].payload;
  const eligible = async () =>
    rpc('tame_push_context_v1', [B, JSON.stringify(payload), new Date().toISOString()]);
  assert.equal((await eligible()).allowed, true);
  await call(B, 'seen', { id, rev: 1 });
  assert.equal((await eligible()).allowed, false);
  const h = hit(id);
  assert.ok((await call(B, 'comfort', h)).accepted);
  assert.ok((await call(B, 'comfort', h)).replay);
  assert.equal((await call(B, 'resolve', hit(id))).error, 'not_ready');
  assert.ok((await call(A, 'more', hit(id))).accepted);
  assert.equal((await call(B, 'start', start())).error, 'active_session');
  assert.ok((await call(A, 'chat', hit(id))).accepted);
  assert.ok((await call(B, 'chat', hit(id))).accepted);
  assert.equal((await call(B, 'comfort', hit(id))).error, 'not_requested');
  assert.ok((await call(B, 'comfort', { ...hit(id), round: 2 })).accepted);
  const diff = (await call(B, 'sync', { current: id, rev: 4 })).sessions[0];
  assert.equal(diff.since, 4);
  assert.equal(diff.messages.length, 2);
  const unchanged = (await call(B, 'sync', { current: id, rev: diff.rev })).sessions[0];
  assert.equal(unchanged.messages, null);
  const r = { id, key: randomUUID() };
  assert.ok((await call(A, 'resolve', r)).granted);
  assert.ok((await call(A, 'resolve', r)).replay);
  assert.equal((await call(A, 'start', start())).error, 'daily_limit');
  assert.equal((await call(B, 'sync', {})).used, 0);
  assert.equal((await call(A, 'sync', {})).sessions[0].messages.length, 4);
  await call(B, 'sync', { saved: [id] });
  assert.equal((await query('select * from tame_messages')).length, 4);
  await call(A, 'sync', { saved: [id] });
  assert.equal((await query('select * from tame_messages')).length, 0);
  const x2 = start();
  assert.ok((await call(B, 'start', x2)).accepted);
  await call(A, 'comfort', hit(x2.id));
  assert.equal((await call(B, 'resolve', x2)).error, 'idempotency_conflict');
  assert.equal((await call(B, 'resolve', hit(x2.id))).granted, false);
  assert.deepEqual(
    (await query('select carrot_balance from wallets')).map((x) => x.carrot_balance),
    [10, 10],
  );
});
test('legacy shares cap, wrong pair rejected, unpair removes messages', async () => {
  await submit('old');
  assert.equal((await call(A, 'start', start())).error, 'daily_limit');
  assert.equal((await call(A, 'sync', {}, 'stale')).error, 'pair_changed');
  const x = start();
  await call(B, 'start', x);
  await call(A, 'comfort', hit(x.id));
  await query('insert into burrow_pair_versions values($1,gen_random_uuid())', [B]);
  await query('update burrow_pair_versions set version=gen_random_uuid()');
  assert.equal((await query('select * from tame_messages')).length, 0);
});
test('PLUS allows three starts, two rewards and replies after exhaustion', async () => {
  await query("update profiles set subscription_tier='plus'");
  assert.equal((await call(A, 'sync', {})).limit, 3);
  for (let i = 0; i < 3; i++) {
    const x = start();
    assert.ok((await call(A, 'start', x)).accepted);
    assert.ok((await call(B, 'comfort', hit(x.id))).accepted);
    assert.equal((await call(A, 'resolve', hit(x.id))).granted, i < 2);
  }
  assert.equal((await call(A, 'sync', {})).used, 3);
  assert.equal((await call(A, 'start', start())).error, 'daily_limit');
  assert.equal((await call(B, 'sync', {})).used, 0);
  const x = start();
  assert.ok((await call(B, 'start', x)).accepted);
  assert.ok((await call(A, 'comfort', hit(x.id))).accepted);
  assert.equal((await call(B, 'resolve', hit(x.id))).granted, false);
  for (const actor of [A, B])
    assert.equal((await query('select actor from tame_rewards where actor=$1', [actor])).length, 2);
});
test('PLUS restores only latest ten after durable delivery', async () => {
  await query("update profiles set subscription_tier='plus'");
  for (let i = 0; i < 11; i++) {
    await query('update tame_sessions set started_day=current_date-1');
    const x = start();
    assert.ok((await call(A, 'start', x)).accepted);
    await call(B, 'comfort', hit(x.id));
    assert.equal((await call(A, 'resolve', hit(x.id))).granted, i < 2);
    for (const user of [A, B]) await call(user, 'sync', { saved: [x.id] });
  }
  assert.equal((await call(A, 'sync', { backup: true })).sessions.length, 10);
  assert.equal((await query('select * from tame_messages')).length, 10);
});

test('two clients and the migration: offline recovery, additional comfort across days, incremental chat and role reversal', async () => {
  const { device, ApiError } = require('./tame-test-device.cjs');
  const p = await version();
  const open = (user, disk) =>
    device(
      async ({ pair, op, ...j }) => {
        const result = await call(user, op, j, pair);
        if (result.error) throw new ApiError(result.error);
        return result;
      },
      disk,
      user,
      p,
    );
  const a = open(A),
    b = open(B);
  // A query behind the RPC is a deterministic barrier on the same PGlite instance.
  async function settle(...devices) {
    for (let i = 0; i < 12; i++) {
      await query('select 1');
      await new Promise((resolve) => setImmediate(resolve));
      if (
        devices.every((client) => !client.useTame().jobs.length && !client.useTame().saved.length) &&
        i >= 3
      )
        return;
    }
    assert.fail('client outbox did not settle');
  }
  const id = randomUUID(),
    send = (h, op, args = {}) => assert.equal(h.sendTame({ id, op, ...args }), true);
  send(a, 'start', { scene: 'LD-04' });
  await settle(a);
  b.syncTame();
  await settle(b);
  assert.equal(b.useTame().active.initiator, false);
  assert.equal(b.sendTame({ id: randomUUID(), op: 'start', scene: 'DT-01' }), false);
  await query("update tame_sessions set started_day=current_date-1,created_at=now()-interval '72 hours'");
  assert.equal((await call(B, 'start', start())).error, 'active_session');
  const progress = async () => (await call(A, 'sync', { current: id, rev: 1 })).sessions[0];
  assert.equal((await progress()).joined, false);
  await call(A, 'sync', { current: id, rev: 1, weakened: true });
  assert.equal((await progress()).weakened, false);
  send(b, 'seen', { rev: 1 });
  await settle(b);
  assert.equal((await progress()).joined, true);
  for (let n = 0; n < 19; n++) b.hitMonster(id, 1);
  assert.equal((await progress()).weakened, false);
  b.pauseTame();
  const other = open(B, b.disk);
  assert.equal(other.hitMonster(id, 1), 20);
  await settle(other);
  const ready = await progress();
  assert.equal(ready.weakened, true);
  assert.equal(ready.rev, 1);
  assert.equal(ready.unread, 0);
  assert.equal(ready.messages, null);
  assert.equal((await query('select * from notification_outbox')).length, 1);
  send(other, 'comfort', { hits: 20, round: 1, text: 'Still here 💛' });
  await settle(other);
  a.syncTame();
  await settle(a);
  assert.equal(a.useTame().active.messages[0].text, 'Still here 💛');
  send(a, 'chat', { text: 'Thanks' });
  send(a, 'more', { round: 1 });
  await settle(a);
  other.syncTame();
  await settle(other);
  assert.equal(other.useTame().hits, 0);
  assert.equal(other.useTame().active.phase, 'more');
  send(other, 'chat', { text: 'Always.' });
  await settle(other);
  assert.equal(other.useTame().active.phase, 'chat');
  assert.equal(other.hitMonster(id, 2), 0);
  send(other, 'chat', { text: 'Love you' });
  await settle(other);
  a.syncTame();
  await settle(a);
  assert.equal(a.useTame().active.messages.length, 4);
  assert.equal(a.useTame().active.phase, 'chat');
  send(a, 'resolve');
  await settle(a);
  other.syncTame();
  await settle(other);
  assert.equal(other.useTame().active, null);
  assert.equal(a.transcript(id).messages.length, 4);
  assert.deepEqual(
    structuredClone(a.transcript(id).messages),
    structuredClone(other.transcript(id).messages),
  );
  assert.equal((await query('select * from tame_messages')).length, 0);
  send(other, 'start', { id: randomUUID(), scene: 'DT-01' });
  await settle(other);
  a.syncTame();
  await settle(a);
  assert.equal(a.useTame().active.initiator, false);
  assert.equal(other.useTame().active.initiator, true);
  a.pauseTame();
  other.pauseTame();
});

test('a wallet write fault cannot half-resolve a session or let a third account join', async () => {
  const x = start();
  await call(A, 'start', x);
  assert.equal((await call(C, 'sync', {})).error, 'pair_changed');
  await call(B, 'comfort', hit(x.id));
  const intent = { id: x.id, key: randomUUID() };
  await db.exec('savepoint wallet_fault');
  await db.exec(`alter table tame_rewards add constraint simulate_fault check(actor <> '${B}');`);
  await assert.rejects(call(A, 'resolve', intent), /simulate_fault/);
  await db.exec('rollback to savepoint wallet_fault');
  assert.equal((await query('select * from currency_ledger')).length, 0);
  assert.equal((await query('select * from tame_rewards')).length, 0);
  assert.equal((await call(A, 'sync', {})).sessions[0].phase, 'chat');
  assert.equal((await call(B, 'start', start())).error, 'active_session');
  assert.equal((await call(A, 'resolve', intent)).granted, true);
  assert.equal((await query('select * from currency_ledger')).length, 2);
});
