const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
function harness(){
 const h=hooks(),reads=[],disposed=[];let epoch=1,identity,fail=false;
 const api=load('apps/mobile/src/lib/prepared-surprise-bitmap.ts',{
  react:h.react,'./metro-asset-uri':{normalizeMetroAssetUri:u=>u.replace('localhost','127.0.0.1')},
  './session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>identity=fn},
  '@shopify/react-native-skia':{Skia:{Data:{fromURI:uri=>{const d=deferred();reads.push({uri,...d});return d.promise.then(()=>({uri,dispose:()=>disposed.push('bytes:'+uri)}));}},Image:{MakeImageFromEncoded:bytes=>fail?null:{uri:bytes.uri,dispose:()=>disposed.push('image:'+bytes.uri)}}}},
 });
 return {...api,h,reads,disposed,fail:v=>fail=v,signOut(){epoch++;identity();}};
}
test('prewarm and actual player share one decoded bitmap; warm first render has no extra read',async()=>{
 const p=harness(),a=p.prepareSurpriseBitmap('http://localhost/face'),b=p.prepareSurpriseBitmap('http://127.0.0.1/face');
 assert.equal(a,b);assert.equal(p.reads.length,1);p.reads[0].resolve();const image=await a;
 assert.equal(p.h.render(()=>p.usePreparedSurpriseBitmap('http://localhost/face')),image);assert.equal(p.reads.length,1);
 assert.deepEqual(p.disposed,['bytes:http://127.0.0.1/face']);p.h.unmount();
});
test('cold playback starts directly and an obsolete portrait cannot flash after source changes',async()=>{
 const p=harness();assert.equal(p.h.render(()=>p.usePreparedSurpriseBitmap('a')),null);assert.equal(p.reads.length,1);
 assert.equal(p.h.render(()=>p.usePreparedSurpriseBitmap('b')),null);p.reads[0].resolve();await flush();assert.equal(p.h.render(()=>p.usePreparedSurpriseBitmap('b')),null);
 p.reads[1].resolve();await flush();assert.equal(p.h.render(()=>p.usePreparedSurpriseBitmap('b')).uri,'b');p.h.unmount();
});
test('failed decoding releases bytes and can be retried; account changes fence in-flight pixels',async()=>{
 const p=harness();p.fail(true);const a=p.prepareSurpriseBitmap('a');p.reads[0].resolve();await assert.rejects(a,/unavailable/);assert.equal(p.preparedSurpriseBitmap('a'),null);
 p.fail(false);const retry=p.prepareSurpriseBitmap('a');p.signOut();p.reads[1].resolve();await assert.rejects(retry,/session_changed/);assert.equal(p.preparedSurpriseBitmap('a'),null);assert.ok(p.disposed.includes('image:a'));
 const fresh=p.prepareSurpriseBitmap('a');p.reads[2].resolve();await fresh;assert.equal(p.preparedSurpriseBitmap('a').uri,'a');p.signOut();assert.equal(p.preparedSurpriseBitmap('a'),null);
});
test('bounded cache evicts references without disposing a bitmap used by a mounted canvas',async()=>{
 const p=harness();for(let i=0;i<5;i++){const task=p.prepareSurpriseBitmap(String(i));p.reads[i].resolve();await task;}
 assert.equal(p.preparedSurpriseBitmap('0'),null);assert.ok(p.preparedSurpriseBitmap('4'));assert.ok(!p.disposed.some(v=>v.startsWith('image:')));
});
