const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const flights=load('apps/mobile/src/lib/touch-note-flight.ts');
const {noteClock,noteBeat}=load('apps/mobile/src/lib/touch-note-clock.ts');
test('month allowance supports a short note, >60s, pause, duplicate start, cap and replay',()=>{
 for(const limit of [1,60000,1000000]){
  const c=noteClock(limit);c.resume(1234);c.resume(9000);
  assert.equal(c.pause(11234),Math.min(10000,limit));
  assert.equal(c.elapsed(9999999),Math.min(10000,limit));c.resume(9999999);
  assert.equal(c.elapsed(10089999),Math.min(100000,limit));assert.equal(c.pause(20000000),limit);
  c.resume(20000001);assert.equal(c.running(),false);c.rewind();assert.equal(c.elapsed(30000000),0);
 }
});
test('five recorded gestures preserve their original haptic mapping beyond 60 seconds',()=>{
 const taps=[[0,0,0,0],[8,0,1,0],[7,1,0,12],[4,2,0,0],[5,3,0,0]];
 for(const [kind,a,h,r] of taps)assert.deepEqual([...noteBeat([0,kind,1,r,0],999999)],[999999,a,h,r]);
 assert.equal(noteBeat([0,1,0,0,0],1),undefined);
});
const clip={ms:100000,mood:4,beats:[[0,0,0,0],[99999,2,0,0]]};
function harness(){
 const db=new Map(),calls=[],who={profile:{id:'A'},partner:{id:'B'},pairVersion:'p',pairAccessVerified:true};
 const meta={left:1000000,items:[],ticket:'current',now:new Date().toISOString()};
 const env={post:async b=>b.action==='state'?meta:b.action==='get'?{id:b.id,note:clip}:{id:b.id,success:true}};
 const storage={set:(k,v)=>{if(env.full&&k.endsWith(':history'))throw Error('full');db.set(k,v)},getString:k=>db.get(k)};
 const boot=()=>load('apps/mobile/src/lib/touch-notes.ts',{
  react:{},'react-native':{AppState:{currentState:'active'}},'expo-crypto':{randomUUID:()=> 'key'},
  './api':{apiClient:{post:async(p,b)=>{calls.push(b);return env.post(b)}}},'./storage':{storage},
  '../shared/storage/keys':{kTouchNotes:{keyFor:k=>k}},'./burrow-store':{getBurrowSnapshot:()=>({data:who})},
  './session-lifecycle':{sessionUserId:()=>who.profile.id,subscribeSessionIdentity:()=>{}},'./burrow-toast':{showBurrowToast(){}}
 },{setTimeout(){},clearTimeout(){}});
 return {boot,calls,db,who,meta,env};
}
test('no transport deletion before durable history write, unlimited local rows survive pruning, read is separate',async()=>{
 const {boot,calls,meta,env,who}=harness();let n=boot();
 meta.items=Array.from({length:18},(_,i)=>({id:String(i),created:new Date(i*1000).toISOString(),seen:false,delivered:false}));
 env.full=true;await n.syncNotes();assert.equal(calls.some(x=>x.action==='ack'),false);
 env.full=false;await n.syncNotes();assert.equal(calls.filter(x=>x.action==='ack'&&!x.seen).length,18);
 meta.items=[];n=boot();await n.syncNotes();assert.equal(n.noteSnapshot().rows.length,18);assert.equal(n.noteSnapshot().rows[0].id,'17');
 assert.equal(n.localNote('17').ms,100000);n.markNote('17');assert.equal(n.noteSnapshot().rows.filter(x=>x.seen).length,1);
 who.pairVersion='other';assert.equal(n.localNote('17'),undefined);await n.syncNotes();assert.equal(n.noteSnapshot().rows.length,0);
});
test('timeout and restart keep exactly the original pending intent and do not spend twice',async()=>{
 const {boot,calls,meta,env}=harness();let n=boot();await n.syncNotes();
 const post=env.post;env.post=async()=>{throw Error('timeout')};
 const job={start:new Date().toISOString(),ticket:'current',photo:'photo',toy:'toy',note:clip};
 n.queueNote(job,n.noteScope());await new Promise(resolve=>setImmediate(resolve));
 assert.equal(n.noteLeft(n.noteSnapshot()),900000);meta.left=900000;env.post=post;n=boot();await n.syncNotes();
 const sent=calls.filter(x=>x.action==='send');assert.equal(sent.length,2);assert.equal(JSON.stringify(sent[0]),JSON.stringify(sent[1]));
 assert.equal(n.noteSnapshot().queue.length,0);assert.equal(n.noteLeft(n.noteSnapshot()),900000);
});
test('a definitive rejection is recoverable and a missing relationship cannot send',async()=>{
 const {boot,env,who}=harness(),n=boot();await n.syncNotes();const original=env.post;
 env.post=b=>b.action==='send'?Promise.reject({body:{error:'touch_quota_used'}}):original(b);
 n.queueNote({note:clip,ticket:'current'},n.noteScope());await new Promise(resolve=>setImmediate(resolve));
 assert.equal(n.noteSnapshot().failed[0].id,'key');assert.equal(n.noteLeft(n.noteSnapshot()),1000000);
 n.retryNote('key',true);assert.equal(n.noteSnapshot().failed.length,0);who.pairAccessVerified=false;
 assert.throws(()=>n.queueNote({note:clip},'A:B:p'));assert.equal(n.localNote('17'),undefined);
});
test('v7 API validates six moods, action integrity, size and duration, forwarding only authorized fields',async()=>{
 const uuid='00000000-0000-4000-8000-000000000000',calls=[];
 const {POST}=load('apps/api/src/app/api/vnext/plushie-touch/notes/route.js',{
  'next/server':{NextResponse:{json:(data,o)=>({data,status:o.status})}},
  '@/lib/app-major-update':{authenticatedUserId:async()=>'A',majorUpdateEnabled:async()=>true,appMajorUpdateServiceClient:()=>({rpc:(fn,o)=>{calls.push(o);return {data:{id:uuid,success:true}}}})},
  '@/lib/push-notifications':{},'@/lib/security-boundary':{securityFailure:e=>{throw e},securityRateLimit:async()=>{}}
 },{TextDecoder});
 const send=note=>POST(new Request('https://example.invalid',{method:'POST',body:JSON.stringify({pair:'a'.repeat(32),action:'send',id:uuid,photo:uuid,ticket:uuid,toy:'toy',start:new Date().toISOString(),note,u:'other'})}));
 for(let mood=0;mood<6;mood++)assert.equal((await send({...clip,mood})).status,200);
 for(const delta of [{ms:0},{ms:1000001},{mood:6},{mood:null},{beats:[]},{beats:[[200,0,0,0],[100,0,0,0]]},{beats:[[10,1,0,11]]},{beats:[[10,3,1,0]]},{extra:true}])assert.equal((await send({...clip,...delta})).status,400);
 assert.equal(calls.length,6);assert.ok(calls.every(o=>o.u==='A'&&!o.b.u));
});

test('new foreground delivery emits one arrival only after both writes, never on restore, seen or failed writes',async()=>{
 const {boot,env,meta}=harness(),n=boot(),events=[];
 const unsubscribe=n.subscribeNoteArrival(row=>events.push([row.id,n.localNote(row.id)?.ms,n.noteSnapshot().rows.length]));
 const created=new Date().toISOString();
 meta.items=[{id:'fresh',created,seen:false,delivered:false}];
 env.full=true;await n.syncNotes();assert.equal(events.length,0);
 env.full=false;await n.syncNotes();await n.syncNotes();
 meta.items.push({id:'cloud',created,seen:false,delivered:true},{id:'read',created,seen:true,delivered:false});
 await n.syncNotes();
 assert.deepEqual(events,[['fresh',clip.ms,1]]);
 assert.equal(n.noteSnapshot().rows.find(r=>r.id==='fresh').seen,false);
 unsubscribe();
});

test('foreground banner slides away after five seconds without reading, Play targets just the ready note once',()=>{
 const {hooks,clock}=require('./lifecycle-test-utils.cjs');
 const h=hooks(),timer=clock(),routes=[],scope='A:B:p';
 const state={scope,rows:[],delta:2000};
 let arrival,app,identity=scope;
 const jsx=(type,props)=>({type,props});
 const {TouchNoteBanner}=load('apps/mobile/src/components/burrow/touch-note-banner.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{AppState:{currentState:'active',addEventListener:(_,f)=>{app=f;return {remove(){}}}},
   Text:'Text',View:'View',Animated:{View:'Animated.View',Value:class{stopAnimation(){}interpolate(){}},
    timing:(_,options)=>({start:fn=>timer.globals.setTimeout(()=>fn({finished:true}),options.duration)})}},
  'react-native-reanimated':{useReducedMotion:()=>false},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47})},
  'expo-router':{router:{push:dest=>routes.push(JSON.parse(JSON.stringify(dest)))}},
  '@/components/ui/feedback-pressable':{Pressable:'Button'},
  '@/lib/burrow-store':{useBurrowSelector:fn=>fn({data:{partner:{display_name:'Kim'}}})},
  './live-touch-banner':{touchBannerStyles:{}},'./touch-note-ui':{TouchNoteIcon:'Icon'},
  '@/lib/touch-notes':{noteScope:()=>identity,noteSnapshot:()=>state,useNotes:()=>state,
   subscribeNoteArrival:f=>{arrival=f;return ()=>{};}},
 },timer.globals);
 const render=()=>h.settle(()=>TouchNoteBanner({scope}));
 function deliver(id,at=timer.globals.Date.now()){
  const row={id,seen:false,created:new Date(at+state.delta).toISOString()};
  state.rows.push(row);arrival(row);
 }
 assert.equal(render(),null);deliver('old',9000);assert.equal(render(),null);
 deliver('first');let item=render();
 const banner=h.render(()=>{TouchNoteBanner({scope});return item.type(item.props)});
 const [,copy,play]=banner.props.children.props.children;
 assert.equal(copy.props.children,'You received some touches from Kim.');
 assert.equal(play.props.children.props.children,'Play');
 timer.advance(4999);assert.equal(render().props.id,'first');
 timer.advance(241);assert.equal(render(),null);
 play.props.onPress();assert.equal(routes.length,0);
 deliver('second');item=render();
 const next=h.render(()=>{TouchNoteBanner({scope});return item.type(item.props)});
 const tap=next.props.children.props.children[2].props.onPress;
 identity='switched';tap();assert.equal(routes.length,0);
 identity=scope;tap();tap();assert.equal(render(),null);
 assert.deepEqual(routes,[{pathname:'/(main)/plushie-touch',params:{mode:'note7',messageId:'second',pairVersion:'p',source:'banner'}}]);
 assert.ok(state.rows.every(r=>!r.seen));
 deliver('last');app('background');assert.equal(render(),null);h.unmount();
});

const {moods}=load('apps/mobile/src/components/burrow/touch-note-art.tsx',{
 react:{memo:fn=>fn},'react/jsx-runtime':{},'../layout/app-modal':{},'@/components/ui/feedback-pressable':{},
 './touch-note-heart':{},'react-native':{},'react-native-reanimated':{},'react-native-svg':{},'@expo/vector-icons':{}
});
test('received moods render the central heart without a toy, drive four gesture slots and pause on background',async()=>{
 const {hooks,clock,flush}=require('./lifecycle-test-utils.cjs');
 for(let mood=0;mood<6;mood++){
  const h=hooks(),t=clock(),scope='A:B:p',marked=[],played=[];
  let app,exits=0,stops=0;
  const note={mood,ms:960,beats:[[0,0,0,0],[250,1,0,200],[480,2,0,0],[840,3,0,0]]};
  const jsx=(type,props)=>({type,props});
  const shared=value=>h.react.useRef({value,modify(fn){this.value=fn(this.value)}}).current;
  const {NoteScene}=load('apps/mobile/src/components/burrow/touch-note-scene.tsx',{
   react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{AppState:{currentState:'active',addEventListener:(_,fn)=>{app=fn;return {remove(){}}}},View:'View',Text:'Text',StyleSheet:{create:s=>s}},
   '@/components/ui/feedback-pressable':{Pressable:'Button'},
   'react-native-reanimated':{useSharedValue:shared,useFrameCallback(){},useReducedMotion:()=>false},
   '@react-navigation/native':{useIsFocused:()=>true},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},
   'expo-router':{router:{back:()=>exits++},useLocalSearchParams:()=>({mode:'note7',messageId:'n',pairVersion:'p',source:mood?'banner':'history'})},
   '@expo/vector-icons':{},'@novame/domain':{rubTouchPoints:ms=>ms/200},
   '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},
   '@/lib/burrow-store':{useBurrow:()=>({data:{partner:{display_name:'Kim'}}})},
   '@/lib/burrow-presentation':{},'@/lib/burrow-art-assets':{},'@/lib/burrow-toy-photos':{},'@/lib/plushie-appearance':{},
   '@/lib/touch-note-runtime':{createLiveTouchHaptics:()=>({prepare(){},stop(){stops++},play:b=>played.push(b[1])}),touchCapabilities:async()=>({}),touchVisualOnly:()=>false},
   '@/lib/touch-notes':{noteScope:()=>scope,useNotes:()=>({scope,meta:{},rows:[{id:'n'}]}),syncNotes:async()=>{},localNote:()=>note,markNote:id=>marked.push(id)},
   '@/lib/touch-note-clock':{noteClock},'./live-touch-motion':{TOUCH_EFFECT_SLOTS:5},'./live-touch-heart':{LiveTouchHeart:'Motion'},
   '@/lib/touch-note-flight':flights,'./touch-note-flying':{Flying:'Flight',Arrival:'Arrival'},
   './plushie-touch-toy':{PlushieTouchToy:'Toy'},'./touch-note-art':{MainHeart:'Heart',MoodSky:'Sky',moods}
  },{...t.globals,performance:{now:t.globals.Date.now},
   requestAnimationFrame:fn=>t.globals.setTimeout(fn,16),cancelAnimationFrame:t.globals.clearTimeout});
  const render=()=>h.settle(()=>{const page=NoteScene();return page.type(page.props)}).props.children;
  let page=render();await flush();t.advance(1000);
  assert.deepEqual(marked,[]);assert.deepEqual(played,[]);
  page[1].props.onLayout();render();await flush();
  assert.deepEqual(marked,[],'autoplay waits for the first frame');
  t.advance(16);page=render();
  const button=()=>page[3].props.children[1]?.props;
  const assertPlaying=action=>{
   assert.equal(page[1].props.action,action);
   assert.equal(page[1].props.count,undefined);
   assert.equal(button(),undefined,'playing has no bottom control');
  };
  assert.equal(page[1].type,'Motion');assert.equal(page[1].props.mood,mood);assert.equal(page[1].props.glow,moods[mood].edge);
  assert.equal(page[1].props.width*.48,390*.48);
  assert.equal(page[1].props.children,undefined,'no toy or sender counter on replay');
  if(!mood){
   assert.deepEqual(marked,[]);assert.equal(button().children.props.children,'Play');
   assert.equal(page[1].props.action,null);button().onPress();page=render();
  }
  assert.deepEqual(marked,['n']);assertPlaying(0);
  t.advance(310);page=render();assertPlaying(1);
  app('background');page=render();t.advance(3000);
  assert.deepEqual(played,[0,1]);assert.equal(button().children.props.children,'Resume');
  button().onPress();page=render();assertPlaying(1);
  t.advance(200);page=render();assertPlaying(2);
  t.advance(350);page=render();assertPlaying(3);
  t.advance(150);page=render();
  assert.deepEqual(played,[0,1,2,3]);assert.equal(page[1].props.effects.value.count,4);
  assert.equal(button().children.props.children,'Replay');
  t.advance(950);page=render();assert.equal(page[1].props.action,null);
  button().onPress();page=render();assertPlaying(0);
  const before=stops;
  page[2].props.children[0].props.onPress();
  assert.equal(exits,1);assert.ok(stops>before);
  t.advance(2000);assert.deepEqual(played,[0,1,2,3,0]);
  assert.deepEqual(marked,['n']);h.unmount();
 }
});

test('heart artwork centers the stroked outline and shares a bounded set of native-density icons',()=>{
 const jsx=(type,props)=>({type,props});
 const noop=()=>{},canvas={save:noop,restore:noop,drawPath:noop,clipPath:noop,drawOval:noop,drawPaint:noop,
  drawCircle:noop,rotate:noop,translate:noop,scale:noop,clear:noop,drawPicture:noop};
 let pictures=0,sprites=0,disposed=0;
 const Skia={
  Path:{MakeFromSVGString:d=>({computeTightBounds:()=>({x:-57,y:-50,width:114,height:100}),d})},
  PictureRecorder:()=>({beginRecording:()=>canvas,finishRecordingAsPicture:()=>++pictures}),
  Paint:()=>({setColor:noop,setStyle:noop,setAntiAlias:noop,setStrokeWidth:noop,setStrokeCap:noop,setStrokeJoin:noop,setShader:noop,setMaskFilter:noop}),
  Shader:{MakeLinearGradient:noop,MakeTwoPointConicalGradient:noop},MaskFilter:{MakeBlur:noop},XYWHRect:noop,Color:x=>x,
  Surface:{Make:(w,h)=>{
   assert.equal(w,204);assert.equal(h,204);sprites++;
   return {getCanvas:()=>canvas,makeImageSnapshot:()=>({encodeToBase64:()=>String(sprites),dispose(){disposed++}}),dispose(){disposed++}};
  }}
 };
 const {HeartArtwork,HeartIcon,PlaybackHeart}=load('apps/mobile/src/components/burrow/touch-note-heart.tsx',{
  react:{memo:f=>f},'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{PixelRatio:{roundToNearestPixel:x=>Math.round(3*x)/3,getPixelSizeForLayoutSize:x=>3*x},Image:'Image',View:'View'},
  '@shopify/react-native-skia':{Skia,Canvas:'Canvas',Group:'Group',Picture:'Picture',vec:noop,PaintStyle:{},StrokeJoin:{},StrokeCap:{},TileMode:{},ClipOp:{},BlurStyle:{}}
 });
 for(let mood=0;mood<6;mood++){
  for(const size of [80.65,101.4,152,187.2,307.2]){
   const playback=PlaybackHeart({mood,size});
   assert.equal(playback.type,'Group');
   assert.equal(playback.props.children.type,'Picture');
   const [unit,dx,dy]=playback.props.transform;
   assert.equal(unit.scale*114,size);
   assert.equal(dx.translateX,-75);assert.equal(dy.translateY,-75);
   const zoom={value:[{scale:1.24}]};
   const layer=HeartArtwork({mood,size,zoom}),box=layer.props.style,canvas=layer.props.children;
   assert.equal(layer.props.collapsable,false);assert.equal(canvas.type,'Canvas');
   assert.equal(canvas.props.style.transform,undefined);
   assert.ok(Math.abs(box.left+box.width/2-size/2)<1e-6);
   assert.ok(Math.abs(box.top+box.height/2-size*.45)<1e-6);
   assert.equal(box.transform,undefined);
   const center=canvas.props.children.props;
   assert.equal(center.transform[0].translateX,box.width/2);
   assert.equal(center.transform[1].translateY,box.height/2);
   assert.equal(center.children.props.transform,zoom);
   assert.equal(center.children.props.children[1].props.size,size);
   assert.ok(box.width>1.24*size);
  }
  const icon=HeartIcon({mood,size:66});
  for(const size of [50,25,28,30])assert.equal(HeartIcon({mood,size}).props.source,icon.props.source);
 }
 assert.equal(pictures,6,'Clingy uses the same face-free artwork for icons and playback');assert.equal(sprites,6);assert.equal(disposed,12);
});

test('Plushie Touch Note caption and all outline layers fit the same icon width',()=>{
 const jsx=(type,props)=>({type,props});
 const {TOUCH_NOTE_ENTRY_SIZE,TouchNoteEntryLabel}=load('apps/mobile/src/components/burrow/touch-note-entry-label.tsx',{
  'react-native':{StyleSheet:{create:s=>s},Text:'Text',View:'View'},'react/jsx-runtime':{jsx,jsxs:jsx}
 });
 const {style,children}=TouchNoteEntryLabel().props;
 assert.equal(style.width,TOUCH_NOTE_ENTRY_SIZE);
 assert.equal(style.transform[0].translateY,-2);
 const [outline,label]=children;
 assert.equal(label.props.style.fontSize,11);
 for(const layer of [...outline,label]){
  assert.equal(layer.props.numberOfLines,1);
  assert.equal(layer.props.adjustsFontSizeToFit,true);
 }
 for(const layer of outline){
  const [text,offset]=layer.props.style;
  assert.equal(text,label.props.style);
  assert.equal(offset.left,style.padding);assert.equal(offset.right,style.padding);
 }
});

test('six playback colors include a light blue Dreamy halo',()=>{
 assert.equal(new Set(moods.map(m=>m.edge)).size,6);
 assert.equal(moods.find(m=>m.name==='Dreamy').edge,'#9bdcff');
});

test('both plans show the same first-use guide without an allowance footer',()=>{
 const {touchNoteEntryCopyV7:copy}=load('apps/mobile/src/lib/touch-note-presentation.ts');
 for(const plus of [true,false]){
  const guide=copy(false,plus,true,'Jan 1');
  assert.equal(guide.footer,'');
  assert.equal(guide.body,'Choose a heart, then tap, rub, squeeze or bonk your plushie. Your partner can feel your touches through rhythmic vibration when they receive your note.');
  assert.match(copy(true,plus,false,'Jan 1').body,plus?/Jan 1/:/60 seconds/);
 }
});

function recordingHarness(reduce){
 const {hooks,clock}=require('./lifecycle-test-utils.cjs'),h=hooks(),time=clock(),scope='a:b:p';
 const jsx=(type,props)=>({type,props}),shared=value=>h.react.useRef({value}).current;
 let width=320,leave,alert,queued;
 const state={scope,delta:0,meta:{plus:true,enabled:true,reset:'2050-12-01',ticket:'t'},rows:[],queue:[],failed:[]};
 const {NoteScene}=load('apps/mobile/src/components/burrow/touch-note-scene.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})},View:'View',Text:'Text',StyleSheet:{create:s=>s}},
  '@/components/ui/feedback-pressable':{Pressable:'Button',Alert:{alert:(...args)=>alert=args}},
  'react-native-reanimated':{useSharedValue:shared,useReducedMotion:()=>reduce},
  '@react-navigation/native':{useIsFocused:()=>true,useNavigation:()=>({}),usePreventRemove:(enabled,fn)=>leave=enabled?fn:null},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},
  'expo-router':{router:{},useLocalSearchParams:()=>({mode:'record7',mood:0,pairVersion:'p'})},
  '@expo/vector-icons':{Feather:'Icon'},'@novame/domain':{rubTouchPoints:ms=>ms>0?1:0},
  '@/lib/app-viewport':{useAppViewport:()=>({width,height:844})},
  '@/lib/burrow-store':{useBurrow:()=>({data:{profile:{id:'a'}}})},'@/lib/burrow-presentation':{roomSlots:()=>({couple_doll:{stable_id:'plush'}})},
  '@/lib/burrow-art-assets':{burrowArtForItem:()=>null},'@/lib/burrow-toy-photos':{toyPhotoFor:()=>({id:'pic'})},
  '@/lib/plushie-appearance':{useOwnerPlushieAppearance:()=>({width:512,height:768,bounds:[90,270,415,704],surfaceAnchor:[256,672]})},
  '@/lib/touch-note-runtime':{createLiveTouchHaptics:()=>({prepare(){},stop(){}}),touchCapabilities:async()=>({}),touchInitialQuality:()=>'standard'},
  '@/lib/touch-notes':{noteScope:()=>scope,useNotes:()=>state,noteLeft:()=>1000,queueNote:req=>{queued=req;state.queue.push({id:'queued'});return 'queued';},syncNotes:async()=>{}},
  '@/lib/touch-note-clock':{noteClock,noteBeat},'./live-touch-motion':{touchInitialQuality:()=>'standard'},'./live-touch-heart':{},
  '@/lib/touch-note-flight':flights,'./touch-note-flying':{Flying:'Flight',Arrival:'Arrival'},
  './plushie-touch-toy':{PlushieTouchToy:'Toy'},'./touch-note-art':{MainHeart:'Heart',MoodSky:'Sky',moods}
 },{...time.globals,performance:{now:time.globals.Date.now}});
 const render=()=>h.settle(()=>{const page=NoteScene();return page.type(page.props);});
 const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x?.props?[x,...nodes(x.props.children)]:[];
 return {nodes,render,h,time,state,width:w=>width=w,leave:()=>leave,alert:()=>alert,queued:()=>queued};
}
test('record header centers Tap to start and mirrors the clock against Back across widths',()=>{
 const api=recordingHarness(true),{nodes,render,time,state,h}=api;
 for(const width of [320,390,430]){
  api.width(width);
  const header=nodes(render()).find(n=>n.props.style?.flexDirection==='row');
  const [back,title,time]=header.props.children;
  assert.equal(title.props.children,'Tap to start');
  const style=Object.assign({},...time.props.style);
  assert.equal(style.width,back.props.style.width);assert.equal(header.props.style.left,header.props.style.right);
  assert.equal(style.alignItems,'flex-end');
  assert.equal(time.props.children.props.size/2+style.paddingRight,back.props.children.props.size/2);
  time.props.onPress();assert.ok(nodes(render()).some(n=>n.props.children==='Sending time'));
  nodes(render()).find(n=>n.props.accessibilityLabel==='Close sending time').props.onPress();
 }
 const input=nodes(render()).find(n=>n.type==='Toy').props.onInput;
 input([[0,0,0,0]]);
 assert.equal(nodes(render()).find(n=>n.type==='Toy').props.onInput,input);
 time.advance(200);
 const tap=label=>nodes(render()).find(n=>n.props.accessibilityLabel===label).props.onPress();
 tap('Pause');render();
 api.leave()({data:{action:{type:'GO_BACK'}}});
 const alert=api.alert();
 assert.equal(alert[0],'Discard Touch Note?');
 assert.deepEqual(Array.from(alert[2],button=>button.text),['Continue','Discard']);
 assert.equal(alert[2][0].style,'cancel');
 tap('Send Touch Note');time.advance(200);
 const messages=()=>nodes(render()).map(n=>n.props.children).filter(t=>typeof t==='string');
 const sent=messages();assert.equal(sent.filter(t=>t==='Touch Note Sent').length,1);
 assert.ok(sent.includes('Your partner can feel your touch on their device.'));
 assert.ok(!sent.includes('Touch Note Saved'));
 state.queue=[];assert.deepEqual(messages(),sent);
 state.failed=[{id:'queued'}];assert.ok(messages().includes('Touch Note Not Sent'));
 assert.ok(messages().includes('Open Touch Note to try again.'));
 assert.ok(!messages().includes('Your partner can feel your touch on their device.'));
 assert.equal(nodes(render()).some(n=>n.type==='Flight'),false);
 h.unmount();
});

test('recording flights use visible costume coordinates, preserve rub locations across batches and release contacts',()=>{
 const {flightBox,flightContact,makeFlight}=flights;
 const box=flightBox({width:512,height:768,bounds:[90,270,415,704],surfaceAnchor:[256,672]},256,400,240);
 assert.deepEqual({...box},{x:-83,y:167,width:162.5,height:217});
 const contacts=new Map(),tap=flightContact(contacts,[1,0,7,200,600]);
 assert.deepEqual({...makeFlight(0,0,tap,box).origins[0]},{x:-50.5,y:297.2});
 flightContact(contacts,[2,1,7,800,500]);flightContact(contacts,[2,0,1,100,400]);
 const rub=flightContact(contacts,[3,7,7,133,0]);
 assert.deepEqual({...makeFlight(1,1,rub,box).origins[0]},{x:47,y:275.5});
 flightContact(contacts,[4,2,7,800,500]);flightContact(contacts,[4,3,1,100,400]);
 assert.equal(contacts.size,0);
});
test('two synchronized squeeze paths and one top bonk converge on the meter, tapering and fading at arrival',()=>{
 const {makeFlight,flightPose}=flights;
 for(const width of [320,390,430]){
  const box={x:-width/4,y:136,width:width/2,height:280};
  const squeeze=makeFlight(2,2,undefined,box),bonk=makeFlight(3,3,undefined,box);
  assert.deepEqual(Array.from(squeeze.origins,p=>p.x),[-width/4,width/4]);
  assert.deepEqual({...bonk.origins[0]},{x:0,y:136});
  assert.ok(bonk.duration<squeeze.duration);
  for(const flight of [squeeze,bonk])for(const [j,p] of flight.origins.entries()){
   const start=flightPose(flight,j,0,width),pop=flightPose(flight,j,.14,width),end=flightPose(flight,j,1,width);
   assert.equal(start.x,p.x);assert.equal(start.y,p.y);assert.ok(pop.y<p.y);
   if(flight===squeeze)assert.ok(Math.abs(pop.x)>Math.abs(p.x));
   assert.ok(pop.scale>1&&end.scale<pop.scale*.5);
   assert.ok(Math.abs(end.x)<.001&&Math.abs(end.y)<.001);assert.equal(end.opacity,0);
  }
 }
});

test('recording sends only beats, not visual origins or a second squeeze, and waits for the last arrival',()=>{
 const api=recordingHarness(false),{nodes,render,time,h}=api;
 const find=type=>nodes(render()).filter(n=>n.type===type).map(n=>n.props);
 const input=find('Toy')[0].onInput;
 input([[0,0,2,200,400]]);
 time.advance(100);
 input([[90,1,2,850,200]]);
 input([[100,7,2,80,0],[100,2,2,850,200]]);
 time.advance(50);
 input([[150,4,0,0,0],[150,5,0,0,0]]);
 const [tap,rub,squeeze,bonk]=find('Flight').map(p=>p.flight);
 assert.ok(tap.origins[0].x<0&&rub.origins[0].x>0);
 assert.ok(bonk.origins[0].y<rub.origins[0].y);
 assert.equal(squeeze.origins.length,2);
 assert.equal(find('Heart')[0].label,'4');
 const press=label=>find('Button').find(p=>p.accessibilityLabel===label).onPress();
 press('Pause');render();press('Send Touch Note');
 const beats=api.queued().note.beats;
 assert.deepEqual(Array.from(beats,b=>b[1]),[0,1,2,3]);
 assert.ok(beats.every(b=>b.length===4));
 time.advance(580);assert.equal(find('Heart')[0].fly,false);
 time.advance(400);assert.equal(find('Heart')[0].fly,true);
 assert.equal(find('Flight').length,0);assert.equal(find('Heart')[0].pulse,4);
 h.unmount();
});
