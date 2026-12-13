const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./lifecycle-test-utils.cjs');
const contract=load('packages/domain/src/surprise-animation.ts');
test('permanent ten animation IDs and safe legacy/future read fallback',()=>{
 assert.deepEqual(Array.from(contract.SURPRISE_ANIMATIONS.slice(0,10),x=>x.name),['Rainstorm','Peekaboo','Squad Rush','Orbit Mode','Jelly Bounce','Fully Unhinged','Snek Train','Vibe Wave','Infinite Me','Heart Parade']);
 for(const bad of [undefined,null,'1',-1,63,1.2,NaN,Infinity]){assert.equal(contract.isSurpriseAnimationId(bad),false);assert.equal(contract.surpriseAnimationId(bad),0);}
 for(let i=0;i<10;i++)assert.equal(contract.surpriseAnimationId(i),i);
});
test('53 independent current product IDs follow the ten immutable legacy IDs without reusing them',()=>{
 assert.deepEqual(Array.from(contract.SURPRISE_ANIMATION_OPTIONS,x=>x.id),Array.from({length:53},(_,i)=>i+10));
 assert.deepEqual(Array.from(contract.SURPRISE_ANIMATION_OPTIONS,x=>x.name),Array.from(contract.SURPRISE_COLLECTION,x=>x.name));
 for(let id=0;id<10;id++){assert.equal(contract.selectableSurpriseAnimationId(id),10);assert.equal(contract.isSurpriseAnimationId(id),true);assert.equal(contract.surpriseAnimationId(id),id);}
});
test('new wire digest binds the animation; legacy paid intents preserve their exact bytes',()=>{
 assert.equal(contract.surpriseDigestInput('santa',12000,'PHOTO','AUDIO'),JSON.stringify(['santa',12000,'PHOTO','AUDIO']));
 const hashes=new Set(Array.from({length:10},(_,id)=>contract.surpriseDigestInput('santa',12000,'PHOTO','AUDIO',id)));
 assert.equal(hashes.size,10);assert.ok(!hashes.has(contract.surpriseDigestInput('santa',12000,'PHOTO','AUDIO')));
});
test('all nine fixed motion templates are deterministic, finite and bounded through long playback',()=>{
 const {surpriseAvatarPose}=load('apps/mobile/src/lib/surprise-avatar-motion.ts');
 for(const effect of contract.SURPRISE_ANIMATIONS.slice(1,10))for(let i=0;i<effect.count;i++)for(const t of [0,.016,1,3.1,10,59.99,3600]){
  const a=surpriseAvatarPose(effect.key,i,t),b=surpriseAvatarPose(effect.key,i,t);
  assert.deepEqual(a,b);for(const v of Object.values(a))assert.ok(Number.isFinite(v));
  assert.ok(a.width>0&&a.width<600);assert.ok(a.opacity>=0&&a.opacity<=1);
 }
});
test('selector has explicit Preview/Send, immediate single selection, and no gesture-only preview',()=>{
 const source=fs.readFileSync('apps/mobile/src/components/burrow/surprise-animation-picker.tsx','utf8');
 assert.match(source,/Tap to see the surprise/);assert.match(source,/accessibilityLabel="Preview your surprise"/);assert.match(source,/title="Send the surprise"/);
 assert.doesNotMatch(source,/onLongPress|numberOfTaps|setTimeout/);
});
test('both live and history playback receive the immutable selected ID; history persistence does not discard it',()=>{
 const page=fs.readFileSync('apps/mobile/src/components/burrow/surprise-room-screen.tsx','utf8');
 assert.match(page,/animationId=\{received\?\.animation_id\?\?selectedAnimation\}/);
 assert.match(fs.readFileSync('apps/mobile/src/lib/surprise-history-cache.ts','utf8'),/animation_id:/);
 assert.match(fs.readFileSync('apps/mobile/src/lib/surprise-send-queue.ts','utf8'),/animation_id:/);
});


test('edge codec and mobile domain use identical validation and exact legacy/new digest serialization',async()=>{
 const edge=await import('../apps/api/src/lib/burrow-surprise.mjs');
 for(const id of [undefined,null,'1',-1,63,1.2,...Array.from({length:63},(_,i)=>i)])assert.equal(edge.isSurpriseAnimationId(id),contract.isSurpriseAnimationId(id));
 for(const id of [undefined,...Array.from({length:10},(_,i)=>i)])assert.equal(edge.surpriseDigestInput('heart',12000,'PHOTO','AUDIO',id),contract.surpriseDigestInput('heart',12000,'PHOTO','AUDIO',id));
});
