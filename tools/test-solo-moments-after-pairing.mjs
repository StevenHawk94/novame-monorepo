import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

export async function testSoloMomentsAfterPairing({db,query,rpc,check}) {
  const [a,b]=[randomUUID(),randomUUID()].sort();
  const record=randomUUID();
  await query('insert into profiles(id) values($1),($2)',[a,b]);
  await query("insert into reflects(id,user_id,body) values($1,$2,'Private solo recap')",[record,a]);
  await query(`insert into moment_events(pair_low,pair_high,actor_id,event_type,reference_type,reference_id,idempotency_key)
    values($1,$1,$1,'adventure_record_saved','reflect',$2,'solo-recap')`,[a,record]);
  await query(`insert into moment_events(pair_low,pair_high,actor_id,event_type,payload,idempotency_key)
    select $1,$1,$1,'room_need_refilled',jsonb_build_object('need',case when n%2=0 then 'water' else 'food' end),'solo-care-'||n
    from generate_series(1,34) n`,[a]);
  await query('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[a,b]);
  const history=(viewer,peer,next)=>rpc('burrow_history_v1',[viewer,peer,'moments',next?.at??null,next?.id??null,null]);
  check((await history(a,b)).rows.length===0,'old paired history loses owner solo moments');
  await db.exec(readFileSync('supabase/migrations/20261204000378_owner_solo_moments_history.sql','utf8'));
  await query(`insert into moment_events(pair_low,pair_high,actor_id,event_type,idempotency_key)
    values($1,$2,$1,'room_need_refilled','after-pair')`,[a,b]);
  const first=await history(a,b),second=await history(a,b,first.next),rows=[...first.rows,...second.rows];
  check(first.rows.length===30&&!second.hasMore&&new Set(rows.map(r=>r.id)).size===36,'owner can page through solo and paired events');
  check(rows.find(r=>r.reference_id===record)?.record?.body==='Private solo recap','paired owner can read solo recap body');
  const peer=await history(b,a);
  check(peer.rows.length===1&&peer.rows[0].actor_id===a&&!peer.hasMore,'partner sees only new paired event');
  const solo=rows.find(r=>r.reference_id===record);
  check((await rpc('burrow_moment_detail_v1',[b,solo.id])).error==='not_found','direct solo recap link stays private');
  await query('delete from pairings where user_id in ($1,$2)',[a,b]);
  await query('insert into pairings(user_id,partner_user_id) values($1,$2),($2,$1)',[a,b]);
  check((await history(b,a)).rows.length===0,'same partner reconnect cannot resurrect former paired event');
  const again=await history(a,b);
  const older=await history(a,b,again.next);
  check([...again.rows,...older.rows].length===35,'owner keeps solo history across relationship generations');
  check(!(await query("select has_function_privilege('authenticated','burrow_history_v1(uuid,uuid,text,timestamptz,uuid,date)','EXECUTE') ok"))[0].ok,'migration retains service-only RPC execution');

}
