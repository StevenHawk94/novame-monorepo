const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID,createHash}=require('node:crypto');
const {PGlite}=require(process.env.BURROW_PGLITE_MODULE||'@electric-sql/pglite');
const {load}=require('./lifecycle-test-utils.cjs');
const sharp=require(require.resolve('sharp',{paths:['./apps/api']}));

test('journal receipt, scoped Moments, real JPEG relay, Free expiry, shared Plus restore and cleanup',async()=>{
  const db=new PGlite(),files=new Map();
  const [a,b,c,device,other]=Array.from({length:5},randomUUID);
  const sql=(s,args=[])=>db.query(s,args).then(r=>r.rows);
  const rpc=async(name,args)=> (await sql('select '+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as value',args))[0].value;
  const migration=name=>fs.readFileSync('supabase/migrations/'+name+'.sql','utf8');
  try{
    await db.exec(`
      create role service_role;create role anon;create role authenticated;
      create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table profiles(id uuid primary key, paid_until timestamptz);
      create table pairings(user_id uuid primary key,partner_user_id uuid,generation text);
      create table moment_events(id uuid primary key default gen_random_uuid(), actor_id uuid,created_at timestamptz default now(),reference_id text,reference_type text,event_type text,payload jsonb,visibility text,pair_low uuid,pair_high uuid);
      create table reflects(id uuid primary key,user_id uuid);
      create table reflect_drafts(idempotency_key text,user_id uuid,saved_reflect_id uuid,finalized_reflect_id uuid);
      create table burrow_record_sharing(record_id uuid primary key,author_id uuid,shared boolean);
      create table burrow_current_moods(owner_id uuid,emotion text constraint burrow_current_moods_emotion_check check(emotion='Happy'));
      create function broadcast_burrow_change() returns trigger language plpgsql as $$begin return new;end$$;
      create function lock_burrow_pair(u uuid)returns uuid language sql as $$select partner_user_id from pairings where user_id=u$$;
      create function burrow_pair_version_v1(u uuid,p uuid)returns text language sql as $$select generation from pairings where user_id=u and partner_user_id=p$$;
      create function has_own_active_plus(u uuid)returns boolean language sql as $$select coalesce(paid_until>now(),false) from profiles where id=u$$;
      create function same_economic_domain_v1(u uuid,p uuid)returns boolean language sql as $$select true$$;
      create function doodle_own_plus_end_v3(u uuid)returns timestamptz language sql as $$select paid_until from profiles where id=u$$;
      create function burrow_has_plus_v1(u uuid)returns boolean language sql as $$select has_own_active_plus(u) or coalesce(has_own_active_plus(lock_burrow_pair(u)),false)$$;
      create function begin_saved_reflect(uuid,jsonb,jsonb,integer,text)returns jsonb language plpgsql as $$
      declare rid uuid;begin
        select saved_reflect_id into rid from reflect_drafts where user_id=$1 and idempotency_key=$2->>'idempotency_key';
        if rid is null then rid:=gen_random_uuid();insert into reflects values(rid,$1);insert into reflect_drafts values($2->>'idempotency_key',$1,rid,null);
        if lock_burrow_pair($1) is not null then insert into burrow_record_sharing values(rid,$1,($2->>'share_to_partner')::boolean);end if;end if;
        return jsonb_build_object('draft',jsonb_build_object('saved_reflect_id',rid));end$$;
      create function burrow_shared_record_v1(uuid,text,uuid,uuid)returns jsonb language sql as $$select jsonb_build_object('id',id) from reflects
        where id::text=$2 and (user_id=$1 or exists(select 1 from burrow_record_sharing where record_id=id and shared and lock_burrow_pair(user_id)=$1))$$;
      create function burrow_moment_record_v1(uuid,text,uuid,uuid)returns jsonb language sql as $$select burrow_shared_record_v1($1,$2,$3,$4)$$;
    `);
    await db.exec(migration('20261126000356_adventure_journal_photos'));
    await db.exec(migration('20261202000373_moments_photo_relay'));
    const gen='a'.repeat(32);
    await sql('insert into profiles(id) values($1),($2),($3)',[a,b,c]);
    await sql('insert into pairings values($1,$2,$3),($2,$1,$3)',[a,b,gen]);
    const reserve=(mood,id,shared=true,key=randomUUID())=>rpc('begin_saved_reflect',[a,{journal_kind:'tap_your_day',journal_mood:mood,journal_photo:id,journal_pair:gen,idempotency_key:key,share_to_partner:shared},{},0,'']);
    const client={rpc:async(name,args)=>({data:name==='journal_collect_photos'?(await sql('select journal_collect_photos($1) path',[args.p_only])).map(r=>r.path):await rpc(name,Object.values(args))}),
      storage:{from:()=>({upload:async(path,bytes)=>{if(files.has(path))return {error:{status:409}};files.set(path,bytes);return {};},
        download:async(path)=>({data:new Blob([files.get(path)])}),remove:async(paths)=>{paths.forEach(p=>files.delete(p));return {};}})}};
    const storage=load('apps/api/src/lib/journal-photo-storage.mjs',{});
    const api=load('apps/api/src/app/api/vnext/journal-photos/route.js',{'next/server':{NextResponse:Response},
      'node:crypto':require('node:crypto'),sharp,'@/lib/app-major-update':{authenticatedUserId:req=>req.headers.get('user'),appMajorUpdateServiceClient:()=>client,majorUpdateEnabled:()=>true},
      '@/lib/burrow-photo.mjs':{photoUUID:x=>typeof x==='string'&&x.length===36},'@/lib/journal-photo-storage.mjs':storage},{Buffer,Response,Blob});
    const call=async(user,action,id,more={})=>(await api.POST(new Request('http://localhost',{method:'POST',headers:{user},body:JSON.stringify({owner:user,action,id,device,...more})}))).json();
    const photo=(await sharp({create:{width:80,height:100,channels:3,background:'#abcdde'}}).jpeg().toBuffer()).toString('base64');
    const upload=async(id)=>assert.equal((await call(a,'upload',id,{photo})).done,true);
    const id=randomUUID(),key=randomUUID(),entry=await reserve('Hungry',id,true,key),record=entry.draft.saved_reflect_id;
    assert.deepEqual(await reserve('Lazy',randomUUID(),true,key),entry);
    assert.equal((await rpc('burrow_moment_record_v1',[b,record,a,b])).mood,'Hungry');
    assert.deepEqual(await rpc('burrow_shared_record_v1',[b,record,a,b]),{id:record,mood:'Hungry',photoId:id});
    assert.equal(await rpc('burrow_shared_record_v1',[c,record,a,b]),null);
    assert.equal(await rpc('journal_record_details',[c,record]),null);
    assert.equal((await reserve('unknown',null)).error,'invalid_journal');
    const onlyMood=await reserve('Lazy',null);
    assert.deepEqual(await rpc('journal_record_details',[a,onlyMood.draft.saved_reflect_id]),{mood:'Lazy'});
    await sql("insert into moment_events(actor_id,reference_id,reference_type,event_type,payload,visibility,pair_low,pair_high) values($1,$3,'reflect','adventure_record_saved','{}','pair',least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid))",[a,b,record]);
    await upload(id);assert.equal((await call(b,'sync')).moments[id].row.record.photoId,id);await upload(id);assert.equal(files.size,1);
    assert.deepEqual((await call(b,'sync')).receive,[id]);
    const received=await call(b,'read',id);
    assert.equal(received.available,true);
    assert.equal(createHash('sha256').update(received.photo).digest('hex'),received.digest);
    assert.equal((await call(b,'read',id,{device:other})).available,false);
    assert.equal((await call(c,'read',id)).available,false);
    assert.equal((await call(b,'ack',id)).done,true);assert.equal(files.size,0);
    assert.equal((await call(b,'ack',id)).done,true);
    assert.equal((await call(b,'read',id)).available,false);
    const late=randomUUID();await reserve('Lazy',late);await upload(late);
    await sql("update adventure_journal_details set sent_at=now()-interval '7 days' where photo_id=$1",[late]);
    assert.equal((await call(b,'read',late)).available,false);
    await storage.cleanJournalPhotos(client);assert.equal(files.size,0);
    assert.ok((await call(a,'sync')).send.some(row=>row.id===late));
    await upload(late);assert.deepEqual((await call(b,'sync')).receive,[late]);
    assert.equal((await call(b,'read',late)).available,true);
    await call(b,'ack',late);assert.ok(!(await call(a,'sync')).send.some(row=>row.id===late));
    await sql("update profiles set paid_until=now()+interval '10 days' where id=$1",[a]);
    const pendingRestore=(await call(b,'sync')).send.find(item=>item.id===id);
    assert.equal(pendingRestore.received,true);
    assert.ok((await call(b,'upload',id,{photo,received:true})).error,'recipient cannot substitute another image');
    assert.equal((await call(b,'upload',id,{photo:received.photo,received:true})).done,true);
    assert.equal((await call(a,'read',id)).available,true);
    assert.equal((await call(b,'read',id,{device:other})).available,true);
    const paid=randomUUID();await reserve('Lazy',paid);await upload(paid);
    await sql("update adventure_journal_details set sent_at=now()-interval '20 days' where photo_id=$1",[paid]);
    assert.equal((await call(b,'read',paid)).available,true);
    assert.equal((await call(b,'ack',paid)).done,true);
    for(const user of [a,b])assert.equal((await call(user,'read',paid,{device:other})).available,true);
    const secret=randomUUID();await reserve('Happy',secret,false);await upload(secret);
    assert.equal((await call(b,'read',secret)).available,false);
    await sql("update profiles set paid_until=now()-interval '1 minute' where id=$1",[a]);
    await storage.cleanJournalPhotos(client);
    assert.equal((await sql('select * from adventure_journal_grants where grace_end is not null')).length,5);
    assert.equal((await sql("select count(*)::int n from adventure_journal_grants where grace_end>now()+interval '29 days'"))[0].n,5);
    await sql("update profiles set paid_until=now()+interval '30 days' where id=$1",[a]);
    await storage.cleanJournalPhotos(client);assert.equal((await sql('select * from adventure_journal_grants where grace_end is not null')).length,0);
    await sql("update profiles set paid_until=null");await storage.cleanJournalPhotos(client);
    await sql("update adventure_journal_grants set grace_end=now()-interval '1 second'");
    await storage.cleanJournalPhotos(client);assert.equal(files.size,0);
    assert.equal((await sql('select * from adventure_journal_grants')).length,0);
    assert.equal((await rpc('journal_record_details',[a,record])).mood,'Hungry');
    await sql("update pairings set generation=repeat('b',32)");
    assert.equal(await rpc('journal_record_details',[b,record]),null);
    assert.equal((await reserve('Lazy',null)).error,'pair_changed');
  }finally{await db.close();}
});
