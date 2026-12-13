const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
function harness(){let user='A',epoch=1,identity,refresh=0,reads=[],published=[],waiters=new Set();const time=clock();let snapshot={data:{profile:{id:'A'},partner:{id:'B'},pairVersion:'p1',pairAccessVerified:true}};
 const imports={
 'react-native':{AppState:{currentState:'active'}},'./session-lifecycle':{sessionUserId:()=>user,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{identity=fn;}},
 './burrow-store':{getBurrowSnapshot:()=>snapshot,subscribeBurrowSnapshot:fn=>{waiters.add(fn);return()=>waiters.delete(fn);},refreshBurrow:async()=>{refresh++;}},
 './notification-content-version':{notificationScope:d=>d.profile.id+':'+d.partner?.id+':'+d.pairVersion},
 './burrow-game-room-api':{gameSession:async id=>{reads.push(['game',id]);return game.promise;}},'./burrow-game-room-cache':{cacheGameSession:(...a)=>published.push(a)},'./burrow-game-local':{reconcileLocalGame:v=>v},
 './plushie-touch-store':{setPlushieTouchScope:s=>reads.push(['touch-scope',s]),prepareTouchMessage:async(...a)=>reads.push(['touch',...a]),refreshPlushieTouch:async()=>reads.push(['touch-meta'])},
 './surprise-api':{loadSurpriseMedia:async(...a)=>reads.push(['surprise',...a])},'./surprise-inbox':{refreshSurpriseInbox:async()=>reads.push(['inbox'])},
 './adventure-prefetch':{warmAdventureCompletion:async d=>reads.push(['adventure',d.activeAdventure?.id])}};
 const game=deferred(),api=load('apps/mobile/src/lib/system-notification-open.ts',imports,time.globals);
 return{api,reads,published,game,time,refresh:()=>refresh,snapshot:()=>snapshot,set:v=>{snapshot=v;waiters.forEach(f=>f());},switch:()=>{user='C';epoch++;identity();},waiters};
}
test('notification destinations match specified pages and keep immutable content IDs',()=>{
 const route=load('apps/mobile/src/lib/system-notification-routing.ts').systemNotificationDestination,id='11111111-1111-4111-8111-111111111111';
 for(const type of ['affection_received','adventure_completed','adventure_invite','adventure_reminder'])assert.equal(route({type,surpriseId:id}).params.screen,'index');
 assert.equal(route({type:'surprise_received',surpriseId:id}).pathname,'/(main)/surprise-window');
 assert.equal(route({type:'surprise_received',surpriseId:id}).params.id,id);
 assert.equal(route({type:'game_invite',sessionId:id}).pathname,'/(main)/game-room');assert.equal(route({type:'game_ready',sessionId:id}).params.result,'1');assert.equal(route({type:'plushie_touch',messageId:id}).params.section,'partner_room');assert.equal(route({type:'plushie_touch',messageId:id}).params.messageId,id);
});
test('direct content starts immediately, deduplicates and cannot publish across identity changes',async()=>{
 const h=harness(),data={type:'game_invite',sessionId:'exact-game',recipientUserId:'A'};h.api.prioritizeSystemNotification(data);await flush();assert.deepEqual(h.reads,[['game','exact-game']]);assert.equal(h.refresh(),0);
 h.api.prioritizeSystemNotification(data);await flush();assert.equal(h.reads.length,1);h.switch();h.game.resolve({id:'exact-game'});await flush();assert.equal(h.published.length,0);
});
test('pending relationship waits only for authorized scope, then targets Touch ID with metadata in parallel; never marks read',async()=>{
 const h=harness(),valid=h.snapshot();h.set({data:{...valid.data,pairAccessVerified:false}});h.api.prioritizeSystemNotification({type:'plushie_touch',messageId:'exact-touch'});await flush();assert.equal(h.reads.length,0);assert.equal(h.refresh(),1);
 h.set(valid);await flush();assert.equal(h.reads[1][0],'touch');assert.equal(h.reads[1][1],'exact-touch');assert.equal(h.reads[1][2].direct,true);assert.equal(h.reads[2][0],'touch-meta');assert.equal(h.waiters.size,0);
});
test('surprise downloads exact media before broad inbox; stale recipient and 15s unavailable scope are bounded',async()=>{
 const h=harness();h.api.prioritizeSystemNotification({type:'surprise_received',surpriseId:'exact-surprise',recipientUserId:'other'});await flush();assert.equal(h.reads.length,0);
 h.api.prioritizeSystemNotification({type:'surprise_received',surpriseId:'exact-surprise'});await flush();assert.deepEqual(h.reads,[['surprise','A','p1','exact-surprise'],['inbox']]);
 const slow=harness();slow.set({data:null});slow.api.prioritizeSystemNotification({type:'plushie_touch',messageId:'late'});assert.equal(slow.waiters.size,1);slow.time.advance(15000);assert.equal(slow.waiters.size,0);
});
test('Home small records reuse bootstrap; completion art targets only the same adventure',async()=>{
 const h=harness(),s=h.snapshot();s.data.activeAdventure={id:'trip'};h.api.prioritizeSystemNotification({type:'adventure_completed',adventureId:'trip'});await flush();assert.equal(h.refresh(),1);assert.deepEqual(h.reads,[['adventure','trip']]);
});
