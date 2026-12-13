const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks}=require('./lifecycle-test-utils.cjs');const jsx=(type,props)=>({type,props}),nodes=x=>Array.isArray(x)?x.flatMap(nodes):x&&typeof x==='object'?[x,...nodes(x.props?.children)]:[];
function harness(platform='android'){
 const h=hooks(),api=load('apps/mobile/src/lib/android-page-back.ts'),exit=load('apps/mobile/src/lib/retained-tab-layers.ts');let pan,focus=true,blocked=false,calls=0,options={presentation:'transparentModal',animation:'slide_from_right',gestureEnabled:true},routes=[{key:'menu'},{key:'detail'}],frame;
 const shared=[],changes=[];let sharedIndex=0;
 const make=()=>{pan={};for(const k of ['enabled','activeOffsetX','failOffsetY','maxPointers'])pan[k]=v=>{pan[k+'Value']=v;return pan;};for(const k of ['onStart','onUpdate','onEnd','onFinalize'])pan[k]=fn=>{pan[k+'Callback']=fn;return pan;};return pan;};
 const navigation={isFocused:()=>focus,addListener:()=>()=>{},getState:()=>({routes,index:routes.length-1}),setOptions:v=>{changes.push(v);options={...options,...v};}};
 const {androidInteractiveScreenLayout}=load('apps/mobile/src/components/main/android-interactive-card.tsx',{
 react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{Platform:{OS:platform},StyleSheet:{create:x=>x},View:'View'},'@react-navigation/native':{useIsFocused:()=>focus},
 'react-native-gesture-handler':{GestureDetector:'Gesture',Gesture:{Pan:make}},'react-native-reanimated':{__esModule:true,default:{View:'Animated'},cancelAnimation(){},runOnJS:f=>f,useSharedValue:v=>{const r=h.react.useRef();if(!r.current){r.current={value:v};shared.push(r.current);}return r.current;},useAnimatedStyle:f=>({read:f}),withTiming:(v,_config,done)=>{if(done)frame=()=>done(true);return v;}},
 '@/lib/android-page-back':api,'@/lib/overlay-presence':{useOverlayPresent:()=>blocked},'@/lib/app-viewport':{useAppViewport:()=>({width:400})},'@/lib/retained-tab-layers':exit,'@/lib/ui-work-priority':{uiWorkPriority:{transition(){}}},'@/components/ui/android-retained-content':{AndroidRetainedContent:'Retained'}
 },{requestAnimationFrame:f=>{frame=f;},queueMicrotask:f=>f()});
 const unregister=api.registerAndroidPageBack('detail',()=>{calls++;routes=routes.filter(r=>r.key!=='detail');});
 // React mounts the Android-only wrapper as a separate component.
 const render=()=>h.render(()=>{const wrapper=androidInteractiveScreenLayout({children:'actual page',route:{key:'detail'},navigation,options});return typeof wrapper.type==='function'?wrapper.type(wrapper.props):wrapper;});
 return{h,api,render,shared,changes,pan:()=>pan,frame:()=>{const f=frame;frame=null;f?.();},calls:()=>calls,setBlocked:v=>blocked=v,setFocus:v=>focus=v,setOptions:v=>options={...options,...v},unregister};
}
test('Android edge follows actual page, reverses without navigation and commits one original callback',()=>{
 const e=harness();e.render();e.render();let pan=e.pan();assert.equal(pan.enabledValue,true);assert.deepEqual([...pan.failOffsetYValue],[-12,12]);assert.equal(pan.maxPointersValue,1);
 pan.onStartCallback();pan.onUpdateCallback({translationX:160});assert.equal(e.shared[0].value,160);pan.onUpdateCallback({translationX:20});assert.equal(e.shared[0].value,20);pan.onEndCallback({translationX:20,velocityX:0});assert.equal(e.shared[0].value,0);assert.equal(e.calls(),0);e.frame();
 pan.onStartCallback();pan.onUpdateCallback({translationX:200});pan.onEndCallback({translationX:200,velocityX:500});assert.equal(e.shared[0].value,400);e.frame();assert.equal(e.calls(),0);assert.equal(e.changes.at(-1).animation,'none');e.frame();assert.equal(e.calls(),1);e.h.unmount();e.unregister();
});
test('overlays, stale focus and protected guards prevent commit; disabled sheets/tabs never receive edge host',()=>{
 for(const mode of ['overlay','unfocused','guard','sheet','tab']){const e=harness();e.render();if(mode==='overlay')e.setBlocked(true);if(mode==='unfocused')e.setFocus(false);if(mode==='guard')e.api.registerAndroidPageBackGuard('detail',false);if(mode==='sheet')e.setOptions({animation:'slide_from_bottom'});if(mode==='tab')e.setOptions({animation:'none'});
 const tree=e.render();if(mode==='unfocused'){assert.equal(tree.props.pointerEvents,'none');assert.equal(tree.props.importantForAccessibility,'no-hide-descendants');}if(mode==='sheet'||mode==='tab')assert.equal(nodes(tree).some(n=>n.type==='Gesture'),false);else assert.equal(e.pan().enabledValue,false);assert.equal(e.calls(),0);e.h.unmount();e.unregister();}
});
test('iOS returns untouched children and never installs an Android gesture',()=>{const e=harness('ios'),tree=e.render();assert.equal(tree.props.children,'actual page');assert.equal(e.pan(),undefined);e.h.unmount();e.unregister();});
test('one Android exit per gesture and no delayed pop after losing focus or back permission',()=>{
 for(const mode of ['double','covered','guard','refocus','interrupted']){
  const e=harness();e.render();e.render();const pan=e.pan();
  pan.onStartCallback();pan.onUpdateCallback({translationX:210});pan.onEndCallback({translationX:210,velocityX:500});
  pan.onStartCallback();pan.onUpdateCallback({translationX:25});assert.equal(e.shared[0].value,400);
  if(mode==='refocus'){e.setFocus(false);e.render();e.setFocus(true);e.render();}
  e.frame();
  if(mode==='covered'){e.setFocus(false);e.render();}
  if(mode==='interrupted'){
   e.setFocus(false);e.render();e.setFocus(true);e.render();
   assert.equal(e.changes.at(-1).animation,'slide_from_right');
  }
  if(mode==='guard')e.api.registerAndroidPageBackGuard('detail',false);
  e.frame();assert.equal(e.calls(),mode==='double'?1:0,mode);
  if(mode!=='double')assert.equal(e.shared[0].value,0,mode);
  e.h.unmount();e.unregister();
 }
});
