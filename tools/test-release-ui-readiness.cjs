const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,deferred,flush,clock}=require('./lifecycle-test-utils.cjs');
test('store display preparation is single-flight, shared on first read, retryable and invalidated by generation',async()=>{
 const requests=[],{createStorePricingState}=load('apps/mobile/src/lib/store-pricing-state.ts');let now=100;
 const state=createStorePricingState(()=>{const d=deferred();requests.push(d);return d.promise;},()=>now,1000);
 const a=state.load(),b=state.load();assert.equal(a,b);await flush();assert.equal(requests.length,1);
 requests[0].resolve({trial:true,price:42});await a;assert.equal(state.read().pricing.trial,true);
 assert.equal(await state.load(),state.read().pricing);assert.equal(requests.length,1);
 now+=1001;const old=state.load();await flush();state.reset();const current=state.load();await flush();
 requests[1].resolve({trial:true,old:true});await old;assert.equal(state.read().pricing,null);
 requests[2].resolve({trial:false,price:44});await current;assert.equal(state.read().pricing.price,44);
 const failed=state.load(true);await flush();requests[3].reject(Error('offline'));await failed;assert.equal(state.read().status,'error');assert.equal(state.read().pricing,null);
 const retry=state.load();await flush();requests[4].resolve({trial:true,price:45});await retry;assert.equal(state.read().status,'ready');
});
function pairing(options={}){
 const h=hooks(),time=clock(),identity={owner:'A',epoch:1};let focused=true,permission=options.permission??'undetermined',seen=!!options.seen,closed=0;
 const routes=[],marks=[],back=new Set(),pairListeners=new Set(),snapshot={data:{profile:{id:'A'},partner:{id:'B'},pairVersion:'v1'},pairInvalidated:false};let pairGeneration=0;
 if(options.onboarding){snapshot.data=null;snapshot.pairInvalidated=true;}
 const life={sessionUserId:()=>identity.owner,sessionEpoch:()=>identity.epoch,subscribeSessionIdentity:()=>()=>{}};
 const registry=load('apps/mobile/src/lib/pairing-notification-return.ts',{'./session-lifecycle':life});
 const jsx=(type,props)=>({type,props});
 const {usePairingNotificationCompletion}=load('apps/mobile/src/components/notifications/use-pairing-notification-completion.tsx',{
  '@/lib/bunny-identity':{useBunnyIdentity:()=>null},'@/lib/pairing-bunny-handoff':{preparePairingBunnyHandoff:()=>({commit(){},cancel(){}})},
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'expo-router':{router:{push:p=>routes.push(p)}},
  'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})},BackHandler:{addEventListener:(_,f)=>{back.add(f);return{remove:()=>back.delete(f)};}}},
  '@react-navigation/native':{useIsFocused:()=>focused},'@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},
  './notification-preferences-screen':{NotificationSetup:'Setup'},'@/lib/session-lifecycle':life,
  '@/lib/burrow-store':{getBurrowSnapshot:()=>snapshot,burrowPairGeneration:()=>pairGeneration},'@/lib/notification-settings':{checkNotificationPermission:()=>typeof permission==='function'?permission():Promise.resolve(permission)},
  '@/lib/friends-api':{subscribePairingStatus:f=>{pairListeners.add(f);return()=>pairListeners.delete(f);}},
  '@/lib/notification-preferences':{getNotificationPreferences:()=>({promptSeen:seen}),markNotificationPromptSeen:()=>{seen=true;marks.push('seen');},syncNotificationPreferences:()=>options.sync?.()??Promise.resolve(true)},
  '@/lib/async-lifecycle':load('apps/mobile/src/lib/async-lifecycle.ts',{},time.globals),
  '@/lib/pairing-notification-return':registry,
 },time.globals);
 const scope=load('apps/mobile/src/lib/pairing-presentation-scope.ts',{'./session-lifecycle':life,'./burrow-store':{burrowPairGeneration:()=>pairGeneration,getBurrowSnapshot:()=>snapshot}});
 const proof=options.onboarding&&!options.unconfirmed?scope.capturePairingPresentationScope('A','B','v1'):undefined;
 const render=()=>h.settle(()=>usePairingNotificationCompletion({owner:'A',partner:'B',pairVersion:'v1',origin:options.onboarding?'onboarding':'main',confirmedPresentation:proof,onComplete:()=>closed++}));
 const {PairingCompletionPage}=load('apps/mobile/src/components/onboarding/pairing-completion-page.tsx',{
  'react/jsx-runtime':{jsx,jsxs:jsx},'./partner-pairing-ui':{PairingConnectedPage:'ConnectedPage'},
  '@/components/notifications/use-pairing-notification-completion':{usePairingNotificationCompletion},
 });
 const renderPage=()=>h.render(()=>PairingCompletionPage({self:{name:'Alice'},partner:{userId:'B',name:'Bob'},pairVersion:'v1',confirmedPresentation:proof,onContinue:()=>closed++}));
 return {h,time,render,renderPage,routes,marks,back,registry,snapshot,identity,proof,pairListeners,pairStatus:status=>pairListeners.forEach(f=>f(status)),revoke:()=>pairGeneration++,focused:v=>focused=v,get closed(){return closed;}};
}
test('success remains on source until Not Now, repeated close completes once, no global invitation/navigation',async()=>{
 const f=pairing();f.render();await flush();await f.render().requestClose();let state=f.render();
 assert.equal(state.invitation.props.visible,true);assert.equal(f.closed,0);assert.equal(f.routes.length,0);
 state.invitation.props.onShow();assert.equal(f.marks.length,1);
 state.invitation.props.children.props.onClose();state.invitation.props.children.props.onClose();assert.equal(f.closed,1);f.h.unmount();
});
test('enabled/previously handled notifications skip invitation; unavailable checks have a bounded continuation',async()=>{
 for(const options of [{permission:'granted'},{seen:true}]){const f=pairing(options);f.render();await flush();await f.render().requestClose();assert.equal(f.closed,1);assert.equal(f.render().invitation.props.visible,false);assert.equal(f.routes.length,0);f.h.unmount();}
 const wait=deferred(),f=pairing({permission:()=>wait.promise});f.render();const close=f.render().requestClose();f.time.advance(2501);await flush();await close;assert.equal(f.closed,1);wait.resolve('undetermined');await flush();assert.equal(f.render().invitation.props.visible,false);f.h.unmount();
});
test('notification settings is a native child route; completion waits for source focus and is one-shot',async()=>{
 const f=pairing();f.render();await flush();await f.render().requestClose();const state=f.render();state.invitation.props.onShow();state.invitation.props.children.props.onPreferences();
 assert.equal(f.closed,0);assert.equal(f.render().preferences,true);assert.equal(f.routes[0].pathname,'/(main)/pairing-notification-settings');
 const id=f.routes[0].params.returnId;f.focused(false);f.render();f.registry.completePairingNotificationReturn(id);f.render();assert.equal(f.closed,0);
 f.focused(true);f.render();assert.equal(f.closed,1);f.registry.completePairingNotificationReturn(id);assert.equal(f.closed,1);f.h.unmount();
});
test('Android Back on success uses the same invitation, but never captures Back from the settings child',async()=>{
 const f=pairing();f.render();await flush();assert.equal(f.back.size,1);assert.equal([...f.back][0](),true);await flush();
 assert.equal(f.render().invitation.props.visible,true);assert.equal(f.closed,0);
 f.focused(false);f.render();assert.equal(f.back.size,0);f.h.unmount();
});
test('account/unpair/unmount revokes settings continuation and late permission cannot navigate',async()=>{
 for(const change of ['identity','unpair','unmount']){const wait=deferred(),f=pairing({permission:()=>wait.promise});f.render();const close=f.render().requestClose();
 if(change==='identity')f.identity.epoch++;if(change==='unpair')f.snapshot.pairInvalidated=true;if(change==='unmount')f.h.unmount();
 wait.resolve('undetermined');await flush();await close;assert.equal(f.closed,0);assert.equal(f.routes.length,0);f.h.unmount();}
});
test('fresh onboarding Continue uses its confirmed receipt without waiting for a Home DTO or lowering its privacy barrier',async()=>{
 const unconfirmed=pairing({onboarding:true,unconfirmed:true});unconfirmed.render();await flush();await unconfirmed.render().requestClose();assert.equal(unconfirmed.closed,0);assert.equal(unconfirmed.render().invitation.props.visible,false);unconfirmed.h.unmount();
 const f=pairing({onboarding:true});f.render();await flush();await f.render().requestClose();
 assert.equal(f.render().invitation.props.visible,true);assert.equal(f.closed,0);assert.equal(f.snapshot.data,null);assert.equal(f.snapshot.pairInvalidated,true);
 f.render().invitation.props.onShow();f.render().invitation.props.children.props.onClose();assert.equal(f.closed,1);f.h.unmount();
 for(const option of [{permission:'granted'},{seen:true}]){const done=pairing({onboarding:true,...option});done.render();await flush();await done.render().requestClose();assert.equal(done.closed,1);assert.equal(done.render().invitation.props.visible,false);done.h.unmount();}
});
test('an already-prepared Solo DTO cannot block the freshly confirmed success receipt, and its matching first paired DTO preserves continuation',async()=>{
 const f=pairing({onboarding:true});f.snapshot.data={profile:{id:'A'},partner:null,pairAccessVerified:true};f.snapshot.pairInvalidated=false;
 f.render();await flush();await f.render().requestClose();assert.equal(f.render().invitation.props.visible,true);
 f.snapshot.data={profile:{id:'A'},partner:{id:'B'},pairVersion:'v1',pairAccessVerified:true};
 f.render().invitation.props.children.props.onClose();assert.equal(f.closed,1);f.h.unmount();
});
test('real success-page wrapper forwards the onboarding receipt into the controller even before avatar owner state is ready',async()=>{
 const f=pairing({onboarding:true});let page=f.renderPage();await flush();page.props.children[0].props.onContinue();await flush();
 page=f.renderPage();assert.equal(page.props.children[1].props.visible,true);assert.equal(f.closed,0);
 page.props.children[1].props.children.props.onClose();assert.equal(f.closed,1);f.h.unmount();
 const ui=fs.readFileSync('apps/mobile/src/components/onboarding/burrow-onboarding-pages.tsx','utf8');
 assert.match(ui,/confirmedPresentation=\{p.pairingPresentation\}/);assert.match(ui,/pairVersion=\{p.pairingPresentation\?\.pairVersion\}/);
});
test('confirmed onboarding receipt survives the settings return, but revocation even before the first Home DTO defeats late callbacks',async()=>{
 const f=pairing({onboarding:true});f.render();await flush();await f.render().requestClose();f.render().invitation.props.children.props.onPreferences();f.render();
 f.focused(false);f.render();f.registry.completePairingNotificationReturn(f.routes[0].params.returnId);f.render();assert.equal(f.closed,0);
 f.focused(true);f.render();assert.equal(f.closed,1);f.h.unmount();
 for(const change of ['revoke','identity','unmount','other-pair']){const wait=deferred(),late=pairing({onboarding:true,permission:()=>wait.promise});late.render();const closing=late.render().requestClose();
 if(change==='revoke')late.revoke();if(change==='identity')late.identity.epoch++;if(change==='unmount')late.h.unmount();if(change==='other-pair')late.snapshot.data={profile:{id:'A'},partner:{id:'C'},pairVersion:'v2'};
 wait.resolve('undetermined');await flush();await closing;assert.equal(late.closed,0);assert.equal(late.routes.length,0);assert.equal(late.render().invitation.props.visible,false);late.h.unmount();}
});
test('authenticated pairing reconciliation keeps the same new partner usable but revokes an unpair even with no Home DTO',async()=>{
 const main=pairing();main.render();assert.equal(main.pairListeners.size,0);main.h.unmount();
 for(const changed of [false,true]){const f=pairing({onboarding:true});f.render();await flush();assert.equal(f.pairListeners.size,1);
 f.pairStatus({paired:true,partner:{userId:'B'},fetchedAt:Date.now()});await f.render().requestClose();assert.equal(f.render().invitation.props.visible,true);
 const close=f.render().invitation.props.children.props.onClose;
 f.pairStatus(changed?{paired:true,partner:{userId:'C'},fetchedAt:Date.now()}:{paired:false,partner:null,fetchedAt:Date.now()});assert.equal(f.render().invitation.props.visible,false);close();assert.equal(f.closed,0);
 f.h.unmount();assert.equal(f.pairListeners.size,0);}
});
test('no-photo Touch remains absent; with a personal photo the entry exists solo, but pairing gate precedes every draft/quota path',()=>{
 const route=fs.readFileSync('apps/mobile/app/(main)/room-interaction.tsx','utf8'),entry=fs.readFileSync('apps/mobile/src/components/burrow/touch-note-entry.tsx','utf8');
 assert.match(route,/ownToy&&toyPhoto&&<TouchNoteEntry/);assert.doesNotMatch(route,/ownToy&&toyPhoto&&data.partner&&<TouchNoteEntry/);
 assert.ok(entry.indexOf('if(requirePartner())return')<entry.indexOf('if(touchDraft()||touchRecording())'));
 for(const path of ['partner-connected-screen','burrow-onboarding-pages'])assert.doesNotMatch(fs.readFileSync(`apps/mobile/src/components/onboarding/${path}.tsx`,'utf8'),/inviteNotificationsAfterPairing/);
});
