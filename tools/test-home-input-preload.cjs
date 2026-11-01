const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,clock,flush}=require('./lifecycle-test-utils.cjs');
const base='apps/mobile/src/lib/';
function harness(){
  const time=clock(),frames=new Map(),appListeners=new Set(),entryListeners=new Set(),overlayListeners=new Set();
  let next=0,launch=false,overlay=false,transitions=0;
  const globals={...time.globals,requestAnimationFrame:fn=>{frames.set(++next,fn);return next;},cancelAnimationFrame:id=>frames.delete(id)};
  const priority=load(base+'ui-work-priority.ts',{},globals).uiWorkPriority;
  const AppState={currentState:'active',addEventListener:(_event,fn)=>{appListeners.add(fn);return{remove:()=>appListeners.delete(fn)};}};
  const idle=load(base+'ui-idle.ts',{'react-native':{AppState,InteractionManager:{runAfterInteractions:fn=>{
    const id=globals.setTimeout(fn,0);return{cancel:()=>globals.clearTimeout(id)};
  }}},'./ui-work-priority':{uiWorkPriority:priority}},globals);
  const subscribe=set=>fn=>{set.add(fn);return()=>set.delete(fn);};
  const api=load(base+'speculative-preload.ts',{
    react:{startTransition:fn=>{transitions++;fn();}},'react-native':{AppState},'./ui-idle':idle,
    './ui-work-priority':{uiWorkPriority:priority},
    './home-entry-readiness':{getHomeEntryState:()=>({pending:launch}),subscribeHomeEntry:subscribe(entryListeners)},
    './overlay-presence':{isOverlayPresent:()=>overlay,subscribeOverlayPresence:subscribe(overlayListeners)},
  },globals);
  return {...api,...time,priority,frames,frame(){const batch=[...frames.values()];frames.clear();batch.forEach(fn=>fn());},
    launch(value){launch=value;[...entryListeners].forEach(fn=>fn());},overlay(value){overlay=value;[...overlayListeners].forEach(fn=>fn());},
    state(value){AppState.currentState=value;[...appListeners].forEach(fn=>fn(value));},
    listeners:()=>appListeners.size+entryListeners.size+overlayListeners.size,transitions:()=>transitions};
}
test('all preload producers share one CPU start and two paint opportunities, even when many deadlines expire together',()=>{
  const h=harness(),calls=[];
  h.stageSpeculativeJobs(['tab','destination','audio'].map(name=>({delayMs:80,run:()=>calls.push(name)})));
  h.stageSpeculativeJobs([{delayMs:80,run:()=>calls.push('module')}]);
  h.advance(1000);assert.deepEqual(calls,['tab']);
  h.frame();h.advance(1000);assert.deepEqual(calls,['tab']);h.frame();h.advance(32);
  assert.deepEqual(calls,['tab','destination']);
  h.frame();h.frame();h.advance(32);assert.deepEqual(calls,['tab','destination','audio']);
  h.frame();h.frame();h.advance(32);assert.deepEqual(calls,['tab','destination','audio','module']);
  h.frame();h.frame();assert.equal(h.listeners(),0);assert.equal(h.timers.size,0);assert.equal(h.transitions(),4);
});
test('Splash and every opaque environment/modal cover pause optional work; releasing them never delays a user action',()=>{
  const h=harness(),calls=[];h.launch(true);
  h.stageSpeculativeJobs([{delayMs:0,run:()=>calls.push('warm')}]);h.advance(5000);assert.deepEqual(calls,[]);
  h.overlay(true);h.launch(false);h.advance(5000);assert.deepEqual(calls,[]);
  h.overlay(false);calls.push('first Home click');h.priority.action();h.advance(239);assert.deepEqual(calls,['first Home click']);
  h.advance(1);assert.deepEqual(calls,['first Home click','warm']);h.frame();h.frame();assert.equal(h.listeners(),0);
});
test('every Home press and held gesture pauses remaining jobs rather than cancelling the cache warmup permanently',()=>{
  const h=harness(),calls=[];
  h.stageSpeculativeJobs([1,2].map(n=>({delayMs:0,run:()=>calls.push(n)})));
  h.advance(32);assert.deepEqual(calls,[1]);h.priority.touch(1);h.frame();h.frame();h.advance(1000);assert.deepEqual(calls,[1]);
  calls.push('press');h.priority.touch(0);h.priority.action();h.advance(239);assert.deepEqual(calls,[1,'press']);
  h.advance(1);assert.deepEqual(calls,[1,'press',2]);h.frame();h.frame();assert.equal(h.listeners(),0);
});
test('native transition start cancels queued timers; end resumes remaining work, not input',()=>{
  const h=harness(),calls=[];h.stageSpeculativeJobs([{delayMs:100,run:()=>calls.push('warm')}]);h.advance(99);
  h.priority.transition('native-stack',true);h.advance(500);assert.deepEqual(calls,[]);
  calls.push('new page click');h.priority.transition('native-stack',false);h.advance(47);assert.equal(calls.length,1);
  h.advance(1);assert.equal(calls.length,2);h.frame();h.frame();
});
test('shared button activation pauses optional work even with haptics disabled and no native touch event',()=>{
  const h=harness(),calls=[];
  const buttons=load(base+'haptics.ts',{
    'expo-haptics':{},'./interaction-preferences':{getInteractionPreferences:()=>({haptics:false})},
    './ui-work-priority':{uiWorkPriority:h.priority},
  });
  h.stageSpeculativeJobs([{delayMs:0,run:()=>calls.push('warm')}]);
  const result=buttons.withSoftPress(()=>{calls.push('accessible click');return 'immediate';});
  assert.equal(result,'immediate');h.advance(239);assert.deepEqual(calls,['accessible click']);
  h.advance(1);assert.deepEqual(calls,['accessible click','warm']);h.frame();h.frame();
});
test('background cancels suspended paint frames and resumes without an old RAF unlocking a newer job',()=>{
  const h=harness(),calls=[];h.stageSpeculativeJobs([1,2,3].map(n=>({delayMs:0,run:()=>calls.push(n)})));
  h.advance(32);const stale=[...h.frames.values()][0];h.state('background');assert.equal(h.frames.size,0);
  h.advance(5000);assert.deepEqual(calls,[1]);h.state('active');h.advance(32);assert.deepEqual(calls,[1,2]);
  stale();h.advance(500);assert.deepEqual(calls,[1,2]);h.frame();h.frame();h.advance(32);
  assert.deepEqual(calls,[1,2,3]);h.frame();h.frame();assert.equal(h.listeners(),0);
});
test('cancelling one owner removes only its pending jobs, preserves the other owner and releases subscriptions at idle',()=>{
  const h=harness(),calls=[];h.launch(true);
  const cancel=h.stageSpeculativeJobs([{delayMs:0,run:()=>calls.push('old account')}]);
  h.stageSpeculativeJobs([{delayMs:0,run:()=>calls.push('current')}]);cancel();h.launch(false);h.advance(32);
  assert.deepEqual(calls,['current']);h.frame();h.frame();assert.equal(h.listeners(),0);cancel();assert.equal(h.timers.size,0);
});
test('optional sync errors, rejected promises and hung network promises cannot starve another CPU start',async()=>{
  const h=harness(),calls=[];
  h.stageSpeculativeJobs([
    {delayMs:0,run:()=>{throw Error('optional module');}},
    {delayMs:0,run:()=>Promise.reject(Error('optional media'))},
    {delayMs:0,run:()=>new Promise(()=>{})},
    {delayMs:0,run:()=>calls.push('available')},
  ]);
  for(let i=0;i<4;i++){h.advance(32);h.frame();h.frame();await flush();}
  assert.deepEqual(calls,['available']);assert.equal(h.listeners(),0);assert.equal(h.timers.size,0);
});
test('existing tab, destination, audio and resource warmups use the shared speculative queue, not independent mount bursts',()=>{
  for(const file of ['components/main/bottom-tab-bar.tsx','lib/burrow-destination-preload.ts','lib/use-scene-sounds.ts','lib/burrow-foreground-prewarm.ts']){
    const source=fs.readFileSync('apps/mobile/src/'+file,'utf8');assert.match(source,/stageSpeculativeJobs\(/,file);
    assert.doesNotMatch(source,/stageForegroundJobs\(/,file);
  }
  const bar=fs.readFileSync('apps/mobile/src/components/main/bottom-tab-bar.tsx','utf8');
  assert.doesNotMatch(bar,/stopPreloading\.current\?\.\(\)/,'a press pauses, not permanently discards remaining jobs');
  const queue=fs.readFileSync(base+'speculative-preload.ts','utf8');
  assert.doesNotMatch(queue,/setHomeEntry|beginHomeEntry|finishHomeEntry|pointerEvents|disabled|router\./,'optional scheduler has no input or business authority');
});
