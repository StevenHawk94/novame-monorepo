const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,deferred,flush}=require('./lifecycle-test-utils.cjs');
function harness(){
 const values=new Map(),calls=[],identities=new Set();let epoch=1,owner='A',invalidated=false,restored=false,data={profile:{id:'A'},partner:{id:'B'},pairVersion:'v1',pairAccessVerified:true},now=Date.now();
 let response=()=>Promise.resolve({items:[photo('one',now)],hasPlus:true,nextCursor:null});
 const imports={'./api':{apiClient:{get:path=>{calls.push(path);return response(path);}}},'./async-lifecycle':{withDeadline:x=>x},
  './burrow-store':{getBurrowSnapshot:()=>({data,pairInvalidated:invalidated}),canPresentRestoredRoomAppearance:()=>restored},'./session-lifecycle':{sessionEpoch:()=>epoch,sessionUserId:()=>owner,subscribeSessionIdentity:fn=>{identities.add(fn);}},
  './room-photo-presentation':load('apps/mobile/src/lib/room-photo-presentation.ts',{'./session-lifecycle':{sessionUserId:()=>owner}}),
  './storage':{storage:{getString:k=>values.get(k),set:(k,v)=>values.set(k,v)}},'../shared/storage/keys':{kBurrowFrameHistory:{name:'history'}}};
 const open=()=>load('apps/mobile/src/lib/frame-photo-history.ts',imports,{Date:Object.assign(class extends Date{static now(){return now;}},{parse:Date.parse})});
 const api=open();return {api,open,values,calls,get scope(){return api.frameHistoryScope();},get now(){return now;},
  advance:ms=>now+=ms,respond:fn=>response=fn,pair:()=>data={...data,pairVersion:'v2'},deny:()=>{restored=false;invalidated=true;data={...data,pairAccessVerified:false};},
  cold:()=>{restored=true;invalidated=true;data={...data,pairAccessVerified:false,roomPhotoCacheScope:`${owner}:${data.partner?.id??''}:${data.pairVersion??''}`};},verify:()=>{restored=false;invalidated=false;data={...data,pairAccessVerified:true};},
  solo:()=>{data={profile:{id:owner}};invalidated=false;restored=false;},switch(){epoch++;owner='C';data={profile:{id:'C'}};values.clear();identities.forEach(fn=>fn());}};
}
function photo(id,at){return {id,createdAt:new Date(at).toISOString(),updatedAt:new Date(at).toISOString(),url:'https://private.invalid/'+id,expiresAt:at+120000};}
test('history opens from a bounded persisted index; no signed URLs/paths/bytes are persisted',async()=>{
 const h=harness();await h.api.readFrameHistory(h.scope,{revision:'one'});assert.equal(h.calls.length,1);
 const disk=h.values.get('history');assert.doesNotMatch(disk,/https:|private_path|expiresAt/);
 assert.equal(h.open().cachedFrameHistory(h.scope).items[0].id,'one');
 await h.api.readFrameHistory(h.scope,{revision:'one'});assert.equal(h.calls.length,1,'reopening a fresh head does not fetch again');
 h.advance(60001);await h.api.readFrameHistory(h.scope,{revision:'one'});assert.equal(h.calls.length,2);
});
test('offline cold restart paints the known index, without granting URL/download or network permission',async()=>{
 const h=harness(),scope=h.scope;await h.api.readFrameHistory(scope,{revision:'one'});
 h.cold();const cold=h.open();
 assert.equal(cold.frameHistoryScope(),scope);assert.equal(cold.frameHistoryCurrent(scope),false);
 assert.equal(cold.frameHistoryCacheCurrent(scope),true);
 const photo=cold.cachedFrameHistory(scope).items[0];assert.equal(photo.id,'one');assert.equal(photo.url,undefined);
 await assert.rejects(cold.readFrameHistory(scope),/session_changed/);
 await assert.rejects(cold.frameHistoryPhotoUrl(scope,photo),/session_changed/);
 assert.equal(h.calls.length,1,'cached presentation cannot create a new private request');
 h.verify();assert.equal(cold.frameHistoryCurrent(scope),true);
 h.deny();assert.equal(cold.cachedFrameHistory(scope),null);assert.equal(cold.frameHistoryCacheCurrent(scope),false);
});
test('a solo owner can paint saved history behind the initial identity barrier but cannot create a network read',async()=>{
 const h=harness();h.solo();const scope=h.scope;await h.api.readFrameHistory(scope);
 h.cold();const cold=h.open();assert.equal(cold.frameHistoryScope(),scope);assert.equal(cold.cachedFrameHistory(scope).items.length,1);
 assert.equal(cold.frameHistoryCurrent(scope),false);await assert.rejects(cold.readFrameHistory(scope),/session_changed/);
 h.deny();assert.equal(cold.cachedFrameHistory(scope),null);
});
test('metadata refresh never clears the cached page while offline; changed current photo bypasses freshness',async()=>{
 const h=harness();await h.api.readFrameHistory(h.scope,{revision:'one'});h.respond(()=>Promise.reject(Error('offline')));
 await assert.rejects(h.api.readFrameHistory(h.scope,{revision:'two'}),/offline/);assert.equal(h.api.cachedFrameHistory(h.scope).items[0].id,'one');
});
test('history reads are single-flight, preserve pagination on head refresh and deduplicate pages',async()=>{
 const h=harness(),gate=deferred(),scope=h.scope;h.respond(()=>gate.promise);
 const a=h.api.readFrameHistory(scope),b=h.api.readFrameHistory(scope);assert.equal(a,b);assert.equal(h.calls.length,1);
 gate.resolve({items:[photo('new',h.now)],hasPlus:true,nextCursor:{createdAt:'2026-01-01',id:'new'}});await a;
 h.respond(()=>Promise.resolve({items:[photo('old',h.now-86400000)],hasPlus:true,nextCursor:null}));
 await h.api.readFrameHistory(scope,{more:true});assert.equal(h.api.cachedFrameHistory(scope).items.length,2);
 h.respond(()=>Promise.resolve({items:[photo('new',h.now)],hasPlus:true,nextCursor:{createdAt:'2026-01-01',id:'new'}}));
 await h.api.readFrameHistory(scope,{force:true});assert.equal(h.api.cachedFrameHistory(scope).items.length,2);
 assert.equal(h.api.cachedFrameHistory(scope).nextCursor,null,'retained tail keeps its correct cursor');
});
test('older head response cannot overwrite a newer current-photo revision',async()=>{
 const h=harness(),one=deferred(),two=deferred(),scope=h.scope;
 h.respond(()=>one.promise);const a=h.api.readFrameHistory(scope,{revision:'one'});
 h.respond(()=>two.promise);const b=h.api.readFrameHistory(scope,{revision:'two'});
 two.resolve({items:[photo('latest',h.now)],hasPlus:true,nextCursor:null});await b;
 one.resolve({items:[photo('stale',h.now)],hasPlus:true,nextCursor:null});await a;
 assert.equal(h.api.cachedFrameHistory(scope).items[0].id,'latest');
});
test('persisted metadata truncation resumes at its retained tail instead of skipping unpersisted pages',async()=>{
 const h=harness();let batch=0;
 h.respond(()=>Promise.resolve({items:Array.from({length:30},(_,i)=>photo('p'+(batch*30+i),h.now-(batch*30+i)*1000)),hasPlus:true,nextCursor:{createdAt:new Date(h.now-(batch*30+29)*1000).toISOString(),id:'p'+(batch*30+29)}}));
 await h.api.readFrameHistory(h.scope);batch++;await h.api.readFrameHistory(h.scope,{more:true});batch++;await h.api.readFrameHistory(h.scope,{more:true});
 const saved=h.open().cachedFrameHistory(h.scope);assert.equal(saved.items.length,60);assert.equal(saved.nextCursor.id,'p59');
});
for(const reason of ['pair','deny','switch'])test(`history late response after ${reason} cannot publish private metadata`,async()=>{
 const h=harness(),gate=deferred(),scope=h.scope;h.respond(()=>gate.promise);const work=h.api.readFrameHistory(scope);h[reason]();
 gate.resolve({items:[photo('old',h.now)],hasPlus:true,nextCursor:null});await assert.rejects(work,/session_changed/);
 assert.equal(h.api.cachedFrameHistory(scope),null);assert.equal(h.values.has('history'),false);
});
test('Free/expired Plus still hides photos older than seven days immediately, without waiting on metadata',()=>{
 const h=harness(),rows=[photo('recent',h.now),photo('old',h.now-8*86400000)];
 assert.equal(h.api.visibleFrameHistory(rows,false,h.now).length,1);assert.equal(h.api.visibleFrameHistory(rows,true,h.now).length,2);
});
test('archive photo URL refresh uses owner history, not the current-room photo RPC; relation revocation fences it',async()=>{
 const h=harness(),scope=h.scope;await h.api.readFrameHistory(scope);const p=h.api.cachedFrameHistory(scope).items[0];
 assert.equal(await h.api.frameHistoryPhotoUrl(scope,p),p.url);assert.equal(h.calls.length,1);
 h.advance(120001);const gate=deferred();h.respond(()=>gate.promise);const work=h.api.frameHistoryPhotoUrl(scope,p);assert.match(h.calls.at(-1),/mode=history&before=/);
 h.pair();gate.resolve({items:[p]});await assert.rejects(work,/session_changed/);
});
test('all History images use the existing versioned private FILE resolver, not direct signed URLs or a second photo cache',()=>{
 const source=fs.readFileSync('apps/mobile/app/(main)/frame-photo-history.tsx','utf8');
 assert.match(source,/useRoomPhotoResource\(photo,resolve,current\)/);assert.doesNotMatch(source,/uri:item\.url|uri:selected\.url|setInterval/);
 assert.match(source,/afterUiSettles\(refresh\)/);assert.match(source,/useBurrowSelector/);
 const options=fs.readFileSync('apps/mobile/src/lib/main-navigation-options.ts','utf8');assert.match(options,/animationDuration: 300/);
 const route=fs.readFileSync('apps/mobile/app/(main)/burrow-detail.tsx','utf8');assert.match(route,/section==='affection'.*AffectionDestination/);
});
