const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const jsx=(type,props)=>({type,props});
function renderer(){
 const h=hooks();let viewport={width:390,height:844};
 const api=load('apps/mobile/src/components/burrow/affection-background.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{View:'View',StyleSheet:{create:x=>x,absoluteFillObject:{position:'absolute',left:0,right:0,top:0,bottom:0}},
   Image:{resolveAssetSource:()=>({width:841,height:1870})}},
  '@/lib/app-viewport':{useAppViewport:()=>viewport},'@/lib/burrow-art-assets':{BURROW_BACKGROUNDS:{affectionSend:7}},
  './burrow-image':{Image:'Image'},
 });
 return {api,render:()=>h.render(()=>api.AffectionBackground()),resize:(width,height)=>viewport={width,height}};
}
test('background top and full cover stay fixed across phone/tablet/short/wide viewports, with no aspect distortion',()=>{
 const {api}=renderer();
 for(const [w,h]of [[390,844],[428,926],[360,640],[411,866],[520,1155],[844,390]]){
  const f=api.affectionBackgroundFrame(w,h);
  assert.equal(f.top,0);assert.ok(f.width>=w-1e-8);assert.ok(f.height>=h-1e-8);
  assert.ok(Math.abs(f.width/f.height-841/1870)<1e-10);
  assert.ok(Math.abs(f.left+f.width/2-w/2)<1e-8);
 }
});
test('cold URI and warm decoded ref use the same explicit image rectangle with no internal cover crop',()=>{
 const t=renderer();const first=t.render(),image=first.props.children;
 assert.equal(first.props.pointerEvents,'none');assert.equal(first.props.accessible,false);assert.equal(first.props.style.overflow,'hidden');
 assert.equal(image.props.source,7);assert.equal(image.props.contentFit,'fill');assert.equal(image.props.accessible,false);
 assert.equal(image.props.contentPosition,undefined,'native top/center alignment must not own cropping');
 const frame=image.props.style[1];
 let decoded;
 const wrapper=load('apps/mobile/src/components/burrow/burrow-image.tsx',{
  react:{useEffect(){},useMemo:calculate=>calculate()},'react/jsx-runtime':{jsx,jsxs:jsx},'expo-image':{Image:'ExpoImage'},
  'react-native':{Image:{resolveAssetSource:()=>({uri:'file:///hearts.webp',width:841,height:1870})}},
  '@/lib/use-r2-asset-revision':{useR2AssetRevision(){}},'@/lib/android-r2-file-cache':{},'@/lib/download-queue':{},
  '@/lib/metro-asset-uri':{normalizeMetroAssetUri:v=>v},'@/lib/prepared-burrow-images':{preparedBurrowImage:()=>decoded},
 });
 const cold=wrapper.Image(image.props);decoded={width:720,height:1600};const warm=wrapper.Image(image.props);
 assert.equal(cold.props.source,7);assert.equal(warm.props.source,decoded,'exercise the real late decoded-ref switch');
 assert.equal(cold.props.contentFit,'fill');assert.equal(warm.props.contentFit,'fill');
 assert.deepEqual(cold.props.style,warm.props.style,'both real source paths keep the identical frame');
 assert.deepEqual(t.render().props.children.props.style[1],frame,'ordinary parent data/status updates retain geometry');
 t.resize(428,926);const resized=t.render().props.children.props.style[1];
 assert.equal(resized.top,0);assert.ok(resized.height>=926);assert.equal(resized.left+resized.width/2,214);
});
test('all Affection entry/detail/limit states share the fixed background; no global decoder or gesture/copy replacement',()=>{
 for(const file of ['affection-hub.tsx','affection-detail-screen.tsx','affection-limit-screen.tsx']){
  const s=fs.readFileSync('apps/mobile/src/components/burrow/'+file,'utf8');
  assert.match(s,/<AffectionBackground\/>/);assert.doesNotMatch(s,/contentPosition="top"|BURROW_BACKGROUNDS\.affectionSend/);
 }
 const s=fs.readFileSync('apps/mobile/src/components/burrow/affection-background.tsx','utf8');
 assert.match(s,/useAppViewport/);assert.match(s,/NativeImage\.resolveAssetSource/);
 assert.doesNotMatch(s,/setState|useEffect|setTimeout|prepareBurrowImage|fetch\(|Animated|withTiming/);
});
