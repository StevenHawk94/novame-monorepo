const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,clock,deferred,flush}=require('./lifecycle-test-utils.cjs');
const domain=load('packages/domain/src/notification-preferences.ts');
const jsx=(type,props)=>({type,props});
function nodes(node,out=[]){if(!node||typeof node!=='object')return out;out.push(node);for(const c of [node.props?.children].flat(Infinity))nodes(c,out);return out;}
function flow(origin='main',options={}){
 const parent=hooks(),child=hooks(),time=clock(),identity={owner:'A',epoch:1},pairListeners=new Set(),storeListeners=new Set(),sessionListeners=new Set();
 const appListeners=new Set();let focused=true,generation=0,seen=false,completed=0,cancelled=0,requests=0,route=origin==='onboarding'?['(onboarding)']:['(main)',options.page??'affection'];
 const original=route.join('/'),routes=[],back=new Set(),os=deferred();
 const snapshot={data:origin==='onboarding'?null:{profile:{id:'A'},partner:{id:'B'},pairVersion:'v1',pairAccessVerified:true},receivedAt:1000,pairInvalidated:origin==='onboarding'};
 const life={sessionUserId:()=>identity.owner,sessionEpoch:()=>identity.epoch,subscribeSessionIdentity:fn=>{sessionListeners.add(fn);return()=>sessionListeners.delete(fn);}};
 const store={getBurrowSnapshot:()=>snapshot,burrowPairGeneration:()=>generation,subscribeBurrowSnapshot:fn=>{storeListeners.add(fn);return()=>storeListeners.delete(fn);}};
 const registry=load('apps/mobile/src/lib/pairing-notification-return.ts',{'./session-lifecycle':life});
 const scope=load('apps/mobile/src/lib/pairing-presentation-scope.ts',{'./session-lifecycle':life,'./burrow-store':store});
 const proof=scope.capturePairingPresentationScope('A','B','v1');
 const preferences={getNotificationPreferences:()=>({promptSeen:seen,preferences:domain.defaultNotificationPreferences()}),markNotificationPromptSeen:()=>{seen=true;},syncNotificationPreferences:()=>options.sync??Promise.resolve(true)};
 const permission={checkNotificationPermission:()=>options.permissionRead?options.permissionRead():Promise.resolve(options.permission??'undetermined'),requestNotificationPermission:()=>{requests++;return os.promise;}};
 const native={Text:'Text',View:'View',Pressable:'Button',ScrollView:'Scroll',ActivityIndicator:'Spinner',StyleSheet:{create:x=>x},
  BackHandler:{addEventListener:(_,fn)=>{back.add(fn);return{remove:()=>back.delete(fn)};}},
  AppState:{currentState:'active',addEventListener:(_,fn)=>{appListeners.add(fn);return{remove:()=>appListeners.delete(fn)};}},Linking:{openSettings:async()=>{}}};
 const setup=load('apps/mobile/src/components/notifications/notification-preferences-screen.tsx',{
  react:child.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':native,'@novame/domain':domain,'expo-linear-gradient':{LinearGradient:'Gradient'},
  '@expo/vector-icons':{MaterialIcons:'Icon'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:20,bottom:20})},
  '@/lib/notification-settings':permission,'@/lib/notification-preferences':preferences,'@/lib/session-lifecycle':life,
  '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844})},'@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},
 });
 const api=load('apps/mobile/src/components/notifications/use-pairing-notification-completion.tsx',{
  '@/lib/bunny-identity':{useBunnyIdentity:()=>null},'@/lib/pairing-bunny-handoff':{preparePairingBunnyHandoff:()=>({commit(){},cancel(){}})},
  react:parent.react,'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':native,'expo-router':{useSegments:()=>route,router:{push:p=>{if(options.throwNavigation)throw Error('navigation unavailable');routes.push(p);route=[p.pathname];}}},
  '@react-navigation/native':{useIsFocused:()=>focused},'@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},
  './notification-preferences-screen':setup,'@/lib/notification-settings':permission,'@/lib/notification-preferences':preferences,
  '@/lib/session-lifecycle':life,'@/lib/burrow-store':store,'@/lib/pairing-presentation-scope':scope,
  '@/lib/friends-api':{subscribePairingStatus:fn=>{pairListeners.add(fn);return()=>pairListeners.delete(fn);}},
  '@/lib/async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},time.globals),'@/lib/pairing-notification-return':registry,
 },time.globals);
 const props={owner:'A',partner:'B',pairVersion:'v1',origin,confirmedPresentation:proof,...(options.openPreferences?{openPreferences:id=>options.openPreferences(id,routes)}:{}),onComplete:()=>{completed++;route=origin==='onboarding'?['(onboarding)','paywall']:original.split('/');},onInvalidated:()=>cancelled++};
 const render=()=>parent.settle(()=>api.usePairingNotificationCompletion(props));
 const renderSetup=()=>child.render(()=>setup.NotificationSetup(render().invitation.props.children.props));
 return {render,renderSetup,snapshot,identity,routes,registry,proof,original,parent,child,os,back,time,
  get completed(){return completed;},get cancelled(){return cancelled;},get requests(){return requests;},get route(){return route.join('/');},
  markSeen:()=>{seen=true;},app:value=>{native.AppState.currentState=value;appListeners.forEach(fn=>fn(value));},focused:v=>focused=v,source:()=>{route=original.split('/');},pair:status=>pairListeners.forEach(fn=>fn(status)),
  revalidate(){snapshot.pairInvalidated=true;storeListeners.forEach(fn=>fn());},
  confirmed(){snapshot.pairInvalidated=false;storeListeners.forEach(fn=>fn());},
  revoke(){generation++;storeListeners.forEach(fn=>fn());},
  async open(){render();await flush();await render().requestClose();assert.equal(render().invitation.props.visible,true);render().invitation.props.onShow();},
  async turnOn(){const button=nodes(renderSetup()).find(n=>n.props?.children?.props?.children==='Turn On Notifications');assert.ok(button);button.props.onPress();await flush();},
  dispose(){child.unmount();parent.unmount();},
 };
}
test('cache invalidation sentinel is not an authenticated unpair and cannot permanently disable onboarding Continue',async()=>{
 const f=flow('onboarding');await f.open();f.pair({paired:false,partner:null,fetchedAt:0});f.render();
 f.pair({paired:true,partner:{userId:'B'},fetchedAt:Date.now()});f.render().invitation.props.children.props.onClose();
 assert.equal(f.completed,1);assert.equal(f.route,'(onboarding)/paywall');f.dispose();
});
test('actual OS grant while private relationship data revalidates opens preferences, never an empty touch-blocking invitation',async()=>{
 for(const origin of ['main','onboarding']){const f=flow(origin);await f.open();await f.turnOn();f.revalidate();f.render();
  f.os.resolve('granted');await flush();f.renderSetup();await flush();f.render();
  assert.equal(f.requests,1);assert.equal(f.routes.length,1);assert.equal(f.render().invitation.props.visible,false);assert.equal(f.completed,0);
  f.confirmed();f.focused(false);f.render();f.registry.completePairingNotificationReturn(f.routes[0].params.returnId);f.render();assert.equal(f.completed,0);
  f.source();f.focused(true);f.render();assert.equal(f.completed,1);assert.equal(f.route,origin==='onboarding'?'(onboarding)/paywall':f.original);f.dispose();}
});
test('Not Now only advances onboarding; passive Affection, Home and Menu retain their source and never navigate to a paywall',async()=>{
 for(const origin of ['onboarding','main'])for(const page of ['affection','(tabs)/love','menu','game-room','(tabs)']){
  const f=flow(origin,{page});await f.open();f.render().invitation.props.children.props.onClose();f.render().invitation.props.children.props.onClose();
  assert.equal(f.completed,1);assert.equal(f.routes.length,0);assert.equal(f.route,origin==='onboarding'?'(onboarding)/paywall':f.original);f.dispose();}
});
test('preferences return during revalidation is not consumed into a permanent lock',async()=>{
 const f=flow();await f.open();f.render().invitation.props.children.props.onPreferences();f.render();f.focused(false);f.render();f.revalidate();
 f.registry.completePairingNotificationReturn(f.routes[0].params.returnId);f.render();f.confirmed();f.source();f.focused(true);f.render();
 assert.equal(f.completed,1);assert.equal(f.render().preferences,false);f.dispose();
});
test('failed preferences navigation keeps a visible retry, and never leaves a blank overlay or a consumed handoff',async()=>{
 const f=flow('main',{throwNavigation:true});await f.open();await f.turnOn();f.os.resolve('granted');await flush();
 assert.doesNotThrow(()=>f.renderSetup());await flush();const parent=f.render();assert.match(parent.error,/Couldn’t open/);assert.equal(f.routes.length,0);assert.equal(f.completed,0);
 assert.equal(f.render().invitation.props.visible,true);f.render().invitation.props.children.props.onClose();assert.equal(f.completed,1);f.dispose();
});
test('confirmed unpair, relationship replacement, identity change and unmount reject late grants without stale navigation',async()=>{
 for(const change of ['unpair','replacement','identity','unmount']){const f=flow('onboarding');await f.open();await f.turnOn();
  if(change==='unpair')f.pair({paired:false,partner:null,fetchedAt:Date.now()});
  if(change==='replacement')f.pair({paired:true,partner:{userId:'C'},fetchedAt:Date.now()});
  if(change==='identity')f.identity.epoch++;
  if(change==='unmount')f.parent.unmount();
  f.os.resolve('granted');await flush();f.renderSetup();await flush();assert.equal(f.routes.length,0);assert.equal(f.completed,0);f.dispose();}
});
test('a native pairing modal uses its own child stack, not a sibling card behind its UIKit window',async()=>{
 const f=flow('main',{openPreferences:(id,routes)=>routes.push({local:true,params:{returnId:id}})});await f.open();
 f.render().invitation.props.children.props.onPreferences();f.render();assert.equal(f.routes.length,1);assert.equal(f.routes[0].local,true);
 f.focused(false);f.render();f.registry.completePairingNotificationReturn(f.routes[0].params.returnId);f.render();assert.equal(f.completed,0);
 f.focused(true);f.render();assert.equal(f.completed,1);assert.equal(f.route,f.original);f.dispose();
 const fs=require('node:fs'),source=fs.readFileSync('apps/mobile/src/components/onboarding/partner-connected-screen.tsx','utf8');
 assert.match(source,/NavigationIndependentTree/);assert.match(source,/navigation\.push\('preferences'/);assert.match(source,/screenOptions=\{MAIN_CARD_OPTIONS\}/);
});
test('fresh authenticated unpaired bootstrap revokes after a privacy gap, but a pre-receipt Solo DTO does not',async()=>{
 for(const origin of ['main','onboarding']){const f=flow(origin);await f.open();f.revalidate();
  f.snapshot.data={profile:{id:'A'},partner:null,pairAccessVerified:true};f.snapshot.receivedAt=2000;f.confirmed();
  assert.equal(f.cancelled,1);assert.equal(f.render().invitation.props.visible,false);await f.render().requestClose();assert.equal(f.completed,0);f.dispose();}
});
test('an unrelated root page covering success releases its invitation and click lock without late navigation',async()=>{
 const f=flow();await f.open();const old=f.render().invitation.props.children.props;await f.turnOn();f.focused(false);f.render();
 assert.equal(old.onPreferences(),false);old.onClose();f.os.resolve('granted');await flush();
 assert.equal(f.render().invitation.props.visible,false);assert.equal(f.routes.length,0);f.focused(true);f.render();assert.equal(f.completed,0);f.dispose();
});

test('slow/offline account preferences cannot swallow the one-time invitation or block Continue',async()=>{
 for(const sync of [new Promise(()=>{}),Promise.resolve(false)]){const f=flow('main',{sync});await f.open();assert.equal(f.completed,0);
 f.render().invitation.props.children.props.onClose();assert.equal(f.completed,1);f.dispose();}
});
test('native OS-check failure retains the existing bounded continuation; a late answer cannot cover the returned source',async()=>{
 const pending=deferred(),f=flow('main',{permissionRead:()=>pending.promise});f.render();const closing=f.render().requestClose();f.time.advance(2501);await flush();await closing;
 assert.equal(f.completed,1);assert.equal(f.render().checking,false);pending.resolve('undetermined');await flush();assert.equal(f.render().invitation.props.visible,false);f.dispose();
});

test('server prompt-seen arriving while reading success supersedes an earlier cached ask',async()=>{
 const f=flow();f.render();await flush();f.markSeen();await f.render().requestClose();assert.equal(f.completed,1);assert.equal(f.render().invitation.props.visible,false);f.dispose();
});
test('permission enabled in Settings while success is backgrounded is rechecked before closing',async()=>{
 let permission='undetermined';const f=flow('main',{permissionRead:()=>Promise.resolve(permission)});f.render();await flush();f.app('background');f.render();permission='granted';f.app('active');f.render();await f.render().requestClose();assert.equal(f.completed,1);assert.equal(f.render().invitation.props.visible,false);f.dispose();
});
