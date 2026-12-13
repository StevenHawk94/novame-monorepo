const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/plushie-touch.ts'),model=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':domain});
const warp=load('apps/mobile/src/lib/burrow-toy-warp.ts'),motion=load('apps/mobile/src/lib/squishy-toy-motion.ts',{'./burrow-toy-warp':warp});
const playback=load('apps/mobile/src/lib/plushie-touch-motion.ts',{'@novame/domain':domain,'./squishy-toy-motion':motion});
const jsx=(type,props)=>({type,props}),find=n=>Array.isArray(n)?n.map(find).find(Boolean):n?.type==='Toy'?n:n?.props?.children?find(n.props.children):undefined;
for(const hz of [60,120])for(const rub of [false,true])test(`real ${hz}Hz controller -> memory-only capture -> valid v5 replay, ${rub?'Rub/buttons':'held Tap'}; no periodic disk path`,()=>{
 const parent=hooks(),child=hooks(),js=[],complete=[],failures=[];let frame,toy;const g={},driver={setActive(){}};
 for(const name of ['enabled','shouldCancelWhenOutside'])g[name]=()=>g;
 for(const name of ['onTouchesDown','onTouchesMove','onTouchesUp','onTouchesCancelled','onFinalize'])g[name]=fn=>(g[name+'Callback']=fn,g);
 const shared=hooks=>initial=>{const r=hooks.react.useRef(null);return r.current??(r.current={value:initial,modify(fn){this.value=fn(this.value)}});};
 const rn={AppState:{currentState:'active',addEventListener:()=>({remove(){}})},View:'View',Text:'Text'};
 const bridge={runOnJS:fn=>(...args)=>js.push(()=>fn(...args)),runOnUI:fn=>fn,useReducedMotion:()=>false};
 const {PlushieTouchRecording}=load('apps/mobile/src/components/burrow/plushie-touch-recording.tsx',{
  '@/lib/touch-note-runtime':{createLiveTouchHaptics:()=>({custom:false})},
  react:parent.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':rn,'@react-navigation/native':{useIsFocused:()=>true},'@novame/domain':domain,
  'react-native-reanimated':{...bridge,useSharedValue:shared(parent)},'@/lib/plushie-touch-recorder':model,
  './plushie-touch-toy':{PlushieTouchToy:'Toy'},'./plushie-touch-heart':{TouchHeartMeter:'Heart',TouchFlyingHearts:'Flying'},
  '@/lib/touch-heart-motion':load('apps/mobile/src/lib/touch-heart-motion.ts'),
 });
 const {useSquishyToy}=load('apps/mobile/src/lib/use-squishy-toy.ts',{
  react:child.react,'react-native':rn,'@react-navigation/native':{useIsFocused:()=>true},'@novame/domain':domain,
  'react-native-gesture-handler':{Gesture:{Manual:()=>g}},'react-native-reanimated':{...bridge,useSharedValue:shared(child),useFrameCallback:fn=>(frame=fn,driver)},
  './squishy-toy-motion':motion,'./haptics':{haptics:{touchImpact(){},light(){},soft(){}}},'./page-edge-gesture':{LEFT_EDGE_BACK_WIDTH:24},
 });
 const geometry={baseX:180,baseY:360,headWidth:160,scale:1,bounds:[0,0,360,360]};
 const render=()=>{toy=find(parent.render(()=>PlushieTouchRecording({asset:{},photo:{id:'photo'},scope:'A:B:pair',size:360,onComplete:c=>complete.push(c),onInterrupted:()=>failures.push('invalid')})));
  return child.render(()=>useSquishyToy({...toy.props,geometry,left:0,top:0,interactionScope:'record:A:B:pair',heartMode:'touch'}));};
 const c=render(),drain=()=>{while(js.length)js.shift()();render();};
 const manager={begin(){},activate(){},end(){},fail(){}},finger={id:8,x:160,y:180,absoluteX:160};
 frame({timestamp:1000.4,timeSincePreviousFrame:1000/hz});g.onTouchesDownCallback({allTouches:[finger],changedTouches:[finger]},manager);drain();
 for(let i=1;i<hz*30;i++){
  const elapsed=i*1000/hz;frame({timestamp:1000.4+elapsed,timeSincePreviousFrame:1000/hz});
  if(rub&&i%Math.round(hz/8)===0&&elapsed<12000){const x=(i/Math.round(hz/8))%2?230:130;g.onTouchesMoveCallback({changedTouches:[{...finger,x}]});}
  if(rub&&i%hz===0){const kind=i/hz%2?'squeeze':'punch';c.performHit(kind);c.record(undefined,kind);}
  drain();
 }
 frame({timestamp:31000.4,timeSincePreviousFrame:1000/hz});drain();assert.equal(complete.length,1);assert.deepEqual(failures,[]);const clip=complete[0];
 assert.ok(domain.validateTouchClip(clip));assert.equal(clip.version,5);assert.equal(clip.durationMs,30000);assert.equal(clip.events.at(-1)[1],3);
 if(!rub)assert.equal(clip.touches,149);
 else {assert.ok(clip.events.some(e=>e[1]===7));assert.ok(clip.events.some(e=>e[1]===4));assert.ok(clip.events.some(e=>e[1]===5));}
 const receiver=playback.createTouchPlayback(),body=motion.createToyMotion(geometry);
 for(let elapsed=0;elapsed<=30000;elapsed+=1000/hz)playback.advanceTouchPlayback(receiver,body,clip,elapsed,1000/hz,false);
 playback.advanceTouchPlayback(receiver,body,clip,30000,1000/hz,false);assert.equal(receiver.count,clip.touches);
 const tick=toy.props.onFrame;child.unmount();parent.unmount();tick(body,{timestamp:999999,timeSincePreviousFrame:16});assert.equal(complete.length,1);
});
