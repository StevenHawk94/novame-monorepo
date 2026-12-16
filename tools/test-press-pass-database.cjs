const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require(process.env.BURROW_PGLITE_PATH||'/private/tmp/burrow-gallery-tests/node_modules/@electric-sql/pglite/dist/index.js');
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const a=uid(1),b=uid(2),c=uid(3),pair='a'.repeat(32);
const sql=fs.readFileSync('supabase/migrations/20261211000381_press_or_pass.sql','utf8');
const reviewed=fs.readFileSync('supabase/migrations/20261212000383_press_pass_reviewed_cards.sql','utf8');
async function fixture(applyReview=true){
 const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,timezone_name text,display_name text,plus boolean default false);
 create table pairings(user_id uuid primary key,partner_user_id uuid,version text);
 create table device_push_tokens(id uuid primary key);
 create table notification_outbox(recipient_user_id uuid,event_type text,event_key text unique,payload jsonb,expires_at timestamptz);
 create function lock_burrow_pair(u uuid) returns uuid language sql as $$select a.partner_user_id from pairings a join pairings b on b.user_id=a.partner_user_id and b.partner_user_id=a.user_id where a.user_id=u$$;
 create function burrow_pair_version_v1(u uuid,v uuid) returns text language sql as $$select version from pairings where user_id=u and partner_user_id=v$$;
 create function burrow_has_plus_v1(u uuid) returns boolean language sql as $$select bool_or(plus) from profiles where id=u or id=(select partner_user_id from pairings where user_id=u)$$;
 create function burrow_pair_economy_allowed_v1(u uuid,v uuid) returns boolean language sql as $$select true$$;
 create function notification_category_enabled_v1(u uuid,t text) returns boolean language sql as $$select true$$;
 create function notification_event_since_v1(u uuid,t text) returns timestamptz language sql as $$select '-infinity'::timestamptz$$;`);
 await db.query('insert into profiles values($1,$4,$5,false),($2,$6,$7,false),($3,$6,$7,false)',[a,b,c,'America/Los_Angeles','Alex','Asia/Shanghai','Sam']);
 await db.query('insert into pairings values($1,$2,$3),($2,$1,$3)',[a,b,pair]);await db.exec(sql);if(applyReview)await db.exec(reviewed);
 let n=100;const rpc=async(user,action,input={},p=pair)=>(await db.query('select burrow_press_pass_v1($1,$2,$3,$4) value',[user,p,action,JSON.stringify(input)])).rows[0].value;
 const command=(user,action,input)=>rpc(user,action,{key:uid(n++),...input});
 const plan=user=>rpc(user,'prepare');
 const vote=(user,plan,v)=>command(user,'vote',{id:plan.round.id,ticket:plan.ticket,vote:v});
 return {db,rpc,command,plan,vote};
}
test('381 catalog, hidden answers, shared quota, idempotence, upgrade, category rotation and history',async()=>{
 const {db,rpc,command,plan,vote}=await fixture();try{
 const rows=(await db.query('select category,count(*)::int n,min(seed_press+seed_pass) lo,max(seed_press+seed_pass) hi from press_pass_questions group by category')).rows;
 assert.equal(rows.length,4);assert.ok(rows.every(r=>r.n===120&&r.lo>=100&&r.hi<=500));
 for(const role of ['anon','authenticated'])assert.equal((await db.query("select has_function_privilege($1,'burrow_press_pass_v1(uuid,text,text,jsonb)','execute') yes",[role])).rows[0].yes,false);
 assert.equal((await plan(c)).error,'pair_changed');
 const first=await plan(a),second=await plan(b);assert.equal(first.round.id,second.round.id);assert.equal(first.round.question.category,1);assert.equal(first.used,0);
 const start={key:uid(80),id:first.round.id,ticket:first.ticket};const receipt=await rpc(a,'start',start);assert.equal(receipt.round.started,true);assert.deepEqual(await rpc(a,'start',start),receipt);
 assert.equal((await rpc(a,'start',{...start,ticket:uid(90)})).error,'idempotency_conflict');
 const waiting=await vote(a,first,true);assert.equal(waiting.round.partner,null);assert.equal((await plan(b)).round.mine,null);assert.equal((await plan(b)).round.partner,null);assert.equal((await plan(b)).round.votes,null);
 assert.equal((await plan(a)).round.id,first.round.id);assert.equal((await plan(a)).used,1);
 const result=await vote(b,second,false);assert.equal(result.round.complete,true);assert.equal(result.round.partner,true);
 const used=await plan(a);assert.equal(used.round.id,first.round.id);assert.equal(used.limit,1);assert.equal(used.unread.length,1);
 await command(a,'seen',{id:first.round.id});assert.equal((await plan(a)).unread.length,0);
 await db.query('update profiles set plus=true where id=$1',[b]);
 for(let i=2;i<=3;i++){const next=await plan(a);assert.equal(next.limit,3);assert.equal(next.round.question.category,i);await vote(a,next,true);await vote(b,next,true);}
 const cap=await plan(b);assert.equal(cap.used,3);assert.equal(cap.round.complete,true);
 assert.equal((await rpc(a,'history')).items.length,3);assert.equal((await rpc(c,'history')).items.length,0);
 const old={key:uid(999),id:first.round.id,ticket:first.ticket,vote:true};const replay=await rpc(a,'vote',old);assert.equal(replay.round.complete,true);
 const count=(await db.query('select count(*)::int n from press_pass_votes')).rows[0].n;assert.equal(count,6);
 await db.exec('delete from pairings');assert.deepEqual(await rpc(a,'vote',old),replay);assert.equal((await plan(a)).error,'pair_changed');assert.equal((await rpc(a,'history')).items.length,3);
 }finally{await db.close();}
});
test('381 cross-day frozen tickets, aborted starts, daily entry, nudges and DST',async()=>{
 const {db,rpc,command,plan,vote}=await fixture();try{
 const initial=await plan(a);await command(a,'entry',{day:initial.day});assert.equal((await plan(a)).entrySeen,true);assert.equal((await plan(b)).entrySeen,false);
 assert.equal((await rpc(a,'vote',{key:uid(900),id:initial.round.id,ticket:initial.ticket,vote:'wrong'})).error,'invalid_request');assert.equal((await plan(a)).round.started,false);
 // Start ticket was prepared on yesterday; delayed original intent remains assigned to it.
 await db.query('update press_pass_tickets set day=day-1 where id=$1',[initial.ticket]);
 await command(a,'start',{id:initial.round.id,ticket:initial.ticket});assert.equal((await plan(a)).round.id,initial.round.id);
 await vote(a,initial,false);const now=await plan(b);assert.equal(now.round.id,initial.round.id);assert.equal(now.used,0);
 await command(a,'nudge',{id:initial.round.id});await command(a,'nudge',{id:initial.round.id});assert.equal((await db.query('select count(*)::int n from notification_outbox')).rows[0].n,1);
 await vote(b,now,false);const fresh=await plan(a);assert.notEqual(fresh.round.id,initial.round.id);assert.equal(fresh.used,0);assert.equal(fresh.round.question.category,2);
 const dst=(await db.query("select extract(epoch from ('2026-03-09'::timestamp at time zone 'America/Los_Angeles')-('2026-03-08'::timestamp at time zone 'America/Los_Angeles'))::int seconds")).rows[0].seconds;assert.equal(dst,23*3600);
 }finally{await db.close();}
});
test('381 all 480 texts rotate without repeats, next cycle keeps unique real votes and fixed seeds',async()=>{
 const {db,rpc,plan,vote}=await fixture();try{
 await db.query('update profiles set plus=true where id=$1',[b]);
 await db.exec(fs.readFileSync('supabase/migrations/20261213000387_press_pass_seed_ratios.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261216000396_press_pass_v3.sql','utf8'));
 const baseline=(await db.query('select id,seed_press,seed_pass,content from press_pass_questions order by id')).rows;
 const catalog=require('../apps/mobile/src/lib/press-pass-catalog.json');for(const r of baseline)assert.deepEqual(r.content,catalog.find(q=>q.id===r.id));
 const seen=new Set();
 for(let i=0;i<480;i++){
  const p=await plan(i%2?a:b);assert.equal(p.round.question.category,i%4+1);assert.ok(!seen.has(p.round.questionId));seen.add(p.round.questionId);
  await vote(a,p,i%2===0);await vote(b,p,i%3===0);
  // Advance fixture-owned completed rounds to previous days; production clock is not overridden.
  await db.query('update press_pass_rounds set day=day-1 where id=$1',[p.round.id]);
 }
 const next=await plan(a);assert.equal(next.round.question.category,1);assert.ok(seen.has(next.round.questionId));await vote(a,next,true);await vote(b,next,false);
 assert.equal((await db.query('select count(*)::int n from press_pass_votes')).rows[0].n,960);
 assert.deepEqual((await db.query('select id,seed_press,seed_pass,content from press_pass_questions order by id')).rows,baseline);
 let cursor,ids=[];do{const page=await rpc(a,'history',cursor?{before:cursor}:{});ids.push(...page.items.map(x=>x.id));cursor=page.next;}while(cursor);
 assert.equal(ids.length,481);assert.equal(new Set(ids).size,481);
 assert.equal((await rpc(c,'history')).items.length,0);
 }finally{await db.close();}
});
test('381 notification eligibility ends on completion or re-pair, old history cannot write into a new pair',async()=>{
 const {db,rpc,command,plan,vote}=await fixture();try{
 const p=await plan(a);await vote(a,p,true);
 const context=async u=>(await db.query('select press_pass_push_context_v1($1,$2) value',[u,JSON.stringify({roundId:p.round.id,pairVersion:pair,_queuedAt:new Date().toISOString()})])).rows[0].value;
 assert.equal((await context(b)).allowed,true);assert.equal((await context(a)).allowed,false);assert.equal((await context(c)).allowed,false);
 await db.exec("create or replace function notification_category_enabled_v1(u uuid,t text) returns boolean language sql as $$select t <> 'game_invite'$$");
 assert.equal((await context(b)).allowed,false);
 await db.exec("create or replace function notification_category_enabled_v1(u uuid,t text) returns boolean language sql as $$select t = 'game_invite'$$");
 assert.equal((await context(b)).allowed,true);
 await vote(b,p,false);assert.equal((await context(b)).allowed,false);
 await db.query('update pairings set version=$1',['b'.repeat(32)]);
 assert.equal((await command(a,'seen',{id:p.round.id})).error,'pair_changed');assert.equal((await rpc(a,'history')).items.length,1);
 const newPlan=await rpc(a,'prepare',{},'b'.repeat(32));assert.equal(newPlan.used,0);assert.equal(newPlan.round.seq,1);assert.notEqual(newPlan.round.id,p.round.id);
 assert.equal((await rpc(a,'vote',{key:uid(99999),id:p.round.id,ticket:p.ticket,vote:true},'b'.repeat(32))).error,'round_not_found');
 }finally{await db.close();}
});

test('383 preserves issued questions, votes and seeds when reviewed cards replace the catalog',async()=>{
 const {db,plan,vote,rpc}=await fixture(false);
 try{
  const seeds=async()=> (await db.query('select id,category,seed_press,seed_pass from press_pass_questions order by id')).rows;
  const before=await seeds();
  const first=await plan(a);
  await db.exec("update press_pass_rounds set question_id='1-16'");
  const issued=await plan(a);
  assert.equal(issued.round.id,first.round.id);
  assert.equal(issued.round.question.benefit,'You get the last word in every argument.');
  await vote(a,issued,true);
  await db.exec(reviewed);
  assert.deepEqual(await seeds(),before);
  assert.equal((await db.query("select content->>'benefit' as benefit from press_pass_questions where id='1-16'")).rows[0].benefit,
   'You get the final say on which movie you watch together.');
  const partner=await plan(b);
  assert.deepEqual(partner.round.question,issued.round.question);
  assert.equal(partner.used,1);
  assert.equal((await vote(b,partner,false)).round.partner,true);
  assert.deepEqual((await rpc(a,'history')).items[0].question,issued.round.question);
  assert.equal((await db.query('select * from press_pass_votes')).rows.length,2);
 }finally{await db.close();}
});

test('387 changes only the reviewed seed split, preserves real votes and is repeatable',async()=>{
 const migration=fs.readFileSync('supabase/migrations/20261213000387_press_pass_seed_ratios.sql','utf8');
 const targets=new Map([...migration.matchAll(/\('([\d-]+)', (\d+)\)/g)].map(([,id,pct])=>[id,Number(pct)]));
 assert.equal(targets.size,480);
 assert.equal(targets.get('1-01'),24);
 assert.equal(targets.get('3-07'),46);
 assert.equal(targets.get('4-02'),26);
 const {db,plan,vote,rpc}=await fixture();
 try{
  const first=await plan(a);
  await vote(a,first,true);await vote(b,await plan(b),false);
  const rows=async()=> (await db.query('select * from press_pass_questions order by id')).rows;
  const snapshot=async()=> (await db.query(`select
   (select jsonb_agg(v order by user_id) from press_pass_votes v) votes,
   (select jsonb_agg(r order by id) from press_pass_rounds r) rounds,
   (select jsonb_agg(p) from press_pass_pairs p) pairs`)).rows;
  const before=await rows(),original=await snapshot();
  assert.equal(before.length,480);
  await db.exec(migration);
  const after=await rows();
  for(const [i,q] of before.entries()){
   const total=q.seed_press+q.seed_pass,pct=targets.get(q.id);
   assert.ok(pct>0&&pct<100);
   const presses=Math.round(total*pct/100);
   assert.deepEqual(after[i],{...q,seed_press:presses,seed_pass:total-presses});
  }
  await db.exec(migration);
  assert.deepEqual(await rows(),after);
  assert.deepEqual(await snapshot(),original);
  const q=after.find(x=>x.id===first.round.questionId);
  assert.deepEqual((await rpc(a,'history')).items[0].votes,{press:q.seed_press+1,pass:q.seed_pass+1,simulated:true});
  await db.exec("update press_pass_questions set content=content-'cost' where id='1-01'");
  await assert.rejects(db.exec(migration),/Expected reviewed/);
 }finally{await db.close();}
});

test('396 freezes issued V2 polls and starts independent V3 polls only on rewritten cards',async()=>{
 const {db,plan,vote,rpc}=await fixture();
 try{
  await db.exec(fs.readFileSync('supabase/migrations/20261213000387_press_pass_seed_ratios.sql','utf8'));
  const migration=fs.readFileSync('supabase/migrations/20261216000396_press_pass_v3.sql','utf8');
  const targets=new Map([...migration.matchAll(/\('([\d-]+)', (\d+), '/g)].map(([,id,pct])=>[id,Number(pct)]));
  assert.equal(targets.size,235);
  const rows=async()=> (await db.query('select * from press_pass_questions order by id')).rows;
  const before=await rows();
  const first=await plan(a);
  await db.query("update press_pass_rounds set question_id='1-01' where id=$1",[first.round.id]);
  const issued=await plan(a);
  await vote(a,issued,true);
  await db.exec(migration);
  const after=await rows();
  for(const [i,q] of before.entries()){
   const total=q.seed_press+q.seed_pass,pct=targets.get(q.id);
   const {old_seed_press,old_seed_pass,...card}=after[i];
   if(pct===undefined){
    assert.deepEqual(card,q);assert.equal(old_seed_press,null);assert.equal(old_seed_pass,null);
   }else{
    assert.deepEqual([old_seed_press,old_seed_pass],[q.seed_press,q.seed_pass]);
    assert.notDeepEqual(card.content,q.content);
    assert.equal(card.category,q.category);
    assert.equal(card.seed_press,Math.round(total*pct/100));
    assert.equal(card.seed_press+card.seed_pass,total);
   }
  }
  assert.deepEqual((await plan(b)).round.question,issued.round.question);
  await vote(b,issued,false);
  const old=before.find(q=>q.id==='1-01');
  const prior=(await rpc(a,'history')).items[0];
  assert.deepEqual(prior.votes,{press:old.seed_press+1,pass:old.seed_pass+1,simulated:true});
  // Force the same card to be the only candidate at the next cycle boundary.
  await db.exec("update profiles set plus=true; update press_pass_pairs set cycle=2,next_category=1; update press_pass_questions set category=2 where category=1 and id<>'1-01'");
  const next=await plan(a);
  const fresh=after.find(q=>q.id==='1-01');
  assert.deepEqual(next.round.question,fresh.content);
  await vote(a,next,false);await vote(b,next,false);
  const history=(await rpc(a,'history')).items;
  assert.deepEqual(history[0].votes,{press:fresh.seed_press,pass:fresh.seed_pass+2,simulated:true});
  assert.deepEqual(history[1],prior);
 }finally{await db.close();}
});
