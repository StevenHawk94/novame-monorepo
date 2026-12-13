const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/plushie-touch.ts');
const recorder=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':domain});
const warp=load('apps/mobile/src/lib/burrow-toy-warp.ts'),motion=load('apps/mobile/src/lib/squishy-toy-motion.ts',{'./burrow-toy-warp':warp});
const effects=load('apps/mobile/src/lib/plushie-heart-effects.ts'),poseModel=load('apps/mobile/src/lib/plushie-heart-pose.ts');
test('real controller fractional frame origins produce valid checkpoints and sendable v4 clips across 60/120Hz, resume offsets and terminal release',()=>{
 for(const offset of [0,17321])for(const hz of [60,120])for(const fraction of [.1,.4,.49,.51,.6,.9]){
  const h=hooks(),g={},batches=[];let frame;
  for(const name of ['enabled','shouldCancelWhenOutside'])g[name]=()=>g;
  for(const name of ['onTouchesDown','onTouchesMove','onTouchesUp','onTouchesCancelled','onFinalize'])g[name]=fn=>(g[name+'Callback']=fn,g);
  const r=recorder.createTouchRecorder(offset?{version:4,started:true,elapsedMs:offset,touches:1,events:[[0,4,0,0,0]]}:null,4);
  const start={value:-1},inputOffset={value:offset},step=1000/hz,base=1000+fraction;
  const {useSquishyToy}=load('apps/mobile/src/lib/use-squishy-toy.ts',{
   react:h.react,'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},'@react-navigation/native':{useIsFocused:()=>true},
   'react-native-gesture-handler':{Gesture:{Manual:()=>g}},'react-native-reanimated':{useReducedMotion:()=>false,runOnJS:fn=>fn,runOnUI:fn=>fn,useFrameCallback:fn=>(frame=fn,{setActive(){}}),useSharedValue:initial=>{const ref=h.react.useRef(null);return ref.current??(ref.current={value:initial,modify(fn){this.value=fn(this.value)}})}},
   './squishy-toy-motion':motion,'./haptics':{haptics:{}},'./page-edge-gesture':{LEFT_EDGE_BACK_WIDTH:24},
  });
  h.render(()=>useSquishyToy({geometry:{baseX:200,baseY:400,headWidth:160,scale:1,bounds:[0,0,400,400]},left:0,top:0,heartMode:'touch',inputVersion:4,inputStart:start,inputOffset,inputDuration:30000,onInput:b=>{batches.push(...b);for(const e of b)r.input(e);assert.ok(recorder.validTouchCheckpoint(r.checkpoint(b.at(-1)[0])));}}));
  const manager={begin(){},activate(){},fail(){},end(){}},down={id:7,x:100,y:200,absoluteX:100};
  frame({timestamp:base,timeSincePreviousFrame:step});g.onTouchesDownCallback({allTouches:[down],changedTouches:[down]},manager);
  for(let i=1;i<500;i++){frame({timestamp:base+i*step,timeSincePreviousFrame:step});g.onTouchesMoveCallback({changedTouches:[{...down,x:i%2?140:100}]});}
  frame({timestamp:base+30000-offset-1,timeSincePreviousFrame:step});g.onTouchesUpCallback({changedTouches:[down]},manager);
  const clip=r.finishElapsed(30000);assert.ok(domain.validateTouchClip(clip));assert.ok(batches.some(e=>e[1]===7));h.unmount();
 }
});
test('recorder bounds a locally generated Rub to its real interval without changing old wire validation or counting holds',()=>{
 const r=recorder.createTouchRecorder(null,4);r.input([0,0,7,500,500]);r.input([100,7,7,101,0]);r.input([100,7,7,2,0]);r.input([150,2,7,500,500]);
 const clip=r.finishElapsed(30000);assert.ok(domain.validateTouchClip(clip));assert.equal(clip.events.filter(e=>e[1]===7).length,1);assert.equal(clip.events[1][3],100);
 const invalid={...clip,events:clip.events.map(e=>e[1]===7?[...e.slice(0,3),101,0]:e)};assert.equal(domain.validateTouchClip(invalid),false,'the transport validator remains strict');
});
test('native picture swaps Rub bubble to a gem firework with reusable paths and an idle picture',()=>{
 const jsx=(type,props)=>({type,props});
 let parsed=0,compareCanvas,recordings=0;
 const recorder={
  beginRecording(){
   recordings++;this.commands=[];
   const noop=()=>{};
   return {save:noop,restore:noop,translate:noop,rotate:noop,scale:noop,clipPath:noop,drawPath:path=>this.commands.push(path)};
  },
  finishRecordingAsPicture(){return this.commands;},
 };
 const paint=Object.fromEntries(['setAntiAlias','setStrokeJoin','setStrokeCap','setStyle','setStrokeWidth','setColor','setAlphaf'].map(k=>[k,()=>{}]));
 const {PlushieHeartCanvas}=load('apps/mobile/src/components/burrow/plushie-heart-canvas.tsx',{
  react:{memo:(x,compare)=>{compareCanvas=compare;return x;},useMemo:fn=>fn()},
  'react/jsx-runtime':{jsx,jsxs:jsx},
  '@shopify/react-native-skia':{Canvas:'Canvas',Picture:'Picture',PaintStyle:{},StrokeCap:{},StrokeJoin:{},ClipOp:{},
   Skia:{Path:{MakeFromSVGString:s=>{parsed++;return s;}},Paint:()=>paint,PictureRecorder:()=>recorder,XYWHRect:()=>[],Color:c=>c}},
  'react-native-reanimated':{useDerivedValue:fn=>({get value(){return fn();}})},
  '@/lib/plushie-heart-effects':effects,'@/lib/plushie-heart-pose':poseModel,
 });
 const state=effects.createPlushieHearts(),p={motion:{value:state},clock:{value:100},size:360,box:{left:0,top:0,width:360,height:360},width:360,height:520,left:0,top:0,reduced:false};
 const tree=PlushieHeartCanvas(p),picture=tree.props.children.props.picture,idle=picture.value;
 assert.equal(tree.type,'Canvas');assert.equal(compareCanvas(p,{...p,box:{...p.box}}),true);
 assert.equal(compareCanvas(p,{...p,box:{...p.box,width:361}}),false);
 effects.plushieHeartEvent(state,7,0,true,false);assert.ok(picture.value.includes('M-.38-.16Q-.37-.32-.21-.33'));
 effects.plushieHeartEvent(state,2,100,true,false);p.clock.value=300;
 const drawn=picture.value;
 assert.ok(!drawn.includes('M-.38-.16Q-.37-.32-.21-.33'),'the charging bubble is gone without a React render');
 assert.ok(drawn.includes(effects.PLUSHIE_GEM_FACETS));assert.ok(drawn.includes(effects.PLUSHIE_PARTICLE_HEART));
 for(let t=300;t<1300;t+=1000/120){p.clock.value=t;assert.ok(picture.value.length);}
 assert.equal(parsed,6,'all frames reuse the same parsed geometry');
 p.clock.value=1600;const activeRecordings=recordings;
 assert.equal(picture.value,idle);p.clock.value=1800;assert.equal(picture.value,idle);assert.equal(recordings,activeRecordings);
});
