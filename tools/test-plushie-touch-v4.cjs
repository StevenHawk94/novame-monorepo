const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/plushie-touch.ts');
const gestures=load('apps/mobile/src/lib/plushie-heart-gestures.ts');
const effects=load('apps/mobile/src/lib/plushie-heart-effects.ts');
const recorder=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':domain});
const flavor=load('apps/mobile/src/lib/plushie-love-flavors.ts',{'@novame/domain':domain});
const warp=load('apps/mobile/src/lib/burrow-toy-warp.ts');
const motion=load('apps/mobile/src/lib/squishy-toy-motion.ts',{'./burrow-toy-warp':warp});
const playback=load('apps/mobile/src/lib/plushie-touch-motion.ts',{'@novame/domain':domain,'./squishy-toy-motion':motion});

test('a released single-direction drag is one Tap; stationary holds and cancelled drags never produce Tap or Rub',()=>{
 const g=gestures.createPlushieGesture();
 gestures.beginPlushieGesture(g,1,20,60,0);
 for(let i=0;i<20;i++)assert.equal(gestures.movePlushieGesture(g,1,20+i*4,60,i*20),0);
 assert.equal(gestures.endPlushieGesture(g,1,96,60,410,false),6);
 assert.equal(gestures.endPlushieGesture(g,1,96,60,411,false),0);
 gestures.beginPlushieGesture(g,2,20,60,500);
 assert.equal(gestures.endPlushieGesture(g,2,21,62,599,false),6);
 gestures.beginPlushieGesture(g,2,20,60,700);
 assert.equal(gestures.endPlushieGesture(g,2,21,62,1300,false),0);
 gestures.beginPlushieGesture(g,2,20,60,1350);
 gestures.movePlushieGesture(g,2,90,60,1400);
 assert.equal(gestures.endPlushieGesture(g,2,90,60,1450,true),0);
 gestures.beginPlushieGesture(g,2,20,60,1450);
 assert.equal(gestures.endPlushieGesture(g,2,90,60,1490,false),6,'coalesced native movement still releases one Tap');
 gestures.beginPlushieGesture(g,3,20,60,1500);
 assert.equal(gestures.movePlushieGesture(g,3,36,60,1540),0);
 assert.equal(gestures.movePlushieGesture(g,3,20,60,1580),80);
 assert.equal(gestures.movePlushieGesture(g,3,20,60,6200),0);
 assert.equal(gestures.movePlushieGesture(g,3,36,60,6210),105);
 assert.equal(gestures.endPlushieGesture(g,3,36,60,6250,false),2);
});
test('existing v4 Tap markers remain replayable at their originally recorded position',()=>{
 const g=gestures.createPlushieGesture(),r=recorder.createTouchRecorder(null,4);
 gestures.beginPlushieGesture(g,12,200,200,0);r.input([0,0,12,500,500]);
 for(let i=1;i<=6;i++){
  const x=200+i*12,t=i*100;
  assert.equal(gestures.movePlushieGesture(g,12,x,200,t),0);
  r.input([t,1,12,x*2,400]);
 }
 const kind=gestures.endPlushieGesture(g,12,272,200,650,false);assert.equal(kind,6);
 r.input([650,kind,12,680,500]);r.input([650,2,12,680,500]);
 const clip=r.finishElapsed(30000);assert.ok(domain.validateTouchClip(clip));assert.equal(clip.touches,1);
 const player=playback.createTouchPlayback(),hearts=effects.createPlushieHearts(),toy=motion.createToyMotion({baseX:200,baseY:400,headWidth:160,scale:1,bounds:[0,0,400,400]});
 for(let t=0;t<=700;t+=10)playback.advanceTouchPlayback(player,toy,clip,t,10,false,hearts);
 assert.equal(player.count,1);assert.equal(hearts.strokes,0);
 assert.equal(hearts.particles.length,5);assert.ok(hearts.particles.every(p=>p.x===.68&&p.y===.5));
});
for(const mode of ['daily','touch'])test(`${mode}: real drag-release controller emits hearts at touch-down; recording and replay preserve that origin`,()=>{
 const h=hooks(),gesture={},batches=[];let frame,recorded=0;
 for(const name of ['enabled','shouldCancelWhenOutside'])gesture[name]=()=>gesture;
 for(const name of ['onTouchesDown','onTouchesMove','onTouchesUp','onTouchesCancelled','onFinalize'])gesture[name]=fn=>{gesture[name+'Callback']=fn;return gesture;};
 const reanimated={useReducedMotion:()=>false,runOnJS:fn=>fn,runOnUI:fn=>fn,useFrameCallback:fn=>{frame=fn;return{setActive(){}};},
  useSharedValue:initial=>{const ref=h.react.useRef(null);if(!ref.current)ref.current={value:initial,modify(fn){this.value=fn(this.value);}};return ref.current;}};
 const {useSquishyToy}=load('apps/mobile/src/lib/use-squishy-toy.ts',{
  react:h.react,'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},'@react-navigation/native':{useIsFocused:()=>true},
  'react-native-gesture-handler':{Gesture:{Manual:()=>gesture}},'react-native-reanimated':reanimated,
  './haptics':{haptics:{light(){},medium(){}}},'./page-edge-gesture':{LEFT_EDGE_BACK_WIDTH:24},'./squishy-toy-motion':motion,
 });
 const geometry={baseX:220,baseY:440,headWidth:160,scale:.5,bounds:[20,40,420,440]},
  c=h.render(()=>useSquishyToy({geometry,left:10,top:30,heartMode:mode,inputVersion:4,onInteract:()=>recorded++,onInput:mode==='touch'?batch=>batches.push(...batch):undefined}));
 const manager={begin(){},activate(){},fail(){},end(){}},down={id:7,x:90,y:130,absoluteX:90},up={...down,x:170,y:180};
 frame({timestamp:1000,timeSincePreviousFrame:16});gesture.onTouchesDownCallback({allTouches:[down],changedTouches:[down]},manager);
 frame({timestamp:1100,timeSincePreviousFrame:16});gesture.onTouchesMoveCallback({changedTouches:[up]});
 frame({timestamp:1600,timeSincePreviousFrame:16});gesture.onTouchesUpCallback({changedTouches:[up]},manager);
 assert.equal(recorded,1);assert.equal(c.hearts.value.particles.length,mode==='daily'?1:5);
 assert.ok(c.hearts.value.particles.every(p=>p.x===.35&&p.y===.4),'live heart starts at the initial press, converted through layout/scale');
 if(mode==='touch'){
  assert.deepEqual(Array.from(batches.find(e=>e[1]===6).slice(3)),[350,400]);
  assert.deepEqual(Array.from(batches.find(e=>e[1]===2).slice(3)),[750,650],'release trajectory keeps its actual position');
  const r=recorder.createTouchRecorder(null,4);batches.forEach(e=>r.input(e));const clip=r.finishElapsed(30000);
  assert.ok(domain.validateTouchClip(clip));assert.equal(clip.touches,1);
  const player=playback.createTouchPlayback(),hearts=effects.createPlushieHearts(),toy=motion.createToyMotion(geometry);
  for(let t=0;t<=700;t+=10)playback.advanceTouchPlayback(player,toy,clip,t,10,false,hearts);
  assert.equal(hearts.particles.length,5);assert.ok(hearts.particles.every(p=>p.x===.35&&p.y===.4));
 }
 h.unmount();
});
test('Rub size and position are continuous at reversals and ease between them, including rapid retargeting and the cap',()=>{
 const s=effects.createPlushieHearts();
 for(let i=0;i<24;i++){
  const time=i*60,before=effects.rubHeartBubble(s,time);
  effects.plushieHeartEvent(s,7,time,true,false);
  const after=effects.rubHeartBubble(s,time),later=effects.rubHeartBubble(s,time+30);
  assert.equal(after.size,before.size,'a new reversal cannot jump the visible size');
  assert.equal(after.y,before.y,'the growing heart cannot jump upwards');
  assert.ok(later.size>after.size||after.size===104);
  assert.ok(later.size<=104);
 }
 assert.equal(effects.rubHeartBubble(s,2000).size,104);
 const frozen=effects.rubHeartBubble(s,1420);
 assert.deepEqual(effects.rubHeartBubble(s,1420),frozen,'a paused clock freezes the same pose');
 effects.plushieHeartEvent(s,2,2100,true,false);
 effects.plushieHeartEvent(s,7,3000,true,false);
 assert.equal(effects.rubHeartBubble(s,3000).size,28,'a new Rub starts fresh');
 assert.equal(effects.rubHeartBubble(s,3300).size,31.8);
 assert.equal(effects.rubHeartBubble(s,3000,true).size,31.8,'Reduce Motion uses the target without an extra transition');
});
test('every Bonk visual originates at the supplied head anchor, including normal, reduced and fifth-hit bursts',()=>{
 for(const full of [false,true])for(const reduced of [false,true]){
  const s=effects.createPlushieHearts();
  for(let i=0;i<5;i++)effects.plushieHeartEvent(s,5,i*180,full,reduced,.37,.08);
  assert.ok(s.particles.length);
  assert.ok(s.particles.every(p=>p.x===.37&&p.y===.08));
 }
 const s=effects.createPlushieHearts();
 effects.plushieHeartEvent(s,5,0,true,false);
 assert.ok(s.particles.every(p=>p.y===0),'without a custom anchor Bonk uses the top of the plushie');
 const clip={version:4,durationMs:30000,touches:1,events:[[0,5,0,0,0]]};
 const player=playback.createTouchPlayback(),hearts=effects.createPlushieHearts(),toy=motion.createToyMotion({baseX:210,baseY:400,headX:160,headWidth:140,scale:1,bounds:[20,30,420,430]});
 playback.advanceTouchPlayback(player,toy,clip,0,16,false,hearts);
 assert.ok(hearts.particles.every(p=>p.x===.35&&p.y===0),'receiver uses its actual plushie head geometry');
});
test('Rub progression, monotonic tiers and normal mode exclusions match the approved design',()=>{
 const records=[];
 for(const n of [1,10,11,19,20,30]){
  const s=effects.createPlushieHearts();
  for(let i=0;i<n;i++)effects.plushieHeartEvent(s,7,i*60,true,false);
  const size=effects.rubHeartBubble(s,2000).size;
  effects.plushieHeartEvent(s,2,2000,true,false);
  records.push([size,s.particles.length,effects.RUB_LABELS[s.label],s.particles[1].size]);
 }
 assert.deepEqual(records.map(r=>r[2]),['POP!','POP!','HEART RUSH!','HEART RUSH!','LOVE BURST!','LOVE BURST!']);
 assert.ok(records[0][0]<records[1][0]&&records[1][0]<records[2][0]&&records[4][0]===records[5][0]);
 assert.ok(records[0][1]<records[2][1]&&records[2][1]<records[4][1]);
 assert.ok(records[0][3]<records[2][3]&&records[2][3]<records[4][3]);
 const s=effects.createPlushieHearts();
 effects.plushieHeartEvent(s,7,50,false,false);
 effects.plushieHeartEvent(s,2,100,false,false);
 assert.equal(s.label,-1);assert.ok(s.particles.length);
 for(let i=0;i<5;i++){effects.plushieHeartEvent(s,4,300+i*220,false,false);effects.plushieHeartEvent(s,5,300+i*220,false,false);}
 assert.equal(s.label,-1);assert.ok(!s.particles.some(p=>p.kind===2||p.kind===6));
});
test('fifth close Bonk and fifth Squeeze have distinct final visuals; distant Bonks restart; the pool remains bounded',()=>{
 const s=effects.createPlushieHearts();
 for(let i=0;i<4;i++)effects.plushieHeartEvent(s,5,i*200,true,false);
 assert.equal(s.label,-1);
 effects.plushieHeartEvent(s,5,801,true,false);assert.equal(effects.RUB_LABELS[s.label],'I FEEL YOU!');
 assert.equal(s.particles.filter(p=>p.kind===6&&p.start===801).length,30);
 for(let i=0;i<4;i++)effects.plushieHeartEvent(s,5,1500+i*200,true,false);
 effects.plushieHeartEvent(s,5,3000,true,false);assert.equal(s.bonks,1);
 for(let i=0;i<5;i++)effects.plushieHeartEvent(s,4,3400+i*200,true,false);
 assert.equal(effects.RUB_LABELS[s.label],"IT'S RAINING LOVE!");
 assert.equal(s.particles.filter(p=>p.kind===2).length,54);
 assert.ok(s.particles.length<=effects.MAX_PLUSHIE_PARTICLES);
 assert.equal(effects.trimPlushieHearts(s,9000).particles.length,0);
 const seq=effects.restoreHeartSequence([[0,4,0,0,0],[50,4,0,0,0],[300,5,0,0,0],[800,5,0,0,0]]);
 assert.equal(seq.squeezes,2);assert.equal(seq.bonks,2);assert.equal(seq.bonkAt,800);
});
test('new recordings keep ordered semantic events and survive checkpoint/restart; held time alone does not score',()=>{
 const r=recorder.createTouchRecorder(null,4);
 r.input([20,0,312,500,400]);r.advance(3000);assert.equal(r.touches,0);
 assert.ok(recorder.validTouchCheckpoint(r.checkpoint(1000)));
 for(const event of [[320,7,312,200,0],[1920,7,312,1200,0],[2020,2,312,550,400]])r.input(event);
 assert.equal(r.touches,2);
 r.pause(3000);
 const resumed=recorder.createTouchRecorder(r.checkpoint(3000),4);
 for(const e of [[3100,0,914,500,500],[3150,6,914,510,500],[3150,2,914,510,500],[3200,4,0,0,0],[3450,5,0,0,0]])resumed.input(e);
 const clip=resumed.finishElapsed(30000);
 assert.ok(domain.validateTouchClip(clip));assert.equal(clip.touches,5);
 assert.equal(flavor.plushieLoveFlavor(clip)[0],'Slow Melt');
 for(const variant of [{...clip,touches:6},{...clip,events:clip.events.filter(e=>e[1]!==2)},{...clip,events:clip.events.map(e=>e[1]===7?[e[0],7,e[2],5000,0]:e)}])assert.equal(domain.validateTouchClip(variant),false);
 const empty=recorder.createTouchRecorder(null,4);empty.input([0,0,0,500,500]);assert.equal(empty.finishElapsed(30000),null);
});
test('same v4 action payload drives the receiver effects; semantic markers never trigger fake Bonks or haptics',()=>{
 const clip={version:4,durationMs:30000,touches:3,events:[[0,0,0,500,500],[300,7,0,250,0],[600,7,0,275,0],[700,2,0,500,500],
 [800,0,0,400,450],[880,6,0,400,450],[880,2,0,400,450],[1200,4,0,0,0]]};
 assert.equal(domain.validateTouchClip(clip),true);
 const player=playback.createTouchPlayback(),s=effects.createPlushieHearts(),m=motion.createToyMotion({baseX:200,baseY:400,headWidth:160,scale:1,bounds:[0,0,400,400]});
 for(let t=0;t<=1000;t+=20)playback.advanceTouchPlayback(player,m,clip,t,16,false,s);
 assert.ok(s.particles.some(p=>p.kind===1));
 for(let t=1020;t<=1200;t+=20)playback.advanceTouchPlayback(player,m,clip,t,16,false,s);
 assert.equal(s.label,0);assert.equal(s.strokes,0);assert.equal(s.bonks,0);assert.equal(s.squeezes,1);assert.equal(player.count,3);
 assert.ok(s.particles.some(p=>p.x===.4&&p.y===.45));
});
test('all 65 action and near-dominant combinations select distinct approved workbook results',()=>{
 const result=new Set(),actions=['R','T','S','B'],kind={T:6,S:4,B:5};
 for(let used=1;used<16;used++)for(let leading=used;leading>0;leading=(leading-1)&used){
  let now=0;const events=[];
  for(const [i,action] of actions.entries()){
   if(!(used&(1<<i)))continue;
   const n=leading&(1<<i)?12:1;
   if(action==='R'){
    events.push([now,0,0,500,500]);
    for(let j=0;j<n;j++){now+=700;events.push([now,7,0,700,0]);}
    events.push([now,2,0,500,500]);now++;
   }else for(let j=0;j<n;j++){
    if(action==='T'){events.push([now,0,0,500,500]);now+=50;}
    events.push(action==='T'?[now,6,0,500,500]:[now,kind[action],0,0,0]);
    if(action==='T')events.push([now,2,0,500,500]);now+=50;
   }
  }
  const points=domain.createTouchCounter(4);
  for(const event of events)domain.countTouchEvent(points,event);
  const clip={version:4,durationMs:30000,touches:points.count,events};
  assert.ok(domain.validateTouchClip(clip));
  const entry=flavor.plushieLoveFlavor(clip);assert.ok(entry?.[0]&&entry[1],`${used} / ${leading}`);
  result.add(entry[0]);
 }
 assert.equal(result.size,65);
});
