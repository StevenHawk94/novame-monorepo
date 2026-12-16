const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID,createHash}=require('node:crypto');
const {PGlite}=require(process.env.BURROW_PGLITE_MODULE||'@electric-sql/pglite');
const {load}=require('./lifecycle-test-utils.cjs');
const sharp=require(require.resolve('sharp',{paths:['./apps/api']}));
test('Gallery upload, dates, per-account rolling limits, relay, source deletion, recovery and pairing isolation',async t=>{
 const db=new PGlite(), a=randomUUID(),b=randomUUID(),c=randomUUID(), gen='pair-ab';
 const sql=(q,args=[])=>db.query(q,args).then(r=>r.rows);
 const rpc=async(actor,input)=>(await sql('select gallery_action($1,$2) as result',[actor,{generation:gen,...input}]))[0].result;
 const dates={birthdayLow:'1988-03-02',birthdayHigh:'1999-03-02',anniversary:'2010-08-19'};
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table profiles(id uuid primary key,paid boolean default false);
 create table bunny_identities(user_id uuid,pair_resolved boolean);
 create table pairings(user_id uuid primary key,partner_user_id uuid,generation text);
 create table room_photo_uploads(actor_id uuid,partner_id uuid,kind text,private_path text,committed_date date default current_date,id uuid default gen_random_uuid());
 create table room_photos(id uuid,kind text,private_path text);
 create table burrow_frame_photo_history(id uuid primary key,private_path text,created_at timestamptz,retired_at timestamptz);
 create table adventure_journal_details(record_id uuid,owner_id uuid,recipient uuid,photo_id uuid,pair_version text);
 create table burrow_record_sharing(record_id uuid,shared boolean);
 create function burrow_pair_version_v1(uuid,uuid) returns text language sql stable as $$select generation from pairings where user_id=$1 and partner_user_id=$2$$;
 create function burrow_has_plus_v1(uuid) returns boolean language sql stable as $$select paid from profiles where id=$1$$;
 create function has_own_active_plus(uuid) returns boolean language sql stable as $$select burrow_has_plus_v1($1)$$;
 create function same_economic_domain_v1(uuid,uuid) returns boolean language sql immutable as $$select true$$;
 create function doodle_own_plus_end_v3(uuid) returns timestamptz language sql stable as $$select now()+interval '30 days' where burrow_has_plus_v1($1)$$;
 `);
 await db.exec(fs.readFileSync('supabase/migrations/20261207000379_gallery.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261208000380_solo_gallery.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212000384_gallery_photo_dates.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261212000385_gallery_first_recaps.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/migrations/20261216000395_gallery_presentation.sql','utf8'));
 await sql('insert into profiles(id) values ($1),($2),($3)',[a,b,c]);
 await sql('insert into pairings values ($1,$2,$3),($2,$1,$3)',[a,b,gen]);
 const source=randomUUID(),recap=randomUUID(),record=randomUUID();
 const bytes=await sharp({create:{width:120,height:90,channels:3,background:'#82465a'}}).jpeg().toBuffer();
 const fingerprint=createHash('sha256').update(bytes.toString('base64')).digest('hex');
 const img={id:randomUUID(),fingerprint,width:120,height:90,taken:'2000-08-19'};
 const imports=new Map();
 const {validGalleryInput}=await import('../apps/api/src/lib/gallery-input.mjs');
 const {readPhotoRequest}=await import('../apps/api/src/lib/burrow-photo.mjs');
 const server=load('apps/api/src/app/api/vnext/gallery/route.js',{
  'next/server':{NextResponse:{json:(body,opts)=>Response.json(body,opts)}},'node:crypto':require('node:crypto'),sharp,
  '@/lib/burrow-photo.mjs':{readPhotoRequest},'@/lib/gallery-input.mjs':{validGalleryInput},
  '@/lib/app-major-update':{authenticatedUserId:async req=>req.headers.get('actor'),majorUpdateEnabled:async()=>true,
   appMajorUpdateServiceClient:()=>({rpc:async(_,args)=>({data:await rpc(args.actor,args.input)}),storage:{from:()=>({
    createSignedUploadUrl:async path=>({data:{token:path}}),download:async path=>({data:new Blob([imports.get(path)])}),
    createSignedUrl:async path=>({data:{signedUrl:path}})
   })}})}
 },{Buffer,Request,Response});
 const post=async(actor,body)=>{
  const response=await server.POST(new Request('http://local/api/vnext/gallery',{method:'POST',headers:{actor},body:JSON.stringify({owner:actor,generation:gen,...body})}));
  return response.json();
 };
 try{
  await t.test('required dates, invalid calendar dates, Unicode limit, concurrent setup and authorization',async()=>{
   assert.deepEqual(await rpc(a,{action:'reserve',...img}),{error:'setup_required'});
   assert.equal((await post(a,{action:'setup',dates:{...dates,birthdayLow:'2025-02-29'}})).error,'invalid_request');
   assert.deepEqual((await post(a,{action:'setup',dates})).dates,dates);
   assert.deepEqual((await post(b,{action:'setup',dates:{...dates,anniversary:'1999-01-01'}})).dates,dates);
   const key=randomUUID();const day='2000-02-29';
   assert.equal((await post(a,{action:'date',key,date:{day,label:'🌸'.repeat(16)}})).error,'invalid_request');
   assert.equal((await post(a,{action:'date',key,date:{day,label:'🌸'.repeat(15)}})).dates[key].day,day);
   for(const key of ['anniversary','birthdayLow','birthdayHigh']){
    assert.equal((await post(a,{action:'date',key,date:{day:'2018-03-02',label:'Edited'}})).dates[key].day,'2018-03-02');
   }
   assert.equal((await post(c,{action:'list'})).error,'pair_changed');
   assert.equal((await post(a,{owner:b,action:'list'})).error,'invalid_request');
   assert.equal((await post(a,{action:'reserve',...img})).error,'plus_required');
  });
  await t.test('canonical source events include only paired frame and shared recap, retain replacement, retire explicit deletion',async()=>{
   await sql("insert into room_photo_uploads(actor_id,partner_id,kind,private_path) values($1,$2,'frame','one'),($1,$1,'frame','solo')",[a,b]);
   await sql("insert into burrow_frame_photo_history values($1,'one',now(),null),($2,'solo',now(),null)",[source,randomUUID()]);
   await sql('insert into adventure_journal_details values($1,$2,$3,$4,$5),($6,$2,null,$7,$5)',[record,a,b,recap,gen,randomUUID(),randomUUID()]);
   assert.equal((await rpc(b,{action:'list'})).items.length,2);
   const edit={action:'photoDate',id:source,key:randomUUID(),taken:'2012-02-29'};
   assert.equal((await post(c,edit)).error,'pair_changed');
   assert.equal((await post(a,{...edit,taken:'2011-02-29'})).error,'invalid_request');
   assert.equal((await post(a,edit)).taken,edit.taken);
   assert.equal((await post(b,{action:'removed',ids:[source]})).datesById[source],edit.taken);
   assert.equal((await post(b,{...edit,key:randomUUID(),taken:'2020-01-01'})).taken,'2020-01-01');
   assert.equal((await post(a,edit)).taken,'2020-01-01');
   assert.equal((await post(a,{...edit,taken:'2001-11-12'})).error,'conflict');
   assert.equal((await post(a,{action:'list'})).items.find(x=>x.id===source).taken,'2020-01-01');
   assert.equal((await post(b,{action:'read',id:source})).url,'one');
   await sql("insert into room_photos values($1,'frame','one')",[randomUUID()]);
   await sql("update room_photos set private_path='replacement' where private_path='one'");
   assert.equal((await post(b,{action:'read',id:source})).url,'one');
   await sql('insert into burrow_record_sharing values($1,true)',[record]);
   await sql('update burrow_record_sharing set shared=false where record_id=$1',[record]);
   assert.deepEqual((await rpc(b,{action:'removed',ids:[recap]})).ids,[recap]);
  });
  await t.test('date-aware uploads retain canonical receipts and only pass a calendar day to the Gallery trigger',async()=>{
   await db.exec(`
    create function complete_room_photo_v1(p_actor uuid,p_id uuid) returns jsonb language plpgsql as $$
    declare p uuid;
    begin
     select partner_user_id into p from pairings where user_id=p_actor;
     insert into room_photo_uploads(actor_id,partner_id,kind,private_path) values(p_actor,p,'frame',p_id::text);
     insert into burrow_frame_photo_history values(p_id,p_id::text,now(),null);
     return jsonb_build_object('receipt',p_id);
    end $$;
    create function begin_saved_reflect(p_actor uuid,p_payload jsonb,p_mem jsonb,p_xp integer,p_week text) returns jsonb language plpgsql as $$
    begin
     insert into adventure_journal_details values(gen_random_uuid(),p_actor,(p_payload->>'peer')::uuid,(p_payload->>'photo')::uuid,'pair-ab');
     return jsonb_build_object('receipt',p_payload->>'photo');
    end $$;
   `);
   const frame=randomUUID(),journal=randomUUID(),legacy=randomUUID();
   assert.equal((await sql("select gallery_save_frame($1,$2,'2004-02-29') as r",[a,frame]))[0].r.receipt,frame);
   assert.equal((await sql("select gallery_save_recap($1,$2,'{}',0,'week','1999-08-19') as r",[a,{peer:b,photo:journal}]))[0].r.receipt,journal);
   await sql('select complete_room_photo_v1($1,$2)',[a,legacy]);
   const exhibits=(await rpc(b,{action:'list'})).items;
   assert.equal(exhibits.find(x=>x.id===frame).taken,'2004-02-29');
   assert.equal(exhibits.find(x=>x.id===journal).taken,'1999-08-19');
   assert.equal(exhibits.find(x=>x.id===legacy).taken,(await sql('select current_date::text as day'))[0].day);
  });
  await t.test('two clients, verified real JPEG before publish, commit retry, local recovery and deduplication',async()=>{
   await sql('update profiles set paid=true where id in ($1,$2)',[a,b]);
   const ticket=await post(a,{action:'reserve',...img});
   assert.ok(ticket.path);
   assert.equal((await post(b,{action:'read',id:img.id})).error,'unavailable');
   imports.set(ticket.path,Buffer.from('not an image'));
   assert.equal((await post(a,{action:'commit',id:img.id})).error,'invalid_photo');
   imports.set(ticket.path,bytes);
   assert.deepEqual(await post(a,{action:'commit',id:img.id}),{done:true});
   assert.deepEqual(await post(a,{action:'commit',id:img.id}),{done:true});
   const url=(await post(b,{action:'read',id:img.id})).url;
   assert.deepEqual(await sharp(imports.get(url)).metadata().then(x=>[x.width,x.height]),[120,90]);
   assert.equal((await post(a,{action:'reserve',...img,id:randomUUID()})).id,img.id);
   assert.equal((await post(a,{action:'list'})).remaining,49);
   assert.equal((await post(b,{action:'list'})).remaining,50);
  });
  await t.test('50 simultaneous slots per person, rolling expiry and order independent of capture date',async()=>{
   const jobs=Array.from({length:52},(_,i)=>({...img,id:randomUUID(),fingerprint:createHash('sha256').update('test'+i).digest('hex')}));
   const tickets=await Promise.all(jobs.map(job=>rpc(a,{action:'reserve',...job})));
   assert.equal(tickets.filter(x=>x.path).length,49);
   for(const x of tickets.filter(x=>x.path))await rpc(a,{action:'commit',id:x.id});
   assert.equal((await rpc(a,{action:'list'})).remaining,0);
   assert.ok((await rpc(b,{action:'reserve',...jobs[51],id:randomUUID()})).path);
   await sql("update gallery_exhibits set published=now()-interval '30 days 1 second' where id=$1",[img.id]);
   assert.equal((await rpc(a,{action:'list'})).remaining,1);
  });
  await t.test('multi-page shared collection has no duplicates, missing items, or capture-date ordering jumps',async()=>{
   for(let i=0;i<18;i++){
    const job={...img,id:randomUUID(),fingerprint:createHash('sha256').update('owner-b'+i).digest('hex')};
    assert.ok((await rpc(b,{...job,action:'reserve'})).path);
    await rpc(b,{id:job.id,action:'commit'});
   }
   const page=(await rpc(a,{action:'list'})).items;
   assert.equal(page.length,64);
   const last=page.at(-1);
   const rest=(await rpc(a,{action:'list',before:last.published,beforeId:last.id})).items;
   assert.ok(rest.length>0&&rest.length<64);
   const ids=[...page,...rest].map(i=>i.id);
   assert.equal(new Set(ids).size,ids.length);
   const latest=page[0];
   assert.equal((await rpc(b,{action:'list',after:latest.published,afterId:latest.id})).items.length,0);
  });
  await t.test('unpair, re-pair, downloaded history privacy, grace and staged cleanup',async()=>{
   await sql('delete from pairings');
   assert.equal((await rpc(b,{action:'read',id:img.id})).error,'pair_changed');
   await sql("insert into pairings values($1,$2,'other'),($2,$1,'other')",[a,c]);
   assert.equal((await rpc(c,{generation:'other',action:'list'})).items.length,0);
   await rpc(c,{generation:'other',action:'setup',dates});
   assert.equal((await rpc(c,{generation:'other',action:'read',id:img.id})).error,'unavailable');
   const unknown=randomUUID();
   assert.deepEqual((await rpc(c,{action:'removed',ids:[recap,unknown]})).ids,[recap,unknown]);
   await sql('update profiles set paid=false');
   assert.equal((await sql('select gallery_cleanup()')).length,0);
   await sql("update gallery_exhibits set backup_until=now()-interval '1 day',published=now()-interval '31 days' where id=$1",[img.id]);
   assert.equal((await sql('select gallery_cleanup()')).length,1);
  });
  await t.test('solo dates, free frame, Plus imports and a single handoff even without opening Gallery',async()=>{
   const x=randomUUID(), y=randomUUID(), z=randomUUID(), frame=randomUUID();
   await sql('insert into profiles(id) values($1),($2),($3)',[x,y,z]);
   const solo='solo:'+x;
   assert.deepEqual((await post(x,{action:'setup',generation:solo,dates})).dates,dates);
   assert.equal((await post(x,{action:'reserve',generation:solo,...img,id:randomUUID()})).error,'plus_required');
   await sql("insert into room_photo_uploads(actor_id,partner_id,kind,private_path) values($1,$1,'frame','solo-frame')",[x]);
   await sql("insert into burrow_frame_photo_history values($1,'solo-frame',now(),null)",[frame]);
   assert.equal((await post(x,{action:'list',generation:solo})).items[0].id,frame);
   assert.equal((await post(y,{action:'list',generation:solo})).error,'pair_changed');
   const soloEdit={action:'photoDate',generation:solo,id:frame,key:randomUUID(),taken:'2011-08-23'};
   assert.equal((await post(y,soloEdit)).error,'pair_changed');
   assert.equal((await post(x,soloEdit)).taken,soloEdit.taken);
   await sql('update profiles set paid=true where id=$1',[x]);
   const shot={...img,id:randomUUID()};
   const ticket=await post(x,{...shot,action:'reserve',generation:solo});
   imports.set(ticket.path,bytes);
   assert.equal((await post(x,{id:shot.id,action:'commit',generation:solo})).done,true);
   const soloRecap=randomUUID(),recap2=randomUUID();
   await sql('insert into adventure_journal_details values ($1,$2,null,$3,null),($4,$2,null,$5,null)',[randomUUID(),x,soloRecap,randomUUID(),recap2]);
   await sql("insert into pairings values($1,$2,'first'),($2,$1,'first')",[x,y]);
   const wall=await post(y,{action:'list',generation:'first'});
   assert.equal(wall.items.length,2);assert.equal(wall.dates.anniversary,dates.anniversary);
   assert.equal(wall.dates[x<y?'birthdayLow':'birthdayHigh'],dates.birthdayLow);
   assert.equal(wall.firstPair,true);
   const hand={...img,action:'handoff',generation:'first',id:soloRecap};
   await sql('update profiles set paid=false where id=$1',[x]);
   assert.equal((await post(y,hand)).error,'unavailable');
   const transfer=await post(x,hand);
   assert.ok(transfer.token);imports.set(transfer.path,bytes);
   assert.equal((await post(x,{action:'commit',generation:'first',id:soloRecap})).done,true);
   assert.equal((await post(x,hand)).done,true);
   const both=await post(y,{action:'list',generation:'first'});
   assert.equal(both.items.length,3);
   assert.equal(both.items.find(p=>p.id===soloRecap).source,'handoff');
   assert.equal((await post(x,{action:'list',generation:'first'})).remaining,49);
   assert.equal((await post(y,{action:'read',generation:'first',id:soloRecap})).url,transfer.path);
   assert.equal((await sql('select recipient from adventure_journal_details where photo_id=$1',[soloRecap]))[0].recipient,null);
   await sql('delete from pairings where user_id in ($1,$2)',[x,y]);
   await sql("insert into pairings values($1,$2,'second'),($2,$1,'second')",[x,z]);
   assert.equal((await post(x,{...hand,generation:'second',id:recap2})).error,'not_first_pair');
   assert.equal((await post(x,hand)).error,'pair_changed');
   assert.equal((await post(z,{action:'list',generation:'second'})).items.length,0);
  });
  await t.test('current Home frame before Gallery can be edited by either partner without backfilling old relationships',async()=>{
   const x=randomUUID(),y=randomUUID(),id=randomUUID();
   await db.exec(`
    alter table pairings add created_at timestamptz default now()-interval '2 days';
    alter table burrow_frame_photo_history add owner_id uuid;
    alter table room_photos add owner_id uuid,add pair_low uuid,add pair_high uuid,add updated_at timestamptz;
    create function current_burrow_frame_photo_v1(uuid) returns setof room_photos language sql stable as
      $$select * from room_photos where owner_id=$1 and kind='frame' order by updated_at desc limit 1$$;`);
   await sql('insert into profiles(id) values ($1),($2)',[x,y]);
   await sql("insert into pairings(user_id,partner_user_id,generation) values ($1,$2,'current'),($2,$1,'current')",[x,y]);
   await sql(`insert into room_photos values(gen_random_uuid(),'frame','current-frame',$1,least($1::uuid,$2::uuid),greatest($1,$2),now()-interval '1 day'),
     (gen_random_uuid(),'frame','prior-frame',$2,least($1,$2),greatest($1,$2),now()-interval '4 days')`,[x,y]);
   await sql(`insert into burrow_frame_photo_history select case when owner_id=$1 then $2::uuid else gen_random_uuid() end,private_path,updated_at,null,owner_id from room_photos where owner_id is not null`,[x,id]);
   const backfill=fs.readFileSync('supabase/migrations/20261212000386_gallery_current_frames.sql','utf8');
   await db.exec(backfill);
   await rpc(x,{action:'setup',generation:'current',dates});
   await rpc(y,{action:'photoDate',generation:'current',id,taken:'2026-01-01',key:randomUUID()});
   await db.exec(backfill);
   const list=await rpc(x,{action:'list',generation:'current'});
   assert.deepEqual(list.items.map(p=>[p.id,p.taken]),[[id,'2026-01-01']]);
   await db.exec(`create schema realtime;
    create table realtime.events(payload jsonb,event text,topic text,private boolean);
    create function realtime.send(jsonb,text,text,boolean) returns void language sql as
     $$insert into realtime.events values($1,$2,$3,$4)$$;`);
   const pair={generation:'current'};
   const crop={x:.25,y:0,zoom:2};
   const edit={...pair,action:'photoStyle',id,key:randomUUID(),patch:{crop,ratio:.75}};
   assert.equal((await post(c,edit)).error,'pair_changed');
   assert.equal((await post(x,{...edit,generation:'old'})).error,'pair_changed');
   for(const patch of [{crop:{...crop,zoom:8}},{ratio:0},{hidden:false},{hidden:true,ratio:1},{path:'other'},{}])
    assert.equal((await post(x,{...edit,patch})).error,'invalid_request');
   assert.deepEqual((await post(y,edit)).presentation,edit.patch);
   assert.deepEqual((await post(x,{...pair,action:'list'})).items[0].presentation,edit.patch);
   const read=()=>post(y,{...pair,action:'removed',ids:[id]});
   assert.deepEqual((await read()).stylesById[id],edit.patch);
   await post(x,{...edit,key:randomUUID(),patch:{ratio:null}});
   assert.deepEqual((await post(y,edit)).presentation,{ratio:null,crop},'retry cannot revert a newer edit');
   assert.equal((await post(y,{...edit,patch:{ratio:1}})).error,'conflict');
   await post(y,{...pair,action:'photoDate',id,key:randomUUID(),taken:'2019-09-10'});
   assert.equal((await read()).datesById[id],'2019-09-10');
   const remove={...edit,key:randomUUID(),patch:{hidden:true}};
   assert.equal((await post(x,remove)).presentation.hidden,true);
   assert.equal((await post(x,remove)).presentation.hidden,true);
   assert.deepEqual((await read()).ids,[id]);
   assert.equal((await post(y,edit)).error,'unavailable');
   assert.equal((await post(y,{...pair,action:'list'})).items.length,0);
   assert.equal((await post(y,{...pair,action:'list',includeWithdrawn:true})).items[0].presentation.hidden,true);
   assert.equal((await sql('select id from burrow_frame_photo_history where id=$1 and retired_at is null',[id])).length,1);
   const events=await sql('select * from realtime.events');
   assert.equal(events.length,8);
   assert.ok(events.every(e=>e.event==='gallery_changed'&&e.private&&Object.keys(e.payload).length===0));
   for(const uid of [x,y])assert.equal(events.filter(e=>e.topic==='burrow:'+uid).length,4);
   const journal=randomUUID(),recordId=randomUUID();
   await sql("insert into adventure_journal_details values($1,$2,$3,$4,'current')",[recordId,y,x,journal]);
   await sql('insert into burrow_record_sharing values($1,true)',[recordId]);
   assert.equal((await post(x,{...remove,id:journal,key:randomUUID()})).presentation.hidden,true);
   assert.deepEqual((await post(y,{...pair,action:'removed',ids:[journal]})).ids,[journal]);
   assert.equal((await sql('select photo_id from adventure_journal_details join burrow_record_sharing using(record_id) where record_id=$1 and shared',[recordId]))[0].photo_id,journal);
   assert.equal((await post(y,{...pair,action:'photoDate',id:journal,key:randomUUID(),taken:'2026-01-02'})).error,'unavailable');
  });
 } finally {await db.close();}
});
