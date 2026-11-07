const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,clock}=require('./lifecycle-test-utils.cjs'),{motionHarness}=require('./motion-test-utils.cjs');
const jsx=(type,props)=>({type,props});
function harness(type='hug'){
 const h=hooks(),time=clock(),motion=motionHarness(h,time);let focused=true,reduced=false,listener,removed=0;const props={type,active:true,source:{x:180,y:100}};
 const app={currentState:'active',addEventListener:(_,fn)=>{listener=fn;return{remove(){removed++;}};}};
 const icons=Object.fromEntries(['hug','kiss','cuddle','spicy','miss_you','gratitude'].map(t=>[t,t+'.webp']));
 const interpolate=(value,input,output)=>{let i=input.findIndex(n=>n>=value);if(i<=0)return output[i<0?output.length-1:0];const t=(value-input[i-1])/(input[i]-input[i-1]);return output[i-1]+t*(output[i]-output[i-1]);};
 const burst={AffectionHeartBurst:'Burst',AFFECTION_BURST_DURATION:1020};
 const {AffectionSentVisual,...visual}=load('apps/mobile/src/components/burrow/affection-sent-visual.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{AppState:app,View:'View',StyleSheet:{create:s=>s,absoluteFillObject:{}}},
  '@react-navigation/native':{useIsFocused:()=>focused},'react-native-reanimated':{...motion.reanimated,interpolate,useReducedMotion:()=>reduced},
  '@/lib/burrow-ui-assets':{BURROW_AFFECTION_ICONS:icons},'./burrow-image':{Image:'Image'},'./affection-heart-burst':burst,
 });
 return{h,time,motion,visual,props,render:()=>h.render(()=>AffectionSentVisual(props)),focus:v=>focused=v,reduce:v=>reduced=v,state:v=>{app.currentState=v;listener?.(v);},get removed(){return removed;}};
}
const scale=t=>t.render().props.children[0].props.style[2].transform[0].scale;
function prepare(t){const tree=t.render();tree.props.children[1].props.onReady();t.render();t.time.advance(32);return t.render();}
test('all six Sent types start a full clock only after canvas commit and two UI frames; retain icon pulse',()=>{
 for(const type of ['hug','kiss','cuddle','spicy','miss_you','gratitude']){
  const t=harness(type),tree=t.render(),[icon,burst]=tree.props.children;
  assert.equal(icon.props.children.props.source,type+'.webp');assert.deepEqual(Array.from(t.visual.AFFECTION_SENT_SCALES),[0,1.3,1,1.2,1,1.1,1]);
  assert.equal(burst.type,'Burst');assert.equal(burst.props.clock,t.motion.values[0]);assert.equal(t.motion.timings.length,0);
  t.time.advance(600);assert.equal(t.motion.timings.length,0,'delayed Canvas never consumes burst time');prepare(t);
  assert.equal(t.motion.timings.length,1);assert.equal(t.motion.timings[0].config.duration,1020);
  t.render();t.state('active');assert.equal(t.motion.timings.length,1);assert.equal(t.motion.values[0].value,0,'duplicate active does not truncate');
  t.time.advance(1020);assert.equal(scale(t),1);assert.equal(t.time.timers.size,0,'frame warmup stops after playback');t.h.unmount();
 }
});
test('existing transit can warm the same canvas, with no visible hearts/clock until Sent and anchor ready',()=>{
 const t=harness();t.props.active=false;t.props.source=undefined;
 const warm=t.render();assert.equal(warm.props.style[1].opacity,0);warm.props.children[1].props.onReady();t.render();t.time.advance(1850);assert.equal(t.motion.timings.length,0);
 t.props.active=true;t.render();t.time.advance(500);assert.equal(t.motion.timings.length,0,'active alone cannot animate around an unknown anchor');
 t.props.source={x:180,y:100};t.render();t.time.advance(16);assert.equal(t.motion.timings.length,0);t.time.advance(16);assert.equal(t.motion.timings.length,1);t.h.unmount();assert.equal(t.time.timers.size,0);
});
test('background, focus loss and unmount stop burst; return settles without replay or late warm-up start',()=>{
 const t=harness();prepare(t);t.state('background');assert.equal(t.motion.values[0].value,1020);assert.equal(t.time.timers.size,0);
 const removed=t.removed;t.focus(false);t.render();assert.equal(t.removed,removed+1);t.focus(true);t.render();t.state('active');assert.equal(t.motion.timings.length,1);assert.equal(scale(t),1);t.h.unmount();assert.equal(t.time.timers.size,0);
 const late=harness();late.render().props.children[1].props.onReady();late.render();late.state('background');late.time.advance(2000);assert.equal(late.motion.timings.length,0);late.state('active');assert.equal(late.motion.timings.length,0,'interrupted activation is not replayed');late.h.unmount();
});
test('unknown AppState waits for active; reduced motion has a settled icon without requiring a Canvas',()=>{
 const t=harness();t.reduce(true);t.render();assert.equal(t.motion.timings.length,0);assert.equal(scale(t),1);assert.equal(t.render().props.children[1],false);t.h.unmount();
 const other=harness();other.state('background');other.render().props.children[1].props.onReady();other.render();assert.equal(other.motion.timings.length,0);other.state('active');other.time.advance(32);assert.equal(other.motion.timings.length,1);other.h.unmount();
});
test('persistent full-card layer warms during transit and measures original success slot; business receipts stay unchanged',()=>{
 const gesture=fs.readFileSync('apps/mobile/src/components/burrow/affection-gesture.tsx','utf8');
 assert.match(gesture,/status!=='ready'&&<AffectionSentVisual key=\{type\} type=\{type\} active=\{status==='sent'\} source=\{sentSource\}/);
 assert.match(gesture,/successContent.*onLayout=\{e=>setSentContent/);assert.match(gesture,/successVisual.*onLayout=\{e=>setSentSlot/);assert.doesNotMatch(gesture,/SuccessHearts|successPositions|burstPositions/);
 const source=fs.readFileSync('apps/mobile/src/components/burrow/affection-hub.tsx','utf8');assert.match(source,/onReceive\(snapshot.ids\)/);assert.match(source,/if\(!next\)onClose\(\)/);
});
