const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks}=require('./lifecycle-test-utils.cjs');
const {groupAffectionInbox,affectionReceivedCopy}=load('apps/mobile/src/lib/affection-inbox.ts');
const plain=x=>JSON.parse(JSON.stringify(x));
test('all same-type unread events collapse into at most six live groups, including legacy backlog >100',()=>{
  const data={affectionInbox:Array.from({length:130},(_,n)=>({id:'c'+n,affection_type:'cuddle',completed_at:'2026-10-23T10:00:00Z'}))};
  assert.equal(groupAffectionInbox(data).length,1);assert.equal(groupAffectionInbox(data)[0].ids.length,130);
  data.affectionInbox.push(...['hug','kiss','miss_you','gratitude','spicy'].map(type=>({id:type,affection_type:type,completed_at:'2026-10-23T10:00:01Z'})));
  assert.equal(groupAffectionInbox(data).length,6);
  assert.equal(groupAffectionInbox({...data,affectionInboxGroups:[{affection_type:'cuddle',completed_at:'2026-10-23',ids:['full','full','all']} ]})[0].ids.length,2);
});
test('requested singular/plural copy is type-specific, with dynamic count and partner name',()=>{
  assert.deepEqual(plain(affectionReceivedCopy('cuddle','Alex',6)),{title:'Alex sent you 6 cuddles',body:'Someone really wants to hold you.'});
  assert.equal(affectionReceivedCopy('hug','Alex',1).title,'Alex sent you a hug');
  assert.equal(affectionReceivedCopy('kiss','Alex',2).title,'Alex sent you 2 kisses');
  assert.equal(affectionReceivedCopy('miss_you','Alex',3).title,'Alex sent you 3 "miss you"');
  assert.equal(affectionReceivedCopy('gratitude','Alex',4).title,'Alex sent you thanks 4 times');
  assert.equal(affectionReceivedCopy('spicy','Alex',5).title,'Alex is feeling extra spicy x 5');
});
const {clock}=require('./lifecycle-test-utils.cjs');
const {motionHarness}=require('./motion-test-utils.cjs');
const jsx=(type,props)=>({type,props}),nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
function receiver(){
 const h=hooks(),time=clock(),motion=motionHarness(h,time),received=[],sounds=[];let closed=0,listener,visible=true,name='Alex',messages=[];
 const app={currentState:'active',addEventListener:(_,fn)=>{listener=fn;return{remove(){listener=null;}};}};
 const {ReceiveModal}=load('apps/mobile/src/components/burrow/affection-hub.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{AppState:app,Pressable:'Button',Text:'Text',View:'View',StyleSheet:{create:x=>x,absoluteFillObject:{}}},
  'react-native-reanimated':motion.reanimated,'@react-navigation/native':{},'expo-router':{},'react-native-safe-area-context':{},'./burrow-image':{Image:'Image'},
  '@/lib/burrow-daily-entry':{},'@/lib/app-major-update-api':{},'@/lib/burrow-art-assets':{},'@/lib/burrow-store':{},
  '@/lib/burrow-ui-assets':{BURROW_AFFECTION_ICONS:{}},'@/lib/haptics':{haptics:{medium:async()=>{}}},
  './affection-gesture':{},'./burrow-back-button':{},'./affection-limit-screen':{},'./affection-heart-particles':{ReceiveHeartMotion:'HeartMotion'},
  '@/lib/affection-heart-motion':load('apps/mobile/src/lib/affection-heart-motion.ts'),'@/lib/partner-pairing':{},'@/lib/burrow-attention':{},
  '@/lib/use-scene-sounds':{useSceneSounds:()=>({play:key=>sounds.push(['play',key]),stop:()=>sounds.push(['stop'])})},
 },time.globals);
 const render=()=>h.settle(()=>ReceiveModal({visible,messages,partnerName:name,onClose:()=>closed++,onReceive:ids=>received.push(plain(ids))}));
 const node=(type,predicate=()=>true)=>nodes(render()).find(n=>n.type===type&&predicate(n));
 return {h,time,received,sounds,render,node,set messages(v){messages=v;},get closed(){return closed;},set name(v){name=v;},set visible(v){visible=v;},
  press:()=>node('Button',n=>n.props.children?.props?.children==='Receive').props.onPress(),
  complete(){const props=node('HeartMotion').props;props.onComplete(props.collectionId);},
  state(value){app.currentState=value;listener?.(value);},
 };
}
const group=(type,...ids)=>({affection_type:type,completed_at:'2026-11-05',ids});
const waiting=t=>nodes(t.render()).find(n=>Array.isArray(n.props?.children)&&n.props.children[1]===' more waiting.')?.props.children.join('');
test('live count updates, click freezes IDs/name/card geometry, each later arrival receives its own animation and sound tail',()=>{
 const t=receiver();t.messages=[group('cuddle','a')];assert.ok(nodes(t.render()).some(n=>n.props?.children==='Alex sent you a cuddle'));
 t.messages=[group('cuddle','a','b','c','d','e','f'),group('kiss','k')];
 assert.ok(nodes(t.render()).some(n=>n.props?.children==='Alex sent you 6 cuddles'));
 const oldPress=t.node('Button',n=>n.props.children?.props?.children==='Receive').props.onPress;
 oldPress();oldPress();assert.deepEqual(t.received,[['a','b','c','d','e','f']]);
 const old=t.node('HeartMotion').props;t.name='Changed';t.messages=[group('cuddle','new'),group('kiss','k')];
 assert.ok(nodes(t.render()).some(n=>n.props?.children==='Alex sent you 6 cuddles'));
 assert.equal(waiting(t),'1 more waiting.','freeze the remaining group count until landing');
 t.complete();oldPress();assert.equal(t.received.length,1,'old button closure cannot reaccept IDs');
 t.press();assert.deepEqual(t.received[1],['new']);const second=t.node('HeartMotion').props;assert.notEqual(second.collectionId,old.collectionId);
 old.onComplete(old.collectionId);assert.equal(t.closed,0);assert.equal(t.node('HeartMotion').props.receiving,true);
 t.complete();t.press();assert.deepEqual(t.received[2],['k']);t.messages=[];t.render();t.complete();assert.equal(t.closed,1);
 t.visible=false;t.render();t.h.unmount();assert.deepEqual(t.sounds,[['play','clink'],['play','clink'],['play','clink']]);assert.equal(t.time.timers.size,0);
});
test('all six groups each collect exactly once and only the last closes',()=>{
 const t=receiver();t.messages=['cuddle','kiss','miss_you','hug','spicy','gratitude'].map(type=>group(type,type));
 let previous=0;for(let i=0;i<6;i++){
  assert.equal(waiting(t),i===5?undefined:`${5-i} more waiting.`);
  t.press();const p=t.node('HeartMotion').props;assert.ok(p.collectionId>previous);previous=p.collectionId;assert.equal(p.receiving,true);assert.equal(t.closed,0);t.complete();assert.equal(t.closed,i===5?1:0);
 }
 assert.equal(t.received.length,6);assert.equal(t.sounds.length,6);t.h.unmount();assert.equal(t.time.timers.size,0);
});
test('manual dismiss, hidden and unmounted callbacks cannot advance a new modal or receive again',()=>{
 for(const mode of ['dismiss','hide','unmount']){
  const t=receiver();t.messages=[group('hug','h'),group('kiss','k')];t.press();const old=t.node('HeartMotion').props;
  if(mode==='dismiss')t.node('Button',n=>n.props.accessibilityLabel==='Close').props.onPress();
  else if(mode==='hide'){t.visible=false;t.render();}else t.h.unmount();
  const closed=t.closed;old.onComplete(old.collectionId);t.time.advance(2000);assert.equal(t.closed,closed);assert.equal(t.received.length,1);
  t.h.unmount();assert.equal(t.time.timers.size,0);
 }
});
test('background settles accepted group once; lost native callback has bounded fallback, resize settles without extra receipt',()=>{
 for(const mode of ['background','fallback','resize']){
  const t=receiver();t.messages=[group('hug','h'),group('kiss','k')];
  const scrim=t.node('View',n=>!!n.props.onLayout);scrim.props.onLayout({nativeEvent:{layout:{width:390,height:844}}});
  t.press();const old=t.node('HeartMotion').props;
  if(mode==='background')t.state('background');else if(mode==='fallback')t.time.advance(2430);else scrim.props.onLayout({nativeEvent:{layout:{width:844,height:390}}});
  assert.equal(t.node('HeartMotion').props.receiving,false);old.onComplete(old.collectionId);assert.equal(t.received.length,1);assert.equal(t.closed,0);
  t.state('active');t.press();t.complete();assert.equal(t.closed,1);t.h.unmount();assert.equal(t.time.timers.size,0);
 }
});
test('closing an idle popup synchronously rejects a queued old Receive press',()=>{
 const t=receiver();t.messages=[group('hug','h')];const oldPress=t.node('Button',n=>n.props.children?.props?.children==='Receive').props.onPress;
 t.node('Button',n=>n.props.accessibilityLabel==='Close').props.onPress();oldPress();assert.equal(t.closed,1);assert.equal(t.received.length,0);assert.equal(t.sounds.length,0);t.h.unmount();
});
test('half-speed collection cannot advance at the old deadline; the extended fallback settles only its own group',()=>{
 const t=receiver();t.messages=[group('hug','h'),group('kiss','k')];t.press();
 t.time.advance(1340);assert.equal(t.node('HeartMotion').props.receiving,true);assert.equal(t.closed,0);
 t.time.advance(1089);assert.equal(t.node('HeartMotion').props.receiving,true);
 t.time.advance(1);assert.equal(t.node('HeartMotion').props.receiving,false);assert.equal(t.closed,0);
 assert.deepEqual(t.received,[['h']]);assert.equal(t.sounds.length,1);t.h.unmount();
});
