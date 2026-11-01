const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./lifecycle-test-utils.cjs'),{traces}=require('./monster-swipe-traces.cjs');
const model=load('apps/mobile/src/lib/monster-swipe-model.ts'),golden=require('./monster-swipe-golden.json');
test('32000 UI-worklet samples preserve original JS hit indices, including jitter/jumps/reversals and 110ms cutoff',()=>{
 traces().forEach(({events,target},index)=>{
  let state=model.beginMonsterSwipe(events[0].x,events[0].y,events[0].at);const hits=[];
  for(let n=1;n<events.length;n++){const e=events[n],result=model.moveMonsterSwipe(state,e.x,e.y,e.vx,e.vy,e.at,target);state=result.state;if(result.hit)hits.push(n);assert.ok(state.points.length<=30);}
  assert.deepEqual(hits,golden[index],'trace '+index);
 });
});
test('gesture drawing has stable native nodes and only valid hits cross to JS, no per-sample React/timers',()=>{
 const code=fs.readFileSync('apps/mobile/src/components/tame-enemy/swipe-attack-layer.tsx','utf8');
 assert.doesNotMatch(code,/useState|setPoints|setInterval|setTimeout|runOnJS\(true\)/);
 assert.equal((code.match(/runOnJS\(dispatchHit\)/g)||[]).length,1);assert.match(code,/if \(next.hit\)/);assert.match(code,/key=\{index\}/);
 assert.doesNotMatch(code,/hitSlop/,'battle no longer leaves an edge-back strip in the swipe arena');assert.match(code,/\.minDistance\(1\)/);
});
