const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./lifecycle-test-utils.cjs');
const lib=name=>load('apps/mobile/src/lib/'+name+'.ts');
test('only ordinary returning Home can finish visually without notification authority',()=>{
 for(const cold of [true,false])for(const ordinary of [true,false]){
  const h=lib('home-entry-readiness');h.setHomeEntryExperience('burrow');
  if(cold)h.beginColdLaunchBudget();
  h.beginHomeEntry({target:'home',returning:ordinary,forceHomeData:true});
  const {attempt}=h.getHomeEntryState();
  for(const key of ['tab:index','tab:burrow','tab:quests','tab:shop','tab:friends','tabs-layout','burrow-data','burrow-layout','burrow-art'])h.markHomeEntryAsset(key,attempt);
  h.setPersonalHomeReady(true,attempt);
  assert.equal(h.homeEntryDataIsReady(),false);
  h.markHomeEntryAsset('tabs-input',attempt);
  assert.equal(h.homeEntryIsReady(),ordinary&&cold);
  assert.equal(h.homeEntryDataIsReady(),ordinary&&cold);
  assert(!h.getHomeEntryState().ready.includes('burrow-notifications'));
  h.setPersonalHomeReady(false,attempt);assert.equal(h.homeEntryIsReady(),false);
  h.setPersonalHomeReady(true,attempt);h.beginHomeEntry({target:'home',forceHomeData:true});
  assert.equal(h.homeEntryIsReady(),false);
  h.markHomeEntryAsset('burrow-notifications',attempt);assert(h.homeEntryIsReady());
 }
});
test('directory coverage includes aliases, gated pages, each dynamic room and all stacks',()=>{
 const p=lib('page-cache-policy');
 const actual=fs.readdirSync('apps/mobile/app',{recursive:true}).filter(f=>/\.[jt]sx?$/.test(f)&&!/(^|\/)_layout\.[jt]sx?$/.test(f)).map(f=>f.replace(/\.[jt]sx?$/,'')).sort();
 assert.deepEqual(Object.keys(p.pagePolicies).sort(),actual);
 const sections=fs.readFileSync('apps/mobile/app/(main)/burrow-detail.tsx','utf8').match(/const allowed:BurrowSection\[\]=\[(.*?)\]/)[1].replaceAll("'",'').split(',');
 assert.deepEqual(Object.keys(p.roomPolicies).sort(),sections.sort());
 assert.equal(p.pageLabel(['(main)','burrow-detail'],'ABCSECRET'),'other');
 assert.equal(p.pageLabel(['secret@example.com']),'other');
});
test('silent reads coalesce and late, invalid or failed drafts cannot replace a complete view',async()=>{
 const {deferred}=require('./lifecycle-test-utils.cjs'),r=lib('display-refresh').createDisplayRefresh();
 const pending=deferred(),art=deferred();let visible='old',allowed=true,calls=0;
 const read=(version,io)=>r.run('page',version,()=>{calls++;return io;},()=>allowed,next=>{visible=next;});
 const first=read('1',pending.promise);assert.equal(first,read('1',pending.promise));
 const second=read('2',art.promise);assert.equal(calls,2);
 pending.resolve('obsolete');await first;assert.equal(visible,'old');
 art.resolve('complete');await second;assert.equal(visible,'complete');
 await assert.rejects(read('3',Promise.reject(Error('offline'))));assert.equal(visible,'complete');
 const cancelled=read('4',Promise.resolve('late'));allowed=false;await cancelled;assert.equal(visible,'complete');
 allowed=true;const other=read('5',Promise.resolve('revoked'));r.clear();await other;assert.equal(visible,'complete');
});
test('scroll survives same catalog, never another layout, relationship or login',()=>{
 let owner='A',epoch=1,clear;
 const {listViewport}=load('apps/mobile/src/lib/page-view-state.ts',{'./session-lifecycle':{
 sessionUserId:()=>owner,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>clear=fn}});
 const first=()=>listViewport('A:B:1','gifts','400'),view=first();
 const event={nativeEvent:{contentSize:{width:400,height:1200},layoutMeasurement:{width:400,height:800},contentOffset:{x:0,y:600}}};
 view.onScrollEndDrag(event);assert.equal(first().contentOffset.y,400);
 assert(!listViewport('A:B:1','gifts','600').contentOffset);
 assert(!listViewport('A:B:2','gifts','400').contentOffset);
 view.onMomentumScrollEnd(event);assert(!first().contentOffset);
 epoch++;clear();view.onScrollEndDrag(event);assert(!first().contentOffset);
 owner='C';assert(!first().onScrollEndDrag);
});
test('route timing stays bounded, strips index aliases and never treats a frame as permission',()=>{
 const p=lib('page-cache-policy'),t=lib('interaction-timing');
 assert.equal(p.pageLabel(['(main)','(tabs)']),'(main)/(tabs)/index');
 for(let i=0;i<80;i++)t.startPageSample(p.pageLabel(['(main)','burrow-detail'],'memories_room'))();
 assert.equal(t.pageSamples().length,64);assert.equal(t.pageSamples().at(-1).page,'room/memories_room');
});
test('concurrent launch readers share only the current session flight, writes get their own read',async()=>{
 const {deferred}=require('./lifecycle-test-utils.cjs'),calls=[];let epoch=1;
 const auth=load('apps/mobile/src/lib/auth.ts',{
  'expo-apple-authentication':{},'@react-native-google-signin/google-signin':{},'expo-crypto':{},'react-native':{Platform:{OS:'ios'}},
  './session-lifecycle':{sessionEpoch:()=>epoch},'./supabase':{supabase:{auth:{getSession:()=>{const d=deferred();calls.push(d);return d.promise;}}}},
 });
 const a=auth.getCurrentSession('launch');assert.equal(a,auth.getCurrentSession('launch'));
 const write=auth.getCurrentSession();assert.notEqual(a,write);
 epoch++;const b=auth.getCurrentSession('launch');assert.notEqual(a,b);
 calls[0].resolve({data:{session:null}});await a;assert.equal(auth.getCurrentSession('launch'),b);
 calls[1].resolve({data:{session:null}});calls[2].resolve({data:{session:null}});await Promise.all([b,write]);
 const again=auth.getCurrentSession('launch');assert.equal(calls.length,4);calls[3].resolve({data:{session:null}});await again;
});
