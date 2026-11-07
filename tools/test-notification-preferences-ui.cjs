const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/notification-preferences.ts');
const nodes=(node,result=[])=>{if(!node||typeof node!=='object')return result;if(node.type)result.push(node);const children=node.props?.children;for(const child of [children].flat(Infinity))nodes(child,result);return result;};
const label=(tree,name)=>nodes(tree).find(n=>n.props.accessibilityLabel===name);
const text=(tree,value)=>nodes(tree).find(n=>n.type==='Text'&&n.props.children===value);
function harness(options={}){
 const h=hooks(),saved=[],events=[];let closed=0,permission='undetermined',requested=0,opened=0,epoch=1;
 let snapshot={preferences:domain.defaultNotificationPreferences(),configured:false,conflict:false};
 const jsx=(type,props)=>({type,props});
 const api=load('apps/mobile/src/components/notifications/notification-preferences-screen.tsx',{
  react:{...h.react,useSyncExternalStore:(_subscribe,get)=>get()},'react/jsx-runtime':{jsx,jsxs:jsx},'@novame/domain':domain,
  'react-native':{Text:'Text',View:'View',Pressable:'Button',ScrollView:'Scroll',FlatList:'FlatList',ActivityIndicator:'Spinner',StyleSheet:{create:x=>x},
    AppState:{addEventListener:(_event,fn)=>{events.push(fn);return{remove(){}};}},Linking:{openSettings:async()=>{opened++;}}},
  'expo-linear-gradient':{LinearGradient:'Gradient'},'@expo/vector-icons':{MaterialIcons:'Icon'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:20,bottom:20})},
  '@/lib/notification-settings':{checkNotificationPermission:async()=>options.check?options.check():permission,requestNotificationPermission:async()=>{requested++;return options.request?options.request():permission='granted';}},
  '@/lib/notification-preferences':{getNotificationPreferences:()=>snapshot,subscribeNotificationPreferences:()=>()=>{},syncNotificationPreferences:async()=>true,
    saveNotificationPreferences:p=>saved.push(p),reloadNotificationPreferences:async()=>{}},
  '@/lib/session-lifecycle':{sessionUserId:()=> 'A',sessionEpoch:()=>epoch},
  '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},
  '@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},
 });
 const props={onClose:()=>closed++};return{h,saved,events,props,api,render:(kind='NotificationPreferencesScreen',other={})=>h.render(()=>api[kind]({...props,...other})),
  get closed(){return closed;},get requested(){return requested;},get opened(){return opened;},set permission(v){permission=v;},set epoch(v){epoch=v;}};
}
test('time wheels use bounded native ScrollViews, not VirtualizedLists nested in the page ScrollView',()=>{
 const h=harness(),selected=[];
 const frame=h.render('Wheel',{label:'Minute',values:['00','01','02'],selected:1,onSelect:n=>selected.push(n)});
 assert.equal(nodes(frame).some(n=>n.type==='FlatList'),false);
 const scroll=nodes(frame).find(n=>n.type==='Scroll');assert.ok(scroll);assert.equal(scroll.props.nestedScrollEnabled,true);
 assert.equal(scroll.props.contentOffset.y,44);
 scroll.props.onScrollBeginDrag();scroll.props.onScroll({nativeEvent:{contentOffset:{y:88}}});assert.equal(selected.length,0,'drag redraw is local, not the entire settings page');
 scroll.props.onScrollEndDrag({nativeEvent:{contentOffset:{y:88},velocity:{y:0}}});assert.deepEqual(selected,[2]);
 scroll.props.onMomentumScrollEnd({nativeEvent:{contentOffset:{y:4000}}});assert.deepEqual(selected,[2,2]);h.h.unmount();
});
test('Select all affects only eight categories, not reminder; Save is immediate and Back discards changes',()=>{
 const h=harness();let tree=h.render();assert.ok(text(tree,'Notifications'));assert.ok(label(tree,'Select all').props.accessibilityState.checked);
 label(tree,'Select all').props.onPress();tree=h.render();assert.equal(label(tree,'Affection received').props.accessibilityState.checked,false);
 assert.equal(label(tree,'Daily adventure reminder').props.accessibilityState.checked,true);
 label(tree,'Daily adventure reminder').props.onPress();tree=h.render();assert.equal(label(tree,'Daily adventure reminder').props.accessibilityState.checked,false);
 label(tree,'Back').props.onPress();assert.equal(h.closed,1);assert.equal(h.saved.length,0);h.h.unmount();
 const next=harness();tree=next.render();label(tree,'Touch Notes received').props.onPress();tree=next.render();
 nodes(tree).find(n=>n.props.accessibilityRole==='button').props.onPress();assert.equal(next.closed,1);assert.equal(next.saved[0].categories.touchNotes,false);
});
test('time wheel covers every minute and 12h conversion; disabling keeps selected time',()=>{
 const h=harness();let tree=h.render();let wheels=nodes(tree).filter(n=>n.type?.name==='Wheel');
 assert.equal(wheels.length,3);assert.equal(wheels[1].props.values.length,60);assert.equal(wheels[0].props.selected,7);assert.equal(wheels[2].props.selected,1);
 wheels[1].props.onSelect(29);tree=h.render();wheels=nodes(tree).filter(n=>n.type?.name==='Wheel');wheels[0].props.onSelect(11);
 tree=h.render();assert.ok(text(tree,'Every day at 12:29 PM'));
 label(tree,'Daily adventure reminder').props.onPress();tree=h.render();label(tree,'Daily adventure reminder').props.onPress();tree=h.render();assert.ok(text(tree,'Every day at 12:29 PM'));
});
test('invitation Not Now never requests OS permission; only Turn On starts permission then preferences',async()=>{
 const h=harness();let tree=h.render('NotificationSetup',{invitation:true});assert.ok(text(tree,'Never Miss a Moment of Love'));assert.equal(h.requested,0);
 nodes(tree).find(n=>n.props.onPress&&n.props.children?.props?.children==='Turn On Notifications').props.onPress();await flush();tree=h.render('NotificationSetup',{invitation:true});
 assert.equal(h.requested,1);assert.equal(tree.type,h.api.NotificationPreferencesScreen);h.h.unmount();
 const later=harness();tree=later.render('NotificationSetup',{invitation:true});nodes(tree).find(n=>n.props.onPress&&n.props.children?.props?.children==='Not Now').props.onPress();assert.equal(later.requested,0);assert.equal(later.closed,1);
});
test('Menu already granted skips OS dialog; denied offers Settings and returning continues without a second grant dialog',async()=>{
 const h=harness();h.permission='granted';h.render('NotificationSetup');await flush();assert.equal(h.render('NotificationSetup').type,h.api.NotificationPreferencesScreen);assert.equal(h.requested,0);h.h.unmount();
 const denied=harness();denied.permission='denied';denied.render('NotificationSetup');await flush();let tree=denied.render('NotificationSetup');assert.ok(text(tree,'Notifications are off'));
 nodes(tree).find(n=>n.props.onPress&&n.props.children?.props?.children==='Open Settings').props.onPress();assert.equal(denied.opened,1);
 denied.permission='granted';denied.events[0]('active');await flush();assert.equal(denied.render('NotificationSetup').type,denied.api.NotificationPreferencesScreen);assert.equal(denied.requested,0);
});
test('late permission return after identity switch cannot enter preferences',async()=>{
 const h=harness();h.permission='granted';h.render('NotificationSetup');h.epoch=2;await flush();assert.notEqual(h.render('NotificationSetup')?.type,h.api.NotificationPreferencesScreen);
});
test('Menu never paints invitation or overlay while native permission is checking, then routes only once',async()=>{
 const request=deferred(),h=harness({request:()=>request.promise}),opened=[];
 const props={overlay:true,onPreferences:()=>opened.push('preferences')};
 assert.equal(h.render('NotificationSetup',props),null);await flush();assert.equal(h.requested,1);
 assert.equal(h.render('NotificationSetup',props),null,'no custom invitation behind the system permission prompt');
 request.resolve('granted');await flush();assert.equal(h.render('NotificationSetup',props),null);
 assert.deepEqual(opened,['preferences']);h.render('NotificationSetup',props);assert.equal(opened.length,1);assert.equal(h.saved.length,0);h.h.unmount();
});
test('Menu OS refusal only shows Settings guidance; revoked permission is checked on each new entry',async()=>{
 const h=harness({request:async()=> 'denied'});const props={overlay:true,onPreferences:()=>assert.fail('must not route without permission')};
 assert.equal(h.render('NotificationSetup',props),null);await flush();const tree=h.render('NotificationSetup',props);
 assert.equal(tree.type,'Overlay');assert.ok(text(tree,'Notifications are off'));assert.equal(text(tree,'Never Miss a Moment of Love'),undefined);h.h.unmount();
 const granted=harness(),opened=[];granted.permission='granted';granted.render('NotificationSetup',{onPreferences:()=>opened.push(1)});await flush();granted.render('NotificationSetup',{onPreferences:()=>opened.push(1)});assert.equal(opened.length,1);granted.h.unmount();
 const revoked=harness();revoked.permission='denied';revoked.render('NotificationSetup',props);await flush();assert.ok(text(revoked.render('NotificationSetup',props),'Notifications are off'));assert.equal(revoked.requested,0);revoked.h.unmount();
});
test('Menu abandoned during permission check does not request OS permission or navigate later',async()=>{
 for(const reason of ['unmount','identity']){
  const check=deferred(),opened=[],h=harness({check:()=>check.promise});h.render('NotificationSetup',{onPreferences:()=>opened.push(1)});
  if(reason==='unmount')h.h.unmount();else h.epoch=2;
  check.resolve('undetermined');await flush();assert.equal(h.requested,0);assert.equal(opened.length,0);
 }
});
test('declined or throwing preferences handoff recovers visible Retry/Not Now rather than leaving an empty overlay',async()=>{
 for(const response of [()=>false,()=>{throw Error('route unavailable');}]){
  const h=harness();h.permission='granted';const props={invitation:true,onPreferences:response};
  let tree=h.render('NotificationSetup',props);nodes(tree).find(n=>n.props.children?.props?.children==='Turn On Notifications').props.onPress();await flush();
  h.render('NotificationSetup',props);tree=h.render('NotificationSetup',props);
  assert.ok(text(tree,'Couldn’t open notification preferences. Please try again.'));assert.ok(text(tree,'Not Now'));assert.equal(h.requested,0);h.h.unmount();
 }
});
test('Menu and pairing permission entries use the same real edge-back preferences route, not a preferences overlay',()=>{
 const fs=require('node:fs'),menu=fs.readFileSync('apps/mobile/app/(main)/(modals)/me.tsx','utf8');
 assert.match(menu,/notificationPickerOpen && <NotificationSetup[^>]*overlay/);
 assert.match(menu,/onPreferences=\{\(\) => \{\s*setNotificationPickerOpen\(false\);\s*router.push\('\/\(main\)\/\(modals\)\/notification-settings'\)/);
 assert.doesNotMatch(menu,/<Modal\s+visible=\{notificationPickerOpen\}/);
 const route=fs.readFileSync('apps/mobile/app/(main)/(modals)/notification-settings.tsx','utf8');
 assert.match(route,/<NotificationPreferencesScreen onClose=\{\(\) => router.back\(\)\}/);assert.doesNotMatch(route,/NotificationSetup|ScreenOverlay/);
 const options=load('apps/mobile/src/lib/main-navigation-options.ts',{'react-native':{Platform:{OS:'ios'}},'./page-edge-gesture':load('apps/mobile/src/lib/page-edge-gesture.ts'),'./burrow-surface':{ADVENTURE_LOG_BACKGROUND:'#5c2c19'}}).MAIN_CARD_OPTIONS;
 assert.equal(options.presentation,'card');assert.equal(options.gestureEnabled,true);assert.equal(options.gestureDirection,'horizontal');assert.equal(options.fullScreenGestureEnabled,false);
 assert.match(fs.readFileSync('apps/mobile/app/(main)/(modals)/_layout.tsx','utf8'),/name="notification-settings" options=\{MAIN_CARD_OPTIONS\}/);
});
