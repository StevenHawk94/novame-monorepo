const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
const palettes=load('apps/mobile/src/lib/emotion-palettes.ts');
test('the original presets plus Hungry and Lazy drive a single heart with six distinct liquid effects',()=>{
  assert.equal(new Set(palettes.emotions.map(m=>m.name)).size,32);
  assert.equal(new Set(palettes.emotions.map(m=>m.effect)).size,6);
  for(const mood of palettes.emotions){
    assert.equal(mood.liquid.length,2);
    for(const color of [...mood.liquid,mood.heart])assert.match(color,/^#[a-f0-9]{6}$/);
  }
  assert.equal(palettes.emotionFor('Angry').heart,'#f8a89f');
});
test('room and Moods share durable optimistic state, and re-pair masks the previous partner immediately',async()=>{
  const h=hooks(),disk=new Map(),posted=[],requests=[],listeners=[];
  let account='A',pair='one',peer='B',epoch=1,key=0,verified=false;
  const state=()=>({pairInvalidated:!verified,data:{profile:{id:account},partner:{id:peer},pairAccessVerified:verified||undefined,pairVersion:pair}});
  const wire=(name,at)=>({owner:'A',partnerId:'B',pairVersion:'one',mine:{name,at},partner:{name:'Loving',at}});
  const mock={
    './jar-styles':load('apps/mobile/src/lib/jar-styles.ts'),'./coin-reward-store':{},
    react:h.react,'react-native':{AppState:{currentState:'background'}},'@react-navigation/native':{useFocusEffect(){}},
    'expo-crypto':{randomUUID:()=>String(++key)},'./async-lifecycle':{withDeadline:p=>p},'./emotion-palettes':palettes,
    '@/shared/storage/keys':{kEmotionJar:{keyFor:u=>'mood:'+u}},
    './session-lifecycle':{sessionUserId:()=>account,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>listeners.push(fn)},
    './storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},
    './burrow-store':{getBurrowSnapshot:state,useBurrowSelector:fn=>fn(state())},
    './api':{apiClient:{post:(_,intent)=>{posted.push(intent);const job=deferred();requests.push(job);return job.promise;}}}
  };
  const store=load('apps/mobile/src/lib/emotion-jar.ts',mock);
  const view=()=>h.render(()=>store.useRoomMoods(false));
  assert.equal(view().mine,null);
  store.chooseEmotion('Sad');
  assert.equal(JSON.parse(disk.get('mood:A')).pending.pairVersion,'one');
  assert.equal(view().mine.name,'Sad');
  store.chooseEmotion('Happy');
  assert.equal(view().mine.name,'Happy');
  requests[0].resolve(wire('Sad',posted[0].at));await flush();
  assert.equal(posted[1].name,'Happy');
  assert.equal(view().mine.name,'Happy');
  requests[1].resolve(wire('Happy',posted[1].at));await flush();
  assert.equal(view().partner,null,'a cached room can target a write but cannot authorize partner reads');
  verified=true;
  assert.equal(view().partner.name,'Loving');
  pair='two';assert.equal(view().partner,null);assert.equal(view().mine.name,'Happy');
  store.chooseEmotion('Happy');assert.equal(posted[2].pairVersion,'two');
  account='C';epoch++;listeners.forEach(fn=>fn());
  requests[2].resolve(wire('Happy',posted[2].at));await flush();
  assert.equal(view().mine,null);assert.equal(view().partner,null);
  assert.ok(!disk.has('mood:C'));h.unmount();
});

test('jar checkout is saved before projection, survives restart and shares only the current partner look',async()=>{
  const disk=new Map(),posted=[],settled=[],projected=[];
  const styles=load('apps/mobile/src/lib/jar-styles.ts');
  assert.deepEqual([...styles.jarShapes.map(s=>s.id)],[1,3,7,10]);
  assert.equal(styles.jarLids.length,11);
  assert.equal(styles.jarLids[0],'Gold Diamond');
  const base={owner:'A',partnerId:'B',pairVersion:'one',mine:null,partner:null,jar:styles.starterJar,partnerJar:{shape:7,lid:2}};
  disk.set('A',JSON.stringify({snapshot:base}));
  let verified=true,epoch=1;
  function mount(){
    const h=hooks();
    let onFocus;
    const state=()=>({data:{profile:{id:'A'},wallet:{balance:300},pairAccessVerified:verified,partner:{id:'B'},pairVersion:'one'}});
    const store=load('apps/mobile/src/lib/emotion-jar.ts',{
      react:h.react,'react-native':{AppState:{currentState:'background',addEventListener:()=>({remove(){}})}},
      '@react-navigation/native':{useFocusEffect:fn=>{onFocus=fn;}},
      'expo-crypto':{randomUUID:()=>String(epoch)},'./async-lifecycle':{withDeadline:p=>p},'./emotion-palettes':palettes,
      './jar-styles':styles,'./coin-reward-store':{getCoinRewardSnapshot:()=>({balance:300}),
        projectCoinSpend:(key,total)=>{assert.ok(JSON.parse(disk.get('A')).checkout);projected.push([key,total]);},
        settleCoinSpend:(key,w)=>settled.push([key,w.balance]),rejectCoinSpend:()=>{}},
      '@/shared/storage/keys':{kEmotionJar:{keyFor:u=>u}},
      './session-lifecycle':{sessionUserId:()=>'A',sessionEpoch:()=>epoch,subscribeSessionIdentity(){}},
      './storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},
      './burrow-store':{getBurrowSnapshot:state,useBurrowSelector:fn=>fn(state())},
      './api':{apiClient:{get:async()=>base,post:(_,intent)=>{const task=deferred();posted.push({intent,task});return task.promise;}}}
    });
    const view=()=>h.render(()=>store.useRoomMoods(true));
    return {store,view,unmount:()=>h.unmount(),focus:()=>onFocus()};
  }
  const one=mount();
  one.store.equipJar('A',{shape:3,lid:1},200);
  assert.equal(one.view().jarPending,true);
  assert.equal(one.view().jar.lid,1);
  assert.equal(one.view().mine,null);
  assert.equal(one.view().partnerJar.shape,7);
  verified=false;assert.equal(one.view().partnerJar,undefined);
  assert.throws(()=>one.store.equipJar('A',{shape:3,lid:1},200),/jar_not_ready/);
  posted[0].task.reject(Error('network timeout'));await flush();one.unmount();epoch++;
  const two=mount();
  assert.equal(two.view().jarPending,true);
  // Saving a mood also resumes the pending cosmetic, in original account order.
  two.store.chooseEmotion('Silly');
  posted[1].task.resolve({...base,mine:{name:'Silly',at:posted[1].intent.at}});await flush();
  assert.equal(JSON.stringify(posted[2].intent),JSON.stringify(posted[0].intent));
  posted[2].task.resolve({...base,mine:{name:'Silly',at:posted[1].intent.at},
    jar:{shape:3,lid:1,shapes:[1,3],lids:[0,1],revision:1},checkoutId:'1',wallet:{version:2,balance:100}});
  await flush();assert.equal(two.view().jarPending,false);assert.equal(two.view().stock.revision,1);
  assert.equal(two.view().mine.name,'Silly');assert.deepEqual(settled,[['shop-room:jar:1',100]]);
  assert.ok(projected.every(([key,total])=>key==='shop-room:jar:1'&&total===200));
  two.store.equipJar('A',{shape:1,lid:0},0);
  posted[3].task.reject({body:{error:'jar_changed'}});await flush();
  assert.equal(two.view().jarPending,false);assert.equal(two.view().jarError,'jar_changed');
  two.unmount();
});

test('the Moods overview uses six display overrides and legible tinted timestamps for every mood',()=>{
  const {moodDisplayColor,moodTimeColor,moodPageBackground,mixHex}=load('apps/mobile/src/lib/mood-display.ts');
  const six={Anxious:'#A978A3',Grumpy:'#AA8B79',Angry:'#D06876',Confident:'#7375F5',
    Frustrated:'#B98479',Stressed:'#C48191'};
  function luminance(hex){
    const linear=[1,3,5].map(i=>{
      const s=parseInt(hex.slice(i,i+2),16)/255;
      return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;
    });
    return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];
  }
  for(const mood of palettes.emotions){
    assert.equal(moodDisplayColor(mood),six[mood.name]??mood.liquid[0]);
    const time=moodTimeColor(mood);
    assert.ok((luminance(time)+.05)/(luminance(mixHex(moodPageBackground,'#ffffff',.10))+.05)>=4.5,mood.name);
  }
  assert.equal(moodTimeColor(palettes.emotionFor('Romantic')),'#d9aaeb');
  assert.equal(moodTimeColor(palettes.emotionFor('Cute')),'#ffcfe3');
});

const physics=load('apps/mobile/src/lib/jar-liquid-motion.ts');
function jarRenderer(){
  const jsx=(type,props)=>({type,props});
  const svg=Object.fromEntries(['Svg','Circle','ClipPath','Defs','G','LinearGradient','Path','Rect','Stop'].map(k=>[k,k]));
  const {EmotionJar}=load('apps/mobile/src/components/burrow/emotion-jar.tsx',{
    'react/jsx-runtime':{jsx,jsxs:jsx},react:{memo:f=>f,useId:()=>'test'},
    'react-native':{Animated:{createAnimatedComponent:x=>x}},'@react-navigation/native':{},
    'react-native-svg':svg,'react-native-reanimated':{createAnimatedComponent:x=>x},
    '@/lib/emotion-palettes':palettes,'@/lib/emotion-jar':{},'@/lib/jar-styles':load('apps/mobile/src/lib/jar-styles.ts'),'./jar-lid':{}, './jar-glass':{}, '@/lib/jar-liquid-motion':physics, '@/lib/use-jar-reduced-motion':{useJarReducedMotion:()=>false},
  });
  return (props)=>{
    const art=EmotionJar({width:120,animate:false,...props});
    const tree=art.type(art.props);
    const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node?.props?[node,...nodes(node.props.children)]:[];
    return nodes(tree);
  };
}

test('empty and filled overview jars share translucent unstroked glass in each equipped shape',()=>{
  const render=jarRenderer();
  const mood=palettes.emotionFor('Confident');
  for(const shape of load('apps/mobile/src/lib/jar-styles.ts').jarShapes){
    for(const [selected,overview] of [[undefined,undefined],[undefined,{}],[mood,{}]]){
      const nodes=render({mood:selected,overview,look:{shape:shape.id,lid:0}});
      const body=nodes.find(n=>n.type==='Path' && n.props.d===shape.path && n.props.fill);
      assert.equal(body.props.fill,'#FFFFFF');
      assert.equal(body.props.fillOpacity,0.26);
      assert.equal(body.props.stroke,undefined);
      const clip=nodes.find(n=>n.type==='ClipPath' && n.props.id==='jartestglass');
      assert.equal(clip.props.children.props.d,body.props.d);
      assert.equal(nodes.some(n=>n.type==='Rect' && n.props.fill==='url(#jartestpaint)'),!!selected);
    }
  }
});

test('Moods renders the same liquid gradient as the room for all 32 emotions',()=>{
  const render=jarRenderer();
  function liquid(mood,overview){
    const all=render({mood,overview});
    for(const heart of all.filter(n=>n.type==='Path' && n.props.d?.startsWith('M117 216'))){
      assert.equal(heart.props.fill,mood.heart);
      assert.ok(!heart.props.stroke || heart.props.stroke==='none');
    }
    const fill=all.find(n=>n.type==='Rect' && n.props.fill==='url(#jartestpaint)');
    assert.equal(fill.props.opacity??1,1);
    return all.filter(n=>n.type==='Stop').map(n=>n.props.stopColor);
  }
  for(const mood of palettes.emotions){
    const colors=liquid(mood,{});
    assert.deepEqual(colors,liquid(mood),mood.name);
    if(mood.name==='Romantic')assert.deepEqual(colors,Array.from(mood.bands));
    if(mood.name==='Cute')assert.deepEqual(colors.slice(-2),Array.from(mood.liquid));
  }
});

test('each column shakes in its old colors before one fade, independent of a partner update',()=>{
  const h=hooks(),running=[];
  class Value {
    constructor(initial){this.setValue(initial);}
    setValue(value){this.value=value;}
  }
  function animation(kind,value){
    return {start(done){running.push({kind,value,finish:()=>done({finished:true})});},stop(){}};
  }
  const Animated={Value,
    timing:(value,config)=>animation(config.duration===360?'fade':'rotation',value)};
  let reduced=false;
  const {useMoodTransition}=load('apps/mobile/src/lib/use-mood-transition.ts',{
    react:h.react,'react-native':{Animated},'./use-jar-reduced-motion':{useJarReducedMotion:()=>reduced},'react-native-reanimated':{
      useSharedValue:v=>h.react.useMemo(()=>({value:v}),[]),runOnJS:f=>f,cancelAnimation(){},
      withTiming:(to,beat,done)=>({to,beat,done}),withSequence:(...beats)=>{
        assert.deepEqual(beats.map(x=>x.to),[-7,7,-3.85,0]);
        assert.equal(beats.reduce((s,x)=>s+x.beat.duration,0),390);
        running.push({kind:'shake',finish:()=>beats.at(-1).done(true)});return 0;
      }}
  });
  let name='Romantic',at=1;
  const view=()=>h.settle(()=>({
    own:useMoodTransition(palettes.emotionFor(name),at),
    partner:useMoodTransition(palettes.emotionFor('Cute'),1),
  }));
  view();
  let previousFade;
  for(const [from,to] of [['Romantic','Anxious'],['Anxious','Grumpy']]){
    name=to;at++;
    assert.equal(view().own.to.name,from);
    assert.equal(view().own.displayAt,at-1);
    assert.equal(running.length,1);
    const shake=running.shift();assert.equal(shake.kind,'shake');shake.finish();
    const {own,partner}=view();
    assert.equal(own.displayAt,at);assert.equal(own.from.name,from);assert.equal(own.to.name,to);
    assert.equal(partner.to.name,'Cute');assert.equal(partner.progress,undefined);
    const fade=running.shift();assert.equal(fade.kind,'fade');assert.equal(own.progress,fade.value);
    assert.equal(fade.value.value,0);assert.notEqual(fade.value,previousFade);
    fade.value.setValue(1);fade.finish();previousFade=fade.value;
    assert.equal(view().own.from.name,to);assert.equal(view().own.progress,undefined);assert.equal(running.length,0);
  }
  at++; // Re-selecting the same mood defers only the new timestamp.
  assert.equal(view().own.displayAt,at-1);running.shift().finish();
  assert.equal(view().own.displayAt,at);assert.equal(running.length,0);
  reduced=true;name='Happy';at++;
  assert.equal(view().own.to.name,name);assert.equal(view().own.displayAt,at);assert.equal(running.length,0);
  h.unmount();
});

test('live jars unmount sampling and the frame loop for picker, blur, background, reduce motion and empty glass',()=>{
  const h=hooks(),jsx=(type,props)=>({type,props});
  let focused=true,reduced=false,stateChange,frame;
  const signals={gravity:{value:{x:0,y:-9.81,z:0}},accel:{value:{x:0,y:-9.81,z:0}}};
  const counts={gravity:0,accel:0,clock:0};
  const child=hooks();
  function lease(key){
    child.react.useEffect(()=>{counts[key]++;return ()=>{counts[key]--;};},[]);
  }
  const {EmotionJar}=load('apps/mobile/src/components/burrow/emotion-jar.tsx',{
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{Animated:{createAnimatedComponent:x=>x},AppState:{currentState:'active',
      addEventListener:(_,fn)=>{stateChange=fn;return {remove(){}};}}},
    '@react-navigation/native':{useIsFocused:()=>focused},'react-native-svg':{},
    'react-native-reanimated':{createAnimatedComponent:x=>x,useFrameCallback:fn=>{lease('clock');frame=fn;},
      useSharedValue:value=>child.react.useMemo(()=>({value}),[]),useAnimatedProps:fn=>fn,useReducedMotion:()=>reduced,
      SensorType:{GRAVITY:'gravity',ACCELEROMETER:'accel'},useAnimatedSensor:key=>{lease(key);return {sensor:signals[key]};}},
    '@/lib/emotion-palettes':palettes,'@/lib/emotion-jar':{},'@/lib/jar-styles':load('apps/mobile/src/lib/jar-styles.ts'),
    './jar-lid':{}, './jar-glass':{}, '@/lib/jar-liquid-motion':physics, '@/lib/use-jar-reduced-motion':{useJarReducedMotion:()=>reduced},
  });
  const happy=palettes.emotionFor('Happy');
  function render(paused=false,mood=happy){
    const gate=EmotionJar({width:120,mood,paused});
    return h.render(()=>gate.type(gate.props));
  }
  const live=render(),art=child.render(()=>live.type(live.props));
  const initial=art.props.motionProps.surface().d;
  signals.accel.value.x=8;
  for(let i=0;i<10;i++)frame({timeSincePreviousFrame:16});
  assert.notEqual(art.props.motionProps.surface().d,initial);
  assert.deepEqual(counts,{gravity:1,accel:1,clock:1});
  const staticArt=EmotionJar({width:120,mood:happy,animate:false}).type;
  assert.equal(render(true).type,staticArt);
  child.unmount();assert.deepEqual(counts,{gravity:0,accel:0,clock:0});
  focused=false;assert.equal(render().type,staticArt);
  focused=true;stateChange('background');assert.equal(render().type,staticArt);
  stateChange('active');reduced=true;assert.equal(render().type,staticArt);
  reduced=false;assert.equal(render(false,null).type,staticArt);
  assert.equal(render().type,live.type);h.unmount();
});

test('bounded slosh follows tilt, responds to horizontal and vertical shakes, and settles after release',()=>{
  const {advanceLiquid,stillLiquid}=physics;
  const run=(state,seconds,hz,...input)=>{
    for(let i=0;i<Math.round(seconds*hz);i++)state=advanceLiquid(state,1/hz,...input);
    return state;
  };
  for(const hz of [30,60,120]){
    const left=run(stillLiquid,2,hz,1,0,0,0),right=run(stillLiquid,2,hz,-1,0,0,0);
    assert.ok(Math.abs(left.tilt+12)<.1 && Math.abs(right.tilt-12)<.1);
    assert.ok(run(stillLiquid,.15,hz,0,0,0,7).tilt < -6);
    const up=run(stillLiquid,.15,hz,0,0,12,0);
    assert.ok(up.ripple>2);assert.equal(up.tilt,0);
    const shaken=run(stillLiquid,.16,hz,0,18,0,0);
    assert.ok(shaken.tilt < -10);
    const reverse=run(shaken,.21,hz,0,-18,0,0);assert.ok(reverse.tilt>4);
    const rest=run(reverse,3,hz,0,0,0,0);
    assert.ok(Math.abs(rest.tilt)<.01 && Math.abs(rest.ripple)<.01);
  }
});

test('all four jars keep the liquid below the surface and the heart centered through a phone rotation',async()=>{
  const sharp=require('../apps/api/node_modules/sharp');
  const render=jarRenderer(), mood=palettes.emotionFor('Confident');
  const {advanceLiquid,stillLiquid,liquidSurface}=physics;
  for(const shape of load('apps/mobile/src/lib/jar-styles.ts').jarShapes){
    let previousHeart;
    let state=stillLiquid;
    for(const degrees of [0,45,90,135,180,225,270,315,360]){
      const gravityX=9.81*Math.sin(degrees*Math.PI/180);
      for(let i=0;i<80;i++)state=advanceLiquid(state,1/60,gravityX,0,0,0);
      const d=liquidSurface(degrees/60,state);
      const motionProps={surface:{d},bands:{},sparkle:{}};
      const nodes=render({mood,look:{shape:shape.id,lid:0},motionProps});
      const group=nodes.find(n=>n.type==='G' && n.props.clipPath==='url(#jartestliquid)');
      const heart=group.props.children.find(n=>n?.type==='Path' && n.props.fill===mood.heart);
      assert.ok(heart && !heart.props.transform && !heart.props.animatedProps,'fixed heart in liquid coordinates');
      const surface=nodes.find(n=>n.type==='ClipPath' && n.props.id==='jartestliquid').props.children.props.animatedProps.d;
      const svg='<svg width="236" height="240"><defs><clipPath id="body"><path d="'+shape.path+'"/></clipPath><clipPath id="water"><path d="'+surface+'"/></clipPath></defs><g clip-path="url(#body)"><g clip-path="url(#water)"><rect width="236" height="240" fill="blue"/><path d="'+heart.props.d+'" fill="red"/></g></g></svg>';
      const pixels=await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
      assert.equal(pixels[(65*236+118)*4+3],0);
      assert.equal(pixels[(222*236+118)*4+2],255);
      const heartPixels=pixels.filter((value,i)=>i%4===0);
      assert.equal(heartPixels[158*236+117],255);
      if(previousHeart)assert.ok(previousHeart.equals(heartPixels),'the visible heart stays in place');
      previousHeart=heartPixels;
    }
  }
});

test('the latest system motion preference wins over a late initial query',async()=>{
  const h=hooks(),initial=deferred();
  let notify,removed=false;
  const {useJarReducedMotion}=load('apps/mobile/src/lib/use-jar-reduced-motion.ts',{
    react:h.react,'react-native-reanimated':{useReducedMotion:()=>false},'react-native':{AccessibilityInfo:{
      addEventListener:(_,fn)=>{notify=fn;return {remove:()=>{removed=true;}};},isReduceMotionEnabled:()=>initial.promise,
    }},
  });
  assert.equal(h.settle(useJarReducedMotion),false);
  notify(true);initial.resolve(false);await flush();
  assert.equal(h.settle(useJarReducedMotion),true);
  notify(false);assert.equal(h.settle(useJarReducedMotion),false);
  h.unmount();assert.equal(removed,true);
});
