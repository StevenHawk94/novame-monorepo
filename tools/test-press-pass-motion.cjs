const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./lifecycle-test-utils.cjs');
const {PRESS_MOTION,easePress,springPress,pressCurve}=load('apps/mobile/src/lib/press-pass-motion.ts');
test('personal feedback keeps the question visible through the depression and gates reveal after the copy',()=>{
 assert.equal(easePress(PRESS_MOTION.leaveStart,PRESS_MOTION.leaveEnd,140),0);
 assert.equal(easePress(1000,1350,PRESS_MOTION.ready),1);
 assert.equal(easePress(1550,PRESS_MOTION.ready,PRESS_MOTION.ready),1);
 assert.ok(PRESS_MOTION.ready>PRESS_MOTION.leaveEnd);
});
test('native curves preserve the HTML spring overshoot and exact label arrival, without per-frame JS',()=>{
 const curve=pressCurve(PRESS_MOTION.ready,t=>springPress((t-550)/1000));
 assert.equal(curve.inputRange[0],0);assert.equal(curve.inputRange.at(-1),1850);
 assert.ok(Math.max(...curve.outputRange)>1);assert.equal(curve.outputRange[0],0);
 for(let i=1;i<curve.inputRange.length;i++)assert.ok(curve.inputRange[i]>curve.inputRange[i-1]);
 assert.equal(easePress(0,PRESS_MOTION.reveal,720),1);
 assert.equal(easePress(280,700,720),1);
 assert.ok(Math.abs(springPress(1.3)-1)<.001);
});
test('all 480 questions fit both native text regions with readable short-screen spacing',()=>{
 const {pressFitText,pressTextLines}=load('apps/mobile/src/lib/press-pass-fit-text.ts',{'./press-pass-font-metrics.json':require('../apps/mobile/src/lib/press-pass-font-metrics.json')});
 const catalog=require('../apps/mobile/src/lib/press-pass-catalog.json');
 for(const q of catalog)for(const text of [q.benefit,q.cost]){
  const size=pressFitText(text,250,67,22.3);
  assert.ok(size>=14,`${q.id}: ${size}`);
  assert.ok(pressTextLines(text,250,size)*size*1.15<=67,`${q.id}: line overflow`);
 }
});
test('avatars touch before the heart and glasses settle before a single hop',()=>{
 const {pressApproach,pressImpactMs,pressHop}=load('apps/mobile/src/lib/press-pass-motion.ts');
 for(const [gap,size] of [[130,52],[141,56],[152,49]]){
  const distance=t=>gap-2*pressApproach(t,gap,size);
  assert.equal(distance(0),gap);assert.equal(distance(pressImpactMs),size);assert.equal(distance(900),gap);
  for(let t=0;t<1850;t+=5)assert.ok(distance(t)>=size);
 }
 assert.equal(Math.abs(pressHop(300)),0);assert.equal(pressHop(620),-1);assert.equal(Math.abs(pressHop(900)),0);
});
test('inset question card fits the catalog at short, standard and tall sizes',()=>{
 const {pressFitText,pressTextLines}=load('apps/mobile/src/lib/press-pass-fit-text.ts',{'./press-pass-font-metrics.json':require('../apps/mobile/src/lib/press-pass-font-metrics.json')});
 const catalog=require('../apps/mobile/src/lib/press-pass-catalog.json');
 for(const [width,height] of [[320,548],[375,647],[390,763],[430,839]]){
  const x=width/360,y=height/780,cap=15*Math.min(x,y*1.12);
  for(const q of catalog)for(const text of [q.benefit,q.cost]){
   const size=pressFitText(text,265*x,72.5*y,cap);
   assert.ok(size<=cap&&pressTextLines(text,265*x,size)*size*1.15<=72.5*y,q.id);
  }
 }
});
