// Camera-only Surprise contract approved 2026-11-06; shared photo editors unchanged.
const {test}=require('node:test');const assert=require('node:assert/strict');
const {load,hooks,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
const jsx=(type,props,key)=>({type,props,key});
const nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
function harness(options={}){
  const h=hooks(),timer=clock(),listeners=[],saves=[],processed=[];let epoch=1,asks=0,reads=0,vibrations=0,settings=0,prepares=0,releases=0;const focusCleanups=new Set();
  let permission=options.permission??{granted:true,canAskAgain:true};
  const app={currentState:'active',addEventListener:(_,fn)=>{listeners.push(fn);return{remove(){const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);}};}};
  const request=async()=>{asks++;permission=options.request?await options.request:{granted:true,canAskAgain:true};return permission;};
  const get=async()=>{reads++;return permission;};
  const {SurpriseCamera}=load('apps/mobile/src/components/burrow/surprise-camera.tsx',{
    '@shopify/react-native-skia':{},'@/lib/surprise-frame-art':{},'@/lib/surprise-frame-sources':{},'@/lib/surprise-studio-frame':{cameraFrameLayout:()=>({width:0,height:0,left:0,top:0})},'./room-photo':{pickRoomPhoto:async()=>options.picked},'./photo-adjuster':{PhotoAdjuster:'PhotoAdjuster'},'@/lib/surprise-frame-assets':{SURPRISE_FRAME_OPTIONS:[{id:'santa',source:77}]},
    "./burrow-back-button":{BackIcon:'BackIcon',BurrowBackButton:'BackButton'},
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
    'react-native':{Platform:{OS:options.platform??'ios'},ActivityIndicator:'Spinner',AppState:app,Linking:{openSettings:async()=>{settings++;}},PanResponder:{create:()=>({panHandlers:{}})},Pressable:'Button',StyleSheet:{create:x=>x,absoluteFillObject:{}},Text:'Text',View:'View',useWindowDimensions:()=>({width:390,height:844})},
    'expo-router':{useFocusEffect:fn=>h.react.useEffect(()=>{const cleanup=fn();if(cleanup)focusCleanups.add(cleanup);return()=>{cleanup?.();focusCleanups.delete(cleanup);};},[fn])},
    'expo-file-system/legacy':{cacheDirectory:'cache/',deleteAsync:async()=>{}},
    'expo-camera':{CameraView:'Camera',useCameraPermissions:()=>[permission,request,get]},
    'expo-image-picker':{launchImageLibraryAsync:()=>options.pick??Promise.resolve({canceled:true})},
    '@/lib/speculative-preload':{stageSpeculativeJobs:jobs=>{const ids=jobs.map(job=>timer.globals.setTimeout(()=>job.run(),job.delayMs));return()=>ids.forEach(id=>timer.globals.clearTimeout(id));}},
    '@/lib/surprise-head-cutout':{prepareSurpriseHead:async()=>{prepares++;},releaseSurpriseHead:()=>{releases++;},cancelSurpriseHead:()=>{},surpriseHeadError:e=>String(e),cutoutSurpriseHead:(...args)=>{processed.push(args);return options.process??Promise.resolve({uri:'head.webp'});}},
    './burrow-image':{Image:'Image'},'./surprise-art':{SurpriseFrame:'Portrait'},
    '@/lib/session-lifecycle':{sessionEpoch:()=>epoch},'@/lib/surprise-photo-geometry':load('apps/mobile/src/lib/surprise-photo-geometry.ts'),
    '@/lib/surprise-frame-geometry.json':require('../apps/mobile/src/lib/surprise-frame-geometry.json'),
    '@/lib/surprise-capture-size':load('apps/mobile/src/lib/surprise-capture-size.ts'),
    '@/lib/haptics':{haptics:{medium:async()=>vibrations++}},'@/lib/async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},timer.globals),
    '@expo/vector-icons':{Feather:'Icon'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:34})},
  },{...timer.globals,__DEV__:false,performance});
  const render=()=>h.render(()=>SurpriseCamera({frame:'santa',studioFrame:options.studioFrame,onBack(){},onDone:async uri=>{saves.push(uri);if(options.save)await options.save;}}));
  const action=(tree,label)=>nodes(tree).find(n=>n.props?.accessibilityLabel===label||(label==='Back'&&n.type==='BackButton')||(label==='Allow camera access'&&n.props?.children?.props?.children===label)||(label==='Processing your photo'&&n.type==='Spinner')||(label==='Retry camera'&&n.props?.accessibilityLabel==='Retake photo'));
  const camera=tree=>nodes(tree).find(n=>n.type==='Camera');
  const ready=tree=>{const native=camera(tree);native.props.ref.current={takePictureAsync:options.capture??(()=>options.picture??Promise.resolve({uri:'captured.jpg',width:1200,height:2000})),...(options.sizes?{getAvailablePictureSizesAsync:()=>options.sizes}:{})};native.props.onCameraReady();};
  const state=value=>{app.currentState=value;listeners.slice().forEach(fn=>fn(value));};
  return {h,timer,render,action,camera,ready,state,saves,processed,asks:()=>asks,reads:()=>reads,vibrations:()=>vibrations,settings:()=>settings,
    changeAccount:()=>epoch++,prepares:()=>prepares,releases:()=>releases,blur:()=>focusCleanups.forEach(fn=>fn()),grant:()=>{permission={granted:true,canAskAgain:true};}};
}
test('camera back button shares the circular control and balances the flip action',()=>{
 const h=harness(),tree=h.render(),back=h.action(tree,'Back'),flip=h.action(tree,'Flip camera');
 assert.equal(back.type,'BackButton');assert.equal(back.props.light,true);assert.equal(back.props.style,undefined);
 const upload=h.action(tree,'Upload photo'),side=Object.assign({},...flip.props.style);
 assert.deepEqual(upload.props.style,flip.props.style);
 assert.equal(side.flex,1);assert.equal(side.minHeight,76);assert.equal(side.alignItems,'center');
 assert.equal(upload.props.children[1].props.style.textAlign,'center');h.h.unmount();
});
test('camera requests permission on entry once, then mounts a full-sized mirrored front preview before enabling shutter',async()=>{
  const prompt=deferred(),h=harness({permission:{granted:false,canAskAgain:true},request:prompt.promise});
  let tree=h.render();assert.equal(h.asks(),1);assert.equal(h.camera(tree),undefined);
  assert.ok(h.action(tree,'Allow camera access'));h.render();assert.equal(h.asks(),1);
  h.state('inactive');prompt.resolve({granted:true,canAskAgain:true});await flush();h.state('active');tree=h.render();
  const native=h.camera(tree);assert.equal(native.props.facing,'front');assert.equal(native.props.mirror,true);
  assert.equal(native.props.mode,'picture');assert.equal(native.props.active,true);
  assert.equal(h.action(tree,'Take selfie').props.disabled,true);
  h.ready(tree);tree=h.render();assert.equal(h.action(tree,'Take selfie').props.disabled,false);h.h.unmount();
});
test('permission denial exposes Settings; the photo library is available without camera permission',async()=>{
  const h=harness({permission:{granted:false,canAskAgain:false}});let tree=h.render();
  assert.equal(h.asks(),0);assert.equal(h.camera(tree),undefined);
  h.action(tree,'Allow camera access').props.onPress();await flush();assert.equal(h.settings(),1);
  assert.ok(h.action(tree,'Upload photo'));
  h.grant();tree=h.render();assert.equal(h.camera(tree).props.facing,'front');h.h.unmount();
});
test('shutter acknowledges immediately, keeps live camera until capture resolves, freezes photo while crop/save finish, then advances',async()=>{
  const picture=deferred(),crop=deferred(),save=deferred();const h=harness({picture:picture.promise,process:crop.promise,save:save.promise});
  let tree=h.render();h.ready(tree);tree=h.render();const press=h.action(tree,'Take selfie').props.onPress;press();press();tree=h.render();
  assert.equal(h.vibrations(),1);assert.ok(h.camera(tree),'do not unmount while the native capture is in flight');
  assert.ok(h.action(tree,'Processing your photo'));assert.equal(h.action(tree,'Take selfie').props.disabled,true);
  picture.resolve({uri:'frozen.jpg',width:1200,height:2000});await flush();tree=h.render();
  assert.equal(h.camera(tree),undefined);assert.equal(nodes(tree).find(n=>n.type==='Image').props.source.uri,'frozen.jpg');
  assert.ok(h.action(tree,'Processing your photo'));assert.deepEqual(h.saves,['frozen.jpg']);assert.equal(h.processed.length,0);
  await flush();assert.deepEqual(h.saves,['frozen.jpg']);
  tree=h.render();assert.ok(h.action(tree,'Processing your photo'));save.resolve();await flush();tree=h.render();
  assert.equal(h.action(tree,'Processing your photo'),undefined);h.h.unmount();
});
test('camera failure/8s startup timeout offers retry, and flip ignores readiness callbacks from the previous lens',()=>{
  const h=harness();let tree=h.render();const oldCamera=h.camera(tree);h.ready(tree);tree=h.render();
  h.action(tree,'Flip camera').props.onPress();tree=h.render();assert.equal(h.camera(tree).props.facing,'back');
  oldCamera.props.onCameraReady();tree=h.render();assert.equal(h.action(tree,'Take selfie').props.disabled,true);
  h.timer.advance(8000);tree=h.render();assert.equal(h.camera(tree),undefined);assert.ok(h.action(tree,'Retry camera'));
  h.action(tree,'Retry camera').props.onPress();tree=h.render();assert.ok(h.camera(tree));
  h.camera(tree).props.onMountError();tree=h.render();assert.ok(h.action(tree,'Retry camera'));h.h.unmount();
});
for(const cause of ['unmount','account','blur','background'])test('late capture cannot save after '+cause,async()=>{
  const picture=deferred(),h=harness({picture:picture.promise});let tree=h.render();h.ready(tree);tree=h.render();h.action(tree,'Take selfie').props.onPress();
  if(cause==='unmount')h.h.unmount();else if(cause==='account')h.changeAccount();else if(cause==='blur')h.blur();else h.state('background');
  picture.resolve({uri:'stale.jpg',width:1200,height:2000});await flush();assert.equal(h.saves.length,0);assert.equal(h.processed.length,0);
  if(cause!=='unmount')h.h.unmount();
});
test('background releases the camera, foreground mounts a fresh preview and refreshes Settings permission',async()=>{
  const h=harness();let tree=h.render();h.ready(tree);tree=h.render();const old=h.camera(tree);const reads=h.reads();
  h.state('background');tree=h.render();assert.equal(h.camera(tree),undefined);
  h.state('active');tree=h.render();assert.ok(h.camera(tree));assert.ok(h.reads()>reads);
  old.props.onCameraReady();tree=h.render();assert.equal(h.action(tree,'Take selfie').props.disabled,true);h.h.unmount();
});
test('failed frame composition keeps the frozen capture available for retake',async()=>{
 const save=deferred(),h=harness({save:save.promise});let tree=h.render();h.ready(tree);tree=h.render();
 h.action(tree,'Take selfie').props.onPress();await flush();save.reject(Error('decode_failed'));await flush();tree=h.render();
 assert.ok(h.action(tree,'Retake photo'));h.action(tree,'Retake photo').props.onPress();assert.ok(h.camera(h.render()));h.h.unmount();
});
test('a hung native capture times out and unlocks shutter retry instead of an infinite processing screen',async()=>{
  const h=harness({picture:deferred().promise});let tree=h.render();h.ready(tree);tree=h.render();h.action(tree,'Take selfie').props.onPress();h.render();
  h.timer.advance(10000);await flush();tree=h.render();assert.equal(h.action(tree,'Processing your photo'),undefined);
  assert.equal(h.action(tree,'Take selfie').props.disabled,false);assert.equal(h.saves.length,0);h.h.unmount();
});

test('Android lens switches retain one native CameraView and serialize flip/shutter until native ready',async()=>{
 const h=harness({platform:'android'});let tree=h.render();const key=h.camera(tree).key;h.ready(tree);tree=h.render();
 for(let i=0;i<10;i++){
  const old=h.camera(tree),flip=h.action(tree,'Flip camera').props.onPress;flip();flip();tree=h.render();
  assert.equal(h.camera(tree).key,key,'do not destroy a CameraX owner while binding the next lens');
  assert.equal(h.camera(tree).props.facing,i%2===0?'back':'front');assert.equal(h.action(tree,'Take selfie').props.disabled,true);
  old.props.onCameraReady();tree=h.render();assert.equal(h.action(tree,'Take selfie').props.disabled,true,'old lens callback cannot unlock shutter');
  h.ready(tree);tree=h.render();assert.equal(h.action(tree,'Take selfie').props.disabled,false);
 }
 h.action(tree,'Take selfie').props.onPress();await flush();assert.deepEqual(h.saves,['captured.jpg']);h.h.unmount();
});

test('Android same-frame shutter then flip cannot rebind a lens while native capture is in flight',async()=>{
 const picture=deferred(),h=harness({platform:'android',picture:picture.promise});let tree=h.render();h.ready(tree);tree=h.render();
 const flip=h.action(tree,'Flip camera').props.onPress;h.action(tree,'Take selfie').props.onPress();flip();tree=h.render();
 assert.equal(h.camera(tree).props.facing,'front');assert.equal(h.action(tree,'Take selfie').props.disabled,true);
 picture.resolve({uri:'same-lens.jpg',width:1200,height:2000});await flush();assert.deepEqual(h.saves,['same-lens.jpg']);h.h.unmount();
});
test('photo library respects the session before handing an image to the framer',async()=>{
 const picked=deferred(),h=harness({picked:picked.promise});const tree=h.render();h.action(tree,'Upload photo').props.onPress();
 h.changeAccount();picked.resolve({uri:'stale.jpg'});await flush();assert.deepEqual(h.saves,[]);h.h.unmount();
});
test('capture preset uses a supported moderate resolution without lowering to VGA',()=>{
 const {surpriseCaptureSize:choose}=load('apps/mobile/src/lib/surprise-capture-size.ts');
 assert.equal(choose(['Photo','High','3840x2160','1920x1080','1280x720','640x480']),'1280x720');
 assert.equal(choose(['4000x3000','1600x1200','1280x960','1024x768']),'1024x768');
 assert.equal(choose(['4000x3000','1920x1080']),'1920x1080');
 assert.equal(choose(['Medium','640x480','garbage']),undefined);
});
test('camera chooses a preset before shutter readiness; stale lens size cannot overwrite a flipped camera',async()=>{
 const sizes=deferred(),h=harness({sizes:sizes.promise});let tree=h.render();h.ready(tree);tree=h.render();
 assert.equal(h.action(tree,'Take selfie').props.disabled,true);
 sizes.resolve(['3840x2160','1280x720']);await flush();tree=h.render();
 assert.equal(h.camera(tree).props.pictureSize,'1280x720');assert.equal(h.action(tree,'Take selfie').props.disabled,false);
 h.action(tree,'Flip camera').props.onPress();tree=h.render();assert.equal(h.camera(tree).props.pictureSize,undefined);
 h.h.unmount();
});

test('Studio issues one haptic and saves one file when the first iOS exposure is definitively refused',async()=>{
 let attempts=0;
 const h=harness({studioFrame:{id:'F-08'},capture:async()=>{
   if(++attempts===1)throw Error('Image could not be captured');
   return {uri:'second-exposure.jpg',width:1200,height:2000};
 }});
 let tree=h.render();h.ready(tree);tree=h.render();h.action(tree,'Take selfie').props.onPress();
 await flush();h.timer.advance(300);await flush();
 assert.equal(attempts,2);assert.equal(h.vibrations(),1);assert.deepEqual(h.saves,['second-exposure.jpg']);h.h.unmount();
});
