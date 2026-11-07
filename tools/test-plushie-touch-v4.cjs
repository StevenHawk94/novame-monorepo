const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/plushie-touch.ts');
const gestures=load('apps/mobile/src/lib/plushie-heart-gestures.ts');
const effects=load('apps/mobile/src/lib/plushie-heart-effects.ts');
const recorder=load('apps/mobile/src/lib/plushie-touch-recorder.ts',{'@novame/domain':domain});
const flavor=load('apps/mobile/src/lib/plushie-love-flavors.ts',{'@novame/domain':domain});
const warp=load('apps/mobile/src/lib/burrow-toy-warp.ts');
const motion=load('apps/mobile/src/lib/squishy-toy-motion.ts',{'./burrow-toy-warp':warp});
const playback=load('apps/mobile/src/lib/plushie-touch-motion.ts',{'@novame/domain':domain,'./squishy-toy-motion':motion});

test('stationary presses and single-direction drags never produce Rub; only brief taps get a tap',()=>{
 const g=gestures.createPlushieGesture();
 gestures.beginPlushieGesture(g,1,20,60,0);
 for(let i=0;i<20;i++)assert.equal(gestures.movePlushieGesture(g,1,20+i*4,60,i*20),0);
 assert.equal(gestures.endPlushieGesture(g,1,96,60,410,false),0);
 gestures.beginPlushieGesture(g,2,20,60,500);
 assert.equal(gestures.endPlushieGesture(g,2,21,62,599,false),6);
 gestures.beginPlushieGesture(g,2,20,60,700);
 assert.equal(gestures.endPlushieGesture(g,2,21,62,1300,false),0);
 gestures.beginPlushieGesture(g,3,20,60,1500);
 assert.equal(gestures.movePlushieGesture(g,3,36,60,1540),0);
 assert.equal(gestures.movePlushieGesture(g,3,20,60,1580),80);
 assert.equal(gestures.movePlushieGesture(g,3,20,60,6200),0);
 assert.equal(gestures.movePlushieGesture(g,3,36,60,6210),105);
 assert.equal(gestures.endPlushieGesture(g,3,36,60,6250,false),2);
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
 assert.equal(s.particles.filter(p=>p.kind===1).length,40);
 for(let i=0;i<4;i++)effects.plushieHeartEvent(s,5,1500+i*200,true,false);
 effects.plushieHeartEvent(s,5,3000,true,false);assert.equal(s.bonks,1);
 for(let i=0;i<5;i++)effects.plushieHeartEvent(s,4,3400+i*200,true,false);
 assert.equal(effects.RUB_LABELS[s.label],"IT'S RAINING LOVE!");
 assert.equal(s.particles.filter(p=>p.kind===2).length,36);
 assert.ok(s.particles.length<=52);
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
 assert.ok(s.particles.some(p=>p.kind===3));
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
