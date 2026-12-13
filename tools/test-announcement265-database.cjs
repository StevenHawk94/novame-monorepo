const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
test('migration 265 preserves existing announcements/read IDs, adds compatible defaults and rejects unsafe action values',async()=>{
 const db=new PGlite();try{
  await db.exec("create table app_announcements(id text primary key,title text,image_url text);create table user_read_announcements(user_id text,announcement_id text);insert into app_announcements values('one','Old news','https://example.com/a');insert into user_read_announcements values('A','one');");
  await db.exec(fs.readFileSync('supabase/migrations/20261023000265_announcement_launch_actions.sql','utf8'));
  const row=(await db.query('select * from app_announcements')).rows[0];assert.equal(row.button_text,'Continue');assert.equal(row.action_url,null);assert.equal(row.title,'Old news');
  assert.equal((await db.query('select count(*) n from user_read_announcements')).rows[0].n,1);
  for(const sql of ["update app_announcements set button_text=''","update app_announcements set action_url='javascript:alert(1)'", "update app_announcements set action_url='http://example.com'"]){await assert.rejects(db.exec(sql),/check constraint/);}
  await db.exec("update app_announcements set button_text='See news',action_url='https://example.com/news'");
 }finally{await db.close();}
});

test('migration 329 keeps legacy announcements and read receipts intact and accepts both targeting modes', async () => {
 const db = new PGlite();
 try {
  await db.exec(`
    create table app_announcements(id text primary key, title text, is_active boolean);
    create table user_read_announcements(user_id text, announcement_id text references app_announcements);
    insert into app_announcements values ('old', 'Old news', true);
    insert into user_read_announcements values ('A', 'old');
  `);
  const migration = fs.readFileSync('supabase/migrations/20261114000329_announcement_targeting.sql', 'utf8');
  await db.exec(migration);
  assert.deepEqual((await db.query('select * from app_announcements')).rows,
   [{id:'old', title:'Old news', is_active:true, targeting:null}]);
  assert.deepEqual((await db.query('select * from user_read_announcements')).rows, [{user_id:'A', announcement_id:'old'}]);
  await db.query('insert into app_announcements values ($1, $2, true, $3::jsonb)', [
   'upgrade', 'Update', JSON.stringify({mode:'optional_update',targetVersions:{ios:'1.0.36'}}),
  ]);
  await db.query('insert into app_announcements values ($1, $2, true, $3::jsonb)', [
   'news', 'News', JSON.stringify({mode:'announcement',platform:'android',version:{operator:'lt',value:'1.0.36'}}),
  ]);
  for (const invalid of ['[]', '{}', 'null', '{"mode":"force_update"}']) {
   await assert.rejects(db.query("update app_announcements set targeting = $1::jsonb where id = 'old'", [invalid]), /check constraint/);
  }
 } finally {
  await db.close();
 }
});
