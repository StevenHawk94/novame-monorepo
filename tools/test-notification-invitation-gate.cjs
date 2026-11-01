const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
function harness(){
 const h=hooks(),request=deferred(),events=[],routes=[];let invitation={owner:'A',epoch:1,partner:'B'},seen=false,activeSlot,slotOwner,closed=0,marked=0;
 let snapshot={data:{profile:{id:'A'},partner:{id:'B'}},pairInvalidated:false};
 const jsx=(type,props)=>({type,props}),owner='notification-pairing-invitation';
 const api=load('apps/mobile/src/components/notifications/notification-invitation-gate.tsx',{
  react:{...h.react,useSyncExternalStore:(_subscribe,get)=>get()},'react/jsx-runtime':{jsx,jsxs:jsx},
  'expo-router':{router:{push:path=>routes.push(path)}},
  'react-native':{AppState:{currentState:'active',addEventListener:(_event,fn)=>{events.push(fn);return{remove(){}};}}},
  '@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},'./notification-preferences-screen':{NotificationSetup:'Setup'},
  '@/lib/notification-invitation':{getNotificationInvitation:()=>invitation,subscribeNotificationInvitation:()=>()=>{},closeNotificationInvitation:()=>{closed++;invitation=null;}},
  '@/lib/notification-preferences':{getNotificationPreferences:()=>({promptSeen:seen}),markNotificationPromptSeen:()=>{marked++;seen=true;},syncNotificationPreferences:()=>request.promise},
  '@/lib/notification-settings':{checkNotificationPermission:async()=> 'undetermined'},
  '@/lib/modal-coordinator':{useActiveModalSlot:()=>activeSlot,ownsModalSlot:key=>key===slotOwner,requestModalSlot:(kind,key)=>{if(!activeSlot){activeSlot=kind;slotOwner=key;}},releaseModalSlot:(kind,key)=>{if(key===slotOwner){activeSlot=undefined;slotOwner=undefined;}}},
  '@/lib/burrow-store':{getBurrowSnapshot:()=>snapshot,subscribeBurrowSnapshot:()=>()=>{}},
  '@/lib/session-lifecycle':{sessionUserId:()=> 'A',sessionEpoch:()=>1},
 });
 return{h,events,request,routes,render:()=>h.render(api.NotificationInvitationGate),get marked(){return marked;},get closed(){return closed;},set seen(value){seen=value;},
  clearData(){snapshot={...snapshot,data:null};},
  set partner(value){snapshot={...snapshot,data:{...snapshot.data,partner:value?{id:value}:null}};},otherModal(){activeSlot='announcement';slotOwner='announcement';}};
}
test('first success waits for account receipt and a guide slot, marks only on actual show, Settings background retains setup',async()=>{
 const h=harness();assert.equal(h.render().props.visible,false);h.request.resolve(true);await flush();h.render();let view=h.render();assert.equal(view.props.visible,true);assert.equal(h.marked,0);
 view.props.onShow();assert.equal(h.marked,1);h.events[0]('background');view=h.render();assert.equal(view.props.visible,true);
 h.events[0]('active');view=h.render();assert.equal(view.props.visible,true);assert.equal(h.marked,1);view.props.onRequestClose();assert.equal(h.render().props.visible,false);h.h.unmount();
});
test('existing account receipt suppresses automatic invitation; unreadiness never claims another modal slot',async()=>{
 const seen=harness();seen.seen=true;seen.render();seen.request.resolve(true);await flush();assert.equal(seen.closed,1);assert.equal(seen.render().props.visible,false);
 const waiting=harness();waiting.otherModal();waiting.render();waiting.request.resolve(true);await flush();assert.equal(waiting.render().props.visible,false);assert.equal(waiting.marked,0);
});
test('remote unpair or different partner closes old invitation; offline receipt cannot infer first use',async()=>{
 const h=harness();h.render();h.request.resolve(true);await flush();h.render();h.partner='C';assert.equal(h.render().props.visible,false);assert.equal(h.closed,1);
 const offline=harness();offline.render();offline.request.resolve(false);await flush();assert.equal(offline.render().props.visible,false);assert.equal(offline.marked,0);
});
test('empty bootstrap during initial authentication does not dereference a missing profile',()=>{
 const h=harness();h.clearData();assert.equal(h.render().props.visible,false);h.h.unmount();
});
test('pairing invitation releases its guide overlay before opening the swipe-back preferences route',async()=>{
 const h=harness();h.render();h.request.resolve(true);await flush();h.render();const view=h.render();view.props.onShow();
 assert.equal(h.routes.length,0);assert.equal(view.props.children.props.invitation,true);
 view.props.children.props.onPreferences();assert.equal(h.closed,1);assert.deepEqual(h.routes,['/(main)/(modals)/notification-settings']);assert.equal(h.render().props.visible,false);h.h.unmount();
});
