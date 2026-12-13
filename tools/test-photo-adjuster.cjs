const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
const geometry=load('apps/mobile/src/lib/photo-adjustment.ts');
const jsx=(type,props)=>({type,props}),nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
function editor({width=390,height=844,aspect=1,decoration,confirm=async()=>{},platform='ios'}={}){
 const h=hooks(),gestures=[],busy=[];let cancelled=0;
 const make=()=>{const g={};for(const key of ['maxPointers','enabled'])g[key]=()=>g;for(const key of ['onStart','onBegin','onUpdate','onFinalize'])g[key]=fn=>{g[key+'Callback']=fn;return g;};gestures.push(g);return g;};
 const {PhotoAdjuster}=load('apps/mobile/src/components/burrow/photo-adjuster.tsx',{
 react:{...h.react,useId:()=>'qa'},'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Platform:{OS:platform},Text:'Text',TextInput:'Input',Pressable:'Button',View:'View',StyleSheet:{create:x=>x,absoluteFill:{}}},
 'react-native-gesture-handler':{GestureHandlerRootView:'NativeGestureRoot',GestureDetector:'Gesture',Gesture:{Pan:make,Pinch:make,Simultaneous:(...all)=>all}},
 'react-native-reanimated':{__esModule:true,default:{createAnimatedComponent:x=>x,View:'Animated'},useAnimatedProps:fn=>({read:fn}),useAnimatedStyle:fn=>({read:fn}),useSharedValue:v=>{const ref=h.react.useRef();return ref.current??(ref.current={value:v});}},
 'react-native-svg':{__esModule:true,default:'Svg',Defs:'Defs',ClipPath:'Clip',G:'G',Image:'Photo',Path:'Path',Rect:'Rect'},
 'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:20})},'@expo/vector-icons':{Feather:'Icon'},'@/lib/app-viewport':{useAppViewport:()=>({width,height})},
 '@/lib/photo-adjustment':geometry,'./burrow-back-button':{BurrowBackButton:'Back'},'./burrow-image':{Image:'Costume'}});
 const render=()=>nodes(h.render(()=>PhotoAdjuster({asset:{uri:'source',width:1200,height:800},aspect,decoration,onCancel:()=>cancelled++,onConfirm:confirm,onBusyChange:v=>busy.push(v)})));
 return{h,render,gestures,busy,cancelled:()=>cancelled};
}
test('Android editor owns a native gesture root inside Modal and embedded hosts; iOS keeps its original View',()=>{
 for(const platform of ['android','ios']){const e=editor({platform}),tree=e.render();assert.equal(tree[0].type,platform==='android'?'NativeGestureRoot':'View');if(platform==='android')assert.equal(tree[0].props.unstable_forceActive,true);e.h.unmount();}
});
for(const [width,height]of [[320,568],[390,844],[428,926]])test(`${width}x${height}: shared editor centers stage/controls and reserves Save without overflow`,()=>{
 const e=editor({width,height,aspect:201/290}),tree=e.render(),stage=tree.find(n=>n.props?.testID==='photo-adjustment-stage').props.style;
 assert.ok(stage.width<=width-32);assert.ok(stage.height<=height-44-20-365);assert.equal(stage.alignSelf,'center');
 assert.equal(tree.filter(n=>n.props?.accessibilityLabel==='Save adjusted photo').length,1);assert.ok(tree.some(n=>n.props?.accessibilityLabel==='Zoom out'));
 const rect=tree.find(n=>n.type==='Rect'&&n.props.x!==undefined).props;assert.ok(Math.abs(rect.width/rect.height-201/290)<1e-12);assert.equal((stage.width-rect.width)/2,rect.x);e.h.unmount();
});
test('zoom below 1, gesture offsets, rotation and save use the exact displayed matrix; double taps and disk retry are safe',async()=>{
 const pending=deferred(),saved=[],e=editor({confirm:crop=>{saved.push(crop);return pending.promise;}});let tree=e.render();
 const press=label=>tree.find(n=>n.props?.accessibilityLabel===label).props.onPress();
 press('Zoom out');press('Zoom out');press('Zoom out');
 const pan=e.gestures[0];pan.onStartCallback({translationX:0,translationY:0});pan.onUpdateCallback({numberOfPointers:1,translationX:20,translationY:10});
 const save=tree.find(n=>n.props?.accessibilityLabel==='Save adjusted photo');save.props.onPress();save.props.onPress();
 assert.equal(saved.length,1);assert.ok(saved[0].width>1200||saved[0].height>800);assert.ok(saved[0].originX<0||saved[0].originY<0);
 const group=tree.find(n=>n.type==='G'&&n.props.animatedProps),matrix=group.props.animatedProps.read().matrix;
 const stage=tree.find(n=>n.props?.testID==='photo-adjustment-stage').props.style;
 assert.ok(Math.abs((tree.find(n=>n.type==='Rect'&&n.props.x!==undefined).props.x-matrix[4])/matrix[0]-saved[0].originX)<1e-9,'display and saved crop share origin');
 tree=e.render();assert.equal(tree.find(n=>n.props?.accessibilityLabel==='Zoom in').props.disabled,true);assert.deepEqual(e.busy,[true]);
 pending.reject(Error('disk_full'));await flush();tree=e.render();assert.ok(tree.some(n=>n.props?.accessibilityRole==='alert'));assert.equal(tree.find(n=>n.props?.accessibilityLabel==='Save adjusted photo').props.disabled,false);
 assert.deepEqual(e.busy,[true,false]);const rotate=tree.find(n=>nodes(n.props.children).some(c=>c.props?.children==='Rotate')&&n.type==='Button');rotate.props.onPress();tree=e.render();
 tree.find(n=>n.props?.accessibilityLabel==='Save adjusted photo').props.onPress();assert.equal(saved[1].rotation,90);await flush();e.h.unmount();
});
test('all rotations and intentional borders retain ratio and nonempty image intersection',()=>{
 for(const rotation of [0,90,180,270])for(const aspect of [1,201/290,1.7])for(const z of [-10,.25,.6,1,4,20]){
 const g=geometry.adjustedPhotoGeometry(1200,800,200,200/aspect,z,1e6,-1e6,rotation),c=g.crop;
 assert.ok(g.zoom>=g.minimum&&g.zoom<=4);assert.ok(Math.abs(c.width/c.height-aspect)<1e-12);assert.ok(c.originX<g.sourceWidth&&c.originX+c.width>0);assert.ok(c.originY<g.sourceHeight&&c.originY+c.height>0);
 }
});
test('bounded CPU export preserves JPEG dimensions, quality and letterbox; regular crops keep native original path',async()=>{
 const ops=[],writes=[],native=[];let disposed=0;
 const canvas=Object.fromEntries(['clear','scale','translate','rotate','drawImageRect'].map(k=>[k,(...a)=>ops.push([k,...a])]));
 const surface={getCanvas:()=>canvas,flush(){},makeImageSnapshot:()=>({encodeToBase64:(...a)=>{ops.push(['encode',...a]);return'JPEG';},dispose(){disposed++;}}),dispose(){disposed++;}};
 const {renderPhotoAdjustment}=load('apps/mobile/src/lib/render-photo-adjustment.ts',{
 'expo-image-manipulator':{SaveFormat:{JPEG:'jpeg'},manipulateAsync:(...a)=>{native.push(a);return'fast';}},'expo-crypto':{randomUUID:()=> 'qa'},
 'expo-file-system/legacy':{cacheDirectory:'file:///cache/',EncodingType:{Base64:'base64'},writeAsStringAsync:async(...a)=>writes.push(a)},'./photo-adjustment':geometry,
 '@shopify/react-native-skia':{ImageFormat:{JPEG:'jpeg'},Skia:{Data:{fromURI:async()=>({})},Image:{MakeImageFromEncoded:()=>({width:()=>1200,height:()=>800,dispose(){disposed++;}})},Surface:{Make:(w,h)=>{ops.push(['surface',w,h]);return surface;}},Paint:()=>({dispose(){disposed++;}}),Color:x=>x,XYWHRect:(...a)=>a}}});
 assert.equal(await renderPhotoAdjustment({uri:'source',width:1200,height:800},{originX:100,originY:100,width:600,height:600},{width:512},.8),'fast');assert.equal(native.length,1);
 const r=await renderPhotoAdjustment({uri:'source',width:1200,height:800},{originX:-100,originY:-50,width:1000,height:1400,rotation:90},{width:603,height:870},.8,true);
 assert.equal(r.width,603);assert.equal(r.height,870);assert.equal(r.base64,'JPEG');assert.ok(ops.some(a=>a[0]==='clear'&&a[1]===geometry.PHOTO_LETTERBOX));assert.ok(ops.some(a=>a[0]==='rotate'&&a[1]===90));assert.deepEqual(ops.find(a=>a[0]==='encode'),['encode','jpeg',80]);assert.equal(disposed,4);assert.equal(writes.length,1);
 await assert.rejects(renderPhotoAdjustment({uri:'source',width:1200,height:800},{originX:NaN,originY:0,width:100,height:100},{width:512},.8));
});

test('Surprise canvas-space cutout is not translated a second time; plushie local masks keep hole origin',()=>{
 const decoration={source:7,canvasWidth:512,canvasHeight:512,bounds:[160,170,350,350],path:'M160 170L350 350Z',pathSpace:'canvas'};const e=editor({decoration}),tree=e.render(),path=tree.find(n=>n.type==='Path');
 const stage=tree.find(n=>n.props?.testID==='photo-adjustment-stage').props.style,scale=Math.min(stage.width/512,stage.height/512),left=(stage.width-512*scale)/2,top=(stage.height-512*scale)/2;
 assert.equal(path.props.transform,`translate(${left} ${top}) scale(${scale})`);e.h.unmount();
 const local=editor({decoration:{...decoration,pathSpace:undefined}}),localPath=local.render().find(n=>n.type==='Path');assert.equal(localPath.props.transform,`translate(${left+160*scale} ${top+170*scale}) scale(${scale})`);local.h.unmount();
});

test('compiled native SVG mapper directly subscribes zoom and both pan values, rather than hiding them in a helper closure',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
 const local={paths:[path.resolve('apps/mobile')]},r=createRequire(require.resolve('babel-preset-expo',local)),source=fs.readFileSync('apps/mobile/src/components/burrow/photo-adjuster.tsx','utf8');
 const mapper=source.slice(source.indexOf(' const props=useAnimatedProps'),source.indexOf(' const label=useAnimatedProps'));
 const input=`let captured; function useAnimatedProps(f){captured=f;} const asset={width:1200,height:800},vw=200,vh=200,cx=100,cy=100,rotation=0,zoom={value:1},x={value:0},y={value:0}; function geometry(){} function adjustedPhotoGeometry(){};${mapper};globalThis.result=captured;`;
 const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'burrow-mapper-')),file=path.join(temp,'mapper-check.js');fs.writeFileSync(file,input);
 const {code}=r('@babel/core').transformSync(input,{filename:file,configFile:false,babelrc:false,plugins:[require.resolve('react-native-worklets/plugin',local)]});
 fs.rmSync(temp,{recursive:true});const context={global:{Error}};vm.runInNewContext(code,context);const c=context.result.__closure;
 for(const key of ['zoom','x','y'])assert.equal(typeof c[key]?.value,'number',key+' must be a directly tracked SharedValue');
});
