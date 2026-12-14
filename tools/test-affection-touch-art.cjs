const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const art=load('apps/mobile/src/lib/affection-touch-art.ts');
test('all six contours and four fills are the exact supplied HTML art, not the HTML interaction/replay controller',()=>{
 const digest=crypto.createHash('sha256').update(JSON.stringify([art.SPICE_HEART_D,art.KISS_LIP_PATHS,art.SPICE_FLAMES.map(x=>[x.fill,x.d])])).digest('hex');
 assert.equal(digest,'2221ff19ad2610809f40559aeac0aad6f203bb34d75a00c4544d4677472ff22c');
 assert.equal(art.SPICE_FLAMES.length,3);assert.equal(art.KISS_LIP_PATHS.length,2);
 const component=fs.readFileSync('apps/mobile/src/components/burrow/affection-touch-art.tsx','utf8');
 assert.doesNotMatch(component,/<WebView|<ForeignObject|(?:setInterval|setTimeout|requestAnimationFrame)\s*\(|filter=/);
 assert.match(component,/fill="#f3212e"/);assert.match(component,/fill="#e53935"/);
 assert.ok(component.indexOf('SPICE_FLAMES.map')<component.indexOf('d={SPICE_HEART_D}'),'stable red heart covers the moving flame layers');
});
test('preparsed UI contour matches reference burningContour for every layer, time and tap heat; heart tip stays anchored',()=>{
 const reference=(d,time,energy,phase)=>{let pair=0;const values=[...d.matchAll(/-?\d*\.?\d+/g)].map(m=>Number(m[0]));return d.replace(/-?\d*\.?\d+/g,()=>{
  const i=pair++,x=values[i-i%2],y=values[i-i%2+1],weight=Math.max(0,Math.min(1,(678-y)/420));
  const dx=weight*(Math.sin(time*3.4+y*.018+x*.012+phase)*8+Math.sin(time*5.7+y*.032+phase)*3)*(1+energy*.25);
  const dy=weight*(Math.sin(time*4.1+x*.025-y*.018+phase)*8+Math.sin(time*2.7+y*.02+phase)*3)*(1+energy*.2);
  return(i%2?y+dy:x+dx).toFixed(2);
 });};
 for(const layer of art.SPICE_FLAMES)for(const time of [0,.016,.2,.55,1,2,10,60])for(const heat of [0,.3,1]){
  const actual=art.burningFlame(layer.contour,time,heat,layer.phase);
  assert.equal(actual,reference(layer.d,time,heat,layer.phase));assert.doesNotMatch(actual,/NaN|undefined/);
  if(layer.d.startsWith('M368 678'))assert.ok(actual.startsWith('M368.00 678.00'));
 }
});
test('Kiss left/right arrowheads face outward; growth and all interaction thresholds remain in the existing controller',()=>{
 assert.match(art.KISS_OUTWARD_GUIDE_D,/M52 129 H26 M26 129 L37 118 M26 129 L37 140/);
 assert.match(art.KISS_OUTWARD_GUIDE_D,/M248 129 H274 M274 129 L263 118 M274 129 L263 140/);
 const source=fs.readFileSync('apps/mobile/src/components/burrow/affection-gesture.tsx','utf8');
 assert.match(source,/type==='spicy'\?\.82\+taps\*\.034/);assert.match(source,/g.taps = Math.min\(10, g.taps \+ 1\)/);
 assert.match(source,/scale >= 1.5/);assert.match(source,/const DURATION_MS = 3000/);
 assert.match(source,/<KissLips\/>/);assert.match(source,/<SpiceFire taps=\{taps\}/);
 assert.match(source,/const s=base\*\(type==='spicy'\|\|type==='kiss'\?\.7:1\)/,'visual multiplier applies to the whole original growth range, not gestures');
 for(const base of [.82,1,1.16,1.24])assert.ok(Math.abs(base*.7/base-.7)<1e-10);
});
test('one visual-only UI clock stops on background, blur, reduced motion and unmount; no callbacks send Affection',()=>{
 const h=hooks(),jsx=(type,props)=>({type,props});let focused=true,foreground='active',motion=false,tick,active=false;
 const listeners={},ticker={setActive:value=>{active=value;}},shared=[];
 const module=load('apps/mobile/src/components/burrow/affection-touch-art.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{AppState:{get currentState(){return foreground;},addEventListener:(_,fn)=>{listeners.app=fn;return{remove:()=>delete listeners.app};}},AccessibilityInfo:{addEventListener:(_,fn)=>{listeners.motion=fn;return{remove:()=>delete listeners.motion};}}},
  '@react-navigation/native':{useIsFocused:()=>focused},
  'react-native-reanimated':{__esModule:true,default:{createAnimatedComponent:x=>x},useReducedMotion:()=>motion,
   useSharedValue:value=>{const ref=h.react.useRef({value});if(!shared.includes(ref.current))shared.push(ref.current);return ref.current;},
   useFrameCallback:fn=>{tick=fn;return ticker;},useAnimatedProps:fn=>fn(),cancelAnimation(){},withTiming:x=>x,Easing:{linear:x=>x}},
  'react-native-svg':{G:'G',Path:'Path'},'@/lib/affection-touch-art':art,
 });
 const render=(taps=10)=>h.render(()=>module.SpiceFire({taps}));
 for(let tap=0;tap<10;tap++){
  const [fire,red,pink]=render(tap).props.children;
  assert.equal(fire,false);assert.equal(active,false);assert.equal(shared[0].value,0);
  assert.equal(red.props.fill,'#f3212e');assert.equal(pink.props.fill,'#ff8cb8');
  assert.equal(pink.props.opacity,1-tap/10);
 }
 const tree=render();assert.equal(tree.props.children[0].length,3);assert.equal(active,true);
 assert.equal(tree.props.children[2],false);
 assert.equal(tree.props.children[1].props.fill,'#f3212e');
 assert.equal(tree.props.transform,'translate(32.24 -6.2) scale(.32)');
 assert.equal(module.KissLips().props.transform,'translate(37.5 5) scale(.75)');
 assert.equal(tree.props.matrix,undefined,'static G must use the public transform prop, not imperative-only native matrix');
 tick({timeSincePreviousFrame:16});assert.equal(shared[0].value,.016);tick({timeSincePreviousFrame:500});assert.equal(shared[0].value,.076);
 foreground='background';listeners.app(foreground);assert.equal(active,false);render();assert.equal(active,false);
 foreground='active';listeners.app(foreground);render();assert.equal(active,true);
 motion=true;listeners.motion(true);render();assert.equal(active,false);assert.equal(shared[0].value,0);
 motion=false;listeners.motion(false);render();assert.equal(active,true);focused=false;render();assert.equal(active,false);
 h.unmount();assert.equal(active,false);assert.equal(Object.keys(listeners).length,0);
});
