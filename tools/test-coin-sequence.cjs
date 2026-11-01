const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,clock}=require('./lifecycle-test-utils.cjs');
test('native batch is scheduled once per flight; next flight does not cancel its predecessor final impact',()=>{
 const time=clock(),starts=[],stops=[],sounds=[];
 const {createCoinFlightFeedback}=load('apps/mobile/src/lib/coin-flight-feedback.ts',{},time.globals);
 const fx=createCoinFlightFeedback({now:()=>time.globals.Date.now(),isActive:()=>true,pulse(){throw Error('JS landing must not be used');},
  sequence:(id,age)=>{starts.push([id,age]);return true;},stopSequence:()=>stops.push('stop'),play:()=>sounds.push('play'),stopSound(){}});
 for(let i=0;i<3;i++){fx.start('wave'+i,1200,time.globals.Date.now());fx.start('wave'+i,1200);time.advance(1200);}
 assert.equal(starts.length,3);assert.equal(sounds.length,3);assert.equal(stops.length,0);assert.equal(time.timers.size,0);
 fx.stop();assert.equal(stops.length,1);
});
test('missing native module has explicit old-binary fallback; no duplicate late fallback after a native rejection',async()=>{
 let enabled=true,native=null;const calls=[];
 const build=()=>load('apps/mobile/src/lib/coin-haptics.ts',{'expo':{requireOptionalNativeModule:()=>native},'./interaction-preferences':{getInteractionPreferences:()=>({haptics:enabled})}}).coinHaptics;
 assert.equal(build().start('a',0),false);
 native={start:async(...v)=>{calls.push(v);throw Error('native unavailable');},stop:async()=>{}};
 const actual=build();assert.equal(actual.start('b',20),true);await Promise.resolve();assert.deepEqual(calls,[['b',20]]);
 enabled=false;assert.equal(actual.start('c',0),true);assert.equal(calls.length,1);actual.stop();
});
test('native schedules match all seven original Light offsets, with foreground and token cleanup, no audio dependency',()=>{
 const swift=fs.readFileSync('apps/mobile/modules/coin-haptics/ios/CoinHapticSequence.swift','utf8');
 assert.match(swift,/index < 7/);assert.match(swift,/900 \+ nextIndex \* 50/);assert.match(swift,/UIImpactFeedbackGenerator\(style: \.light\)/);
 assert.match(swift,/makeTimerSource\(flags: \.strict/);assert.match(swift,/repeating: \.milliseconds\(50\), leeway: \.nanoseconds\(0\)/);
 assert.match(swift,/pending\[id\] == token/);assert.match(swift,/timer.cancel\(\)/);assert.match(swift,/applicationState == \.active/);
 assert.equal((swift.match(/generator\?\.prepare\(\)/g)??[]).length,1,'Prepare once, not between tightly spaced impacts');
 assert.doesNotMatch(swift,/AVAudio|FileManager|Data\(contentsOf/);
 const kotlin=fs.readFileSync('apps/mobile/modules/coin-haptics/android/src/main/java/com/burrow/coinhaptics/CoinHapticsModule.kt','utf8');
 assert.match(kotlin,/0\.\.6/);assert.match(kotlin,/900 \+ index \* 50/);assert.match(kotlin,/intArrayOf\(0, 30\)/);
 assert.match(kotlin,/OnActivityEntersBackground/);assert.match(kotlin,/removeCallbacksAndMessages\(null\)/);
});
