const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const d=load('packages/domain/src/plushie-touch.ts'),e=load('apps/mobile/src/lib/plushie-heart-effects.ts');
const r=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':d});
const pose=load('apps/mobile/src/lib/plushie-heart-pose.ts');
const warp=load('apps/mobile/src/lib/burrow-toy-warp.ts'),m=load('apps/mobile/src/lib/squishy-toy-motion.ts',{'./burrow-toy-warp':warp});
const playback=load('apps/mobile/src/lib/plushie-touch-motion.ts',{'@novame/domain':d,'./squishy-toy-motion':m});
function heldClip(){const x=r.createTouchRecorder(null,5);x.input([1000,0,9,400,550]);for(let t=1200;t<=2200;t+=200)x.input([t,8,9,400,550]);x.input([2300,2,9,800,700]);return x.finishElapsed(30000);}
test('v5 explicit held beats count once each; v4 rejects new kind; no extra release Tap, no tick duplication or post-Rub auto Tap',()=>{
 const c=heldClip();assert.ok(d.validateTouchClip(c));assert.equal(c.touches,6);
 for(const bad of [{...c,version:4},{...c,touches:7},{...c,events:[c.events[0],[199,8,0,400,550],...c.events.slice(1)]},{...c,events:[...c.events.slice(0,2),c.events[1],...c.events.slice(2)]},
 {...c,events:[...c.events.slice(0,-1),[1300,6,0,400,550],c.events.at(-1)]},
 {...c,events:[c.events[0],[200,7,0,100,0],...c.events.slice(1)]}])assert.equal(d.validateTouchClip(bad),false);
 const x=r.createTouchRecorder(null,5);x.input([0,0,42,500,500]);x.input([200,8,42,500,500]);x.input([340,7,42,130,0]);x.input([500,7,42,160,0]);x.pause(600);assert.ok(d.validateTouchClip(x.finishElapsed(30000)));
});
test('Tap particle ramp is 1..5 then 5, resets strictly after 1 second, independent of count and reduced motion',()=>{
 for(const finals of [false,true]){const s=e.createPlushieHearts(true);for(let i=1;i<=8;i++){
 const previous=s.serial;
 e.plushieHeartEvent(s,6,i*200,finals,false,.2,.4);assert.equal(s.serial-previous,Math.min(i,5));assert.equal(s.taps,i);
 }e.plushieHeartEvent(s,6,2601,finals,false,.2,.4);assert.equal(s.tapCombo,1);assert.equal(s.label,-1);}
});
test('ten-action milestone phrases loop at 60 and Rub tiers cycle independently with no ordinary text',()=>{
 for(const [kind,offset] of [[6,5],[4,10],[5,15]]){const s=e.createPlushieHearts(true);for(let i=1;i<=105;i++){
 const at=s.labelAt;e.plushieHeartEvent(s,kind,i*1100,true,true);if(i%10===0)assert.equal(s.label,offset+(i/10-1)%5);
 else assert.equal(s.labelAt,at,'fifth and other non-milestone actions cannot display or refresh text');
 }const plain=e.createPlushieHearts(true);for(let i=0;i<30;i++)e.plushieHeartEvent(plain,kind,i*100,false,false);assert.equal(plain.label,-1);}
 const s=e.createPlushieHearts(true);let at=0;
 for(let n=0;n<6;n++)for(const [tier,strokes] of [[0,1],[1,11],[2,20]]){for(let i=0;i<strokes;i++)e.plushieHeartEvent(s,7,at+=100,true,true);e.plushieHeartEvent(s,2,at+=100,true,true);assert.equal(s.label,20+tier*4+n%4);}
 assert.equal(e.RUB_LABELS.length,32);
});
test('same immutable v5 events reconstruct receiver counts, particle state and cyclic labels; checkpoint retains counters',()=>{
 const c=heldClip(),player=playback.createTouchPlayback(),hearts=e.createPlushieHearts(true),live=e.createPlushieHearts(true),toy=m.createToyMotion({baseX:180,baseY:360,headWidth:140,scale:1,bounds:[0,0,360,360]});
 for(const [t,k,p,x,y]of c.events)if(k>=4||k===2||k===3)e.plushieHeartEvent(live,k,t,true,false,x/1000,y/1000,p);
 for(let t=0;t<=1400;t+=10)playback.advanceTouchPlayback(player,toy,c,t,10,false,hearts);
 assert.equal(player.count,6);assert.equal(hearts.taps,6);assert.equal(hearts.label,live.label);
 assert.deepEqual(JSON.parse(JSON.stringify(hearts.slots)),JSON.parse(JSON.stringify(live.slots)));
 const restored=e.restoreHeartSequence(c.events,5);assert.equal(restored.taps,6);assert.deepEqual(Array.from(restored.rubReleases),[0,0,0]);
 const x=r.createTouchRecorder(null,5);x.input([0,0,8,500,500]);x.input([200,8,8,500,500]);const cp=x.checkpoint(250);assert.ok(r.validTouchCheckpoint(cp));const resumed=r.createTouchRecorder(cp);resumed.input([500,4,0,0,0]);assert.equal(resumed.finishElapsed(30000).touches,2);
});
test('expired fixed particle slot fades continuously and never shrinks back to unit size; pool remains bounded',()=>{
 const s=e.createPlushieHearts(true),v={size:360,width:360,height:600,left:0,top:0,box:{left:0,top:0,width:360,height:360}};
 e.plushieHeartEvent(s,6,0,true,false);const p=s.particles[0],near=pose.plushieParticlePose(s,p.life-1,p.slot,v),end=pose.plushieParticlePose(s,p.life,p.slot,v);
 assert.ok(near.alpha<.01&&near.alpha>0);assert.equal(end.alpha,0);assert.ok(Math.abs(near.size-end.size)<.001);e.trimPlushieHearts(s,p.start+p.life);assert.equal(s.slots[p.slot],null);
 for(let i=0;i<150;i++)e.plushieHeartEvent(s,8,i*200,true,false);assert.equal(s.slots.length,e.MAX_PLUSHIE_PARTICLES);assert.ok(s.particles.length<=e.MAX_PLUSHIE_PARTICLES);
});
test('overlapping Tap, Squeeze rain and Bonk keep every admitted particle until its own end, even at capacity',()=>{
 const s=e.createPlushieHearts(true);
 e.plushieHeartEvent(s,6,0,true,false,.2,.4);
 for(let i=1;i<=5;i++){
  e.plushieHeartEvent(s,4,i*15,true,false);
  e.plushieHeartEvent(s,5,i*15,true,false);
 }
 assert.equal(s.particles.filter(p=>p.kind===2).length,54);
 assert.equal(s.particles.filter(p=>p.kind===6).length,30);
 const live=s.particles.slice(),cutoff=100;
 assert.ok(live.some(p=>p.start>cutoff),'future waves also reserve their slots');
 for(let i=0;i<60;i++)e.plushieHeartEvent(s,6,cutoff,true,false,.8,.6);
 assert.equal(s.particles.length,e.MAX_PLUSHIE_PARTICLES);
 for(const p of live)assert.equal(s.slots[p.slot],p);
 e.trimPlushieHearts(s,1110);
 assert.equal(s.slots[live[0].slot],null);
 e.plushieHeartEvent(s,6,1110,true,false);
 assert.notEqual(s.slots[live[0].slot]?.id,live[0].id);
 for(const p of live.filter(p=>p.start+p.life>1110))assert.equal(s.slots[p.slot],p);
});
test('preview poses use sticker Tap, gemstone Rub, offset Squeeze fans and the Bonk fountain',()=>{
 const s=e.createPlushieHearts(true),v={size:360,width:360,height:600,left:0,top:0,box:{left:0,top:0,width:360,height:360}};
 e.plushieHeartEvent(s,6,0,false,false,.2,.4);
 const tap=s.particles[0],tapPose=pose.plushieParticlePose(s,700,tap.slot,v);
 assert.ok(tapPose.outline&&tapPose.trailAlpha>0);assert.equal(tapPose.gem,false);
 for(let i=0;i<4;i++)e.plushieHeartEvent(s,4,10+i*10,false,false);
 const wings=s.particles.filter(p=>p.kind===7);
 assert.equal(wings.length,2*(3+5+6+8));
 assert.ok(wings.some(p=>p.star&&p.dx<0));assert.ok(wings.some(p=>p.star&&p.dx>0));
 assert.equal(wings[3].start-wings[0].start,130);
 e.plushieHeartEvent(s,5,80,false,false);
 const bonk=s.particles.find(p=>p.kind===8),peak=pose.plushieParticlePose(s,590,bonk.slot,v);
 assert.equal(peak.y<0,true);assert.equal(peak.outline,false);assert.ok(e.PLUSHIE_PINK.includes(peak.color));
 e.plushieHeartEvent(s,7,90,false,false);e.plushieHeartEvent(s,2,95,false,false);
 const rub=s.particles.find(p=>p.kind===1);
 assert.equal(pose.plushieParticlePose(s,400,rub.slot,v).gem,true);
});
for(const mode of ['daily','touch'])test(`${mode}: actual controller produces ${mode==='touch'?'200ms held beats then Rub takeover':'no held beats'} without extra release Tap`,()=>{
 const h=hooks(),g={},batches=[];let frame;for(const n of ['enabled','shouldCancelWhenOutside'])g[n]=()=>g;for(const n of ['onTouchesDown','onTouchesMove','onTouchesUp','onTouchesCancelled','onFinalize'])g[n]=fn=>{g[n+'Callback']=fn;return g;};
 const reanimated={useReducedMotion:()=>false,runOnJS:fn=>fn,runOnUI:fn=>fn,useFrameCallback:fn=>{frame=fn;return{setActive(){}};},useSharedValue:initial=>{const ref=h.react.useRef(null);if(!ref.current)ref.current={value:initial,modify(fn){this.value=fn(this.value);}};return ref.current;}};
 const {useSquishyToy}=load('apps/mobile/src/lib/use-squishy-toy.ts',{react:h.react,'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},'@react-navigation/native':{useIsFocused:()=>true},'react-native-gesture-handler':{Gesture:{Manual:()=>g}},'react-native-reanimated':reanimated,'./haptics':{haptics:{touchImpact(){},light(){}}},'./page-edge-gesture':{LEFT_EDGE_BACK_WIDTH:24},'./squishy-toy-motion':m});
 const geometry={baseX:180,baseY:360,headWidth:160,scale:1,bounds:[0,0,360,360]},start={value:-1},offset={value:0};
 const c=h.render(()=>useSquishyToy({geometry,left:0,top:0,inputVersion:5,inputStart:start,inputOffset:offset,heartMode:mode,onInput:mode==='touch'?b=>batches.push(...b):undefined}));
 const manager={begin(){},activate(){},fail(){},end(){}},down={id:8,x:150,y:180,absoluteX:150};
 frame({timestamp:1000,timeSincePreviousFrame:16});g.onTouchesDownCallback({allTouches:[down],changedTouches:[down]},manager);
 for(let t=1010;t<=2000;t+=10)frame({timestamp:t,timeSincePreviousFrame:10});
 assert.equal(c.hearts.value.taps,mode==='touch'?5:0);
 if(mode==='touch'){assert.equal(batches.filter(e=>e[1]===8).length,5);assert.ok(batches.filter(e=>e[1]===8).every(e=>e[3]===417&&e[4]===500));}
 for(const [t,x]of [[2010,200],[2110,120],[2210,210]]){frame({timestamp:t,timeSincePreviousFrame:10});g.onTouchesMoveCallback({changedTouches:[{...down,x}]});}
 const prior=c.hearts.value.taps;for(let t=2220;t<=2610;t+=10)frame({timestamp:t,timeSincePreviousFrame:10});assert.equal(c.hearts.value.taps,prior);
 g.onTouchesUpCallback({changedTouches:[down]},manager);assert.equal(c.hearts.value.strokes,0);
 if(mode==='touch'){const rec=r.createTouchRecorder(null,5);batches.forEach(e=>rec.input(e));assert.ok(d.validateTouchClip(rec.finishElapsed(30000)));assert.equal(batches.some(e=>e[1]===6),false);}
});

test('one native feedback text is retained; phrase changes alone cross to React, inactive clock changes keep it hidden',()=>{
 const h=hooks(),jsx=(type,props)=>({type,props}),nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];let reaction;
 const {PlushieHeartEffects}=load('apps/mobile/src/components/burrow/plushie-heart-effects.tsx',{react:{...h.react,memo:x=>x},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Platform:{OS:'ios'},TurboModuleRegistry:{get:()=>null},View:'View',StyleSheet:{create:x=>x}},'react-native-svg':{default:'Svg',Path:'Path',G:'G',Circle:'Circle'},'react-native-reanimated':{__esModule:true,default:{createAnimatedComponent:x=>x,Text:'Text'},runOnJS:fn=>fn,useAnimatedReaction:(read,notify)=>{reaction=()=>notify(read(),null);},useAnimatedStyle:fn=>({read:fn}),useDerivedValue:fn=>({get value(){return fn();}}),useAnimatedProps:fn=>({read:fn})},'@/lib/plushie-heart-effects':e,'@/lib/plushie-heart-pose':pose,'@/lib/use-plushie-particle-pose':{usePlushieParticlePose:()=>({value:pose.EMPTY_PARTICLE_POSE})}});
 const motion={value:e.createPlushieHearts(true)},clock={value:0},props={motion,clock,size:360,box:{left:0,top:0,width:360,height:360},full:true,reduced:false};
 const render=()=>h.render(()=>PlushieHeartEffects(props)),labels=tree=>nodes(tree).filter(n=>typeof n.type==='function'&&n.type.name==='Feedback');
 let tree=render();assert.equal(labels(tree).length,1);motion.value.label=5;motion.value.labelAt=0;clock.value=100;reaction();tree=render();const node=labels(tree)[0];assert.equal(node.props.index,5);const text=node.type(node.props),style=text.props.style[1];assert.equal(text.props.children,'YOU HAVE MY ATTENTION.');assert.ok(style.read().opacity>0);
 clock.value=1500;const hidden=JSON.stringify(style.read());clock.value=2500;assert.equal(JSON.stringify(style.read()),hidden);assert.equal(labels(render()).length,1);h.unmount();
});

test('unused and expired particle slots stop publishing poses while a new particle wakes the same slot',()=>{
 let read,react,writes=0,value;const {usePlushieParticlePose}=load('apps/mobile/src/lib/use-plushie-particle-pose.ts',{'./plushie-heart-pose':pose,'react-native-reanimated':{useSharedValue:initial=>{value=initial;return {get value(){return value},set value(v){writes++;value=v}}},useAnimatedReaction:(a,b)=>{read=a;react=b;}}});
 const s=e.createPlushieHearts(true),clock={value:0},v={size:360,width:360,height:600,left:0,top:0,box:{left:0,top:0,width:360,height:360}};
 usePlushieParticlePose({value:s},clock,0,v);let previous=null;const tick=t=>{clock.value=t;const next=read();react(next,previous);previous=next;};tick(0);const empty=writes;tick(16);tick(100);assert.equal(writes,empty);
 e.plushieHeartEvent(s,6,100,true,false);tick(100);tick(200);assert.ok(writes>empty);tick(1500);const settled=writes;tick(1600);tick(2000);assert.equal(writes,settled);assert.equal(value.alpha,0);
 e.plushieHeartEvent(s,6,2100,true,false);tick(2100);assert.ok(writes>settled);
});

test('ten-action text cadence leaves fifth Squeeze rain, fifth consecutive Bonk burst and legacy feedback unchanged',()=>{
 for(const kind of [4,5]){
  const modern=e.createPlushieHearts(true),legacy=e.createPlushieHearts(false),plain=e.createPlushieHearts(true);
  for(let i=1;i<=5;i++){
   e.plushieHeartEvent(modern,kind,i*100,true,false);
   e.plushieHeartEvent(legacy,kind,i*100,true,false);
   e.plushieHeartEvent(plain,kind,i*100,false,false);
  }
  assert.equal(modern.label,-1);assert.equal(legacy.label,kind===4?4:3);assert.equal(plain.label,-1);
  if(kind===4){assert.ok(modern.particles.some(p=>p.kind===2));assert.equal(plain.particles.some(p=>p.kind===2),false);}
  else {
   assert.deepEqual(JSON.parse(JSON.stringify(modern.particles)),JSON.parse(JSON.stringify(legacy.particles)),'the existing fifth-hit particle sequence is unchanged');
   assert.ok(modern.serial>plain.serial,'ordinary mode still excludes the special burst');
  }
 }
});
