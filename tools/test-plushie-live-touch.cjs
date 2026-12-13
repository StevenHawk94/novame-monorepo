const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const domain={...load('packages/domain/src/live-touch-note.ts'),...load('packages/domain/src/plushie-touch.ts')};
const archiveApi=load('apps/mobile/src/lib/live-touch-note-api.ts',{'@novame/domain':domain,'./api':{apiClient:{}}});
const routes=load('apps/mobile/src/lib/system-notification-routing.ts');
const reanimated={'react-native-reanimated':{Easing:{bezierFn:()=>t=>t}}};
const motion=load('apps/mobile/src/components/burrow/live-touch-motion.ts',reanimated);
const tuple=value=>JSON.parse(JSON.stringify(value));

test('live wire preserves beat times and omits geometry and repeated releases',()=>{
 const events=[[0,0,0,500,900],[200,8,0,500,900],[314,7,0,55,0],[430,2,0,500,900],[620,4,0,0,0],[630,5,0,0,0]];
 const beats=events.flatMap(event=>{const beat=domain.liveTouchBeat(event);return beat?[beat]:[];});
 assert.deepEqual(tuple(beats),[[0,0,0,0],[200,0,1,0],[314,1,0,55],[620,2,0,0],[630,3,0,0]]);
 assert.ok(domain.validLiveTouchBeats(beats));
 assert.deepEqual(tuple(domain.newLiveTouchBeats(beats,314)),[[314,1,0,55],[620,2,0,0],[630,3,0,0]]);
 for(const malformed of [[[60000,0,0,0]],[[0,2,1,0]],[[0,0,0,0,5]],[[10,1,0,11]],[[20,3,0,0],[10,3,0,0]]])
  assert.equal(domain.validLiveTouchBeats(malformed),false);
});
test('new notifications route by exact live ID and legacy notifications continue to Partner’s Room',()=>{
 const data={type:'plushie_touch',messageId:'11111111-2222-4444-8888-123456789012'};
 assert.deepEqual(tuple(routes.systemNotificationDestination({...data,touchLive:true})),{
  pathname:'/(main)/plushie-touch',params:{mode:'live',messageId:data.messageId},
 });
 assert.equal(routes.systemNotificationDestination(data).params.section,'partner_room');
 assert.equal(routes.systemNotificationDestination({...data,messageId:'wrong',touchLive:true}),null);
});

test('live API negotiates archive sealing without changing legacy start, authorization, or push behavior',async()=>{
 const pair='a'.repeat(32),id='11111111-1111-4111-8111-111111111111',calls=[],pushes=[];
 let missing=false;
 const route=load('apps/api/src/app/api/vnext/plushie-touch/live/route.js',{
  'next/server':{NextResponse:Response,after:callback=>pushes.push(callback)},
  '@novame/domain':domain,
  '@/lib/push-notifications':{drainPushNotificationOutbox:async()=>{}},
  '@/lib/app-major-update':{authenticatedUserId:async()=>id,majorUpdateEnabled:async()=>true,
   appMajorUpdateServiceClient:()=>({rpc:async(name,args)=>{
    calls.push([name,tuple(args)]);
    if(name==='touch_live_start_sealing_v6'&&missing)return {error:{code:'PGRST202'}};
    return {data:name==='touch_live_seal_v6'?{total:args.p_total}:{id,recipientId:'B'}};
   }})},
  '@/lib/security-boundary':{securityRateLimit:async()=>{},securityFailure:()=>Response.json({error:'unavailable'},{status:503})},
 },{URL,Response});
 const post=body=>route.POST(new Request('https://test.invalid/api/vnext/plushie-touch/live',{
  method:'POST',body:JSON.stringify({id,pair,actorId:'forged',...body}),
 }));
 const start={action:'start',toy:'toy',photo:id,beats:[[0,0,0,0]]};
 assert.equal((await post(start)).status,200);
 assert.equal(calls.at(-1)[0],'touch_live_start_v6');
 assert.equal((await post({...start,sealArchive:true})).status,200);
 assert.equal(calls.at(-1)[0],'touch_live_start_sealing_v6');
 missing=true;assert.equal((await post({...start,sealArchive:true})).status,200);
 assert.deepEqual(calls.slice(-2).map(call=>call[0]),['touch_live_start_sealing_v6','touch_live_start_v6']);
 assert.equal((await post({action:'seal',total:1000})).status,400);
 const result=await post({action:'seal',total:2});assert.equal(result.status,200);assert.deepEqual(await result.json(),{total:2});
 assert.deepEqual(calls.at(-1),['touch_live_seal_v6',{p_user:id,p_pair:pair,p_id:id,p_total:2}]);
 assert.equal(pushes.length,3);
});

test('sender journals the first beat immediately and retries the same immutable batch after a lost response',async()=>{
 const {clock,flush}=require('./lifecycle-test-utils.cjs'),time=clock(),disk=new Map(),calls=[];
 const accepted=[],errors=[];
 let attempt=0;
 const sender=load('apps/mobile/src/lib/live-touch-note-sender.ts',{
  'expo-crypto':{randomUUID:()=>'command'},'@novame/domain':domain,
  '../shared/storage/keys':{kLiveTouchSender:{name:'job'}},
  './storage':{storage:{set:(k,v)=>disk.set(k,v),getString:k=>disk.get(k),remove:k=>disk.delete(k)}},
  './session-lifecycle':{sessionUserId:()=>'A',subscribeSessionIdentity(){}},
  './live-touch-note-api':{
   async startLiveTouch(payload){assert.ok(disk.has('job'));calls.push(payload);return {id:'command',startedAt:'now',endsAt:'later'};},
   async appendLiveTouch(payload){calls.push(payload);if(!attempt++)throw Error('lost receipt');return {next:3};},
  },
 },time.globals);
 sender.setLiveTouchSenderScope('A:B:pair');
 sender.recordLiveTouchBeats('A:B:pair','rec','toy','photo',[[0,0,0,0]],e=>errors.push(e),()=>accepted.push(true));
 await flush();
 sender.recordLiveTouchBeats('A:B:pair','rec','toy','photo',[[400,0,1,0],[590,3,0,0]],e=>errors.push(e),()=>{});
 assert.equal(calls.length,1);
 time.advance(1000);await flush();time.advance(1000);await flush();
 assert.deepEqual(tuple(calls[1]),{id:'command',pair:'pair',first:1,beats:[[400,0,1,0],[590,3,0,0]]});
 assert.deepEqual(tuple(calls[2]),tuple(calls[1]));
 assert.equal(JSON.parse(disk.get('job')).next,3);
 assert.equal(accepted.length,1);assert.deepEqual(errors,[]);
 sender.setLiveTouchSenderScope('');assert.equal(disk.size,0);
});

test('after the realtime start window, uncertainty uses receipt lookup and never starts a delayed session',async()=>{
 const {clock,flush}=require('./lifecycle-test-utils.cjs'),time=clock(),disk=new Map();
 const calls=[];
 const sender=load('apps/mobile/src/lib/live-touch-note-sender.ts',{
  'expo-crypto':{randomUUID:()=>'command'},'@novame/domain':domain,
  '../shared/storage/keys':{kLiveTouchSender:{name:'job'}},
  './storage':{storage:{set:(k,v)=>disk.set(k,v),getString:k=>disk.get(k),remove:k=>disk.delete(k)}},
  './session-lifecycle':{sessionUserId:()=>'A',subscribeSessionIdentity(){}},
  './live-touch-note-api':{
   async startLiveTouch(payload){calls.push(['start',payload.id]);throw Error('offline');},
   async recoverLiveTouchReceipt(pair,id){calls.push(['lookup',id]);return null;},
  },
 },time.globals);
 sender.setLiveTouchSenderScope('A:B:pair');
 sender.recordLiveTouchBeats('A:B:pair','rec','toy','photo',[[0,0,0,0]],()=>{},()=>{});
 await flush();for(let second=0;second<8;second++){time.advance(1_000);await flush();}
 assert.ok(calls.slice(0,-1).every(([op,id])=>op==='start'&&id==='command'));
 assert.deepEqual(calls.at(-1),['lookup','command']);
 assert.equal(JSON.parse(disk.get('job')).id,'command');
 sender.setLiveTouchSenderScope('');
});

test('sender retries an early batch, persists final count, and recovers the last batch and seal after restarting',async()=>{
 const {clock,flush}=require('./lifecycle-test-utils.cjs'),time=clock(),disk=new Map(),calls=[],errors=[];
 let early=true,offline=false;
 const make=()=>load('apps/mobile/src/lib/live-touch-note-sender.ts',{
  'expo-crypto':{randomUUID:()=>'command'},'@novame/domain':domain,
  '../shared/storage/keys':{kLiveTouchSender:{name:'job'}},
  './storage':{storage:{set:(k,v)=>disk.set(k,v),getString:k=>disk.get(k),remove:k=>disk.delete(k)}},
  './session-lifecycle':{sessionUserId:()=>'A',subscribeSessionIdentity(){}},
  './live-touch-note-api':{
   async startLiveTouch(){return {id:'command',startedAt:'now',endsAt:'later',sealsArchive:true};},
   async appendLiveTouch(payload){
    calls.push(tuple(payload));
    if(early){early=false;throw {status:409,body:{error:'touch_batch_early'}};}
    if(offline)throw Error('offline');
    return {next:payload.first+payload.beats.length};
   },
   async sealLiveTouch(id,pair,total){calls.push({id,pair,total});return {total};},
  },
 },time.globals);
 const scope='A:B:pair',sender=make();
 const record=(beat)=>sender.recordLiveTouchBeats(scope,'capture','toy','photo',[beat],error=>errors.push(error),()=>{});
 sender.setLiveTouchSenderScope(scope);record([0,0,0,0]);await flush();
 record([500,2,0,0]);time.advance(1_000);await flush();
 time.advance(1_000);await flush();
 assert.deepEqual(calls[0],calls[1]);assert.equal(JSON.parse(disk.get('job')).next,2);
 time.advance(57_900);offline=true;record([59_900,3,0,0]);
 sender.completeLiveTouchSender('capture');await flush();
 assert.equal(JSON.parse(disk.get('job')).total,3);
 assert.deepEqual(JSON.parse(disk.get('job')).batches,[[[59_900,3,0,0]]]);
 const saved=disk.get('job');
 sender.setLiveTouchSenderScope('');disk.set('job',saved); // Stop the old instance and restore its disk image.
 offline=false;
 const restored=make();restored.setLiveTouchSenderScope(scope);await flush();
 assert.deepEqual(calls.at(-2),calls.at(-3));assert.deepEqual(calls.at(-1),{id:'command',pair:'pair',total:3});
 assert.equal(disk.size,0);assert.deepEqual(errors,[]);
});

function tactileRuntime({platform='ios',native=null,enabled=()=>true,fallback=()=>{}}={}){
 return load('apps/mobile/src/lib/touch-note-runtime.ts',{
  'expo':{requireOptionalNativeModule:()=>native},
  'react-native':{Platform:{OS:platform}},
  './interaction-preferences':{getInteractionPreferences:()=>({haptics:enabled()})},
  './haptics':{haptics:{touchTimeline:fallback}},
  './storage':{storage:{}},
  '../shared/storage/keys':{kTouchVibrationVerified:{name:'verified'}},
 });
}

test('live haptics use one iOS or Android cue per beat, scoped stop, mute and legacy fallbacks',()=>{
 const nativeCalls=[],fallback=[];
 let enabled=true;
 const native={
  async prepareLiveHaptics(){nativeCalls.push('ready');},
  async playLiveHaptic(...args){nativeCalls.push(args);},
  async stopLiveHaptics(scope){nativeCalls.push(['stop',scope]);},
 };
 const beats=[[0,0,0,0],[200,0,1,0],[410,1,0,170],[610,2,0,0],[810,3,0,0]];
 const alternatives=['medium','light','light','soft','soft'];
 const runtime=tactileRuntime({native,enabled:()=>enabled,fallback:style=>fallback.push(style)});
 const session=runtime.createLiveTouchHaptics();
 assert.equal(session.custom,true);session.prepare();
 for(const beat of beats)session.play(beat,true,42);
 const scope=nativeCalls[1][0];
 assert.deepEqual(nativeCalls,['ready',...['tap','holdTap','rub','squeeze','bonk'].map(cue=>[scope,cue,42])]);
 const other=runtime.createLiveTouchHaptics();other.play(beats[0],true,43);assert.notEqual(nativeCalls.at(-1)[0],scope);
 session.stop();assert.deepEqual(nativeCalls.at(-1),['stop',scope]);
 for(const beat of beats)session.play(beat,false);
 assert.deepEqual(fallback,alternatives);
 const count=nativeCalls.length;
 enabled=false;session.prepare();session.play(beats[0]);session.play(beats[0],false);
 assert.equal(nativeCalls.length,count);assert.deepEqual(fallback,alternatives);
 for(const platform of ['ios','android']){
  const styles=[];
  const old=tactileRuntime({platform,native:{capabilities(){}},fallback:style=>styles.push(style)}).createLiveTouchHaptics();
  assert.equal(old.custom,false);old.prepare();
  for(const beat of beats)old.play(beat);
  old.stop();assert.deepEqual(styles,alternatives);
 }
 assert.equal(nativeCalls.length,count);
 const android=tactileRuntime({platform:'android',native,enabled:()=>enabled,fallback:style=>fallback.push(style)}).createLiveTouchHaptics();
 assert.equal(android.custom,true);
 android.prepare();android.play(beats[0]);assert.equal(nativeCalls.length,count);
 enabled=true;android.prepare();
 for(const beat of beats)android.play(beat,true,44);
 const androidScope=nativeCalls[count+1][0];
 android.stop();
 assert.deepEqual(nativeCalls.slice(count),['ready',...['tap','holdTap','rub','squeeze','bonk'].map(cue=>[androidScope,cue,44]),['stop',androidScope]]);
 for(const beat of beats)android.play(beat,false);
 assert.deepEqual(fallback,[...alternatives,...alternatives]);
});

function receiverHarness(platform='ios',source){
 const {clock,hooks,flush}=require('./lifecycle-test-utils.cjs');
 const time=clock(),host=hooks(),calls=[],seen=[],haptics=[],appListeners=new Set();
 const id='note',pair='pair',start=10_000;
 let frame,readSignal,cached,results=[],epoch=1,generation=1,scopeVerified=true,retained=true;
 const app={currentState:'active',addEventListener(_event,callback){appListeners.add(callback);return{remove:()=>appListeners.delete(callback)};}};
 const model={data:{profile:{id:'B'},partner:{display_name:'Sam'},pairAccessVerified:true,pairVersion:pair}};
 const jsx={jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
 const {LiveTouchReceiver}=load('apps/mobile/src/components/burrow/live-touch-receiver.tsx',{
  '@novame/domain':domain,react:host.react,'react/jsx-runtime':jsx,
  'react-native':{AppState:app,View:'View',Text:'Text',ActivityIndicator:'Spinner',StyleSheet:{create:v=>v}},
  'expo-router':{router:{canGoBack:()=>true},useLocalSearchParams:()=>({messageId:id,pairVersion:pair,source})},
  '@react-navigation/native':{useIsFocused:()=>true},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:40,bottom:20})},
  'react-native-reanimated':{
   useSharedValue:value=>{const slot=host.react.useRef(null);return slot.current??=(typeof value==='object'?{value,modify(fn){this.value=fn(this.value);}}:{value});},
   useFrameCallback:fn=>{frame=fn;},useReducedMotion:()=>false,runOnJS:fn=>fn,
   useAnimatedReaction:(read,run)=>{reaction=()=>run(read());},
  },
  '@/lib/burrow-store':{useBurrowSelector:fn=>fn(model),burrowPairGeneration:()=>generation},
  '@/lib/session-lifecycle':{sessionEpoch:()=>epoch},
  '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},
  '@/lib/plushie-touch-signals':{subscribePlushieTouchSignal(user,fn,messageId){
   assert.equal(user,'B');assert.equal(messageId,id);readSignal=fn;return()=>{};
  }},
  '@/lib/live-touch-note-api':{...archiveApi,async readLiveTouch(p,n,from){assert.equal(p,pair);assert.equal(n,id);calls.push(from);const next=results.shift();if(next instanceof Error)throw next;return next;}},
  '@/lib/plushie-touch-store':{usePlushieTouches:()=>({prepared:{},scope:'B:Sam:pair',meta:{pairVersion:pair,items:retained?[{id,clip_version:6}]:[]}}),
   plushieTouchScopeVerified:()=>scopeVerified,preparedLiveTouch:()=>scopeVerified?cached:undefined,
   markLiveTouchPlayed:note=>seen.push(note),rememberLiveTouchArchive(){}},
  '@/lib/touch-note-runtime':{
   ...tactileRuntime({platform,native:{async playLiveHaptic(_scope,cue){haptics.push(cue);}}}),
   touchCapabilities:async()=>({}),touchVisualOnly:()=>false,
  },
  './burrow-back-button':{BurrowBackButton:'Back'},
  './touch-note-ui':{TouchNoteButton:'Action'},'./live-touch-heart':{LiveTouchHeart:'Heart',LiveTouchStars:'Stars'},
  './live-touch-motion':motion,
 },time.globals);
 let reaction;
 const sendFrame=timestamp=>{frame({timestamp});reaction();};
 const response=(status,elapsed,beats,next)=>({id,startedAt:new Date(start).toISOString(),serverNow:new Date(start+elapsed).toISOString(),status,beats,next,readAt:null});
 const render=()=>host.settle(()=>LiveTouchReceiver({}));
 const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n&&typeof n==='object'?[n,...nodes(n.props?.children)]:[];
 const find=(tree,type)=>nodes(tree).find(n=>n.type===type);
 const appState=next=>{app.currentState=next;for(const listener of appListeners)listener(next);};
 return {host,calls,seen,haptics,sendFrame,response,render,find,nodes,appState,push:(...values)=>results.push(...values),signal:()=>readSignal(),flush,setCache:value=>{cached=value;},
  setPairVerified:value=>{model.data.pairAccessVerified=value;},setPairInvalidated:value=>{model.pairInvalidated=value;},
  setScopeVerified:value=>{scopeVerified=value;},setRetained:value=>{retained=value;},unpair:()=>{model.data.partner=null;model.data.pairVersion=undefined;generation++;},
  switchSession:()=>{epoch++;}};
}

for(const platform of ['ios','android'])test(`${platform} history recovers Play and Replay after transient pair revalidation`,async()=>{
 const h=receiverHarness(platform,'history');
 h.setCache({...h.response('complete',70_000,[[0,0,0,0]],1),archive:'sealed',total:1});
 const action=()=>h.find(h.render(),'Action');
 const revalidate=()=>{
  h.setPairInvalidated(true);h.setScopeVerified(false);
  assert.equal(action(),undefined);assert.ok(h.find(h.render(),'Spinner'));
  h.setPairInvalidated(false);
  assert.equal(action(),undefined);assert.ok(h.find(h.render(),'Spinner'));
  h.setScopeVerified(true);
 };
 assert.equal(action().props.label,'Play');
 h.setCache(undefined); // Generic invalidation clears the disk cache.
 revalidate();assert.equal(action().props.label,'Play');
 assert.deepEqual(h.calls,[]);assert.deepEqual(h.seen,[]);
 await h.flush();action().props.onPress();h.sendFrame(1);h.sendFrame(60_001);
 revalidate();assert.equal(action().props.label,'Replay');assert.deepEqual(h.seen,['note']);
 h.unpair();assert.equal(action(),undefined);assert.match(JSON.stringify(h.render()),/no longer available/);
 h.host.unmount();
});
test('only a verified inbox that no longer retains this archive removes the playback control',()=>{
 const h=receiverHarness('ios','history');
 h.setCache({...h.response('complete',70_000,[[0,0,0,0]],1),archive:'sealed',total:1});
 assert.equal(h.find(h.render(),'Action').props.label,'Play');
 h.setScopeVerified(false);h.setRetained(false);
 assert.ok(h.find(h.render(),'Spinner'));
 assert.doesNotMatch(JSON.stringify(h.render()),/no longer available/);
 h.setScopeVerified(true);
 assert.equal(h.find(h.render(),'Action'),undefined);
 assert.match(JSON.stringify(h.render()),/no longer available/);
 h.host.unmount();
});

test('same identity after a session reset does not restore playback in a stale receiver route',()=>{
 const h=receiverHarness('ios','history');
 h.setCache({...h.response('complete',70_000,[[0,0,0,0]],1),archive:'sealed',total:1});
 assert.equal(h.find(h.render(),'Action').props.label,'Play');
 h.switchSession();
 assert.equal(h.find(h.render(),'Action'),undefined);
 assert.match(JSON.stringify(h.render()),/no longer available/);
 h.host.unmount();
});

for(const source of [undefined,'history'])test(`Touch Note ${source??'notification or banner'} only shows a date for the history route`,async()=>{
 const h=receiverHarness('ios',source);
 const detail=h.response('complete',70_000,[[0,0,0,0]],1);
 h.setCache({...detail,archive:'sealed',total:1});
 const date=new Date(detail.startedAt).toLocaleDateString('sv-SE').replace(/-/g,'.');
 const hasDate=()=>h.nodes(h.render()).some(n=>n.type==='Text'&&n.props.children===date);
 assert.equal(hasDate(),source==='history','before playing');
 await h.flush();h.find(h.render(),'Action').props.onPress();
 h.sendFrame(1);assert.equal(hasDate(),source==='history','while playing');
 h.sendFrame(62000);assert.equal(h.find(h.render(),'Action').props.label,'Replay');
 assert.equal(hasDate(),source==='history','after playback');
 h.host.unmount();
});

for(const platform of ['ios','android'])test(`${platform} locks mid-note, catches up by cursor, and reopens history at the first beat`,async()=>{
 const first=[0,0,0,0],alreadyBuffered=[1000,2,0,0],later=[59_850,3,0,0],rx=receiverHarness(platform);
 rx.push(rx.response('live',2200,[first,alreadyBuffered],2));rx.render();await rx.flush();rx.sendFrame(1);
 rx.appState('background');rx.setPairVerified(false);rx.render();
 rx.sendFrame(2000);assert.deepEqual(rx.haptics,['tap']);
 rx.appState('active');rx.render();rx.sendFrame(3000);assert.deepEqual(rx.haptics,['tap']);
 rx.setPairVerified(true);
 rx.push({...rx.response('complete',68_100,[],2),archive:'sealed',total:3});rx.render();await rx.flush();
 rx.sendFrame(4000);assert.deepEqual(rx.haptics,['tap'],'a truncated terminal response cannot unpause playback');
 rx.push({...rx.response('complete',68_100,[later],3),archive:'sealed',total:3});rx.signal();await rx.flush();
 rx.sendFrame(5000);rx.sendFrame(6000);rx.sendFrame(64_850);
 assert.deepEqual(rx.calls,[0,2,2]);assert.deepEqual(rx.haptics,['tap','squeeze','bonk']);
 rx.host.unmount();

 const history=receiverHarness(platform,'history');
 history.setCache({...history.response('complete',70_000,[first,alreadyBuffered,later,[59_950,1,0,2100]],4),archive:'sealed',total:4});
 const play=history.find(history.render(),'Action');assert.equal(play.props.label,'Play');assert.deepEqual(history.haptics,[]);
 assert.equal(history.find(history.render(),'Heart').props.count,6,'Rub uses the same active-time count as the sender');
 await history.flush(); // Resolve the device haptics capability before pressing Play.
 play.props.onPress();history.sendFrame(1);history.sendFrame(1001);history.sendFrame(59_851);
 assert.deepEqual(history.calls,[]);assert.deepEqual(history.haptics,['tap','squeeze','bonk']);
 history.host.unmount();
});

for(const platform of ['ios','android'])test(`${platform} receiver starts at beat zero, preserves intervals through a stall, and replays from the start after settlement`,async()=>{
 const {host,calls,seen,haptics,sendFrame,response,render,find,appState,push,signal,flush}=receiverHarness(platform);
 const first=[0,0,0,0],second=[1350,2,0,0],duringOffline=[2700,3,0,0],tail=[58500,1,0,2100];
 push(response('live',5000,[first,second],2));
 render();await flush();
 assert.match(JSON.stringify(render()),/Touch From Sam/);
 assert.deepEqual(seen,[]);
 sendFrame(1);
 assert.deepEqual(haptics,['tap']);
 assert.deepEqual(seen,['note']);
 sendFrame(1350);
 assert.deepEqual(haptics,['tap']);
 sendFrame(1351);
 assert.deepEqual(haptics,['tap','squeeze']);
 push(Error('offline'));signal();await flush();
 sendFrame(8000);assert.deepEqual(haptics,['tap','squeeze']);
 appState('background');sendFrame(9000);
 push(response('live',14000,[duringOffline],3));appState('active');render();await flush();
 sendFrame(10000);
 assert.deepEqual(haptics,['tap','squeeze','bonk']);
 push(response('settling',61000,[tail],4));signal();await flush();
 sendFrame(65800);
 assert.deepEqual(haptics,['tap','squeeze','bonk','rub']);
  const heart=find(render(),'Heart');
  assert.equal(heart.props.action,1);
  assert.equal(heart.props.count,undefined);
  assert.deepEqual(tuple(heart.props.effects.value.slots.slice(0,4).map(effect=>effect.action)),[0,2,3,1]);
 assert.equal(find(render(),'Action'),undefined);
 sendFrame(67500);assert.equal(find(render(),'Action'),undefined);
 push({...response('complete',68100,[],4),archive:'sealed',total:4});signal();await flush();
 sendFrame(68000);
 const button=find(render(),'Action');assert.equal(button.props.label,'Replay');
 assert.equal(find(render(),'Heart').props.count,undefined,'live Replay does not show a total even after sealing');
 button.props.onPress();render();sendFrame(68001);
 assert.deepEqual(haptics,['tap','squeeze','bonk','rub','tap']);
 assert.deepEqual(seen,['note']);assert.deepEqual(calls,[0,2,2,3,4]);
 host.unmount();
});

test('Touch Note heart uses four distinct poses and gesture particles',()=>{
 const {REST_HEART,heartPose,touchParticle}=motion;
 assert.deepEqual(tuple(heartPose(0,470*.18,REST_HEART,false)),[-.02,0,-3,1.16,1.16]);
 assert.deepEqual(tuple(heartPose(1,720*.40,REST_HEART,false)),[.06,0,7,1.09,1.09]);
 assert.deepEqual(tuple(heartPose(2,360*.15,REST_HEART,false)),[0,0,0,.70,1.17]);
 assert.deepEqual(tuple(heartPose(3,520*.18,REST_HEART,false)),[0,.09,-4,1.19,.68]);
 const mid=heartPose(3,90,REST_HEART,false);
 assert.equal(heartPose(2,0,mid,false),mid);
 assert.equal(heartPose(2,360,mid,false),REST_HEART);
 assert.deepEqual(tuple(heartPose(3,100,REST_HEART,true)),[0,0,0,1.05,1.05]);
 const effect=action=>({at:100,action});
 assert.equal(touchParticle(effect(0),0,220,false),null);
 const rub=touchParticle(effect(1),0,240,false),mirrored=touchParticle(effect(1),1,240,false);
 assert.equal(rub.shape,'star');assert.equal(rub.color,'#ffd0e8');
 assert.equal(rub.x,-mirrored.x);assert.equal(rub.rotation,-mirrored.rotation);
 assert.equal(touchParticle(effect(2),0,204,false),null);
 assert.equal(touchParticle(effect(2),5,220,false).shape,'heart');
 assert.equal(touchParticle(effect(2),0,445,false),null);
 assert.equal(touchParticle(effect(3),0,240,false).shape,'burst');
 assert.equal(touchParticle(effect(3),5,240,false),null);
 assert.equal(touchParticle(effect(3),0,240,true).rotation,0);
});

test('the receiving heart labels each active action in white and renders waves only for Tap',()=>{
 const jsx={jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
 const {LiveTouchHeart}=load('apps/mobile/src/components/burrow/live-touch-heart.tsx',{
  react:{memo:fn=>fn},'./touch-note-heart':{PlaybackHeart:'VectorHeart'},'react/jsx-runtime':jsx,'@novame/domain':domain,'./live-touch-motion':motion,
  'react-native':{Text:'Text',View:'View',StyleSheet:{create:v=>v}},
  '@shopify/react-native-skia':{Canvas:'Canvas',Group:'Group',Path:'Path',LinearGradient:'Gradient',
   Skia:{Path:{MakeFromSVGString:source=>source}},vec:(x,y)=>({x,y})},
  'react-native-reanimated':{default:{View:'AnimatedView'},__esModule:true,useSharedValue:value=>({value}),
   useDerivedValue:fn=>({get value(){return fn();}}),useAnimatedStyle:fn=>fn(),useAnimatedReaction(read,respond){respond(read(),null)}},
 });
 const time={value:215},effects={value:{count:1,slots:Array(5).fill(null)}};
 for(const [action,name] of domain.LIVE_TOUCH_ACTIONS.entries()){
  effects.value.slots[0]={at:0,action};
  const width=390;
  const view=LiveTouchHeart({width,action,time,effects,reduced:false});
  const [body,caption,canvas]=view.props.children;
  const label=caption.props.children;
  assert.equal(body.type,'Canvas');assert.equal(body.props.style.transform,undefined);
  assert.equal(body.props.children.props.children[1].props.children.type,'Path');
  for(let mood=0;mood<6;mood++){
   const glow=mood===5?'#9bdcff':'#ff648d';
   const [fixed,text,overlay]=LiveTouchHeart({width,action,time,effects,reduced:false,mood,glow}).props.children;
   const [first,second,sparks]=overlay.props.children[0].props.children;
   for(const ring of [first,second]){
    assert.deepEqual(tuple(ring.type(ring.props).props.children.props.children.props.colors),[glow+'00',glow,glow,glow+'00']);
   }
   for(const spark of sparks)assert.equal(spark.type(spark.props).props.children.props.color.value,glow);
   assert.equal(fixed.type,'Canvas');assert.equal(fixed.props.style.width,width);
   assert.equal(fixed.props.style.height,width);assert.equal(fixed.props.style.transform,undefined);
   const vector=fixed.props.children.props.children[1];
   assert.equal(vector.type,'VectorHeart');assert.equal(vector.props.mood,mood);
   assert.equal(vector.props.size,width*.48);
   assert.equal(text.props.children.props.style[1].fontSize,vector.props.size*.127-3);
   assert.equal(text.props.children.props.children,name);
   const [dx,dy,angle,scaleX,scaleY]=motion.heartPose(action,time.value,motion.REST_HEART,false);
   assert.deepEqual(tuple(text.props.style[2].transform),[{translateX:dx*vector.props.size},
     {translateY:dy*(vector.props.size/1.1)},{scaleX},{scaleY},{rotate:angle+'deg'}]);
   for(const ms of [0,54,85,144,225,410,800]){
    time.value=ms;
    const [x,y,degrees,sx,sy]=motion.heartPose(action,ms,motion.REST_HEART,false);
    const transform=fixed.props.children.props.transform.value;
    assert.deepEqual(tuple(transform),[{translateX:width/2+x*(width*.48)},{translateY:width/2+y*(width*.48/1.1)},
      {scaleX:sx},{scaleY:sy},{rotate:degrees*Math.PI/180}]);
   }
   time.value=215;
  }
  assert.equal(label.props.children,name);assert.equal(label.props.style[0].color,'#FFFFFF');
  const [wave,delayedWave,particles]=canvas.props.children[0].props.children;
  assert.equal(wave.type(wave.props).props.opacity.value>0,action===0);
  assert.equal(particles[0].type(particles[0].props).props.opacity.value>0,action!==0);
  assert.equal(view.props.pointerEvents,'none');
  assert.ok(canvas.props.style[0].zIndex>0);
  const {height}=canvas.props.style[1];
  assert.equal(view.props.style[1].marginTop,-height/2);
  // Cubic wave paths lie within the bounds of their control points, plus stroke radius.
  for(const waveNode of [wave,delayedWave]){
   const layer=waveNode.type(waveNode.props);
   for(time.value=0;time.value<900;time.value+=4){
    if(layer.props.opacity.value<=0)continue;
    const [{translateX:x},{translateY:y},{scale}]=layer.props.transform.value;
    assert.ok(x+5.3*scale>=0&&x+354.7*scale<=width&&y+6.3*scale>=0&&y+237.7*scale<=height);
   }
  }
  for(const particle of particles){
   const layer=particle.type(particle.props);
   for(time.value=0;time.value<800;time.value+=4){
    if(layer.props.opacity.value<=0)continue;
    const [{translateX:x},{translateY:y},,{scale}]=layer.props.transform.value;
    const radius=scale*(action===2?440:100)*Math.SQRT1_2;
    assert.ok(x-radius>=0&&x+radius<=width&&y-radius>=0&&y+radius<=height,`${name} at ${time.value}ms`);
   }
  }
  time.value=215;
 }
});

for(const platform of ['ios','android'])test(`${platform} settling and partial notes remain playable without showing an unverified total`,async()=>{
 const {host,calls,seen,haptics,sendFrame,response,render,find,push,signal,flush}=receiverHarness(platform,'history');
 const first=[0,0,0,0],tail=[200,0,1,0];
 push(response('settling',61000,[first],1));
 render();await flush();sendFrame(1);
 const button=find(render(),'Action');assert.equal(button.props.label,'Play');assert.deepEqual(seen,[]);
 assert.equal(find(render(),'Heart').props.count,undefined);
 button.props.onPress();render();assert.deepEqual(seen,['note']);
 sendFrame(100);sendFrame(200);assert.deepEqual(haptics,['tap']);
 push({...response('complete',68000,[tail],2),archive:'partial'});signal();await flush();
 sendFrame(400);sendFrame(70000);
 assert.deepEqual(haptics,['tap','holdTap']);assert.equal(find(render(),'Action').props.label,'Replay');
 assert.equal(find(render(),'Heart').props.count,undefined);
 assert.match(JSON.stringify(render()),/Some touches may be missing/);
 assert.deepEqual(calls,[0,1]);
 host.unmount();
});

test('opening immediately plays the first beat while the later batch is still buffered',async()=>{
 const {host,seen,haptics,sendFrame,response,render,push,signal,flush}=receiverHarness();
 push(response('live',40,[[0,0,0,0]],1));
 render();await flush();sendFrame(1);
 assert.deepEqual(haptics,['tap']);assert.deepEqual(seen,['note']);
 sendFrame(1000);assert.equal(haptics.length,1);
 push(response('live',1200,[[200,0,1,0],[350,3,0,0]],3));signal();await flush();
 sendFrame(1200);assert.deepEqual(haptics,['tap','holdTap']);
 sendFrame(1349);assert.equal(haptics.length,2);
 sendFrame(1350);assert.deepEqual(haptics,['tap','holdTap','bonk']);
 host.unmount();
});

test('first live touch invitation uses the approved copy',()=>{
 const copy=load('apps/mobile/src/lib/touch-note-presentation.ts');
 assert.equal(copy.touchNoteEntryCopy(false,false,true).body,'Tap, rub, squeeze, or bonk your plushie to send a Touch Note. Your partner can feel it in real time or replay it later.');
});

test('live banner keeps Open on one line and navigates to the exact note',()=>{
 const {clock,hooks}=require('./lifecycle-test-utils.cjs'),host=hooks(),time=clock(),routes=[];
 const jsx={jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
 const model={data:{profile:{id:'B'},partner:{id:'A',display_name:'Kim'},pairAccessVerified:true,pairVersion:'pair'}};
 const state={scope:'B:A:pair',seen:[],meta:{pairVersion:'pair',liveActive:{id:'note',createdAt:'1970-01-01T00:00:00.000Z'}}};
 const {LiveTouchBanner}=load('apps/mobile/src/components/burrow/live-touch-banner.tsx',{
  react:host.react,'react/jsx-runtime':jsx,
  'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})},View:'View',Text:'Text',StyleSheet:{create:v=>v}},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:40})},'@react-navigation/native':{useIsFocused:()=>true},
  'expo-router':{router:{push:route=>routes.push(tuple(route))},usePathname:()=>'/home'},
  '@/lib/burrow-store':{useBurrowSelector:fn=>fn(model)},
  '@/lib/plushie-touch-store':{usePlushieTouches:()=>state},
  '@/components/ui/feedback-pressable':{Pressable:'Button'},'./touch-note-ui':{TouchNoteIcon:'Icon'},
 },time.globals);
 const render=()=>host.settle(()=>LiveTouchBanner({}));
 const banner=render(),row=banner.type(banner.props).props.children;
 const [icon,copy,button]=row.props.children;
 assert.equal(icon.type,'Icon');assert.equal(copy.props.children,'Kim is touching you right now. Feel it?');
 assert.equal(button.props.children.props.numberOfLines,1);assert.equal(button.props.children.props.children,'Open');
 button.props.onPress();
 assert.deepEqual(routes,[{pathname:'/(main)/plushie-touch',params:{mode:'live',messageId:'note',pairVersion:'pair'}}]);
 host.unmount();
});

