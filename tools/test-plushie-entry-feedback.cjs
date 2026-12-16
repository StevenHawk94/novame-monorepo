const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const warp=load('apps/mobile/src/lib/burrow-toy-warp.ts');
const motion=load('apps/mobile/src/lib/squishy-toy-motion.ts',{'./burrow-toy-warp':warp});
const effects=load('apps/mobile/src/lib/plushie-heart-effects.ts');
const jsx=(type,props,key)=>({type,props,key});
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
const asset={source:7,width:512,height:768,bounds:[60,20,450,740],photoBounds:[160,160,350,370]};
function localized(){
 const h=hooks();
 const api=load('apps/mobile/src/components/burrow/localized-toy.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{flatten:x=>x}},
  '@react-navigation/native':{useIsFocused:()=>true},
  '@shopify/react-native-skia':{Skia:{RuntimeEffect:{Make:()=>({})},Path:{MakeFromSVGString:()=>null}}},
  'react-native-gesture-handler':{GestureDetector:'Gesture'},'react-native-reanimated':{},
  './burrow-image':{resolveBurrowImageSource:x=>x},'@/lib/burrow-doll-face':{dollFaceBounds:a=>a.photoBounds},
  '@/lib/session-lifecycle':{sessionEpoch:()=>1,subscribeSessionIdentity(){}},'@/lib/burrow-toy-warp':warp,
  '@/lib/squishy-toy-motion':motion,
  '@/lib/use-squishy-toy':{useSquishyToy:()=>({})},'@/lib/use-room-photo-uri':{useRoomPhotoUri:()=> 'file:///qa.jpg'},
  './interactive-doll':{NativeDollSurface:'Native'},'./squishy-toy-controls':{SquishyToyControls:'Controls'},
 });
 return {h,render:extra=>nodes(h.render(()=>api.LocalizedToy({asset,photo:{id:'local',ownerId:'qa',toyId:'qa'},size:300,
  artStyle:{position:'absolute',left:50,top:0,width:200,height:300},heartMode:'daily',onInteract(){},...extra}))).find(n=>n.type==='Native')};
}
function nativeSurface(react={}){return load('apps/mobile/src/components/burrow/interactive-doll.tsx',{
 '@/lib/session-lifecycle':{sessionEpoch:()=>5},'@/lib/use-room-photo-uri':{useRoomPhotoUri:p=>p.uri},
 react:{useMemo:fn=>fn(),...react},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{create:x=>x,flatten:x=>x}},
 'react-native-reanimated':{__esModule:true,default:{View:'AnimatedView'},useAnimatedStyle:read=>({read})},
 'react-native-gesture-handler':{GestureDetector:'Gesture'},'./burrow-image':{Image:'Image'},
 '@/lib/burrow-doll-face':{dollFaceRect:()=>({}),dollFaceBounds:a=>a.photoBounds},
 '@/lib/squishy-toy-motion':motion,'@/lib/use-squishy-toy':{useSquishyToy:()=>({})},
 './squishy-toy-controls':{SquishyToyControls:'Controls'},
 './plushie-face-mask':{PlushieFaceMask:'Face'},
 });}
test('only live room toys keep the last displayed face while a replacement decodes',()=>{
 const src=fs.readFileSync('apps/mobile/app/(main)/room-interaction.tsx','utf8');
 for(const name of ['LocalizedToy','InteractiveDoll'])assert.match(src,new RegExp('<'+name+' [^>]*\\broom\\b'));
 const {h,render}=localized(),{NativeDollSurface,InteractiveDoll}=nativeSurface();
 const base={asset,photo:{id:'qa'},style:{width:300,height:300},artStyle:{width:200,height:300}};
 for(const room of [true,undefined]){
  const legacy=nodes(InteractiveDoll({...base,room})).find(n=>n.type===NativeDollSurface);
  for(const surface of [legacy,render({room})]){
   assert.equal(NativeDollSurface(surface.props).type?.name==='RoomDollArt',!!room);
  }
 }
 h.unmount();
});
test('switching room artwork keeps a whole costume and face until decode and ignores superseded callbacks',()=>{
 const h=hooks(),{NativeDollSurface}=nativeSurface(h.react);
 const wrapper=(uri,ownerId='self')=>NativeDollSurface({asset,artStyle:{width:300},room:true,photo:{uri,toyId:'toy',ownerId}});
 assert.notEqual(wrapper('a').key,wrapper('a','other').key);
 const render=(uri,costume=asset)=>{const art=wrapper(uri);return nodes(h.render(()=>art.type({...art.props,asset:costume}))).filter(n=>n.type==='Face'&&!n.props.edgeOnly);};
 const faces=uri=>render(uri).map(n=>n.props.sourceUri);
 render('A')[0].props.onPhotoLoad();
 assert.deepEqual(faces('A'),['A']);
 const late=render('B')[1].props.onPhotoLoad;
 assert.deepEqual(faces('C'),['A','C']);late();
 assert.deepEqual(faces('C'),['A','C']);
 render('C')[1].props.onPhotoLoad();
 assert.deepEqual(faces('C'),['C']);
 const tinted={...asset,source:9};
 render('C',tinted);
 assert.equal(render('D',tinted)[0].props.asset,tinted,'a later swap keeps the latest skin on the outgoing toy');
 h.unmount();
});
test('Touch Note native fallback deforms for tap, drag, squeeze and bonk without drifting or overriding reduced motion',()=>{
 const {h,render}=localized(),fallback=render({heartMode:'touch',onInput(){}});
 assert.equal(fallback.props.recordingMotion,true);
 const pad=fallback.props.padding,geometry={baseX:pad+255,baseY:pad+740,headWidth:190,scale:200/512,bounds:[pad+60,pad+20,pad+450,pad+740]};
 const {NativeDollSurface}=nativeSurface();
 for(const reduced of [false,true])for(const kind of ['tap','drag','squeeze','punch']){
  const state=motion.createToyMotion(geometry,reduced);
  const style=NativeDollSurface({...fallback.props,state:{value:state}}).props.style[1];
  if(kind==='tap'||kind==='drag'){
   motion.beginToyTouch(state,1,pad+255,pad+300,false);
   if(kind==='drag'){
    motion.moveToyTouch(state,1,pad+290,pad+300);
    motion.moveToyTouch(state,1,pad+370,pad+300);
   }
  }else motion.hitToy(state,kind,false);
  for(let i=0;i<(kind==='drag'?90:4);i++)motion.advanceToyMotion(state,16);
  const [x,y,sx,sy]=style.read().transform;
  assert.equal(Math.max(Math.abs(1-sx.scaleX),Math.abs(1-sy.scaleY))>.035,!reduced,kind);
  assert.ok(Math.abs(y.translateY-(1-sy.scaleY)*(740*geometry.scale-150))<1e-8);
  motion.endToyTouch(state,1);
  for(let i=0;i<240;i++)motion.advanceToyMotion(state,16);
  assert.ok(Math.abs(style.read().transform[3].scaleY-1)<.001);
 }
 h.unmount();
});
test('cold ordinary Plushie anchors fallback while photo/canvas is pending; first pull cannot translate the body',()=>{
 const {h,render}=localized(),fallback=render();assert.equal(fallback.props.anchorPulls,true);
 const pad=fallback.props.padding,scale=200/512,state=motion.createToyMotion({baseX:pad+255,baseY:pad+740,headWidth:190,scale,bounds:[pad+60,pad+20,pad+450,pad+740]});
 const {NativeDollSurface}=nativeSurface(),surface=NativeDollSurface({...fallback.props,state:{value:state}}),style=surface.props.style[1];
 motion.beginToyTouch(state,1,pad+255,pad+300);motion.moveToyTouch(state,1,pad+285,pad+300);motion.moveToyTouch(state,1,pad+330,pad+330);
 assert.ok(state.pulls.some(p=>p.held));
 const legacy=NativeDollSurface({...fallback.props,anchorPulls:false,state:{value:state}}).props.style[1];
 for(let i=0;i<12;i++){
  motion.advanceToyMotion(state,1000/120);const axes=motion.toyAxes(state),t=style.read().transform;
  assert.ok(Math.abs(t[0].translateX-(1-axes.x)*(255*scale-100))<1e-9);
  assert.ok(Math.abs(t[1].translateY-(1-axes.y)*(740*scale-150))<1e-9);
 }
 assert.ok(Math.abs(legacy.read().transform[0].translateX-style.read().transform[0].translateX)>1,'the previous fallback really translated during the first pull');
 h.unmount();
});
test('ordinary no-Skia screen anchors fallback, while room/decor previews retain their existing behavior',()=>{
 const src=fs.readFileSync('apps/mobile/app/(main)/room-interaction.tsx','utf8');
 assert.match(src,/<InteractiveDoll[\s\S]*?heartEffects anchorPulls interactionScope=/);
 const {InteractiveDoll}=nativeSurface();
 const base={asset,photo:{id:'qa'},style:{width:300,height:300},artStyle:{left:50,top:0,width:200,height:300}};
 assert.equal(nodes(InteractiveDoll({...base,anchorPulls:true})).find(n=>n.type?.name==='NativeDollSurface').props.anchorPulls,true);
 assert.equal(nodes(InteractiveDoll(base)).find(n=>n.type?.name==='NativeDollSurface').props.anchorPulls,false);
});
test('feedback stays opaque for a full second after the pop and then fades; expired geometry stays hidden',()=>{
 const pose=load('apps/mobile/src/lib/plushie-heart-pose.ts');
 for(const reduced of [false,true]){
  for(let age=200;age<=1200;age+=10)assert.equal(pose.plushieFeedbackPose(age,reduced).opacity,1);
  if(!reduced)assert.ok(pose.plushieFeedbackPose(1295,false).opacity>.4&&pose.plushieFeedbackPose(1295,false).opacity<.6);
  assert.equal(pose.plushieFeedbackPose(1390,reduced).opacity,0);
  assert.equal(pose.plushieFeedbackPose(-1,reduced).opacity,0);
 }
});
test('feedback keeps its UI clock alive to its final fade for every action, including Reduce Motion',()=>{
 for(const reduced of [false,true])for(const kind of [6,4,5,2]){
  const s=effects.createPlushieHearts(true);
  if(kind===2)effects.plushieHeartEvent(s,7,0,true,reduced);
  if(kind===2)effects.plushieHeartEvent(s,2,100,true,reduced);
  else for(let i=0;i<10;i++)effects.plushieHeartEvent(s,kind,100+i*50,true,reduced);
  assert.ok(s.label>=0);assert.ok(s.until>=s.labelAt+1390,'clock must not freeze before the text fade');
 }
});
