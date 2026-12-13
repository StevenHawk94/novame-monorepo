const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,flush,deferred}=require('./lifecycle-test-utils.cjs');
const contract=load('packages/domain/src/plushie-touch.ts');
const model=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':contract});
const jsx={jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
function find(node,type){if(!node)return;if(Array.isArray(node))return node.map(n=>find(n,type)).find(Boolean);return node.type===type?node:find(node.props?.children,type);}
function recordingHarness(version=5,tactile){
 const h=hooks(),complete=[],errors=[],ui=[],js=[],statuses=[];let app,focused=true,tree,progressCalls=0,checkpointCalls=0,writeCalls=0;
 const rn={AppState:{currentState:'active',addEventListener(_event,fn){app=fn;return{remove(){}};}},View:'View',Text:'Text'};
 const {PlushieTouchRecording}=load('apps/mobile/src/components/burrow/plushie-touch-recording.tsx',{
  '@/lib/touch-note-runtime':{createLiveTouchHaptics:()=>tactile??{custom:false}},
  '@novame/domain':{...contract,...load('packages/domain/src/live-touch-note.ts')},react:h.react,'react/jsx-runtime':jsx,'react-native':rn,'@react-navigation/native':{useIsFocused:()=>focused},
  'react-native-reanimated':{runOnJS:fn=>(...args)=>{progressCalls++;js.push(()=>fn(...args));},runOnUI:fn=>(...args)=>ui.push(()=>fn(...args)),useReducedMotion:()=>false,useSharedValue:value=>{const r=h.react.useRef(null);return r.current??={value};}},
  '@/lib/plushie-touch-recorder':{...model,createTouchRecorder(...args){const r=model.createTouchRecorder(...args),checkpoint=r.checkpoint;r.checkpoint=(...a)=>{checkpointCalls++;return checkpoint(...a);};return r;}},
  './plushie-touch-toy':{PlushieTouchToy:'Toy'},'./plushie-touch-heart':{TouchHeartMeter:'Heart',TouchFlyingHearts:'Flying'},
  '@/lib/touch-heart-motion':load('apps/mobile/src/lib/touch-heart-motion.ts'),
 });
 function drain(){for(const f of ui.splice(0))f();for(const f of js.splice(0))f();}
 const render=()=>{tree=h.render(()=>PlushieTouchRecording({asset:{},photo:{id:'p'},size:300,scope:'A:B:pair',version,
  onComplete:c=>complete.push(c),onInterrupted:()=>errors.push('empty'),onStatus:s=>statuses.push(s),
  onLiveBeats:tactile?.send,onLiveComplete:tactile?.finish,
  onCheckpoint(){writeCalls++;throw Error('disk is unavailable');}}));drain();return tree;};
 return {render,complete,errors,statuses,h,drain,get checkpointCalls(){return checkpointCalls;},get writeCalls(){return writeCalls;},get progressCalls(){return progressCalls;},
  frame(timestamp,drainNow=true){find(tree,'Toy').props.onFrame({feedbackAt:0},{timestamp,timeSincePreviousFrame:16});if(drainNow)drain();},
  input(timestamp,events){const t=find(tree,'Toy');if(t.props.inputStart.value<0)t.props.inputStart.value=timestamp;t.props.onInput(events,timestamp);},
  app(status){rn.AppState.currentState=status;app(status);drain();},focus(v){focused=v;render();},get elapsed(){return find(tree,'Heart').props.clock.value;}};
}
test('live capture uses only accepted transmitted beats for native feedback and stops when interrupted',()=>{
 const played=[],sent=[];
 let prepared=0,stopped=0,finished=0;
 const q=recordingHarness(5,{
  custom:true,prepare:()=>prepared++,stop:()=>stopped++,
  play:(beat,custom,requestedAt)=>played.push({beat,custom,requestedAt}),
  send:beats=>sent.push(...beats),finish:()=>finished++,
 });
 q.render();assert.equal(prepared,1);
 q.input(1000,[[0,0,4,500,500],[200,8,4,500,500],[240,1,4,600,500],[400,7,4,140,0],[480,2,4,600,500],[600,4,0,0,0],[800,5,0,0,0]]);
 assert.deepEqual(JSON.parse(JSON.stringify(sent)),[[0,0,0,0],[200,0,1,0],[400,1,0,140],[600,2,0,0],[800,3,0,0]]);
 assert.deepEqual(played.map(event=>event.beat),sent);
 assert.ok(played.every(event=>event.custom&&event.requestedAt===1000));
 q.app('inactive');assert.equal(stopped,1);
 q.input(2100,[[900,4,0,0,0]]);assert.equal(played.length,5);assert.equal(sent.length,5);
 q.app('active');assert.equal(prepared,2);
 q.frame(90000);q.frame(151000);assert.equal(finished,1);assert.equal(stopped,2);
 q.h.unmount();assert.equal(stopped,3);
});
for(const version of [1,2,3,4,5])test(`memory-only capture v${version} keeps exact duration, final validation and one completion with no periodic save`,()=>{
 const q=recordingHarness(version),duration=contract.touchDuration(version);q.render();q.frame(1234.6);q.input(1234.6,[[0,4,0,0,0]]);
 q.frame(1234.6+duration-.1);assert.equal(q.complete.length,0);q.frame(1234.6+duration);
 assert.equal(q.complete.length,1);assert.equal(q.complete[0].durationMs,duration);assert.equal(q.complete[0].version,version);assert.equal(q.complete[0].touches,1);assert.ok(contract.validateTouchClip(q.complete[0]));
 assert.equal(q.writeCalls,0);assert.equal(q.checkpointCalls,0);q.render();q.frame(999999);assert.equal(q.complete.length,1);q.h.unmount();
});
test('recording progress crosses to JS only when displayed seconds change; live memory actions still update count',()=>{
 const q=recordingHarness();q.render();q.input(1000,[[0,4,0,0,0]]);q.render();const statuses=q.statuses.length;
 for(let t=1000;t<2000;t+=10)q.frame(t);assert.equal(q.progressCalls,0);q.render();assert.equal(q.statuses.length,statuses);
 q.frame(2000);assert.equal(q.progressCalls,1);q.render();assert.equal(q.statuses.at(-1).seconds,29);
 q.input(1000,[[1100,5,0,0,0]]);q.render();assert.equal(q.statuses.at(-1).count,2);assert.equal(q.writeCalls,0);q.h.unmount();
});
test('v5 held beats, sampled moves and Rub stay ordered in memory and form the same sendable clip',()=>{
 const q=recordingHarness();q.render();q.input(1000,[[0,0,4,500,500],[200,8,4,500,500],[400,8,4,500,500],[500,2,4,600,500],
 [600,4,0,0,0],[700,0,4,500,500],[850,1,4,650,500],[900,7,4,150,0],[1000,2,4,650,500]]);q.render();assert.equal(q.statuses.at(-1).count,4);
 q.frame(31000);assert.equal(q.complete.length,1);assert.equal(q.complete[0].touches,4);assert.ok(contract.validateTouchClip(q.complete[0]));assert.equal(q.checkpointCalls,0);assert.equal(q.writeCalls,0);q.h.unmount();
});
test('a transient system inactive pause stays in RAM, cancels held pointers and does not count background time',()=>{
 const q=recordingHarness();q.render();q.input(1000,[[0,4,0,0,0],[100,0,4,500,500]]);q.frame(20000);q.app('inactive');q.frame(120000);
 assert.equal(q.elapsed,19000);assert.equal(q.complete.length,0);assert.equal(q.writeCalls,0);q.app('active');q.frame(150000);q.frame(160999);assert.equal(q.complete.length,0);q.frame(161000);
 assert.equal(q.complete.length,1);assert.equal(q.complete[0].touches,1);assert.ok(q.complete[0].events.some(e=>e[1]===3));assert.ok(contract.validateTouchClip(q.complete[0]));q.h.unmount();
});
test('unmount rejects queued completion; a fresh recorder starts at zero instead of resuming an unsent capture',()=>{
 const q=recordingHarness();q.render();q.input(1000,[[0,5,0,0,0]]);q.frame(31000,false);q.h.unmount();q.drain();assert.equal(q.complete.length,0);assert.equal(q.writeCalls,0);
 const next=recordingHarness();next.render();assert.deepEqual(JSON.parse(JSON.stringify(next.statuses.at(-1))),{started:false,seconds:30,count:0});next.h.unmount();
});
test('legacy held counter keeps its original 120 points and terminal cancellation without writing a checkpoint',()=>{
 const q=recordingHarness(2);q.render();q.input(1000,[[0,0,5,500,500]]);q.frame(61000);assert.equal(q.complete[0].touches,120);assert.equal(q.complete[0].events.at(-1)[1],3);assert.ok(contract.validateTouchClip(q.complete[0]));assert.equal(q.writeCalls,0);q.h.unmount();
});
function screenHarness(mode='record',options={}){
 const h=hooks(),guards=[],gestures=[],backs=[],writes=[],routes=[],read=[],queued=[];let discarded=0,focused=true;const appListeners=new Set();let data={profile:{id:'A'},partner:{id:'B',display_name:'Sam'},pairVersion:'pair',catalog:[{stable_id:'toy'}],roomPhotos:[{id:'photo',ownerId:'A'}]},diskFail=false,scope='A:B:pair',tree;
 const m={id:'msg',sender_id:'B',recipient_id:'A',pair_version:'pair',touches:1,toy:{stable_id:'toy'},clip:{version:2,durationMs:60000,touches:1,events:[[0,4,0,0,0]]},created_at:'2026-10-25',read_at:options.readAt??null};
 const meta={version:5,items:mode==='record'?[]:[m],hasPlus:false,remaining:1,sameDomain:true,...options.meta},state={scope,meta,jobs:[],seen:[],ready:mode==='record'||options.unprepared?[]:['msg']};
 const {PlushieTouchScreen}=load('apps/mobile/src/components/burrow/plushie-touch-screen.tsx',{
 '@/lib/touch-notes':{useNotes:()=>({scope:'',rows:[]})},'./touch-note-inbox':{NoteHistory:'NoteHistory'},
  '@novame/domain':contract,
  '@/lib/live-touch-note-sender':{flushLiveTouchSender(){},recordLiveTouchBeats(){}},
  './touch-note-countdown':{TouchNoteCountdown:'Countdown'},
  '@/lib/haptics':{withSoftPress:action=>action()},
  react:h.react,'react/jsx-runtime':jsx,'react-native':{AppState:{currentState:'active',addEventListener(_name,fn){appListeners.add(fn);return{remove:()=>appListeners.delete(fn)};}},ActivityIndicator:'Busy',Pressable:'Pressable',ScrollView:'Scroll',Text:'Text',View:'View',StyleSheet:{create:v=>v,absoluteFillObject:{}},BackHandler:{addEventListener:(_event,fn)=>{backs.push(fn);return{remove:()=>backs.push('removed')};}}},
  '@react-navigation/native':{useIsFocused:()=>focused,usePreventRemove:v=>guards.push(v)},'expo-router':{router:{canGoBack:()=>true,back(){routes.push('back');},replace(p){routes.push(p);},push(p){routes.push(p);}},useLocalSearchParams:()=>({mode})},
  '@expo/vector-icons':{Feather:'Icon'},'react-native-reanimated':{useReducedMotion:()=>false,useSharedValue:value=>h.react.useRef({value}).current},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:40,bottom:20})},
  '@/lib/touch-note-runtime':{touchCapabilities:async()=>options.visualOnly?{hasVibrator:false}:null,touchVisualOnly:c=>c?.hasVibrator===false,touchInitialQuality:()=> 'standard',testTouchVibration:async()=>true,touchVibrationVerified:()=>false,confirmTouchVibration(){}},
  '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},'@/lib/burrow-store':{useBurrow:()=>({data})},'@/lib/burrow-presentation':{roomSlots:()=>({couple_doll:{stable_id:'toy'}})},
  '@/lib/burrow-art-assets':{burrowArtForItem:item=>item&&({name:'toy',width:512,height:512})},'@/lib/burrow-toy-photos':{toyPhotoFor:photos=>photos[0]},'@/lib/plushie-touch-recorder':model,
  '@/lib/use-page-back-gesture':{usePageBackGesture:v=>gestures.push(v)},
  '@/lib/plushie-touch-store':{usePlushieTouches:()=>({...state,scope}),touchSnapshot:()=>state,touchDraft:()=>null,touchRecording:()=>null,touchGuideSeen:()=>true,touchMessage:id=>state.ready.includes(id)?m:undefined,pinTouchMessage(){},markTouchPlayed:id=>{read.push(id);state.seen.push(id);},prepareTouchPage:async()=>{},prepareTouchMessage:options.prepare??(async()=>{}),
   refreshPlushieTouch:async()=>{},clearUnsubmittedTouchState(){},saveTouchRecording(){throw Error('unexpected checkpoint write');},saveTouchDraft(){throw Error('unexpected pre-Send draft write');},discardTouchRecording(){},discardTouchDraft(){discarded++;},queuePlushieTouch:(...args)=>{if(diskFail)throw Error('disk_full');writes.push(args);queued.push(args);return 'send-key';},recoverTouchJob:key=>state.jobs.find(j=>j.payload.key===key)?.payload.clip,discardBlockedTouchJob(){state.jobs=[];}},
  './burrow-back-button':{BurrowBackButton:'Back'},'./plushie-room-background':{PlushieRoomBackground:'Background'},'./plushie-touch-recording':{PlushieTouchRecording:'Recording'},
  './squishy-toy-controls':{PendingSquishyToyControls:'PendingControls'},
  './plushie-touch-playback':{PlushieTouchPlayback:'Playback'},'./plushie-touch-toy':{PlushieTouchToy:'Toy'},'./plushie-touch-heart':{TouchHeartMeter:'Heart'},
  './touch-note-ui':{TouchNoteButton:'Action',TouchNoteDialog:'Dialog',TouchNoteIcon:'TouchIcon',TouchLoveFlavorIcon:'LoveFlavorIcon',touchNoteStyles:{}},'./burrow-image':{Image:'Image'},
 });
 const render=()=>tree=h.render(PlushieTouchScreen);render();render();
 const all=n=>Array.isArray(n)?n.flatMap(all):n&&typeof n==='object'?[n,...all(n.props?.children)]:[];
 return {render,guards,gestures,backs,writes,h,routes,queued,read,state,get discarded(){return discarded;},get tree(){return tree;},focus(value){focused=value;render();},app(value){for(const fn of appListeners)fn(value);},button:label=>all(tree).find(n=>n.props?.label===label||n.props?.accessibilityLabel===label),get recording(){return find(tree,'Recording').props;},fail:v=>diskFail=v,useAllowance(){meta.remaining=0;render();},revoke(){data={...data,partner:null};scope='';render();},
  photo(id){data={...data,roomPhotos:id?[{id,ownerId:'A'}]:[]};render();}};
}
test('sender keeps the control layout while syncing, then mounts the recorder without leaving',()=>{
 const q=screenHarness();
 const meta=q.state.meta;q.state.meta=null;q.photo('local-upload');
 assert.ok(find(q.tree,'PendingControls'));assert.equal(find(q.tree,'Recording'),undefined);
 assert.match(JSON.stringify(q.tree),/photo is syncing/);
 q.photo('uploaded');
 assert.ok(find(q.tree,'PendingControls'));assert.match(JSON.stringify(q.tree),/Checking your allowance/);
 q.state.meta=meta;q.render();
 assert.equal(find(q.tree,'PendingControls'),undefined);assert.ok(q.recording);
 assert.deepEqual(q.routes,[]);assert.deepEqual(q.writes,[]);q.h.unmount();
});
test('screen locks only started recording; completion stays in RAM and releases navigation without touching disk',()=>{
 const q=screenHarness(),record=q.recording;assert.equal(q.guards.at(-1),false);assert.equal(q.gestures.at(-1),true);
 record.onStatus({started:true,count:1,seconds:45});q.render();assert.equal(q.guards.at(-1),true);assert.equal(q.gestures.at(-1),false);assert.equal(q.backs.at(-1)(),true);
 q.fail(true);record.onComplete({version:1,durationMs:60000,touches:1,events:[[0,4,0,0,0]]});const tree=q.render();
 assert.equal(q.guards.at(-1),false);assert.equal(q.gestures.at(-1),true);assert.equal(q.backs.at(-1),'removed');assert.equal(find(tree,'Recording'),undefined);
 assert.equal(find(tree,'Heart').props.count,1);assert.equal(q.writes.length,0,'completed unsent clip is never saved');q.h.unmount();
});
test('cross-domain server permission reaches recording and durable send; absent permission never mounts a new recorder',()=>{
 const q=screenHarness('record',{meta:{sameDomain:false,sendAllowed:true}});
 assert.ok(q.recording);q.recording.onComplete({version:2,durationMs:60000,touches:1,events:[[0,4,0,0,0]]});q.render();
 assert.equal(q.button('Send to Sam').props.disabled,false);q.button('Send to Sam').props.onPress();q.render();
 assert.equal(q.queued.length,1);assert.equal(q.routes.at(-1),'back');assert.equal(q.state.meta.sameDomain,false);assert.equal(q.state.meta.hasPlus,false);q.h.unmount();
 const denied=screenHarness('record',{meta:{sameDomain:false}});assert.equal(find(denied.tree,'Recording'),undefined);denied.h.unmount();
});
test('identity/relation revocation releases navigation lock and removes recording instead of trapping the user',()=>{
 const q=screenHarness();q.recording.onStatus({started:true,count:1,seconds:45});q.render();assert.equal(q.guards.at(-1),true);
 q.revoke();assert.equal(q.guards.at(-1),false);assert.equal(q.gestures.at(-1),true);q.h.unmount();
});
test('allowance refresh cannot remove a running recorder while its navigation remains locked',()=>{
 const q=screenHarness();q.recording.onStatus({started:true,count:1,seconds:45});q.render();q.useAllowance();assert.ok(q.recording);assert.equal(q.guards.at(-1),true);q.h.unmount();
});
test('completed page stays on outside dismissal, Yes discards without quota/send, Send exits only after durable acceptance',()=>{
 const c={version:2,durationMs:60000,touches:1,events:[[0,4,0,0,0]]},q=screenHarness();q.recording.onComplete(c);q.render();
 q.button('Close and Leave').props.onPress();q.render();
 assert.equal(q.button('Go Back').props.cream,undefined,'discard cancellation uses the standard yellow action');
 const all=n=>Array.isArray(n)?n.flatMap(all):n&&typeof n==='object'?[n,...all(n.props?.children)]:[];
 const discard=all(q.tree).find(n=>n.type==='Dialog'&&n.props.visible);assert.ok(discard);assert.equal(discard.props.completion,true);assert.equal(discard.props.dismissBackdrop,true);discard.props.onClose();q.render();assert.ok(q.button('Send to Sam'));assert.equal(q.discarded,0);assert.equal(q.queued.length,0);
 q.button('Close and Leave').props.onPress();q.render();q.button('Yes').props.onPress();q.render();assert.equal(q.discarded,1);assert.equal(q.queued.length,0);assert.equal(q.routes.at(-1),'back');q.h.unmount();
 const send=screenHarness();send.recording.onComplete(c);send.render();send.fail(true);send.button('Send to Sam').props.onPress();send.render();assert.equal(send.routes.length,0);assert.equal(send.queued.length,0);
 send.fail(false);send.button('Send to Sam').props.onPress();assert.equal(send.queued.length,1);assert.equal(send.routes.at(-1),'back');send.h.unmount();
});
test('recipient explicitly tests haptics, plays one note, pauses/continues the same mount, replays, then exits to partner default',async()=>{
 const q=screenHarness('inbox');assert.equal(q.read.length,0);q.button('Feel Sam’s touch').props.onPress();await flush();q.render();
 q.button('Test Vibration').props.onPress();await flush();q.render();assert.equal(q.button('I felt it · Start Playback').props.disabled,false);
 q.button('I felt it · Start Playback').props.onPress();q.render();assert.deepEqual(q.read,['msg']);let view=find(q.tree,'Playback');assert.equal(view.props.paused,false);
 q.button('Stop').props.onPress();q.render();assert.equal(find(q.tree,'Playback').props.paused,true);q.button('Continue').props.onPress();q.render();assert.equal(find(q.tree,'Playback').props.paused,false);
 find(q.tree,'Playback').props.onFinish();q.render();assert.ok(q.button('Replay'));q.button('Replay').props.onPress();q.render();assert.equal(find(q.tree,'Playback').props.paused,false);assert.deepEqual(q.read,['msg']);
 find(q.tree,'Back').props.onPress();assert.equal(q.routes.at(-1).pathname,'/(main)/room-interaction');assert.equal(q.routes.at(-1).params.ownerId,'B');q.h.unmount();
});
test('a delayed rejection for an overwritten Free message cannot paint an error over the new ready message',async()=>{
 const old=deferred(),q=screenHarness('inbox',{unprepared:true,prepare:()=>old.promise});
 q.state.meta.items[0].id='new';q.state.ready=['new'];q.render();old.reject(Error('old message removed'));await flush();q.render();
 assert.ok(q.button('Feel Sam’s touch'));assert.ok(!JSON.stringify(q.tree).includes('Could not open this touch note'));assert.equal(q.read.length,0);q.h.unmount();
});
test('iPad/no-vibrator recipient can play animation, clear unread, Stop/Continue and Replay without a vibration test',async()=>{
 const q=screenHarness('inbox',{visualOnly:true});q.button('Feel Sam’s touch').props.onPress();await flush();q.render();
 assert.equal(q.read.length,0);assert.ok(q.button('Play animation'));q.button('Play animation').props.onPress();q.render();
 assert.deepEqual(q.read,['msg']);assert.equal(find(q.tree,'Playback').props.paused,false);
 q.button('Stop').props.onPress();q.render();q.button('Continue').props.onPress();q.render();assert.equal(find(q.tree,'Playback').props.paused,false);
 find(q.tree,'Playback').props.onFinish();q.render();q.button('Replay').props.onPress();q.render();assert.equal(find(q.tree,'Playback').props.paused,false);
 q.h.unmount();
});
test('history keeps the title and back button above both generations of scrollable notes',()=>{
 for(const hasPlus of [true,false]){
  const q=screenHarness('history',{meta:{hasPlus}});
  const [header,list]=q.tree.props.children;
  assert.ok(find(header,'Back'));
  assert.equal(find(header,'Text').props.children,'Touch Note History');
  assert.equal(list.type,'Scroll');
  assert.ok(find(list,'NoteHistory'));
  assert.doesNotMatch(JSON.stringify(list),/Touch Note History|stay on this device|saved in the cloud/);
  assert.ok(q.button('Touch Note'));
  q.h.unmount();
 }
});
test('opening history routes to the exact recording without marking it read',()=>{
 for(const readAt of [null,'2026-10-26T00:00:00Z']){
  const q=screenHarness('history',{readAt});
  q.button('Touch Note').props.onPress();
  assert.equal(q.routes.length,1);
  assert.equal(q.routes[0].params.mode,'heart-replay');
  assert.equal(q.routes[0].params.source,'history');
  assert.equal(q.routes[0].params.messageId,'msg');
  assert.equal(q.read.length,0);
  q.h.unmount();
 }
});

test('a full 30-second recording publishes at most one progress tick per second and no checkpoints',()=>{
 const q=recordingHarness();q.render();q.input(1000,[[0,4,0,0,0]]);
 for(let elapsed=0;elapsed<30000;elapsed+=10)q.frame(1000+elapsed);
 q.frame(31000);assert.equal(q.progressCalls,30);assert.equal(q.complete.length,1);assert.equal(q.checkpointCalls,0);assert.equal(q.writeCalls,0);q.h.unmount();
});
for(const event of ['background','blur'])test(`unsent capture/result is discarded on ${event}; late old callbacks cannot revive it`,()=>{
 const q=screenHarness(),old=q.recording,c={version:5,durationMs:30000,touches:1,events:[[0,4,0,0,0]]};
 old.onStatus({started:true,count:1,seconds:20});q.render();assert.equal(q.guards.at(-1),true);
 if(event==='background')q.app('background');else q.focus(false);
 old.onComplete(c);old.onStatus({started:true,count:999,seconds:0});q.render();assert.equal(q.button('Send to Sam'),undefined);assert.equal(q.guards.at(-1),false);assert.equal(q.writes.length,0);assert.equal(q.queued.length,0);
 const next=q.recording;next.onStatus({started:true,count:2,seconds:29});q.render();assert.equal(q.guards.at(-1),true);
 next.onComplete(c);q.render();assert.ok(q.button('Send to Sam'));assert.equal(q.writes.length,0);
 if(event==='background')q.app('background');else {q.focus(true);q.focus(false);}
 q.render();assert.equal(q.button('Send to Sam'),undefined);assert.equal(q.writes.length,0);q.h.unmount();
});
test('old callbacks after send acceptance/unmount cannot replace a new capture or submit twice',()=>{
 const q=screenHarness(),old=q.recording,c={version:5,durationMs:30000,touches:1,events:[[0,4,0,0,0]]};old.onComplete(c);q.render();q.button('Send to Sam').props.onPress();
 assert.equal(q.queued.length,1);old.onStatus({started:true,count:2,seconds:29});old.onComplete(c);q.render();assert.equal(q.guards.at(-1),false);q.h.unmount();old.onComplete(c);assert.equal(q.queued.length,1);
});
test('blocked previously submitted job remains explicitly recoverable with its original key and never auto-resumes an unsent draft',()=>{
 const q=screenHarness(),c={version:5,durationMs:30000,touches:1,events:[[0,4,0,0,0]]};
 q.state.jobs.push({state:'blocked',payload:{key:'original-key',toyId:'toy',photoId:'photo',clip:c}});q.render();q.button('Recover unsent Touch Note').props.onPress();q.render();
 assert.ok(q.button('Send to Sam'));assert.equal(q.writes.length,0);q.button('Send to Sam').props.onPress();assert.equal(q.queued[0][4],'original-key');q.h.unmount();
});
