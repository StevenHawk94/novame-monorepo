const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require(process.env.BURROW_PGLITE_MODULE ?? '@electric-sql/pglite');
const migration = suffix => fs.readFileSync('supabase/migrations/' +
  fs.readdirSync('supabase/migrations').find(name => name.endsWith(suffix)), 'utf8');
function between(source, start, end) {
  const i = source.indexOf(start), j = source.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i);
  return source.slice(i, j);
}
async function seed(db) {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table profiles(id uuid primary key, timezone_name text default 'UTC');
    create table wallets(user_id uuid primary key,carrot_balance int default 0,version bigint default 0,updated_at timestamptz);
    create table adventures(user_id uuid,status text);
    create table user_inventory(owner_id uuid,source text);
    create table user_friend_discoveries(user_id uuid,interaction_completed_at timestamptz);
    create table burrow_game_sessions(pair_low uuid,pair_high uuid,completed_at timestamptz);
    create table couple_journal_answers(page_id int,author_id uuid,body text,unique(page_id,author_id));
    create table burrow_surprises(id int primary key,sender_id uuid,sent_at timestamptz);
    create table burrow_doodles(sender_id uuid);
    create table burrow_doodle_deliveries_v3(sender_id uuid);
    create function economic_timezone_v1(uuid) returns text language sql as $$select 'UTC'::text$$;
    create function economic_date_at_v2(uuid) returns date language sql as $$select current_setting('test.day')::date$$;
  `);
  await db.exec(between(migration('116_app_major_update_foundation.sql'), 'create table if not exists public.currency_ledger', 'create table if not exists public.user_inventory'));
  await db.exec(between(migration('117_app_major_update_interactions.sql'), 'create table if not exists public.daily_quest_assignments', 'alter table public.daily_quest_assignments'));
  await db.exec(between(migration('139_burrow_coin_purchases.sql'), 'create or replace function public.change_carrot_balance_v1', "notify pgrst"));
  const advance = migration('119_app_major_update_commands.sql');
  const name = 'create or replace function public.advance_daily_quest_v1';
  await db.exec(between(advance, name, '$$;').replace('(now() at time zone v_timezone)::date', 'economic_date_at_v2(p_user_id)') + '$$;');
  await db.exec(between(migration('147_burrow_solo_core.sql'), 'create or replace function public.claim_daily_quest_v1', 'revoke all on function public.solo_burrow_initialize_v1'));
}
test('expanded account rotation, confirmed outgoing deliveries, lifetime milestones and claim replay', async () => {
  const db = new PGlite();
  const a = '00000000-0000-4000-8000-000000000001', b = '00000000-0000-4000-8000-000000000002';
  const value = async (expression, params = []) => (await db.query('select ' + expression + ' as value', params)).rows[0].value;
  const quests = async (owner = a) => (await value('assign_daily_quests_v1($1)', [owner])).quests;
  const special = async (id, owner = a) => (await value('burrow_special_quests_v1($1)', [owner])).find(q => q.questId === id);
  const claim = (id, stage) => value('claim_special_quest_v1($1,$2,$3)', [a,id,stage]);
  try {
    await seed(db);
    await db.query('insert into profiles(id) values ($1),($2)', [a,b]);
    await db.exec(migration('360_expanded_quests.sql'));
    await db.exec("set test.day='2026-01-05'");
    const old = await quests();
    assert.equal(old[2].questId, 'play_game');
    await db.exec('set request.headers=\'{"x-burrow-quests":"2"}\'');
    assert.deepEqual(await quests(), old);
    await db.exec("set request.headers='{}'");
    const pool = ['play_game','water_partner_flower','feed_partner_bunny','interact_with_toy','send_meme','send_doodle'];
    for (let i = 0; i < 6; i++) {
      await db.exec("set test.day='2026-01-" + String(7 + i).padStart(2,'0') + "'");
      const rows = await quests();
      assert.deepEqual(rows.map(r => r.questId), ['write_adventure_record','send_affection',pool[i]]);
      if (i < 4) continue;
      if (i === 4) {
        await db.query('insert into burrow_surprises values(1,$1,null)',[a]);
        assert.equal((await quests())[2].completedAt, null);
        await db.exec('update burrow_surprises set sent_at=now() where id=1');
        await db.exec('update burrow_surprises set sent_at=now() where id=1');
      } else {
        await db.query('insert into burrow_doodle_deliveries_v3 values($1)',[a]);
        assert.equal((await quests())[2].progress, 1);
        await db.query('insert into burrow_doodles values($1)',[a]);
      }
      assert.equal((await quests())[2].progress, 1);
      const assignment = rows[2].assignmentId;
      assert.equal((await value('claim_daily_quest_v1($1,$2)',[b,assignment])).error,'not_found');
      assert.equal((await value('claim_daily_quest_v1($1,$2)',[a,assignment])).reward,10);
      assert.equal((await value('claim_daily_quest_v1($1,$2)',[a,assignment])).applied,false);
      assert.equal((await quests(b))[2].progress,0);
    }
    await db.exec("set test.day='2026-01-18'");
    await db.query('insert into burrow_doodles values($1)',[a]);
    assert.equal((await quests())[2].progress,1);
    await db.query("insert into couple_journal_answers select n,$1,'yes' from generate_series(1,60)n",[a]);
    await db.query("update couple_journal_answers set body='edited' where page_id=5 and author_id=$1",[a]);
    for (const owner of [a,b]) {
      await db.query("select change_carrot_balance_v1($1,5,'date_ideas_done','date_ideas',n::text,'date-ideas-done:'||n) from generate_series(1,60)n",[owner]);
      await db.query("select change_carrot_balance_v1($1,5,'date_ideas_done','date_ideas','1','date-ideas-done:1')",[owner]);
    }
    assert.equal((await special('memories_pages_written',b)).progress,0);
    assert.equal((await special('dates_done',b)).progress,60);
    for (const id of ['memories_pages_written','dates_done']) {
      const targets=[5,10,15,20,25,30,40,50,60];
      for (const [index,target] of targets.entries()) {
        const row = await special(id);
        assert.equal(row.target,target);
        assert.equal(row.progress,60);
        assert.equal((await claim(id,index+1)).reward,15);
        assert.equal((await claim(id,index+1)).applied,false);
      }
      assert.equal((await special(id)).target,70);
      assert.equal((await claim(id,10)).error,'not_completed');
    }
    assert.equal(await value('(select carrot_balance from wallets where user_id=$1)',[a]),20+300+18*15);
  } finally { await db.close(); }
});
