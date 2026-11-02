const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
function harness({paired=false,route='game-room'}={}){
 const h=hooks(),requests=[],listeners=[],invitations=[];let owner='A',epoch=1,segments=['(main)',route],overlay=false,focused=true;
 let state={pairInvalidated:false,data:{profile:{id:'A',display_name:'Alice',avatar_url:'https://test/self',is_default_avatar:false},partner:null,pairAccessVerified:true}};
 const pair=(version='one')=>{state={pairInvalidated:false,data:{...state.data,profile:{id:owner,display_name:'Alice'},partner:{id:'B',display_name:'Bob',avatar_url:'https://test/bob',is_default_avatar:false},pairVersion:version,pairAccessVerified:true}};};
 if(paired)pair();let dismissedKeyboard=0;
 const disk=new Map();const journal=load('apps/mobile/src/lib/partner-connection-presented.ts',{
  './storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},'../shared/storage/keys':{kPartnerConnectionPresented:{name:'presented'}},
  './session-lifecycle':{sessionUserId:()=>owner,subscribeSessionIdentity(){}},
 }).partnerConnectionPresented;
 const jsx=(type,props)=>({type,props});
 const api=load('apps/mobile/src/components/main/partner-connection-gate.tsx',{
 react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
 '@react-navigation/native':{useIsFocused:()=>focused},
 '@/lib/overlay-presence':{useOverlayPresent:()=>overlay},
 '@/lib/notification-invitation':{inviteNotificationsAfterPairing:(...args)=>invitations.push(args)},
 '@/lib/partner-connection-presented':{partnerConnectionPresented:journal},
 'react-native':{AppState:{currentState:'active',addEventListener:(_,fn)=>{listeners.push(fn);return{remove(){}};}},Keyboard:{dismiss:()=>dismissedKeyboard++}},
 'expo-router':{useSegments:()=>segments,router:new Proxy({},{get(){throw Error('must not navigate');}})},
 'expo-image':{Image:{prefetch:url=>{const d=deferred();requests.push({url,...d});return d.promise;}}},
 '@/components/ui/screen-overlay':{ScreenOverlay:'Overlay'},'@/components/onboarding/partner-pairing-ui':{PairingConnectedPage:'Connected'},
 '@/lib/burrow-store':{useBurrowSnapshot:()=>state,getBurrowSnapshot:()=>state},
 '@/lib/session-lifecycle':{sessionUserId:()=>owner,sessionEpoch:()=>epoch},'@/lib/async-lifecycle':{withDeadline:p=>p},
 });
 const render=()=>h.render(api.PartnerConnectionGate).props.children[0];
 return{render,h,requests,pair,listeners,invitations,journal,setFocused:v=>{focused=v;},setOverlay:v=>{overlay=v;},get state(){return state;},set state(v){state=v;},get keyboard(){return dismissedKeyboard;},route:r=>{segments=['(main)',r];},switch(){owner='C';epoch++;},async ready(){requests.forEach(r=>r.resolve(true));await flush();}};
}
test('a retained Main behind another root page never covers it with a dead success overlay; pending presentation resumes only on its own focus',async()=>{
 const h=harness({route:'affection'});h.render();h.setFocused(false);h.pair();h.render();assert.equal(h.requests.length,0);assert.equal(h.render().props.visible,false);
 h.setFocused(true);h.render();await h.ready();assert.equal(h.render().props.visible,true);h.setFocused(false);assert.equal(h.render().props.visible,false);h.h.unmount();
});
test('shown generation survives profile edits and a temporary accepted solo projection',async()=>{
 const h=harness();h.render();h.pair();h.render();await h.ready();h.render().props.onRequestClose();h.render();
 h.state={...h.state,data:{...h.state.data,profile:{id:'A',display_name:'New name'}}};assert.equal(h.render().props.visible,false);
 h.state={...h.state,data:{...h.state.data,partner:null,pairVersion:undefined}};h.render();h.pair('one');h.render();await h.ready();assert.equal(h.render().props.visible,false);h.h.unmount();
});
test('explicit success claims before route/global effects observe the receipt; late verification cannot repeat it',async()=>{
 const h=harness();h.render();h.route('pair-partner');h.render();h.journal.mark('A','B','one');h.route('index');h.render();h.pair();h.render();await h.ready();assert.equal(h.render().props.visible,false);h.h.unmount();
});
test('pairing during launch announcement waits and resumes without losing its pending success',async()=>{
 const h=harness();h.render();h.setOverlay(true);h.pair();h.render();assert.equal(h.requests.length,0);assert.equal(h.render().props.visible,false);
 h.setOverlay(false);h.render();assert.equal(h.requests.length,0);await h.ready();assert.equal(h.render().props.visible,true);h.h.unmount();
});
test('incoming pairing on an arbitrary room prepares first, then overlays; closing performs no navigation',async()=>{
 const h=harness();assert.equal(h.render().props.visible,false);h.pair();assert.equal(h.render().props.visible,false);assert.equal(h.requests.length,0);
 await h.ready();let tree=h.render();assert.equal(tree.props.visible,true);assert.equal(tree.props.children.props.partner.name,'Bob');
 tree.props.children.props.onContinue();assert.equal(h.render().props.visible,false);assert.equal(h.keyboard,1);h.h.unmount();
});
test('duplicate broadcasts and same-pair refreshes never repeat a dismissed connection',async()=>{
 const h=harness();h.render();h.pair();h.render();await h.ready();h.render().props.onRequestClose();h.render();
 h.state={...h.state,pairInvalidated:true};assert.equal(h.render().props.visible,false);
 h.state={...h.state,pairInvalidated:false};assert.equal(h.render().props.visible,false);assert.equal(h.requests.length,0);h.h.unmount();
});
test('a pending connection waits for verification, never for image I/O',async()=>{
 const h=harness();h.render();h.pair();h.state={...h.state,pairInvalidated:true};h.render();
 assert.equal(h.render().props.visible,false);assert.equal(h.requests.length,0);
 h.state={...h.state,pairInvalidated:false};h.render();assert.equal(h.render().props.visible,true);h.h.unmount();
});
test('cold restoration and explicit invite success do not create a second global prompt',async()=>{
 const restored=harness({paired:true});restored.render();await flush();assert.equal(restored.requests.length,0);assert.equal(restored.render().props.visible,false);restored.h.unmount();
 const inline=harness({route:'pair-partner'});inline.render();inline.pair();inline.render();await flush();assert.equal(inline.requests.length,0);inline.route('moments');assert.equal(inline.render().props.visible,false);inline.h.unmount();
});
test('explicit minimal pairing receipt followed by verified bootstrap on Home announces only inline',async()=>{
 const h=harness();h.render();h.route('pair-partner');h.render();h.pair();
 h.state={...h.state,data:{...h.state.data,pairAccessVerified:undefined}};h.render();
 h.route('index');h.render();h.state={...h.state,data:{...h.state.data,pairAccessVerified:true}};h.render();await h.ready();
 assert.equal(h.requests.length,0);assert.equal(h.render().props.visible,false);
 // Suppressing the explicit generation must not swallow a later passive pair.
 h.state={...h.state,data:{...h.state.data,partner:null,pairVersion:undefined}};h.render();
 h.pair('two');h.render();await h.ready();assert.equal(h.render().props.visible,true);h.h.unmount();
});
test('unpair/account switch discards a late prepared success; no stale partner is displayed',async()=>{
 for(const change of ['unpair','account']){
  const h=harness();h.render();h.pair();h.render();if(change==='account')h.switch();else h.state={pairInvalidated:false,data:{...h.state.data,partner:null,pairVersion:undefined,pairAccessVerified:true}};h.render();await h.ready();assert.equal(h.render().props.visible,false);h.h.unmount();
 }
});
test('background pairing waits for foreground; portrait URL stays available to the shared cached avatar',async()=>{
 const h=harness();h.render();h.listeners[0]('background');h.pair();h.render();await flush();
 assert.equal(h.requests.length,0);assert.equal(h.render().props.visible,false);h.listeners[0]('active');
 const tree=h.render();assert.equal(tree.props.visible,true);assert.equal(tree.props.children.props.partner.avatarUrl,'https://test/bob');h.h.unmount();
});
test('late same-pair avatar metadata updates the shown portraits without claiming another connection',async()=>{
 const h=harness();h.render();h.pair();h.render();assert.equal(h.render().props.visible,true);
 h.state={...h.state,data:{...h.state.data,profile:{...h.state.data.profile,avatar_url:'https://test/local-upload',is_default_avatar:false},partner:{...h.state.data.partner,avatar_url:'https://test/updated'}}};
 const page=h.render().props.children.props;assert.equal(page.self.avatarUrl,'https://test/local-upload');assert.equal(page.partner.avatarUrl,'https://test/updated');
 assert.equal(h.keyboard,1);page.onContinue();assert.equal(h.render().props.visible,false);h.h.unmount();
});
test('re-pairing after an authoritative unpair presents the new generation once',async()=>{
 const h=harness({paired:true});h.render();h.state={...h.state,data:{...h.state.data,partner:null,pairVersion:undefined}};h.render();h.pair('two');h.render();await h.ready();assert.equal(h.render().props.visible,true);h.h.unmount();
});
