const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load,hooks,deferred,flush}=require('./lifecycle-test-utils.cjs');
const {presentationImports,model:motionModel}=require('./motion-test-utils.cjs');
const model=load('apps/mobile/src/lib/daily-plus-bonus.ts',{'./burrow-motion':motionModel});
const jsx=(type,props)=>({type,props});
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?t.type==='Modal'&&!t.props.visible?[]:[t,...nodes(t.props?.children)]:[];
const bonus=()=>({eligible:true,claimed:false,amount:50,localDate:'2026-10-12',key:'plus-login:2026-10-12'});
function harness(platform='ios'){
 const h=hooks(),request=deferred(),calls=[],p=presentationImports(h);
 const props={bonus:bonus(),localDate:'2026-10-12',balance:9,enabled:true,anchor:{x:260,y:63,width:90,height:40},
  onClaim:day=>{calls.push(day);return request.promise;},onRefresh:()=>calls.push('refresh')};
 const {DailyPlusBonusPresentation}=load('apps/mobile/src/components/burrow/daily-plus-bonus.tsx',{
  ...p,react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{Platform:{OS:platform},Modal:'Modal',View:'View',Text:'Text',Pressable:'Button',ScrollView:'Scroll',StyleSheet:{create:x=>x,absoluteFillObject:{}},useWindowDimensions:()=>({width:390,height:844})},
  './coin-ui':{CoinIcon:'Coin'},'./coin-reward-banner':{CoinWalletPortal:'WalletPortal'},
  '@/lib/app-major-update-api':{},'@/lib/burrow-store':{},'@/lib/coin-reward-store':{setNextCoinRewardOrigin:p=>calls.push(p),coinRewardDefinitelyRejected:e=>['session_changed','day_changed','plus_required','intent_not_saved'].includes(e.message)},
  '@/lib/plus-welcome-flow':{},'@/lib/daily-plus-bonus':model,'@/lib/modal-coordinator':{useActiveModalSlot(){},ownsModalSlot:()=>true,requestModalSlot(){},releaseModalSlot(){}},
  '@/lib/overlay-presence':{registerOverlay:()=>()=>{}},'@/lib/session-lifecycle':{},
 },p.motion.time.globals);
 const render=()=>nodes(h.render(()=>DailyPlusBonusPresentation(props)));
 const tap=()=>render().find(n=>n.type==='Button'&&n.props.disabled===false).props.onPress();
 return{h,request,calls,props,render,tap,time:p.motion.time};
}
test('eligibility remains authoritative, date-scoped and fail-closed',()=>{
 assert.equal(model.dailyPlusBonusAvailable(bonus(),'2026-10-12'),true);
 for(const b of [undefined,{...bonus(),eligible:false},{...bonus(),claimed:true},{...bonus(),amount:0},{...bonus(),key:'bad'},{...bonus(),localDate:'2026-10-11'}])assert.equal(model.dailyPlusBonusAvailable(b,'2026-10-12'),false);
});
test('only ready Home and a real wallet anchor may open the daily popup',()=>{
 for(const patch of [{enabled:false},{anchor:null},{bonus:undefined},{bonus:{...bonus(),claimed:true}}]){const x=harness();Object.assign(x.props,patch);assert.equal(x.render().length,0);x.h.unmount();}
 const x=harness();assert.ok(x.render().some(n=>n.type==='WalletPortal'));x.h.unmount();
});
test('daily bonus offers only Claim, with no Later action even after a retryable rejection',async()=>{
 const x=harness();
 const check=()=>{const list=x.render(),buttons=list.filter(n=>n.type==='Button');
  assert.equal(buttons.length,1);assert.equal(buttons[0].props.disabled,false);
  assert.ok(list.some(n=>n.props?.children==='Claim'));
  assert.equal(list.some(n=>/later/i.test(String(n.props?.children??''))||/later/i.test(n.props?.accessibilityLabel??'')),false);
 };
 check();x.tap();x.request.reject(Error('intent_not_saved'));await flush();check();
 assert.ok(x.render().some(n=>n.props?.accessibilityRole==='alert'),'failure handling stays intact');x.h.unmount();
});
test('tap keeps its wallet portal for one second, guards double taps and never awaits a receipt',()=>{
 const x=harness(),tap=x.render().find(n=>n.type==='Button').props.onPress;tap();tap();
 assert.equal(x.calls.filter(c=>typeof c==='string').length,1);
 assert.ok(x.render().some(n=>n.type==='WalletPortal'),'the native modal retains the SAME shared wallet during the flight');
 assert.equal(x.render().find(n=>n.type==='Button').props.disabled,true);
 assert.ok(x.render().some(n=>n.props?.children==='Claimed!'));
 x.props.bonus={...bonus(),claimed:true};assert.ok(x.render().some(n=>n.type==='WalletPortal'),'a fast authoritative claimed update must not remove the presentation');
 x.time.advance(699);assert.ok(x.render().length>0);x.time.advance(1);x.render();
 x.time.advance(299);assert.ok(x.render().length>0,'keep the card until its fade completes');
 x.time.advance(1);assert.equal(x.render().length,0);x.h.unmount();assert.equal(x.time.timers.size,0);
});
test('ambiguous timeout does not reopen or rewind an already completed celebration',async()=>{
 const x=harness();x.tap();x.request.reject(Error('network'));await flush();
 assert.ok(x.render().some(n=>n.type==='WalletPortal'));assert.equal(x.render().some(n=>n.props?.accessibilityRole==='alert'),false);
 x.time.advance(700);x.render();x.time.advance(300);assert.equal(x.render().length,0);x.h.unmount();
});
test('a synchronous local persistence failure keeps Claim visible and retryable instead of hiding an unsaved grant',()=>{
 const x=harness();x.props.onClaim=()=>{throw Error('disk_full');};x.tap();
 assert.ok(x.render().some(n=>n.props?.accessibilityRole==='alert'));assert.equal(x.render().find(n=>n.type==='Button').props.disabled,false);x.h.unmount();
});
test('definitive rejection restores a retry; account changes cannot show old failures',async()=>{
 for(const code of ['day_changed','plus_required','intent_not_saved']){const x=harness();x.tap();x.request.reject(Error(code));await flush();assert.ok(x.render().some(n=>n.props?.accessibilityRole==='alert'));x.h.unmount();}
 const x=harness();x.tap();x.request.reject(Error('session_changed'));await flush();assert.equal(x.render().length,0);x.h.unmount();
});
test('background/blur consumes the celebration and never replays it on return; unmount cancels timers',()=>{
 const x=harness();x.tap();x.props.enabled=false;x.render();x.render();x.props.enabled=true;assert.equal(x.render().length,0);x.h.unmount();assert.equal(x.time.timers.size,0);
});
test('background/blur during popup fade cannot reopen its native modal on return',()=>{
 const x=harness();x.tap();x.time.advance(700);x.render();
 x.props.enabled=false;x.render();x.render();x.props.enabled=true;assert.equal(x.render().length,0);x.h.unmount();assert.equal(x.time.timers.size,0);
});
test('daily popup has no separate wallet, counter, flight tree or balance synchronization',()=>{
 const source=fs.readFileSync('apps/mobile/src/components/burrow/daily-plus-bonus.tsx','utf8');
 assert.match(source,/<CoinWalletPortal/);assert.match(source,/claimDailyPlusBonus\(day,props.bonus\?\.amount/);
 assert.doesNotMatch(source,/AnimatedCoinBalance|BonusCoinFlight|syncCoinWallet|Claiming/);
});

test('Android Claim removes only the popup by one second, without waiting for receipt or cancelling shared flight',()=>{
 const x=harness('android');x.tap();assert.ok(x.render().some(n=>n.type==='WalletPortal'));
 x.time.advance(699);assert.ok(x.render().length);x.time.advance(1);x.render();x.time.advance(299);assert.ok(x.render().length);
 x.time.advance(1);assert.equal(x.render().length,0);assert.equal(x.calls.filter(c=>typeof c==='string').length,1);x.h.unmount();
});

test('verified handoff is account-bound and ends once, even if the guest buys and changes accounts',()=>{
 let owner='a',epoch=1,change,grants=[],ends=0;
 const flow=load('apps/mobile/src/lib/plus-welcome-flow.ts',{
  './session-lifecycle':{sessionUserId:()=>owner,sessionEpoch:()=>epoch,subscribeSessionIdentity:fn=>{change=fn;}},
  './burrow-store':{applyVerifiedPlus:(...args)=>grants.push(args)},
 });
 const welcome=flow.verifiedWelcome();
 assert.deepEqual(grants,[['a',1]]);assert.equal(flow.plusHandoff(),null);
 flow.handoffPlusBonus(welcome,()=>ends++);
 const first=flow.plusHandoff();flow.finishPlusHandoff(first);flow.finishPlusHandoff(first);
 assert.equal(ends,1);assert.equal(flow.plusHandoff(),null);
 flow.handoffPlusBonus(welcome,()=>ends++);
 const second=flow.plusHandoff();owner='b';epoch++;change();flow.finishPlusHandoff(second);
 assert.equal(ends,1);assert.equal(flow.plusHandoff(),null);
 flow.handoffPlusBonus(welcome,()=>ends++);assert.equal(flow.plusHandoff(),null);
});
test('post-purchase uses the global portal without a Home anchor and ends after the normal claim fade',async()=>{
 const x=harness();let ends=0;
 Object.assign(x.props,{anchor:null,onPostPurchaseEnd:()=>ends++});
 assert.ok(x.render().some(n=>n.type==='WalletPortal'));
 x.tap();x.render();assert.equal(ends,0);
 x.time.advance(700);x.render();x.time.advance(300);x.render();
 assert.equal(ends,1);assert.equal(x.calls.filter(day=>day===bonus().localDate).length,1);x.h.unmount();
});

test('welcome dismissal waits for an eligible daily read, never overlaps the card transition and leaves offline users free to continue',()=>{
 const run=(patch={},day='2026-10-12')=>{
  const {clock}=require('./lifecycle-test-utils.cjs'),time=clock(),h=hooks(),handoff={owner:'A',epoch:2};
  const state={data:{profile:{id:'A'},serverNow:'2026-10-12T12:00:00Z',localDate:day,hasPlus:true,...patch},receivedAt:0};
  let completed=0;
  const api=load('apps/mobile/src/components/paywall/plus-bonus-handoff.tsx',{
    react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/daily-plus-bonus':model,
    '@/lib/plus-welcome-flow':{plusHandoff:()=>handoff,subscribePlusHandoff(){},finishPlusHandoff:ref=>{assert.equal(ref,handoff);completed++;}},
    '@/lib/burrow-store':{useBurrowSelector:f=>f(state),burrowClock:()=>0},
    '@/lib/burrow-local-day':load('apps/mobile/src/lib/burrow-local-day.ts'),
    '../burrow/daily-plus-bonus':{DailyPlusBonus:'Daily'},
  },time.globals);
  const view=api.PlusBonusHandoff();
  const render=()=>h.settle(()=>view.type(view.props));
  assert.equal(render(),null);time.advance(349);assert.equal(render(),null);time.advance(1);
  return {state,render,time,completed:()=>completed,unmount:h.unmount};
 };
 const delayed=run();assert.equal(delayed.render(),null);
 delayed.state.data.dailyPlusBonus=bonus();
 const popup=delayed.render();assert.equal(popup.type,'Daily');assert.equal(popup.props.userId,'A');
 assert.equal(delayed.completed(),0);popup.props.onPostPurchaseEnd();assert.equal(delayed.completed(),1);delayed.unmount();
 for(const b of [{...bonus(),claimed:true},{...bonus(),eligible:false}]){
  const skip=run({dailyPlusBonus:b});assert.equal(skip.render(),null);assert.equal(skip.completed(),1);skip.unmount();
 }
 for(const props of [{},{profile:{id:'B'},dailyPlusBonus:bonus()},{dailyPlusBonus:{...bonus(),localDate:'2026-10-11'}},{hasPlus:false,dailyPlusBonus:bonus()}]){
  const skip=run(props);assert.equal(skip.render(),null);skip.time.advance(8000);
  assert.equal(skip.render(),null);assert.equal(skip.completed(),1);skip.unmount();
 }
});

test('shared Plus waits for Home, a verified seat and tier, then yields to the regular bonus exactly once per pair',async()=>{
 const data={profile:{id:'a'},partner:{id:'b',display_name:'Sam'},pairVersion:'v1',pairAccessVerified:true,hasPlus:true};
 const disk=new Map(),requests=[],h=hooks(),prompts=[];
 let afterBonus;
 let epoch=1,slot,buyer=null,seat={asMember:{ownerName:'Sam'}};
 const {SharedPlusGate}=load('apps/mobile/src/components/paywall/shared-plus-gate.tsx',{
  react:new Proxy({},{get:(_,key)=>activeHooks.react[key]}),'react/jsx-runtime':{jsx,jsxs:jsx},'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},
  '@/lib/session-lifecycle':{sessionUserId:()=>data.profile.id,sessionEpoch:()=>epoch},
  '@/lib/burrow-store':{getBurrowSnapshot:()=>({data})},
  '@/lib/duo-api':{fetchDuoStatus:async options=>{assert.equal(options.strict,true);requests.push('seat');if(!seat)throw Error('offline');return seat;}},
  '@/lib/subscription':{fetchSubscriptionTier:async()=>{requests.push('tier');return{tier:'plus'};}},
  '@/lib/storage':{storage:{getString:k=>disk.get(k),set:(k,v)=>disk.set(k,v)}},
  '@/shared/storage/keys':{kSharedPlusWelcome:{keyFor:k=>k}},
  '@/lib/plus-welcome-flow':{subscribePlusHandoff(){},plusHandoff:()=>buyer},
  './plus-account-safety':{promptPlusAccountSafety:(owner,current)=>prompts.push({owner,current})},
  '@/lib/modal-coordinator':{requestModalSlot:(_,s)=>slot=s,releaseModalSlot:()=>slot=null,ownsModalSlot:s=>s===slot,useActiveModalSlot(){}},
  '@/lib/overlay-presence':{registerOverlay:()=>()=>{}},'../layout/app-modal':{AppModal:'Modal'},'./plus-welcome':{PlusWelcome:'Welcome'},
  '@/lib/touch-notes':{syncNotes:async()=>requests.push('touch')},'@/lib/press-pass':{notifyPressChanged:()=>requests.push('press')},
 });
 let activeHooks=h;
 const parent=enabled=>h.render(()=>SharedPlusGate({data,enabled,children:cb=>{afterBonus=cb;return 'bonus';}}));
 // Mount each keyed check as an independent Home lifecycle.
 function mount(){
   const c=hooks();
   const render=enabled=>{activeHooks=h;const view=parent(enabled);activeHooks=c;return c.render(()=>view.type(view.props));};
   return {render,unmount:c.unmount};
 }
 const first=mount();
 assert.equal(first.render(false),null);assert.deepEqual(requests,[]);
 assert.equal(first.render(true),null);await flush();first.render(true);
 const tree=first.render(true);
 assert.equal(tree.type,'Modal');assert.equal(tree.props.children.props.sharedBy,'Sam');
 assert.deepEqual(requests.sort(),['press','seat','tier','touch']);
 tree.props.children.props.onDone();tree.props.onRequestClose();assert.equal(first.render(true),'bonus');
 assert.equal(prompts.length,0);
 afterBonus();afterBonus();assert.equal(prompts.length,1);assert.equal(prompts[0].owner,'a');
 assert.equal(prompts[0].current(),true);
 data.pairVersion='new';assert.equal(prompts[0].current(),false);data.pairVersion='v1';
 first.unmount();assert.equal(prompts[0].current(),false);
 const again=mount();assert.equal(again.render(true),'bonus');assert.equal(afterBonus,undefined);again.unmount();
 data.pairVersion='v2';const stale=mount();stale.render(true);epoch++;await flush();
 assert.equal(stale.render(true),null);stale.unmount();
 seat={asOwner:{claimed:true}};const owner=mount();owner.render(true);await flush();
 assert.equal(owner.render(true),'bonus');owner.unmount();
 seat=null;const retry=mount();retry.render(true);await flush();assert.equal(retry.render(true),'bonus');
 retry.render(false);seat={asMember:{ownerName:'Sam'}};retry.render(true);await flush();retry.render(true);
 assert.equal(retry.render(true).type,'Modal');retry.unmount();
 activeHooks=h;buyer={};assert.equal(parent(true).props.children,'bonus');h.unmount();
});

test('shared seat retains the Home wallet and prompts only after the claim fade or a skipped bonus',()=>{
 for(const claimed of [true,false]){
  const x=harness();let ends=0;
  Object.assign(x.props,{enabled:false,onHomeSettled:()=>ends++});
  x.props.bonus.claimed=claimed;
  x.render();assert.equal(ends,0);
  x.props.enabled=true;x.render();
  if(!claimed){
   x.tap();x.render();x.time.advance(700);x.render();assert.equal(ends,0);
   x.time.advance(300);x.render();
  }
  assert.equal(ends,1);x.h.unmount();
 }
});
