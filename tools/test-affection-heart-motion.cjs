const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,clock}=require('./lifecycle-test-utils.cjs'),{motionHarness}=require('./motion-test-utils.cjs');
const math=load('apps/mobile/src/lib/affection-heart-motion.ts'),source={x:195,y:320},target={x:195,y:620};
const finite=p=>{for(const v of Object.values(p))assert.equal(Number.isFinite(v),true);assert.ok(p.opacity>=0&&p.opacity<=1);};
test('24 deterministic burst paths start at icon center, remain finite and finish within 1020ms',()=>{
 for(const width of [280,390,768])for(let i=0;i<24;i++){
  assert.equal(math.burstHeartPose(i,0,source,width).opacity,0);let first;
  for(let t=0;t<=1020;t++){const p=math.burstHeartPose(i,t,source,width);finite(p);if(!first&&p.opacity>0)first=p;}
  assert.ok(Math.hypot(first.x-source.x,first.y-source.y)<2);assert.equal(math.burstHeartPose(i,1020,source,width).opacity,0);
 }
 assert.equal(math.burstHeartPose(24,400,source,390).opacity,0);
 assert.equal(math.HEART_COLORS.length,5);
});
test('idle has bounded 20 reusable slots, keeps emitting over long sessions, extras never show until Receive',()=>{
 for(let t=0;t<=30000;t+=20){let count=0;for(let i=0;i<59;i++){const p=math.floatingHeartPose(i,t,source);finite(p);if(p.opacity>0){count++;assert.ok(p.y<source.y);}}
  assert.ok(count<=20);if(t<515)assert.equal(count,0);if(t>4600)assert.ok(count>=8,'steady loop has no empty gap');
 }
});
test('gather begins at actual idle poses, extras fly on curved paths into button center and all finish before pulse',()=>{
 for(const [width,height]of [[280,568],[390,844],[768,1024]])for(let i=0;i<59;i++){
  const p=math.gatheredHeartPose(i,0,5100,source,target,width,height);finite(p);
  if(i<20){const idle=math.floatingHeartPose(i,5100,source);if(idle.opacity>.08)assert.deepEqual(p,idle);else assert.equal(p.opacity,0);}
  let last;for(let t=0;t<1600;t++){const step=math.gatheredHeartPose(i,t,5100,source,target,width,height);finite(step);if(step.opacity>0)last=step;}
  if(i>=20)assert.ok(last,'every one of the 39 extra hearts becomes visible');
  if(last)assert.ok(Math.hypot(last.x-target.x,last.y-target.y)<3,'last visible pose reaches real button center');
  assert.equal(math.gatheredHeartPose(i,1600,5100,source,target,width,height).opacity,0);
 }
 assert.equal(math.HEART_COLLECT_MS,2180);assert.equal(math.collectButtonScale(0),1);assert.equal(math.collectButtonScale(2180),1);
 assert.ok(math.collectButtonScale(1620)<1);assert.ok(math.collectButtonScale(1850)>1);
 assert.equal(math.HEART_GATHER_COUNT,39);assert.equal(math.HEART_FLOAT_COUNT,20);
 assert.equal(math.HEART_GATHER_MS,1600);assert.equal(math.HEART_BUTTON_MS,580);
});
function renderer(){
 const h=hooks(),time=clock(),motion=motionHarness(h,time),complete=[];let reduced=false;
 const jsx=(type,props)=>({type,props});
 const api=load('apps/mobile/src/components/burrow/affection-heart-particles.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{absoluteFill:{position:'absolute'}}},
  '@shopify/react-native-skia':{Canvas:'Canvas',Group:'Group',Path:'Path',Skia:{Path:{MakeFromSVGString:p=>p}}},
  'react-native-reanimated':{...motion.reanimated,useReducedMotion:()=>reduced},'@/lib/affection-heart-motion':math,
 });
 const owner=hooks(),parent=motionHarness(owner,time),parentClock=owner.render(()=>parent.reanimated.useSharedValue(0));
 const props={active:true,receiving:false,collectionId:1,presentation:1,source,target,clock:parentClock,onComplete:id=>complete.push(id)};
 return{h,time,motion,parent,api,props,complete,reduce:v=>reduced=v,render:()=>h.render(()=>api.ReceiveHeartMotion(props))};
}
test('one floating clock freezes during gathering; every collection ID runs once; background and unmount revoke timers',()=>{
 const t=renderer();t.render();t.time.advance(1000);const floating=t.motion.values[0];assert.ok(floating.value>0);const before=floating.value;
 t.props.receiving=true;t.render();t.time.advance(100);assert.equal(floating.value,before);t.render();assert.equal(t.parent.timings.length,1);
 assert.equal(t.parent.timings[0].config.duration,2180);
 t.time.advance(2079);assert.deepEqual(t.complete,[]);t.time.advance(1);assert.deepEqual(t.complete,[1]);
 t.props.receiving=false;t.props.presentation++;t.render();assert.equal(floating.value,0);t.time.advance(800);assert.ok(floating.value>0);
 t.props.receiving=true;t.props.collectionId=2;t.render();t.props.active=false;t.render();t.time.advance(2000);assert.deepEqual(t.complete,[1]);
 t.h.unmount();assert.equal(t.time.timers.size,0);
});
test('reduced motion has no canvas/idle clock and completes each accepted group without waiting',()=>{
 const t=renderer();t.reduce(true);assert.equal(t.render(),null);assert.equal(t.time.timers.size,0);
 t.props.receiving=true;t.render();assert.deepEqual(t.complete,[1]);t.render();assert.deepEqual(t.complete,[1]);
 t.props.receiving=false;t.props.presentation++;t.render();t.props.receiving=true;t.props.collectionId=2;t.render();assert.deepEqual(t.complete,[1,2]);t.h.unmount();
});
test('shared renderer uses one touch-through Skia canvas, fixed paths, no IO, RN glyphs or particle timers',()=>{
 const t=renderer();const render=()=>t.h.render(()=>{const tree=t.api.BurstHeartCanvas({clock:{value:400}});return tree.type(tree.props);});
 let tree=render();tree.props.onLayout({nativeEvent:{layout:{width:360,height:190}}});tree=render();assert.equal(tree.props.pointerEvents,'none');
 const canvas=tree.props.children;assert.equal(canvas.type,'Canvas');assert.equal(canvas.props.children.length,24);
 for(const child of canvas.props.children){const particle=child.type(child.props);assert.equal(particle.type,'Group');assert.equal(particle.props.children.type,'Path');}
 const source=fs.readFileSync('apps/mobile/src/components/burrow/affection-heart-particles.tsx','utf8')+fs.readFileSync('apps/mobile/src/lib/affection-heart-motion.ts','utf8');
 assert.doesNotMatch(source,/fetch\(|setInterval\(|setTimeout\(|Math\.random\(|<Text|ForeignObject|ViewShot/);t.h.unmount();
});
test('receive keeps one fixed 59-heart pool, including 39 extras, without adding nodes at the tap',()=>{
 const t=renderer();
 const render=()=>t.h.render(()=>{const tree=t.api.ReceiveHeartMotion(t.props);return tree.type(tree.props);});
 let tree=render();tree.props.onLayout({nativeEvent:{layout:{width:390,height:844}}});tree=render();
 assert.equal(tree.props.children.type,'Canvas');assert.equal(tree.props.children.props.children.length,59);
 t.props.receiving=true;tree=render();assert.equal(tree.props.children.props.children.length,59);
 t.h.unmount();assert.equal(t.time.timers.size,0);
});
test('actual native Worklets transform captures initialized helpers, including gather range helper',()=>{
 const ts=require('typescript'),vm=require('node:vm'),path=require('node:path'),resolve=require('node:module').createRequire(path.resolve('apps/mobile/package.json'));
 const base=path.dirname(resolve.resolve('babel-preset-expo')),babel=require(require.resolve('@babel/core',{paths:[base]}));
 const filename=path.resolve('apps/mobile/src/lib/affection-heart-motion.ts'),source=fs.readFileSync(filename,'utf8');
 const transform=source=>{
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  const native=babel.transformSync(js,{filename,configFile:false,babelrc:false,plugins:[resolve.resolve('react-native-worklets/plugin'),require.resolve('@babel/plugin-transform-modules-commonjs',{paths:[base]})]}).code;
  const module={exports:{}};vm.runInNewContext(native,{module,exports:module.exports,console,global:{Error}});return module.exports;
 };
 const native=transform(source);
 for(const key of ['burstHeartPose','floatingHeartPose','gatheredHeartPose','collectButtonScale']){
  const closure=native[key].__closure;assert.ok(closure,'real plugin created native closure');
  for(const [name,value]of Object.entries(closure))assert.notEqual(value,undefined,key+' captures missing '+name);
 }
 assert.equal(typeof native.gatheredHeartPose.__closure.rangeWorklet,'function');
 const helper=source.match(/function rangeWorklet[^\n]+/)[0],old=source.replace(helper,'').replace('export function collectButtonScale',helper+'\nexport function collectButtonScale');
 let broken;try{broken=transform(old);}catch(error){assert.match(error.message,/Cannot access 'rangeWorklet' before initialization/);return;}
 assert.equal(broken.gatheredHeartPose.__closure.rangeWorklet,undefined,'pre-fix ordering reproduces missing native helper');
});

test('received hearts remain upright/double size; idle unchanged, gathering follows the same paths at half speed',()=>{
 const previous=require('./fixtures/affection-receive-motion-before-size.json');
 for(const row of previous.samples){
  const pose=row.kind==='float'?math.floatingHeartPose(row.i,row.clock,previous.source):math.gatheredHeartPose(row.i,row.clock*2,previous.floatClock,previous.source,previous.target,previous.width,previous.height);
  for(const field of ['x','y','opacity'])assert.equal(pose[field],row.pose[field],row.kind+' '+field+' retained');
  assert.equal(pose.size,2*row.pose.size);assert.equal(pose.angle,0);
 }
});
