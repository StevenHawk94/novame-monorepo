const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./lifecycle-test-utils.cjs');
const read=p=>fs.readFileSync(p,'utf8');
test('Android back opts out of the API35 predictive path so JS guards still receive Back',()=>{
 const config=JSON.parse(read('apps/mobile/app.json')).expo;
 assert.equal(config.android.predictiveBackGestureEnabled,false);
 assert.equal(config.ios.bundleIdentifier,'com.novame.app');
 const helper=JSON.parse(read('apps/mobile/modules/android-activity/expo-module.config.json'));
 assert.deepEqual(helper.platforms,['android']);assert.equal(helper.apple,undefined);
 const source=read('apps/mobile/modules/android-activity/android/src/main/java/com/burrow/androidactivity/AndroidActivityModule.kt');
 assert.match(source,/onActivityStopped[\s\S]*generation.incrementAndGet/);assert.match(source,/unregisterActivityLifecycleCallbacks/);
});
test('SVG package patch is Android-only, reports cache hits and rejects stale URI/duplicate completion',()=>{
 const json=JSON.parse(read('package.json')),patch=json.pnpm.patchedDependencies['react-native-svg@15.12.1'];
 const text=read(patch),files=[...text.matchAll(/^diff --git a\/(\S+) /gm)].map(m=>m[1]);
 assert.deepEqual(files,['android/src/main/java/com/horcrux/svg/ImageView.java']);
 assert.match(text,/doRender\(canvas, paint, bitmap, opacity\);\s*\n\+.*\n\+.*\n\+.*dispatchLoad/);
 assert.match(text,/!requestedUri.equals\(uriString\)/);assert.match(text,/requestedUri.equals\(loadedUri\)/);
 assert.match(text,/if \(dispatcher == null\) return/);
});
function bunny(platform,failSurface=false){
 const originals=[],surfaces=[],draws=[],data=[];const names=['tail','earLeft','earRight','body','head'];
 const api=load('apps/mobile/src/lib/prepared-bunny.ts',{
  'react-native':{Platform:{OS:platform},Image:{resolveAssetSource:id=>({uri:id})}},
  './bunny-variant-assets':{bunnyLayers:(key,variant)=>Object.fromEntries(names.map(n=>[n,key+':'+variant+':'+n]))},
  './burrow-outfit-assets':{},'./metro-asset-uri':{normalizeMetroAssetUri:x=>x},
  '@shopify/react-native-skia':{Skia:{
   Data:{fromURI:async uri=>{const v={uri,dispose(){this.disposed=true;}};data.push(v);return v;}},
   Paint:()=>({}),Image:{MakeImageFromEncoded:v=>{const im={key:v.uri,width:()=>1189,height:()=>1323,dispose(){this.disposed=true;}};originals.push(im);return im;}},
   Surface:{Make:(w,h)=>{if(failSurface)return null;const s={getCanvas:()=>({drawImageRect:(...v)=>draws.push(v)}),makeImageSnapshot:()=>({width:()=>w,height:()=>h}),dispose(){this.disposed=true;}};surfaces.push(s);return s;}},
  }},
 });return{api,originals,surfaces,draws,data};
}
test('Android textures are prepared once on CPU at a bounded size; original rig coordinates remain unchanged',async()=>{
 const h=bunny('android'),one=h.api.prepareBunny('default','pinky'),two=h.api.prepareBunny('default','pinky');
 assert.equal(one,two);const suite=await one;assert.equal(h.originals.length,5);assert.equal(h.surfaces.length,5);
 assert.ok(h.originals.every(i=>i.disposed));assert.ok(h.surfaces.every(i=>i.disposed));assert.ok(h.data.every(i=>i.disposed));
 for(const image of Object.values(suite)){assert.equal(image.width(),768);assert.equal(image.height(),855);}
 for(const call of h.draws){assert.deepEqual(JSON.parse(JSON.stringify(call[1])),{x:0,y:0,width:1189,height:1323});}
 assert.equal(await h.api.prepareBunny('default','pinky'),suite);
 const source=read('apps/mobile/src/components/burrow/outfit-bunny-native.tsx');assert.match(source,/sourceCanvas=\{x:0,y:0,width:1189,height:1323\}/);
 assert.match(source,/Platform\?\.OS==='android'\?'fill':'none'/);
});
test('iOS retains the exact original bunny images and Android allocation failure safely retains full-resolution art',async()=>{
 for(const platform of ['ios','android']){
  const h=bunny(platform,true),suite=await h.api.prepareBunny('default','biscuit');
  assert.equal(h.surfaces.length,0);assert.deepEqual(Object.values(suite),h.originals);
  assert.ok(h.originals.every(i=>!i.disposed));
 }
});
test('all 19 immutable Android food clips match the original time/geometry; final state is fully clipped',()=>{
 const m=load('apps/mobile/src/lib/garden-care-motion.ts');
 for(const action of ['carrot','leaf']){
  const clips=m.gardenFoodClips(action);assert.equal(clips.length,19);
  const duration=m.GARDEN_DURATION[action];
  for(let i=0;i<=18;i++)assert.equal(clips[i],m.gardenClipPath(action,i===18?duration:i*duration/18+.01));
  assert.equal(clips[18],'M0 0Z');assert.equal(m.gardenFoodClips(action),clips);
 }
 const source=read('apps/mobile/src/components/burrow/garden-care-interaction.tsx');
 assert.match(source,/Platform\?\.OS==='android'&&\(action==='carrot'\|\|action==='leaf'\)/);
 assert.match(source,/clipPath=\{`url\(#\$\{id\}-\$\{bite\}\)`\}/);assert.match(source,/if\(next!==previous\)runOnJS\(setBite\)\(next\)/);
 assert.match(source,/<FoodClip frame=\{frame\}/,'iOS keeps its existing path renderer');
});
test('Memories Android Back is above the full-width decorative title, with no iOS z-order change',()=>{
 const source=read('apps/mobile/src/components/burrow/couple-journal-screen.tsx');
 assert.match(source,/Platform.OS==='android'&&styles.androidBack/);
 assert.match(source,/androidBack:\{zIndex:1\}/);
});
test('Android seven Light slots leave silence and include native dispatch age, without changing iOS scheduling',()=>{
 const source=read('apps/mobile/modules/coin-haptics/android/src/main/java/com/burrow/coinhaptics/CoinHapticsModule.kt');
 assert.match(source,/longArrayOf\(0, 20\), intArrayOf\(0, 30\)/);
 assert.match(source,/900 \+ index \* 50/);assert.match(source,/currentAge = age \+ \(SystemClock.uptimeMillis\(\) - requestedAt\)/);
 assert.match(source,/currentAge >= 1200/);assert.match(source,/SystemClock.uptimeMillis\(\) - deadline < 50/);
});
test('native Android retained drawing keeps bounds/children and leaves iOS/old binaries on the existing content path',()=>{
 const calls=[],jsx=(type,props)=>({type,props});
 const platform={OS:'ios'},api=load('apps/mobile/src/components/ui/android-retained-content.tsx',{
  'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Platform:platform,StyleSheet:{create:x=>x}},
  expo:{requireNativeView:name=>{calls.push(name);return 'NativeScene';}},
 });
 const child={same:'mounted content'};assert.equal(api.AndroidRetainedContent({visible:false,children:child}),child);assert.deepEqual(calls,[]);
 platform.OS='android';const hidden=api.AndroidRetainedContent({visible:false,children:child});assert.equal(hidden.type,'NativeScene');assert.equal(hidden.props.drawContent,false);assert.equal(hidden.props.children,child);
 const visible=api.AndroidRetainedContent({visible:true,children:child});assert.equal(visible.type,hidden.type);assert.equal(visible.props.children,child);assert.deepEqual(calls,['BurrowAndroidScene']);
 const old=load('apps/mobile/src/components/ui/android-retained-content.tsx',{
  'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Platform:platform,StyleSheet:{create:x=>x}},expo:{requireNativeView:()=>{throw Error('old binary');}},
 });assert.equal(old.AndroidRetainedContent({visible:false,children:child}),child);
 const code=read('apps/mobile/modules/android-scene/android/src/main/java/com/burrow/androidscene/AndroidSceneModule.kt');
 assert.match(code,/if \(drawContent\) super.dispatchDraw\(canvas\)/);assert.match(code,/super.setVisibility\(if \(draw\) View.VISIBLE else View.INVISIBLE\)/);assert.match(code,/super.setVisibility\(if \(drawContent\) visibility else View.INVISIBLE\)/);assert.doesNotMatch(code,/View.GONE|removeAllViews|requestLayout\(/);
 assert.match(code,/clipChildren = false; clipToPadding = false/);
 assert.deepEqual(JSON.parse(read('apps/mobile/modules/android-scene/expo-module.config.json')).platforms,['android']);
});
