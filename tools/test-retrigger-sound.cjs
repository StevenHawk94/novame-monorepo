const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,deferred,flush,hooks}=require('./lifecycle-test-utils.cjs');
const {createMonsterSound}=load('apps/mobile/src/lib/monster-sound-controller.ts');
function harness(overrides={}){
 const calls=[];let allowed=true,serial=0;
 const native={activate:t=>calls.push(['activate',t]),prepare:async(uri,t)=>{calls.push(['prepare',t]);return true;},hit:t=>{calls.push(['hit',t]);return true;},stop:t=>calls.push(['stop',t])};
 const bank=createMonsterSound({native,allowed:()=>allowed,mode:async()=>calls.push(['mode']),source:async()=>{calls.push(['source']);return 'file:///slap.wav';},token:()=>String(++serial),...overrides});
 return {bank,calls,allow:v=>allowed=v};
}
test('twenty prepared hits dispatch only native buffer hits: one preparation, no hit-time file/mode/seek',async()=>{
 const h=harness(),owner={};assert.equal(h.bank.hit(owner),false);await Promise.all([h.bank.prepare(owner),h.bank.prepare(owner)]);
 for(let n=0;n<20;n++)assert.equal(h.bank.hit(owner),true);
 for(const name of ['activate','prepare','mode','source'])assert.equal(h.calls.filter(x=>x[0]===name).length,1);
 assert.equal(h.calls.filter(x=>x[0]==='hit').length,20);h.bank.release(owner);assert.equal(h.calls.at(-1)[0],'stop');
});
test('unloaded/muted/old-owner sounds skip without a queued late replay',async()=>{
 const d=deferred(),h=harness({source:()=>d.promise}),owner={};const work=h.bank.prepare(owner);assert.equal(h.bank.hit(owner),false);
 d.resolve('file:///slap.wav');await work;assert.equal(h.calls.filter(x=>x[0]==='hit').length,0);
 h.allow(false);assert.equal(h.bank.hit(owner),false);h.allow(true);assert.equal(h.bank.hit({}),false);assert.equal(h.bank.hit(owner),true);
});
test('release during file/mode or native preparation revokes the immutable token, late completion cannot revive',async()=>{
 for(const stage of ['source','prepare']){
  const d=deferred(),calls=[],native={activate:t=>calls.push(['activate',t]),prepare:()=>d.promise,stop:t=>calls.push(['stop',t]),hit:()=>true};
  const h=harness(stage==='source'?{source:()=>d.promise}:{native}),owner={};const work=h.bank.prepare(owner);await flush();h.bank.release(owner);d.resolve(stage==='source'?'file:///slap.wav':true);await work;
  assert.equal(h.bank.hit(owner),false);if(stage==='source')assert.equal(h.calls.filter(x=>x[0]==='activate').length,0);else assert.deepEqual(calls,[['activate','1'],['stop','1']]);
 }
});
test('a changed owner gets a new token; old release and callbacks cannot stop it',async()=>{
 const h=harness(),a={},b={};await h.bank.prepare(a);await h.bank.prepare(b);h.bank.release(a);assert.equal(h.bank.hit(a),false);assert.equal(h.bank.hit(b),true);
 assert.deepEqual(h.calls.filter(x=>x[0]==='stop'),[['stop','1']]);assert.equal(h.calls.at(-1)[1],'2');
});
test('missing native binary and audio exceptions never fall back to AVPlayer or block attacks',async()=>{
 const absent=harness({native:null});await absent.bank.prepare({});assert.equal(absent.calls.length,0);
 const h=harness({mode:async()=>{throw Error('unavailable');}}),owner={};await h.bank.prepare(owner);assert.equal(h.bank.hit(owner),false);
 for(const key of ['token','allowed']){const b=harness({[key]:()=>{throw Error('unavailable');}});await b.bank.prepare(owner);assert.equal(b.bank.hit(owner),false);}
 assert.doesNotMatch(fs.readFileSync('apps/mobile/src/lib/monster-sounds.ts','utf8'),/createAudioPlayer|seekTo|setInterval/);
});
test('valid page guard remains the sole attack sound trigger; native methods do not alter BGM policy',()=>{
 const code=fs.readFileSync('apps/mobile/src/components/burrow/release-room-screen.tsx','utf8');const hit=code.slice(code.indexOf('const landSwipe='),code.indexOf('function choose('));
 assert.ok(hit.indexOf('return;')<hit.indexOf('attackSound()'));assert.match(hit,/runOnUI\(playMonsterImpact\).*\n\s*attackSound\(\)/);assert.equal((hit.match(/attackSound\(\)/g)||[]).length,1);
 for(const file of ['MonsterImpactAudio.swift','MonsterAudioModule.swift'])assert.doesNotMatch(fs.readFileSync('apps/mobile/modules/monster-audio/ios/'+file,'utf8'),/setCategory|setActive\(false|AVPlayerItem|seek\(/);
 const swift=fs.readFileSync('apps/mobile/modules/monster-audio/ios/MonsterImpactAudio.swift','utf8');assert.match(swift,/scheduleBuffer\(buffer/);assert.match(swift,/request.at < 0.05/);assert.match(swift,/if self.inactive\(\) \{ self.clearGraph\(\) \}/);assert.match(swift,/if self.current\(value\) \{ self.clearGraph\(\) \}/);
 assert.match(swift.slice(swift.indexOf('next.scheduleBuffer'),swift.indexOf('next.play()')),/request.at < 0.05/,'freshness is rechecked after potentially blocking native scheduling, immediately before audible play');
 const kotlin=fs.readFileSync('apps/mobile/modules/monster-audio/android/src/main/java/com/burrow/monsteraudio/MonsterAudioModule.kt','utf8');assert.match(kotlin,/setMaxStreams\(1\)/);assert.doesNotMatch(kotlin,/requestAudioFocus|MediaPlayer|seekTo/);
});
test('single retained PCM asset has tight onset, bounded duration, no clipping; duplicate MP3 removed',()=>{
 const wav=fs.readFileSync('apps/mobile/assets/sound-effect/02_Cartoon_Slap_Attack.wav');assert.equal(wav.toString('ascii',0,4),'RIFF');let fmt,data;
 for(let o=12;o+8<=wav.length;){const size=wav.readUInt32LE(o+4),id=wav.toString('ascii',o,o+4);if(id==='fmt ')fmt=wav.subarray(o+8,o+8+size);if(id==='data')data=wav.subarray(o+8,o+8+size);o+=8+size+(size%2);}
 assert.ok(fmt&&data);assert.equal(fmt.readUInt16LE(0),1);assert.equal(fmt.readUInt32LE(4),48000);assert.equal(fmt.readUInt16LE(14),16);
 let first=-1,peak=0;for(let n=0;n<data.length/2;n++){const v=Math.abs(data.readInt16LE(n*2));if(v>=328&&first<0)first=n;peak=Math.max(peak,v);}
 assert.ok(first>=0&&first/48<1);assert.ok(peak<32767);assert.ok(data.length/2/48000>.16&&data.length/2/48000<.19);assert.equal(fs.existsSync('apps/mobile/assets/sound-effect/02_Cartoon_Slap.mp3'),false);
});
test('actual hook releases on background/mute/private audio/identity/blur and never replays an old hit',()=>{
 const h=hooks(),listeners={},calls=[];let active='active',sound=true,privateFocus=false,epoch=1;const subscribe=k=>fn=>{listeners[k]=fn;return()=>delete listeners[k];};
 const m=load('apps/mobile/src/lib/use-monster-attack-sound.ts',{
  react:h.react,'@react-navigation/native':{useFocusEffect:fn=>h.react.useEffect(fn,[fn])},
  'react-native':{AppState:{get currentState(){return active;},addEventListener:(_,fn)=>{listeners.app=fn;return{remove:()=>delete listeners.app};}}},
  './monster-sounds':{monsterSlaps:{prepare:async()=>calls.push('prepare'),release:()=>calls.push('release'),hit:()=>{calls.push('hit');return true;}}},
  './interaction-preferences':{getInteractionPreferences:()=>({sound}),subscribeInteractionPreferences:subscribe('preference')},
  './burrow-audio-focus':{privateAudioFocused:()=>privateFocus,subscribePrivateAudioFocus:subscribe('private')},
  './session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:subscribe('identity')},
 });
 const hit=h.render(()=>m.useMonsterAttackSound());assert.deepEqual(calls,['prepare']);hit();active='background';listeners.app();assert.equal(calls.at(-1),'release');active='active';listeners.app();
 sound=false;listeners.preference();assert.equal(calls.at(-1),'release');sound=true;listeners.preference();privateFocus=true;listeners.private();assert.equal(calls.at(-1),'release');privateFocus=false;listeners.private();
 epoch++;listeners.identity();assert.equal(hit(),false);h.unmount();assert.equal(Object.keys(listeners).length,0);assert.equal(calls.filter(x=>x==='hit').length,1);
});
