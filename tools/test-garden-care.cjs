const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const{load,hooks}=require('./lifecycle-test-utils.cjs'),{motionHarness}=require('./motion-test-utils.cjs');
const domain=load('packages/domain/src/room-care.ts'),motion=load('apps/mobile/src/lib/garden-care-motion.ts');
const model=load('apps/mobile/src/lib/room-care-model.ts');
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
test('warm care entries share four immutable seeded particle templates, not live per-scene clocks or geometry',()=>{
 const templates=domain.ROOM_CARE_ACTIONS.map(action=>motion.preparedGardenParticles(action));
 assert.equal(new Set(templates).size,4);
 for(const [i,action]of domain.ROOM_CARE_ACTIONS.entries()){
  const shared=templates[i],before=JSON.stringify(shared);assert.ok(Object.isFrozen(shared));assert.ok(shared.every(Object.isFrozen));
  for(let n=0;n<20;n++)assert.equal(motion.preparedGardenParticles(action),shared);
  const independent=motion.createGardenParticles(action);assert.equal(JSON.stringify(independent),before);
  for(const ms of [0,900,1800,4000,5000])assert.equal(JSON.stringify(motion.gardenFrame(action,ms,shared)),JSON.stringify(motion.gardenFrame(action,ms,independent)));
  assert.equal(JSON.stringify(shared),before,'scenes cannot mutate a shared template');
 }
});
test('four action/target meanings and ledger keys remain distinct; helper keys keep legacy retry protection',()=>{
 assert.equal(domain.roomCareAction('food',false),'carrot');assert.equal(domain.roomCareAction('water',false),'water');
 assert.equal(domain.roomCareAction('food',true),'leaf');assert.equal(domain.roomCareAction('water',true),'fertilizer');
 const keys=domain.ROOM_CARE_ACTIONS.map(k=>domain.roomCareRewardKey(k,'2026-10-28'));assert.equal(new Set(keys).size,4);
 assert.equal(keys[2],'room-need-reward:food:2026-10-28');assert.equal(keys[3],'room-need-reward:water:2026-10-28');
});
function data(){const blank=()=>Object.fromEntries(domain.ROOM_CARE_ACTIONS.map(k=>[k,{lastAt:null,nextAt:null}]));return{profile:{id:'me'},partner:{id:'partner'},pairVersion:'pair',localDate:'2026-10-28',roomCare:{version:2,actorId:'me',partnerId:'partner',pairVersion:'pair',own:blank(),partner:blank()},roomNeeds:{food:100,water:100},partnerNeeds:{food:100,water:100}};}
test('request captures immutable actor/partner/version/day and refuses unknown capability or foreign owner',()=>{
 const d=data(),p=model.roomCarePayload(d,'partner','food','immutable');assert.equal(p.careAction,'leaf');assert.equal(p.pairVersion,'pair');
 d.pairVersion='changed';assert.equal(p.pairVersion,'pair');assert.throws(()=>model.roomCarePayload(d,'partner','food','key'),/unavailable/);
 assert.throws(()=>model.roomCarePayload(data(),'stranger','water','key'),/not_allowed/);
});
test('v2 cooldown reads each action, never full legacy meters or another care action; pending work stays scoped',()=>{
 const api=load('apps/mobile/src/lib/burrow-care-cooldown.ts'),d=data(),now=Date.parse('2026-10-28T12:00:00Z');
 assert.equal(api.careCoolingDown(d,'food',now),false,'a full original meter does not steal a separate action');
 d.roomCare.own.carrot.nextAt='2026-10-28T18:00:00Z';assert.equal(api.careCoolingDown(d,'food',now),true);
 assert.equal(api.careCoolingDown(d,'food',now,'partner'),false);
 d.roomCare.partner.leaf.nextAt='2026-10-28T18:00:00Z';assert.equal(api.careCoolingDown(d,'food',now,'partner'),true);
 assert.equal(api.careCoolingDown(d,'water',now,'partner'),false);
 api.configureCarePending((_d,owner,action)=>owner==='partner'&&action==='fertilizer');assert.equal(api.careCoolingDown(d,'water',now,'partner'),true);
});
test('stale reads cannot erase a receipt, but newer care and identity/relationship changes stay authoritative',()=>{
 const a=data(),b=data();a.roomCare.own.carrot={lastAt:'2026-10-28T10:00:00Z',nextAt:'2026-10-28T22:00:00Z'};
 const merged=model.mergeRoomCare(a,b);assert.equal(merged.roomCare.own.carrot.lastAt,a.roomCare.own.carrot.lastAt);
 assert.equal(b.roomCare.own.carrot.lastAt,null,'does not mutate response');
 b.roomCare.own.water={lastAt:'2026-10-28T11:00:00Z',nextAt:'2026-10-28T23:00:00Z'};
 assert.equal(model.mergeRoomCare(a,b).roomCare.own.water.lastAt,b.roomCare.own.water.lastAt);
 b.pairVersion='new';b.roomCare.pairVersion='new';assert.equal(model.mergeRoomCare(a,b),b);
 const c=data();c.profile.id='other';c.roomCare.actorId='other';assert.equal(model.mergeRoomCare(a,c),c);
});
test('reference SVG geometry is local, complete, and contains no HTML, external media, filters or ForeignObject',()=>{
 const r=require('../apps/mobile/src/lib/garden-care-art.json');assert.match(r.sourceSha256,/^[a-f0-9]{64}$/);
 const walk=n=>[n,...n.children.flatMap(walk)];
 for(const kind of domain.ROOM_CARE_ACTIONS){const tree=walk(r.art[kind]);assert.equal(r.art[kind].props.viewBox,'0 0 420 420');
  assert.ok(tree.filter(n=>n.tag==='path').length>2);assert.ok(tree.every(n=>!['foreignObject','script','image','filter'].includes(n.tag)));
 }
 assert.match(JSON.stringify(r.art.leaf),/#77c40c/);assert.match(JSON.stringify(r.art.fertilizer),/#9fb27a/);
});
test('both foods match watering at four seconds and retain 18 synchronized bites and particle emissions',()=>{
 for(const kind of ['leaf','carrot']){
  const duration=motion.GARDEN_DURATION[kind];
  assert.equal(duration,4000);assert.equal(duration,motion.GARDEN_DURATION.water);
  assert.equal(motion.gardenBitePath(kind,0),'');
  const masks=new Set(Array.from({length:18},(_,i)=>motion.gardenBitePath(kind,(i+1)*duration/18+.01)));assert.equal(masks.size,18);
  assert.match(motion.gardenBitePath(kind,duration),kind==='leaf'?/H980V980/:/H736V736/);
  assert.notEqual(motion.gardenClipPath(kind,duration-1),'M0 0Z');
  assert.equal(motion.gardenClipPath(kind,duration),'M0 0Z');
  assert.ok(Math.abs(motion.createGardenParticles(kind).at(-1).born-duration)<.01);
 }
});
test('fertilizer and watering retain 150/52 degree pouring poses through 100%, with four-second completion',()=>{
 assert.equal(motion.gardenAngle('fertilizer',0),0);assert.equal(motion.gardenAngle('fertilizer',650),150);assert.equal(motion.gardenAngle('fertilizer',3450),150);assert.equal(motion.gardenAngle('fertilizer',4000),150);
 assert.equal(motion.gardenAngle('water',700),52);assert.equal(motion.gardenAngle('water',3250),52);assert.equal(motion.gardenAngle('water',4000),52);
 for(const action of domain.ROOM_CARE_ACTIONS){const p=motion.createGardenParticles(action),frame=motion.gardenFrame(action,1800,p);
  assert.equal(frame.paths.length,16);assert.ok(frame.paths.some(Boolean));assert.ok(p.length<1400);
  assert.deepEqual(JSON.parse(JSON.stringify(frame)),JSON.parse(JSON.stringify(motion.gardenFrame(action,1800,p))),'paused time freezes all geometry');
  const ending=motion.gardenFrame(action,motion.GARDEN_DURATION[action],p);
  assert.equal(ending.paths.some(Boolean),action==='water'||action==='fertilizer','pouring freezes in its final active pose; food has finished');
  const reduced=motion.gardenFrame(action,1800,p,true);assert.ok(reduced.paths.every(v=>v===''));assert.equal(reduced.angle,action==='water'?52:action==='fertilizer'?150:0,'reduced motion uses a static pouring pose, not an end-of-action return');
 }
 const water=motion.gardenFrame('water',1800,motion.createGardenParticles('water'));assert.ok(water.jets.every(Boolean));assert.ok(water.jetOpacity>0);
});
function controller(action,arrangement,viewport={width:390,height:844}){
 const h=hooks(),m=motionHarness(h),jsx=(type,props)=>({type,props});let foreground=true,interrupt,finished=0,stops=0;
 const {GardenCareInteraction:Component}=load('apps/mobile/src/components/burrow/garden-care-interaction.tsx',{
  react:{...h.react,useId:()=>':test:'},'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{Text:'Text',View:'View',StyleSheet:{create:v=>v}},
  '@/components/ui/feedback-pressable':{Pressable:'Button'},'@/lib/app-viewport':{useAppViewport:()=>viewport},
  '@/lib/burrow-art-assets':{burrowArtForItem:item=>item,burrowArtFor:()=>({source:'default-wallpaper'}),HOME_BACKGROUND_FLOOR:{source:'home-floor'}},
  '@/lib/burrow-home-layout':load('apps/mobile/src/lib/burrow-home-layout.ts'),
  '../../../assets/burrow-webp/carrot.webp':'carrot-basket',
  '../../../assets/burrow-webp/lettuce.webp':'lettuce-basket',
  './burrow-image':{Image:'Image'},
  'react-native-reanimated':{...m.reanimated,useAnimatedReaction:(prepare,react)=>{const previous=h.react.useRef();m.reanimated.useFrameCallback(()=>{const next=prepare();if(next!==previous.current){react(next,previous.current);previous.current=next;}},true);}},'react-native-svg':{__esModule:true,default:'Svg'},
  '@/lib/garden-care-art.json':require('../apps/mobile/src/lib/garden-care-art.json'),'@/lib/garden-care-motion':motion,
  './care-interaction':{useCareHoldFeedback:fn=>{interrupt=fn;return{start(){},stop(){stops++;},canStart:()=>foreground};}},'./care-progress':{CareProgress:'Progress'},
  './flower-arrangement-artwork':load('apps/mobile/src/components/burrow/flower-arrangement-artwork.tsx',{
   'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{View:'View',StyleSheet:{absoluteFillObject:{}}},
   './burrow-image':{Image:'Image'},
  }),
 });
 const table={source:'owner-table',width:500,height:300,bounds:[44,0,456,279]};
 const rug={source:'owner-rug',width:800,height:150,bounds:[43,14,763,139]};
 const render=()=>h.render(()=>Component({action,arrangement,table,rug,complete:false,onComplete:()=>finished++}));render();
 const button=()=>nodes(render()).find(n=>n.type==='Button');
 return{h,m,render,start:()=>button().props.onPressIn(),stop:()=>button().props.onPressOut(),background:()=>{foreground=false;interrupt();},foreground:()=>{foreground=true;},finished:()=>finished,stops:()=>stops};
}
for(const action of domain.ROOM_CARE_ACTIONS)test(`${action}: real shared controller holds, freezes on release/background, resumes and completes once; unmount stops`,()=>{
 const c=controller(action);c.start();c.m.time.advance(1600);const at=c.m.values[0].value;assert.ok(at>1500&&at<1700);
 c.stop();c.m.time.advance(3000);assert.equal(c.m.values[0].value,at);assert.equal(c.finished(),0);
 c.start();c.m.time.advance(480);c.background();const paused=c.m.values[0].value;c.m.time.advance(5000);assert.equal(c.m.values[0].value,paused);
 c.foreground();c.m.time.advance(500);assert.equal(c.m.values[0].value,paused,'foreground never auto-resumes');
 c.start();c.m.time.advance(motion.GARDEN_DURATION[action]-paused+100);assert.equal(c.finished(),1);c.start();c.m.time.advance(1000);assert.equal(c.finished(),1);
 c.h.unmount();assert.equal(c.m.time.timers.size,0);
});
test('all current flower variants are centered with uncropped original ratio and a landing inside their visible crown',()=>{
 const source=fs.readFileSync('apps/mobile/src/lib/burrow-art-assets.ts','utf8').split('  vases: [')[1].split('\n  ],')[0];
 const flowers=[...source.matchAll(/width: (\d+), height: (\d+), bounds: (\[[^\]]+\])/g)].map(([,w,h,b])=>({width:+w,height:+h,bounds:JSON.parse(b)}));
 assert.equal(flowers.length,16);
 for(const flower of flowers){const f=motion.gardenFlowerLayout(flower);
  assert.equal(f.left+f.width/2,210);assert.equal(f.top+f.height,465);
  assert.equal(f.image.width/f.image.height,flower.width/flower.height);
  assert.ok(f.landing.x-f.landing.halfWidth>f.left&&f.landing.x+f.landing.halfWidth<f.left+f.width);
  assert.ok(f.landing.y>f.top&&f.landing.y<f.top+f.height*.15);
  for(const action of ['water','fertilizer'])for(const ms of [1800,3400,3999,4000]){
   const frame=motion.gardenFrame(action,ms,motion.createGardenParticles(action),false,f.landing);
   assert.ok(frame.paths.some(Boolean));assert.equal(frame.angle,action==='water'?52:150);
   // Paths are circles/ellipses; their center plus radius must end above the
   // actual bouquet landing plane, never continue through the vase or floor.
   for(const path of frame.paths)for(const [,x,y,rx,ry]of path.matchAll(/M([-\d.e]+),([-\d.e]+)a([-\d.e]+),([-\d.e]+)/g)){
    assert.ok(Number.isFinite(+x)&&Number.isFinite(+y));
    assert.ok(+y+Math.max(+rx,+ry)<f.landing.y+4,'bounded landing, including droplet radius');
   }
  }
 }
});
test('approved tool reductions retain the final outlet so all existing landing trajectories remain aligned',()=>{
 for(const action of ['water','fertilizer']){
  const t=motion.gardenToolTransform(action),o=action==='water'?motion.gardenWaterOutlet(52,0):{x:245,y:150+70*Math.cos(Math.PI/6)};
  assert.ok(Math.abs(t.scale-(action==='water'?.72*.8:.8*.7))<1e-10);
  assert.ok(Math.abs(t.x+o.x*t.scale-190)<1e-10);assert.ok(Math.abs(t.y+o.y*t.scale-205)<1e-10);
 }
});
test('watering and fertilizing place the owner’s flower behind the vase below their tools; foods render neither layer',()=>{
 const flower={source:'current-owner-flower',width:500,height:500,bounds:[72,35,416,434]};
 const vase={source:'current-owner-vase',width:500,height:500,bounds:[156,289,343,500]};
 for(const action of domain.ROOM_CARE_ACTIONS){
  const c=controller(action,{flower,vase}),tree=nodes(c.render());
  const layer=tree.find(n=>n.type.name==='FlowerArrangementArtwork');
  const pouring=action==='water'||action==='fertilizer';
  assert.equal(!!layer,pouring);
  if(layer){
   const images=nodes(layer.type(layer.props)).filter(n=>n.type==='Image');
   assert.deepEqual(images.map(n=>n.props.source),[flower.source,vase.source]);
   assert.deepEqual(images[0].props.style,images[1].props.style);
   const f=tree.find(n=>n.props?.testID==='garden-care-flower');
   assert.ok(f.props.style.top>0);
  }
  c.h.unmount();
 }
});
test('care uses selected room decor and the action basket at phone and compact sizes',()=>{
 for(const viewport of [{width:390,height:844},{width:320,height:568},{width:768,height:620}]){
  for(const action of domain.ROOM_CARE_ACTIONS){
   const c=controller(action,undefined,viewport),tree=nodes(c.render()),body=viewport.height-140;
   const byID=(tree,id)=>tree.find(n=>n.props?.testID===id);
   const furniture=tree.find(n=>n.type.name==='CareFurniture');
   const scene=nodes(furniture.type(furniture.props));
   const rug=byID(scene,'garden-care-rug'),table=byID(scene,'garden-care-table');
   assert.equal(rug.props.source,'owner-rug');
   assert.equal(table.props.source,'owner-table');
   assert.ok(scene.indexOf(rug)<scene.indexOf(table));
   assert.ok(rug.props.style.top+rug.props.style.height<body);
   const basket=byID(scene,`garden-care-basket-${action}`);
   assert.equal(basket?.props.source,{carrot:'carrot-basket',leaf:'lettuce-basket'}[action]);
   if(basket)assert.ok(scene.indexOf(table)<scene.indexOf(basket));
   const stage=tree.find(n=>n.type==='Button').props.style[1];
   assert.ok(stage.top>tree.find(n=>n.type==='Progress').props.trackSize.height);
   assert.ok(stage.left>=0&&stage.left+stage.width<=viewport.width&&stage.top+stage.height<body);
   c.h.unmount();
  }
 }
});
test('render loop is native, bounded and has no WebView, JS frame timers or unsafe SVG child snapshot path',()=>{
 const s=fs.readFileSync('apps/mobile/src/components/burrow/garden-care-interaction.tsx','utf8');
 const code=s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
 assert.doesNotMatch(code,/WebView|ForeignObject|setInterval|setTimeout|requestAnimationFrame|setState\(/);
 assert.match(s,/useFrameCallback/);assert.match(s,/runOnJS\(deliver\)/);assert.match(s,/length:16/);
 assert.match(s,/node\.children\.map\(\(stop,i\)=>[\s\S]*?<Stop/,'native gradients must receive real direct Stop elements, not recursive wrapper props');
});
test('actual native worklet compilation captures initialized dependencies, including bite-mask helpers',()=>{
 const path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
 const local={paths:[path.resolve('apps/mobile')]},r=createRequire(require.resolve('babel-preset-expo',local));
 const file=path.resolve('apps/mobile/src/lib/garden-care-motion.ts');
 const {code}=r('@babel/core').transformSync(fs.readFileSync(file,'utf8'),{filename:file,configFile:false,babelrc:false,
  plugins:[require.resolve('react-native-worklets/plugin',local),r.resolve('@babel/plugin-transform-typescript'),r.resolve('@babel/plugin-transform-modules-commonjs')]});
 const module={exports:{}};vm.runInNewContext(code,{module,exports:module.exports,global:{Error}});
 const compiled=module.exports,seen=new Set();function verify(fn){if(seen.has(fn))return;seen.add(fn);
  for(const [key,value]of Object.entries(fn.__closure??{})){assert.notEqual(value,undefined,`uninitialized UI-thread capture: ${key}`);if(typeof value==='function')verify(value);}}
 for(const name of ['gardenFrame','gardenBitePath','gardenAngle','gardenWaterOutlet'])verify(compiled[name]);
 for(const action of domain.ROOM_CARE_ACTIONS){const p=compiled.createGardenParticles(action);
  for(const ms of [0,300,1800,4000])assert.ok(compiled.gardenFrame(action,ms,p));}
});
