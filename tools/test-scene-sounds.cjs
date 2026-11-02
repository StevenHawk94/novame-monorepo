const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const {createSceneSoundBank,SHORT_SCENE_SOUNDS}=load('apps/mobile/src/lib/scene-sound-bank.ts');
const flush=()=>new Promise(r=>setImmediate(r));
function harness(){
 let active=true,modeCalls=0,createFailure=false,modeFailure=false;
 const made=[],bank=createSceneSoundBank({allowed:()=>active,mode:async()=>{modeCalls++;if(modeFailure)throw Error('mode');},create:key=>{
   if(createFailure)throw Error('decode');
   const p={key,isLoaded:true,currentTime:0,plays:0,pauses:0,removes:0,play(){this.plays++;},pause(){this.pauses++;},remove(){this.removes++;},async seekTo(){this.currentTime=0;}};made.push(p);return p;
 }});
 return {bank,made,active:v=>active=v,modeCalls:()=>modeCalls,failCreate:()=>createFailure=true,failMode:()=>modeFailure=true};
}
test('four tiny one-shots prepare silently, deduplicate concurrent preparation and never create more than five players',async()=>{
 const h=harness();h.bank.enable(true);
 await Promise.all([...SHORT_SCENE_SOUNDS,...SHORT_SCENE_SOUNDS].map(k=>h.bank.prepare(k)));
 assert.equal(h.modeCalls(),1);assert.equal(h.made.length,4);assert.ok(h.made.every(p=>!p.loop&&p.plays===0));
 h.bank.loop({});await flush();assert.equal(h.made.length,5);assert.equal(h.made[4].loop,true);assert.equal(h.made[4].plays,1);
 h.bank.reset();assert.ok(h.made.every(p=>p.removes===1&&p.pauses===1));
});
test('one-shot never allocates/sets mode/waits for a load or replays after a missing source becomes ready',async()=>{
 const h=harness(),owner={};h.bank.enable(true);
 assert.equal(h.bank.play('clink',owner),false);assert.equal(h.modeCalls(),0);
 await h.bank.prepare('clink');const p=h.made[0];p.isLoaded=false;
 assert.equal(h.bank.play('clink',owner),false);p.isLoaded=true;await flush();assert.equal(p.plays,0);
 assert.equal(h.bank.play('clink',owner),true);assert.equal(p.plays,1);assert.equal(h.modeCalls(),1);
});
test('native rewinds cannot resurrect a stopped owner, superseded event, background or replaced identity',async()=>{
 for(const action of ['stop','disable','reset','supersede']){
  const h=harness(),owner={};h.bank.enable(true);await h.bank.prepare('clink');const p=h.made[0];p.currentTime=.6;
  const completions=[];p.seekTo=()=>new Promise(r=>completions.push(r));h.bank.play('clink',owner);
  if(action==='stop')h.bank.stop(owner);if(action==='disable')h.bank.enable(false);if(action==='reset')h.bank.reset();
  if(action==='supersede')h.bank.play('clink',{});
  completions[0]();await flush();assert.equal(p.plays,0,action);
  if(action==='supersede'){completions[1]();await flush();assert.equal(p.plays,1);}
 }
});
test('a native rewind delayed past the short-cue sync budget is dropped without a catch-up timer',async()=>{
 let time=0,resolve,plays=0;
 const p={isLoaded:true,currentTime:1,play:()=>plays++,pause(){},remove(){},seekTo:()=>new Promise(r=>resolve=r)};
 const bank=createSceneSoundBank({mode:async()=>{},create:()=>p,allowed:()=>true,now:()=>time});
 bank.enable(true);await bank.prepare('clink');bank.play('clink',{});time=121;resolve();await flush();assert.equal(plays,0);
});
test('digging is one native loop; leaving cancels in-flight creation immediately and cannot start late',async()=>{
 const h=harness(),owner={};h.bank.enable(true);h.bank.loop(owner);h.bank.stop(owner);await flush();
 assert.ok(h.made.every(p=>p.plays===0));h.bank.loop(owner);await flush();
 const p=h.made.find(p=>p.key==='digging');assert.equal(p.plays,1);
 h.bank.loop(owner);await flush();assert.equal(p.plays,1);h.bank.stop(owner);
 assert.equal(p.pauses,1);assert.equal(p.removes,1);h.bank.stop(owner);assert.equal(p.removes,1);
});
test('background/private focus/mute stops everything, only a still-visible digging loop resumes, one-shots never do',async()=>{
 const h=harness(),owner={};h.bank.enable(true);await h.bank.prepare('heartbeat');h.bank.play('heartbeat',owner);h.bank.loop(owner);await flush();
 h.active(false);h.bank.enable(false);assert.ok(h.made.every(p=>p.removes===1));
 h.active(true);h.bank.enable(true);await flush();assert.equal(h.made.filter(p=>p.key==='digging').length,2);
 assert.equal(h.made.filter(p=>p.key==='heartbeat').length,1);
 h.bank.enable(false);h.bank.stop(owner);h.bank.enable(true);await flush();assert.equal(h.made.filter(p=>p.key==='digging').length,2);
});
test('mode/decode/playback failures stay optional and successful owners can naturally finish without status callbacks',async()=>{
 for(const failure of ['failMode','failCreate']){const h=harness();h[failure]();h.bank.enable(true);await h.bank.prepare('sparkle');assert.equal(h.bank.play('sparkle',{}),false);}
 const h=harness(),owner={};h.bank.enable(true);await h.bank.prepare('sparkle');h.bank.play('sparkle',owner);
 await flush();assert.equal(h.made[0].pauses,0);assert.equal(h.made[0].removes,0);
 h.made[0].play=()=>{throw Error('native');};assert.doesNotThrow(()=>h.bank.play('sparkle',owner));
});
test('real page hook stops on blur/unmount, rejects old identity callbacks and native-focus return restarts only requested loop',()=>{
 const react=hooks(),calls=[],focus=[];let epoch=1;
 const api=load('apps/mobile/src/lib/use-scene-sounds.ts',{
  react:react.react,'react-native':{},'@react-navigation/native':{useFocusEffect:fn=>{react.react.useEffect(()=>{focus.push(fn);return fn();},[fn]);}},
  './scene-sounds':{sceneSounds:{play:(...args)=>calls.push(['play',...args]),stop:owner=>calls.push(['stop',owner]),loop:owner=>calls.push(['loop',owner])}},
  './scene-sound-bank':{SHORT_SCENE_SOUNDS},'./interaction-preferences':{},'./burrow-audio-focus':{},
  './session-lifecycle':{sessionEpoch:()=>epoch},'./speculative-preload':{},
 });
 let hook=react.render(()=>api.useSceneSounds(true));assert.equal(calls.filter(c=>c[0]==='loop').length,1);
 hook.play('heartbeat');assert.equal(calls.filter(c=>c[0]==='play').length,1);epoch=2;hook.play('clink');assert.equal(calls.filter(c=>c[0]==='play').length,1);
 hook=react.render(()=>api.useSceneSounds(false));assert.equal(calls.filter(c=>c[0]==='stop').length,1);
 react.unmount();assert.equal(calls.filter(c=>c[0]==='stop').length,2);
});
test('audio is local, optional and independent of wallet/BGM/recording; visual triggers do not touch economic writes',()=>{
 const read=p=>fs.readFileSync('apps/mobile/'+p,'utf8');
 const native=read('src/lib/scene-sounds.ts');for(const file of ['03_Double_Heartbeat.mp3','03_Magic_Sparkle.mp3','04_Woodland_Treasure.mp3','digging.MP3'])assert.ok(native.includes(file));
 assert.match(native,/clink: require\('\.\.\/\.\.\/assets\/sound-effect\/03_Magic_Sparkle\.mp3'\)/);
 assert.equal(fs.existsSync('apps/mobile/assets/sound-effect/05_Coin_Clink.mp3'),false);
 assert.doesNotMatch(native,/acquirePrivateAudioFocus|burrow-music|burrow-store|fetch\(|setInterval/);
 const bank=read('src/lib/scene-sound-bank.ts');assert.doesNotMatch(bank,/setInterval|setTimeout|addListener|useState/);
 const policy=read('src/lib/foreground-audio-mode.ts');assert.match(policy,/interruptionMode: 'mixWithOthers'/);assert.match(policy,/playsInSilentMode: false/);
 const detail=read('src/components/burrow/affection-detail-screen.tsx');assert.match(detail,/phase==='sending'.*operation.current/);assert.match(detail,/sounds.play\('heartbeat'\)/);assert.doesNotMatch(detail,/sounds.play\('clink'\)/);
 const receiver=read('src/components/burrow/affection-hub.tsx');assert.match(receiver,/sounds.play\('clink'\);\s*Animated.timing\(burst/);
 const reward=read('src/components/burrow/adventure-reward-screen.tsx');assert.match(reward,/if \(openLock.current \|\| disabled \|\| emptyGift\) return/);assert.match(reward,/onOpen\?\.\(\)/);
 const game=read('src/components/burrow/game-room-screen.tsx');assert.match(game,/!fromHistory&&!session.resultViewedAt&&!gameResultViewed/);assert.match(game,/resultVisit.current.sounded=true;sounds.play\('clink'\)/);
 assert.match(game,/celebration===scope\+':'.*session.id&&<ReflectCelebration/);
});
