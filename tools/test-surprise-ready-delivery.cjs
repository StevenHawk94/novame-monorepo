const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,clock,deferred,flush}=require('./lifecycle-test-utils.cjs');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',ID='33333333-3333-4333-8333-333333333333',PAIR='a'.repeat(32),SCOPE=`${A}:${B}:${PAIR}`;
const plain=x=>JSON.parse(JSON.stringify(x));
function cacheHarness({disk=new Map(),files=new Map(),download}={}){
 let epoch=1,sequence=0,identity;const timer=clock(),fetches=[],copies=[];
 const fs={getInfoAsync:async uri=>files.has(uri)?{exists:true,isDirectory:false,size:files.get(uri)}:{exists:false},
  makeDirectoryAsync:async()=>{},copyAsync:async({from,to})=>{assert.ok(files.has(from),from);files.set(to,files.get(from));copies.push([from,to]);},
  moveAsync:async({from,to})=>{assert.ok(files.has(from));files.set(to,files.get(from));files.delete(from);},
  deleteAsync:async uri=>{files.delete(uri);},readDirectoryAsync:async dir=>[...files.keys()].filter(x=>x.startsWith(dir)).map(x=>x.slice(dir.length)),
  downloadAsync:async(url,to)=>{fetches.push(url);if(download)await download();files.set(to,100);return{status:200};}};
 fs.FileSystemSessionType={BACKGROUND:0};fs.createDownloadResumable=(url,to)=>({downloadAsync:()=>fs.downloadAsync(url,to),cancelAsync:async()=>{}});
 const api=load('apps/mobile/src/lib/surprise-media-cache.ts',{'expo-file-system/legacy':fs,'expo-crypto':{randomUUID:()=>String(++sequence)},
  './storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v),remove:k=>disk.delete(k)}},
  '@/shared/storage/keys':{kSurpriseMedia:{keyFor:s=>'index:'+s}},
  '@/shared/storage/artifacts':{SURPRISE_MEDIA_DIRECTORY:'doc/',SURPRISE_LEGACY_MEDIA_DIRECTORY:'cache/',waitForSurpriseCleanup:async()=>{}},
  './session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{identity=fn;}},'./async-lifecycle':{withDeadline:p=>p},
 },timer.globals);
 return {...api,files,disk,fetches,copies,timer,switchAccount(){epoch++;identity();}};
}
test('sender originals become durable replay media; restart and replay need no network or re-download',async()=>{
 const c=cacheHarness();c.files.set('draft/face',75);c.files.set('draft/audio',125);
 await c.keepSentSurpriseMedia(A,PAIR,ID,'draft/face','draft/audio');
 const restarted=cacheHarness(c);let authorizations=0;
 const media=await restarted.resolveSurpriseMedia(A,PAIR,ID,async()=>{authorizations++;throw Error('offline');});
 assert.equal(media.photoUrl,`doc/${A}-${PAIR}-${ID}.webp`);assert.equal(authorizations,0);assert.equal(c.fetches.length,0);
});
test('concurrent preloads share one authorization/download; incomplete pairs redownload safely',async()=>{
 const pending=deferred(),c=cacheHarness({download:()=>pending.promise});let authorizations=0;
 const links=async()=>{authorizations++;return{photoUrl:'private-face',audioUrl:'private-audio'};};
 const first=c.resolveSurpriseMedia(A,PAIR,ID,links),second=c.resolveSurpriseMedia(A,PAIR,ID,links);assert.equal(first,second);
 await flush();pending.resolve();const media=await first;assert.equal(authorizations,1);assert.equal(c.fetches.length,2);
 c.files.delete(media.audioUrl);await c.resolveSurpriseMedia(A,PAIR,ID,links);assert.equal(authorizations,2);assert.equal(c.fetches.length,3,'a missing voice repairs only voice; the healthy photo is never downloaded again');
 assert.ok([...c.disk.values()].every(x=>!x.includes('private-face')&&!x.includes('private-audio')));
});
test('legacy temporary files are promoted without losing history or requiring a second download',async()=>{
 const c=cacheHarness();const prefix=`cache/${A}-${PAIR}-${ID}`;c.files.set(prefix+'.webp',12);c.files.set(prefix+'.m4a',24);
 await c.resolveSurpriseMedia(A,PAIR,ID,async()=>{throw Error('No network allowed');});assert.equal(c.copies.length,2);
});
test('byte-budget LRU removes whole pairs, respects recent access and pins currently playing media',async()=>{
 const c=cacheHarness();c.files.set('photo',35*1024*1024);c.files.set('voice',35*1024*1024);
 const next='44444444-4444-4444-8444-444444444444';const unpin=c.pinSurpriseMedia(A,PAIR,ID);
 await c.keepSentSurpriseMedia(A,PAIR,ID,'photo','voice');c.timer.advance(1);
 await c.keepSentSurpriseMedia(A,PAIR,next,'photo','voice');assert.ok(c.cachedSurpriseMedia(A,PAIR,ID));
 unpin();const third='55555555-5555-4555-8555-555555555555';c.timer.advance(1);await c.keepSentSurpriseMedia(A,PAIR,third,'photo','voice');
 assert.equal(c.cachedSurpriseMedia(A,PAIR,ID),null);assert.equal(c.cachedSurpriseMedia(A,PAIR,next),null);
 assert.ok(![...c.files.keys()].some(uri=>uri.startsWith(`doc/${A}-${PAIR}-${ID}`)));
});
for(const cause of ['account','unpair'])test('late downloads cannot publish or retain media after '+cause,async()=>{
 const pending=deferred(),c=cacheHarness({download:()=>pending.promise});
 const work=c.resolveSurpriseMedia(A,PAIR,ID,async()=>({photoUrl:'face',audioUrl:'audio'}));await flush();
 if(cause==='account')c.switchAccount();else await c.clearSurpriseMediaScope(A,PAIR);
 pending.resolve();await assert.rejects(work);await flush();assert.equal(c.cachedSurpriseMedia(A,PAIR,ID),null);assert.ok(![...c.files.keys()].some(uri=>uri.startsWith('doc/')));
});

function gateHarness(now=Date.parse('2026-10-16T00:00:01Z')){
 const h=hooks(),heartHooks=hooks(),targetHooks=hooks(),timer=clock(now),pending=deferred();let ready=false,verified=true,scope='',warmups=[],refreshes=0,resumes=0;const appListeners=[];
 const app={currentState:'active',addEventListener:(_,fn)=>{appListeners.push(fn);return{remove:()=>appListeners.splice(appListeners.indexOf(fn),1)};}};
 const latest={id:ID,sender_id:B,recipient_id:A,frame:'santa',duration_ms:2000,sent_at:'2026-10-16T00:00:00Z',opened_at:null};
 const older={...latest,id:'older',sent_at:'2026-10-15T00:00:00Z'};
 const items=[older,latest],contexts=[],presses=[];
 const jsx=(type,props)=>({type,props});
 const inbox={useSurpriseInbox:()=>items,refreshSurpriseInbox:async()=>{refreshes++;},subscribeSurpriseRefresh:()=>()=>{},
  latestReceivedSurprise:(expected,rows)=>expected===scope&&rows.filter(row=>row.recipient_id===A).sort((a,b)=>b.sent_at.localeCompare(a.sent_at))[0]};
 const prepare=(_s,item)=>{warmups.push(item.id);return pending.promise.then(()=>{ready=true;});};
 const preparation={SURPRISE_STARTUP_WINDOW_MS:5000,useSurprisePreparation:()=>ready?1:0,setSurprisePreparationScope:s=>{scope=s;},
  isSurpriseWindowReady:(s,id)=>ready&&s===scope&&id===ID,prepareSurprise:prepare,prepareSurpriseWindowOpening:prepare};
 const module=load('apps/mobile/src/components/burrow/surprise-arrival-gate.tsx',{
  react:h.react,'react-native':{AppState:app},
  '@/lib/burrow-store':{useBurrowSelector:select=>select({data:{profile:{id:A},partner:{id:B},pairVersion:PAIR,pairAccessVerified:verified}})},
  '@/lib/use-major-update':{useMajorUpdateEnabled:()=>true},'@/lib/surprise-inbox':inbox,'@/lib/surprise-history-cache':{configureSurpriseHistory(){}},
  '@/lib/surprise-preparation':preparation,'@/lib/surprise-send-queue':{setSurpriseDeliveryContext:c=>contexts.push(c),resumeSurpriseOutbox:async()=>{resumes++;}},
  '@/lib/async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},timer.globals),
 },{...timer.globals,setInterval:timer.globals.setTimeout,clearInterval:timer.globals.clearTimeout});
 let focused=true,reduceMotion=false,started=0,stopped=0;
 const {SurpriseWindowHitTarget}=load('apps/mobile/src/components/burrow/surprise-window-hit-target.tsx',{
  '@/lib/studio-gifts':{useStudioRevision(){},latestStudioReceived(){return undefined;}},
  react:heartHooks.react,'@/lib/use-surprise-window-age':load('apps/mobile/src/lib/use-surprise-window-age.ts',{react:targetHooks.react,'react-native':{AppState:app},'@react-navigation/native':{useIsFocused:()=>focused}},timer.globals),'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/surprise-inbox':inbox,'@/lib/surprise-preparation':preparation,
  '@/components/ui/feedback-pressable':{Pressable:'Pressable'},'react-native':{AppState:app},'react-native-svg':{default:'Svg',Path:'Path'},
  '@react-navigation/native':{useIsFocused:()=>focused},
  'react-native-reanimated':{__esModule:true,default:{View:'Motion'},useReducedMotion:()=>reduceMotion,
   Easing:{inOut:fn=>fn,sin:()=>{}},useSharedValue:value=>heartHooks.react.useRef({value}).current,
   useAnimatedStyle:style=>style(),withTiming:value=>value,withRepeat:value=>{started++;return value;},cancelAnimation:()=>{stopped++;}},
 });
 return {h,timer,render:()=>h.render(()=>module.SurpriseArrivalGate()),ready:async()=>{pending.resolve();await flush();},warmups,presses,contexts,
  refreshes:()=>refreshes,resumes:()=>resumes,setVerified:value=>{verified=value;},markViewed:()=>{latest.opened_at='2026-10-17T00:00:00Z';},
  enter:expected=>targetHooks.render(()=>SurpriseWindowHitTarget({scope:expected??scope,style:{},center:{x:36,y:54},onPress:()=>presses.push('window')})),
  heartHooks,drawHeart:node=>heartHooks.render(()=>node.type(node.props)),motion:()=>[started,stopped],
  setFocused:value=>{focused=value;},setReduceMotion:value=>{reduceMotion=value;},
  appState:state=>{app.currentState=state;appListeners.forEach(fn=>fn(state));}};
}
test('startup preserves background refresh and outbox recovery with newest first and never presents a modal',async()=>{
 const g=gateHarness();assert.equal(g.render(),null);assert.deepEqual(g.warmups,[ID,'older']);
 assert.equal(g.refreshes(),1);assert.equal(g.resumes(),1);
 g.timer.advance(5001);await flush();assert.equal(g.render(),null);
 await g.ready();assert.equal(g.render(),null);assert.equal(g.presses.length,0);
 g.appState('background');g.render();g.appState('active');g.render();assert.equal(g.refreshes(),2);assert.equal(g.resumes(),2);g.h.unmount();
});
test('the window heart follows the ready newest message, clears on read and ignores a stale pair',async()=>{
 const g=gateHarness();g.render();assert.equal(g.enter().props.children,false);
 await g.ready();assert.equal(g.enter().props.children.type.name,'WindowHeart');assert.equal(g.enter('old-pair').props.children,false);
 g.enter().props.onPress();assert.equal(g.enter().props.children.type.name,'WindowHeart','entering does not mark read');
 g.markViewed();assert.equal(g.enter().props.children,false,'an older unread never promotes past the latest');assert.deepEqual(g.presses,['window']);g.h.unmount();
});
test('a ready but unopened heart disappears at 24 hours and the Home window stays tappable',async()=>{
 const g=gateHarness(Date.parse('2026-10-17T00:00:00Z')-1);
 g.render();await g.ready();assert.equal(g.enter().props.children.type.name,'WindowHeart');
 g.timer.advance(1);const entry=g.enter();
 assert.equal(entry.props.children,false);assert.equal(entry.props.accessibilityHint,undefined);
 entry.props.onPress();assert.deepEqual(g.presses,['window']);g.h.unmount();
});
test('the heart scales about the supplied intersection only while Home is active and motion is allowed',async()=>{
 const g=gateHarness();g.render();await g.ready();const node=g.enter().props.children;
 const heart=g.drawHeart(node);
 assert.equal(heart.props.testID,'surprise-window-heart');assert.equal(heart.props.pointerEvents,'none');
 const box=heart.props.style[0];assert.equal(box.left+box.width/2,36);assert.equal(box.top+box.height/2,54);
 assert.deepEqual(g.motion(),[1,0]);
 g.appState('background');g.drawHeart(node);assert.deepEqual(g.motion(),[1,1]);
 g.setReduceMotion(true);g.appState('active');g.drawHeart(node);assert.deepEqual(g.motion(),[1,1]);
 g.setReduceMotion(false);g.drawHeart(node);assert.deepEqual(g.motion(),[2,1]);
 g.setFocused(false);g.drawHeart(node);assert.deepEqual(g.motion(),[2,2]);
 g.heartHooks.unmount();g.h.unmount();
});
test('unverified pairing keeps delivery context but suppresses all refreshes and preparation',()=>{
 const g=gateHarness();g.setVerified(false);g.render();assert.equal(g.contexts.at(-1).verified,false);assert.deepEqual(g.warmups,[]);assert.equal(g.refreshes(),0);g.h.unmount();
});

function preparationHarness(options={}){
 const timer=clock(),pending=deferred(),cleared=[],invalidated=[],decoded=[];let epoch=1,identity,loads=0,released=0,pins=0;
 const api=load('apps/mobile/src/lib/surprise-preparation.ts',{
  react:{useSyncExternalStore:(_subscribe,get)=>get()},'expo-audio':{createAudioPlayer:()=>({duration:options.slow?0:2,isLoaded:!options.slow,addListener:()=>({remove(){}}),remove(){released++;}})},
  './surprise-history-cache':{canReadCachedSurprise:()=>true},
  './surprise-api':{loadSurpriseMedia:async()=>{loads++;await pending.promise;return{photoUrl:'photo.webp',audioUrl:'voice.m4a'};}},
  './session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{identity=fn;}},
  './prepared-burrow-images':{prepareBurrowImages:async sources=>decoded.push(sources)},'./surprise-frame-assets':{SURPRISE_FRAME_OPTIONS:[{id:'santa',source:1}]},
  './prepared-surprise-bitmap':{prepareSurpriseBitmap:async()=>options.bitmap?.()},
  './surprise-seasonal-assets':{prepareSurpriseSeasonalArt:async()=>options.art?.()},
  './surprise-media-cache':{clearSurpriseMediaScope:async(...args)=>cleared.push(args),invalidateSurpriseMedia:async(...args)=>invalidated.push(args),pinSurpriseMedia:()=>{pins++;return()=>{pins--;};},rememberSurprisePortrait:async()=>{}},
  './surprise-portrait-renderer':{renderSurprisePortrait:async()=> 'portrait.png'},
 },timer.globals);
 api.setSurprisePreparationScope(SCOPE);
 return{...api,pending,timer,cleared,invalidated,decoded,loads:()=>loads,released:()=>released,pins:()=>pins,signOut(){epoch++;identity();}};
}
test('actual readiness deduplicates work and waits for decoded audio/composite, then serves repeated opens without I/O',async()=>{
 const p=preparationHarness(),item={id:ID,frame:'santa'},first=p.prepareSurprise(SCOPE,item),second=p.prepareSurprise(SCOPE,item);
 assert.equal(first,second);p.timer.advance(5001);assert.equal(p.preparedSurprise(SCOPE,ID),undefined);p.pending.resolve();await first;
 assert.equal(p.loads(),1);assert.equal(p.released(),0,'validation player stays warm for Receive');assert.equal(p.decoded[0][0].uri,'portrait.png');assert.equal(p.preparedSurprise(SCOPE,ID).media.portraitUri,'portrait.png');
 await p.prepareSurprise(SCOPE,item);assert.equal(p.loads(),1);
});
test('the Window indicator also waits for Skia portrait and seasonal art for the current received version',async()=>{
 const bitmap=deferred(),art=deferred(),p=preparationHarness({bitmap:()=>bitmap.promise,art:()=>art.promise});
 const item={id:ID,frame:'head_under_the_tree',animation_id:55};
 const opening=p.prepareSurpriseWindowOpening(SCOPE,item);p.pending.resolve();await flush();
 assert.ok(p.preparedSurprise(SCOPE,ID));assert.equal(p.isSurpriseWindowReady(SCOPE,ID),false);
 bitmap.resolve();await flush();assert.equal(p.isSurpriseWindowReady(SCOPE,ID),false);
 art.resolve();await opening;assert.equal(p.isSurpriseWindowReady(SCOPE,ID),true);
 assert.equal(p.isSurpriseWindowReady('old-pair',ID),false);
 await p.prepareSurprise(SCOPE,{...item,animation_id:10});assert.equal(p.isSurpriseWindowReady(SCOPE,ID),false);
});
test('warm Receive audio is leased without recreation and retired only after its last native view releases',async()=>{
 const p=preparationHarness();p.pending.resolve();await p.prepareSurprise(SCOPE,{id:ID,frame:'santa'});
 const first=p.acquirePreparedSurpriseAudio(SCOPE,ID),second=p.acquirePreparedSurpriseAudio(SCOPE,ID);assert.ok(first);assert.equal(first.player,second.player);
 p.signOut();assert.equal(p.released(),0,'never invalidate an active view shared object');assert.equal(p.acquirePreparedSurpriseAudio(SCOPE,ID),undefined);
 first.release();assert.equal(p.released(),0);second.release();second.release();assert.equal(p.released(),1,'remove once after every view unsubscribes');
});
test('Android EOF keeps its seekable warm player even when the standalone isLoaded getter is false',async()=>{
 const p=preparationHarness();p.pending.resolve();const item={id:ID,frame:'santa'};await p.prepareSurprise(SCOPE,item);
 const player=p.preparedSurprise(SCOPE,ID).audio.player;player.isLoaded=false;player.currentStatus={isLoaded:true,didJustFinish:true,playbackState:'ended'};
 const {audioLease}=await p.prepareSurprisePlayback(SCOPE,item);assert.equal(audioLease.player,player);assert.equal(p.released(),0);assert.equal(p.loads(),1);audioLease.release();
});
test('history rehydrates evicted audio from cached files and reserves the selected read clip against three unopened warmups',async()=>{
 const p=preparationHarness();p.pending.resolve();
 const read={id:ID,frame:'santa',recipient_id:A,opened_at:'2026-11-04'};
 await p.prepareSurprise(SCOPE,read);
 for(let i=0;i<3;i++)await p.prepareSurprise(SCOPE,{id:'unread-'+i,frame:'santa',recipient_id:A,opened_at:null});
 assert.equal(p.preparedSurprise(SCOPE,ID).audio,undefined,'metadata remains while idle player is legitimately evicted');
 const loads=p.loads();const {prepared,audioLease}=await p.prepareSurprisePlayback(SCOPE,read);
 assert.equal(prepared.item.id,ID);assert.ok(audioLease.player);assert.equal(p.pins(),1,'keep the selected local files pinned for the whole playback lease');assert.equal(p.loads(),loads,'reuse local media, never download it again');
 for(let i=0;i<6;i++)await p.prepareSurprise(SCOPE,{id:'later-'+i,frame:'santa',recipient_id:A,opened_at:null});
 assert.equal(p.preparedSurprise(SCOPE,ID).audio.player,audioLease.player,'an active playback lease survives trim');
 audioLease.release();audioLease.release();assert.equal(p.pins(),0,'release the file pin exactly once');
});
for(const cause of ['pair','account'])test('late preparation never publishes an old gift after '+cause+' changes',async()=>{
 const p=preparationHarness(),work=p.prepareSurprise(SCOPE,{id:ID,frame:'santa'});
 if(cause==='pair')p.setSurprisePreparationScope(`${A}:${B}:${'b'.repeat(32)}`);else p.signOut();p.pending.resolve();
 await assert.rejects(work,/pair_changed/);assert.equal(p.preparedSurprise(SCOPE,ID),undefined);
 if(cause==='pair')assert.deepEqual(p.cleared[0],[A,PAIR]);
});

test('a native audio readiness timeout never deletes a valid durable photo/voice pair',async()=>{
 const p=preparationHarness({slow:true});p.pending.resolve();const work=p.prepareSurprise(SCOPE,{id:ID,frame:'santa'});
 const result=assert.rejects(work,/audio_not_ready/);await flush();p.timer.advance(4001);await result;assert.equal(p.invalidated.length,0);assert.equal(p.released(),1);assert.equal(p.pins(),0);
});
