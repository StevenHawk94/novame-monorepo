const{test}=require('node:test'),assert=require('node:assert/strict');
const{load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
function fixture(){const h=hooks(),slots=[],navigation=[],calls={check:0,seen:0};let invitation={owner:'A',epoch:1,partner:'B'},owner='A',epoch=1,partner='B',seen=false,permission='granted',active='active',sync=async()=>true;
 let app;const jsx=(type,props)=>({type,props});
 const gate=load('apps/mobile/src/components/notifications/notification-invitation-gate.tsx',{
  react:{...h.react,useSyncExternalStore:(_s,get)=>get()},'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{AppState:{currentState:'active',addEventListener:(_e,fn)=>{app=fn;return{remove(){}};}}},'expo-router':{router:{push:p=>navigation.push(p)}},
  '@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},'./notification-preferences-screen':{NotificationSetup:'Setup'},
  '@/lib/notification-invitation':{getNotificationInvitation:()=>invitation,subscribeNotificationInvitation:()=>()=>{},closeNotificationInvitation:()=>{invitation=null;}},
  '@/lib/notification-preferences':{getNotificationPreferences:()=>({promptSeen:seen}),markNotificationPromptSeen:()=>{seen=true;calls.seen++;},syncNotificationPreferences:()=>sync()},
  '@/lib/notification-settings':{checkNotificationPermission:()=>{calls.check++;return typeof permission==='function'?permission():Promise.resolve(permission);}},
  '@/lib/modal-coordinator':{useActiveModalSlot:()=> 'guide',ownsModalSlot:()=>true,requestModalSlot:(...v)=>slots.push(v),releaseModalSlot(){}},
  '@/lib/burrow-store':{getBurrowSnapshot:()=>({data:{profile:{id:owner},partner:{id:partner}}}),subscribeBurrowSnapshot:()=>()=>{}},
  '@/lib/session-lifecycle':{sessionUserId:()=>owner,sessionEpoch:()=>epoch},
 }).NotificationInvitationGate;
 return{h,calls,slots,navigation,render:()=>h.render(gate),get invitation(){return invitation;},get seen(){return seen;},
  permission:p=>permission=p,sync:f=>sync=f,identity:()=>{owner='C';epoch++;},partner:p=>partner=p,app:v=>{active=v;app(v);}};}
test('already-enabled OS permission skips pairing invitation, records handled, never opens preferences or modal slot',async()=>{
 const f=fixture();assert.equal(f.render().props.visible,false);await flush();assert.equal(f.invitation,null);
 assert.equal(f.seen,true);assert.equal(f.calls.check,1);assert.equal(f.slots.length,0);assert.equal(f.navigation.length,0);f.h.unmount();
});
test('unrequested or denied permission retains the one-time invite only after both checks finish',async()=>{
 for(const permission of ['undetermined','denied']){const f=fixture(),wait=deferred();f.permission(permission);f.sync(()=>wait.promise);
  assert.equal(f.render().props.visible,false);await flush();assert.equal(f.render().props.visible,false);wait.resolve(true);await flush();
  let tree=f.render();assert.equal(tree.props.visible,true);assert.equal(f.calls.seen,0);tree.props.onShow();assert.equal(f.calls.seen,1);f.h.unmount();}
});
test('unknown permission or abandoned/changed identity cannot prompt or consume another account invitation',async()=>{
 for(const reason of ['error','unmount','identity','partner']){const f=fixture(),wait=deferred();f.permission(()=>wait.promise);f.render();
  if(reason==='unmount')f.h.unmount();if(reason==='identity')f.identity();if(reason==='partner'){f.partner('D');f.render();}
  if(reason==='error')wait.reject(Error('unavailable'));else wait.resolve('granted');await flush();
  assert.equal(f.calls.seen,0,reason);assert.equal(f.slots.length,0);assert.equal(f.navigation.length,0);f.h.unmount();}
});
test('foreground permission recheck suppresses an invitation before it can reappear after OS Settings',async()=>{
 const f=fixture();f.permission('denied');f.render();await flush();assert.equal(f.render().props.visible,true);
 f.app('background');f.render();f.permission('granted');f.app('active');f.render();await flush();assert.equal(f.invitation,null);assert.equal(f.navigation.length,0);f.h.unmount();
});
