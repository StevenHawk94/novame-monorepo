const{test}=require('node:test'),assert=require('node:assert/strict');
const{load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
function harness({renderPending,decodePending}={}){
 const h=hooks(),renders=[],decoded=[],deleted=[];let epoch=1,identity;
 const api=load('apps/mobile/src/lib/surprise-preview.ts',{
  react:h.react,'react-native':{Image:{resolveAssetSource:source=>({uri:source===8?'bundled-default.webp':'bundled-default.webp'})}},
  './surprise-default-portraits':{surpriseDefaultPortrait:frame=>frame==='head_bedazzled'?8:undefined},'./metro-asset-uri':{normalizeMetroAssetUri:u=>u},
  'expo-file-system/legacy':{cacheDirectory:'cache/',deleteAsync:async uri=>deleted.push(uri)},
  './surprise-frame-assets':{SURPRISE_DEFAULT_FACE:7,SURPRISE_FRAME_OPTIONS:[{id:'head_bedazzled'},{id:'head_holo_crush'}]},
  './surprise-portrait-renderer':{renderSurprisePortrait:async(...args)=>{renders.push(args);if(renderPending)await renderPending.promise;if(!args[2]())throw Error('session_changed');return args[3];}},
  './prepared-surprise-bitmap':{prepareSurpriseBitmap:async uri=>{decoded.push([{uri}]);if(decodePending)await decodePending.promise;}},
  './prepared-burrow-images':{prepareBurrowImages:async sources=>{decoded.push(sources);if(decodePending)await decodePending.promise;}},
  './surprise-seasonal-assets':{prepareSurpriseSeasonalArt:async()=>[]},
  './session-lifecycle':{sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{identity=fn;}},
 });
 return{...api,h,renders,decoded,deleted,signOut(){epoch++;identity();}};
}
test('new head previews only decode the original texture, share in-flight preparation, and never compose/delete the private source',async()=>{
 const p=harness();const first=p.prepareSurprisePreview('head_bedazzled'),second=p.prepareSurprisePreview('head_bedazzled');assert.equal(first,second);assert.equal(await first,'bundled-default.webp');
 const uri=await p.prepareSurprisePreview('head_bedazzled','draft/head.webp');assert.equal(uri,'draft/head.webp');assert.equal(p.renders.length,0);assert.equal(await p.prepareSurprisePreview('head_bedazzled','draft/head.webp'),uri);assert.equal(p.decoded.length,3);await p.releaseSurprisePreview('head_bedazzled','draft/head.webp');assert.deepEqual(p.deleted,[]);p.h.unmount();
});
test('cold hook returns the complete bundled default synchronously even before idle work',()=>{const p=harness();assert.equal(p.h.render(()=>p.useSurprisePreview('head_bedazzled')), 'bundled-default.webp');assert.equal(p.renders.length,0);p.h.unmount();});
test('hook never exposes partially rendered or undecoded portraits and ignores a previous frame',async()=>{
 const pending=deferred(),p=harness({decodePending:pending});const render=(frame='head_bedazzled')=>p.h.render(()=>p.useSurprisePreview(frame,'draft/face.jpg'));
 assert.equal(render(),undefined);await flush();assert.equal(render(),undefined);pending.resolve();await flush();assert.equal(render(),'draft/face.jpg');
 assert.equal(render('head_holo_crush'),undefined);await flush();assert.equal(render('head_holo_crush'),'draft/face.jpg');p.h.unmount();
});
test('supplied receiver portrait bypasses preview work; cancelled identity cannot publish late pixels',async()=>{
 const p=harness();assert.equal(p.h.render(()=>p.useSurprisePreview('head_bedazzled','photo','already-decoded.png')),'already-decoded.png');assert.equal(p.renders.length,0);p.h.unmount();
 const pending=deferred(),q=harness({decodePending:pending}),work=q.prepareSurprisePreview('head_bedazzled','draft/face.jpg');q.signOut();pending.resolve();await assert.rejects(work,/session_changed/);q.h.unmount();
});
test('retired historical frames retain a decoded photo without substituting a current frame',async()=>{
 const p=harness();assert.equal(await p.prepareSurprisePreview('bunny','archive/face.jpg'),'archive/face.jpg');assert.equal(p.renders.length,0);assert.equal(p.decoded[0][0].uri,'archive/face.jpg');p.h.unmount();
});
test('silent frame browsing does not composite a default/custom portrait; enabling playback prepares it only after idle',async()=>{
 const p=harness();p.h.render(()=>p.useSurprisePreview('head_bedazzled','photo',undefined,false));await flush();assert.equal(p.renders.length,0);
 p.h.render(()=>p.useSurprisePreview('head_bedazzled','photo',undefined,true));assert.equal(p.renders.length,0,'not in the render/entry frame');
 await flush();assert.equal(p.renders.length,0);assert.equal(p.decoded.length,1);p.h.unmount();
});
