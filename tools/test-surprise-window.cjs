const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load,hooks,deferred,clock}=require('./lifecycle-test-utils.cjs');
const screen='apps/mobile/src/components/burrow/surprise-window-screen.tsx';
const layout=load('apps/mobile/src/lib/burrow-home-layout.ts');
const jsx=(type,props)=>({type,props});
const nodes=tree=>Array.isArray(tree)?tree.flatMap(nodes):tree&&typeof tree==='object'?[tree,...nodes(tree.props?.children)]:[];
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9);
const first={id:'older',sender_id:'B',recipient_id:'A',sent_at:'2026-11-22T23:00:00Z',opened_at:null};
const latest={...first,id:'latest',sent_at:'2026-11-23T00:00:00Z'};
const sent={...latest,id:'sent',recipient_id:'B',sender_id:'A'};
const other={...latest,id:'other',sender_id:'C'};
const scope='A:B:pair';

function inboxStore({rows=[],fallback=[],cached=[],fetch=async()=>({items:rows}),read=()=>{}}={}){
 const received=[...cached];let loaded=false;
 const api=load('apps/mobile/src/lib/surprise-inbox.ts',{
  react:{useSyncExternalStore:(_subscribe,get)=>get()},'./session-lifecycle':{subscribeSessionIdentity(){},sessionEpoch:()=>1},
  './surprise-api':{listSurprises:fetch,listSurpriseHistory:async direction=>{read(direction);return{items:fallback,nextCursor:null};}},
  './surprise-history-cache':{
   rememberSurpriseInbox(_scope,items){for(const item of items)if(item.recipient_id==='A'&&item.sender_id==='B')received.push(item);},
   saveSurpriseHistoryPage(_scope,_direction,page){received.splice(0,received.length,...page.items);loaded=true;},
   cachedSurpriseHistory:()=>({items:received,loaded}),surpriseHistoryRevision:()=>0,canReadCachedSurprise:()=>true,rememberSurpriseOpened(){},
  },
 });
 return {...api,receivedPage:()=>({items:received,loaded})};
}

test('read-receipt updates are scope fenced and a full mixed sent list checks the Received page once',async()=>{
 const read=[];const api=inboxStore({rows:Array.from({length:100},(_,i)=>({...sent,id:'sent'+i})),fallback:[latest,first],read:direction=>read.push(direction)});
 await api.refreshSurpriseInbox(scope);
 assert.deepEqual(read,['received']);assert.equal(api.useSurpriseInboxStatus(scope),'ready');
 assert.equal(api.latestReceivedSurprise(scope,[other,...api.useSurpriseInbox(scope)]).id,latest.id);
 assert.equal(api.latestReceivedSurprise(scope,api.useSurpriseInbox(scope),first.id).id,first.id);
 api.markSurpriseOpened('A:B:old-pair',latest.id);
 assert.equal(api.latestReceivedSurprise(scope,api.useSurpriseInbox(scope)).opened_at,null);
 api.markSurpriseOpened(scope,latest.id);
 assert.ok(api.latestReceivedSurprise(scope,api.useSurpriseInbox(scope)).opened_at);
 assert.equal(api.useSurpriseInbox('A:C:new').length,0);
 const partial=inboxStore({rows:[sent],read:()=>assert.fail('an incomplete mixed list already proves no Received rows')});
 await partial.refreshSurpriseInbox(scope);assert.equal(partial.latestReceivedSurprise(scope,partial.useSurpriseInbox(scope)),undefined);
});

test('a confirmed empty inbox replaces old metadata and stays ready through a deduplicated failing refresh',async()=>{
 const retry=deferred();let reads=0;
 const api=inboxStore({cached:[first],fetch:()=>++reads===1?Promise.resolve({items:[sent],historyLimit:null}):retry.promise});
 await api.refreshSurpriseInbox(scope);
 assert.deepEqual(api.receivedPage(),{items:[],loaded:true});
 const background=api.refreshSurpriseInbox(scope);
 assert.equal(api.refreshSurpriseInbox(scope),background);
 assert.equal(api.useSurpriseInboxStatus(scope),'ready');
 retry.reject(Error('offline'));await assert.rejects(background,/offline/);
 assert.equal(api.useSurpriseInboxStatus(scope),'ready');
 assert.equal(api.latestReceivedSurprise(scope,api.useSurpriseInbox(scope)),undefined);
});

function harness({height=844,width=390,id,messages=[],cachedPage={items:[],loaded:false},dataVerified=true,status='ready',roomError=null,reduceMotion=false,now=Date.parse(latest.sent_at)+180000}={}){
 const h=hooks(),pushes=[],backs=[];
 let focused=true,inbox=messages,verified=dataVerified,showStatus=status,wallpaper;
 const timer=clock(now), listeners=new Set();
 const app={currentState:'active',addEventListener:(_,fn)=>{listeners.add(fn);return {remove:()=>listeners.delete(fn)};}};
 const foreground=state=>{app.currentState=state;for(const fn of listeners)fn(state);};
 const ageHook=load('apps/mobile/src/lib/use-surprise-window-age.ts',{react:h.react,'react-native':{AppState:app},'@react-navigation/native':{useIsFocused:()=>focused}},timer.globals);
 const api=inboxStore();
 const asset={source:1,windowFrameKey:'Theme_Christmas',width:512,height:512};
 const data={profile:{id:'A'},partner:{id:'B',display_name:'Sam'},pairVersion:'pair',pairAccessVerified:verified};
 const {SurpriseWindowScreen}=load(screen,{
  '@/lib/studio-gifts':{useStudioRevision(){},latestStudioReceived(){return undefined;}},
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx},
  'react-native':{ActivityIndicator:'Loader',View:'View',Text:'Text',ScrollView:'Scroll',StyleSheet:{create:v=>v,absoluteFillObject:{position:'absolute',top:0,bottom:0,left:0,right:0}},
   AppState:app},
  'expo-router':{useLocalSearchParams:()=>({id}),router:{push:href=>pushes.push(href),canGoBack:()=>true,back:()=>backs.push('back')}},
  '@react-navigation/native':{useIsFocused:()=>focused,useFocusEffect:callback=>h.react.useEffect(()=>focused?callback():undefined,[callback,focused])},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:35,bottom:18})},'react-native-reanimated':{useReducedMotion:()=>reduceMotion},'@expo/vector-icons':{Feather:'Icon'},
  '@/components/ui/feedback-pressable':{Pressable:'Pressable'},'@/components/ui/user-avatar':{UserAvatar:'Avatar'},
  '@/lib/use-surprise-window-age':ageHook,'@/lib/app-viewport':{useAppViewport:()=>({width,height})},
  '@/lib/burrow-home-layout':layout,
  '@/lib/burrow-art-assets':{burrowArtFor:category=>category==='wallpapers'?{source:'home-default',width:400,height:1200}:asset,burrowArtForItem:value=>value},
  '@/lib/burrow-presentation':{roomSlots:(_data,owner)=>{assert.equal(owner,'A');return {window:asset,wallpaper};}},
  '@/lib/burrow-store':{refreshBurrow:async()=>{},useBurrowSelector:select=>select({data:{...data,pairAccessVerified:verified},pairInvalidated:false,syncError:roomError})},
  '@/lib/retained-tab-navigation':{dismissToRetainedTab:href=>backs.push(href)},
  '@/lib/surprise-history-cache':{cachedSurpriseHistory:()=>cachedPage,useSurpriseHistoryRevision:()=>0},
  '@/lib/surprise-inbox':{...api,useSurpriseInbox:key=>key===scope?inbox:[],useSurpriseInboxStatus:()=>showStatus,refreshSurpriseInbox:async()=>{}},
  './burrow-back-button':{BurrowBackButton:'Back'}, './burrow-image':{Image:'Image'}, './window-artwork':{SeasonalWindowArtwork:'Window'},
  '@/lib/touch-note-runtime':{createLiveTouchHaptics:()=>({prepare(){},playAction(){},stop(){}})},
  './sweet-spot-unboxing':{ChargingGift:'Gift',GIFT_HOLD_MS:3000},
  './surprise-composer-ui':{SurpriseAction:'Action',SurpriseGiftbox:'Gift'},
 },timer.globals);
 const draw=()=>nodes(h.render(()=>SurpriseWindowScreen()));
 return {draw,pushes,backs,timer,foreground,data,h,applyMessages:rows=>{inbox=rows;},setVerified:value=>{verified=value;},setFocus:value=>{focused=value;},setStatus:value=>{showStatus=value;},equip:source=>{wallpaper={source,width:500,height:600};}};
}

test('the wall uses the personal Home equipment and follows changes while the route is retained',()=>{
 const g=harness(),wall=()=>g.draw().find(node=>node.props.testID==='surprise-window-wallpaper').props;
 assert.equal(wall().source,'home-default');
 g.equip('current-home-wallpaper');assert.equal(wall().source,'current-home-wallpaper');
 g.setFocus(false);g.equip('new-home-wallpaper');g.setFocus(true);
 assert.equal(wall().source,'new-home-wallpaper');assert.equal(wall().contentFit,'cover');assert.equal(wall().style.aspectRatio,500/600);assert.equal(wall().contentPosition,'center');g.h.unmount();
});

test('unread routes by explicit gift action, replay and send stay above the same window, history keeps the origin',()=>{
 const g=harness({messages:[first,sent,latest]});let tree=g.draw();
 assert.equal(tree.find(n=>n.type==='Window').props.mode,'message');assert.equal(tree.find(n=>n.type==='Gift').props.wobble,true);
 assert.ok(tree.some(n=>n.props.children==='I stopped by your room and left you a little gift'));
 assert.ok(tree.some(n=>n.props.children==='3m ago'));
 assert.ok(tree.some(n=>n.props.children==='Sam'));
 const gift=tree.find(n=>n.props.testID==='surprise-window-gift');assert.equal(gift.props.delayLongPress,3000);assert.equal(gift.props.onPress,undefined);
 gift.props.onPressIn();gift.props.onPressOut();gift.props.onLongPress();assert.equal(g.pushes.length,0);
 gift.props.onPressIn();gift.props.onLongPress();gift.props.onPressOut();gift.props.onLongPress();
 assert.equal(g.draw().find(n=>n.type==='Gift').props.holding,true);
 assert.ok(Number(g.pushes[0].params.giftCenter)>0);assert.ok(Number(g.pushes[0].params.giftSize)>0);
 assert.equal(g.pushes.length,1);assert.equal(g.pushes[0].params.id,'latest');assert.equal(g.pushes[0].params.windowPair,'pair');
 g.setFocus(false);tree=g.draw();assert.equal(tree.find(n=>n.type==='Gift').props.wobble,false);
 g.applyMessages([{...latest,opened_at:'2026-11-23T00:01:00Z'},first]);g.setFocus(true);tree=g.draw();
 assert.ok(!tree.find(n=>n.type==='Gift').props.wobble);
 tree.find(n=>n.type==='Action'&&n.props.title==='Send Sam a gift').props.onPress();
 assert.equal(g.pushes[1].pathname,'/(main)/surprise-room');assert.equal(g.pushes[1].params.windowPair,'pair');
 g.setFocus(false);g.draw();g.setFocus(true);tree=g.draw();tree.find(n=>n.props.accessibilityLabel==='Surprise history').props.onPress();
 assert.equal(g.pushes[2].params.history,'1');tree.find(n=>n.type==='Back').props.onPress();assert.equal(g.backs[0],'back');g.h.unmount();
});

test('short screens scale the complete art group, while wallpaper covers the full wall on tall screens',()=>{
 const short=harness({height:568,width:320,messages:[{...latest,opened_at:'now'}]});
 const tall=harness({height:970,width:320,messages:[{...latest,opened_at:'now'}]});
 const [s,t]=[short.draw(),tall.draw()];
 const find=(tree,id)=>tree.find(n=>n.props.testID===id);
 const small=find(s,'surprise-window-stage').props.style,large=find(t,'surprise-window-stage').props.style;
 close(large.width,320*.56);assert.ok(small.width<large.width);close(small.height,small.width);close(large.height,large.width);
 close(s.find(n=>n.type==='Window').props.style.width,small.width);
 close(t.find(n=>n.type==='Window').props.style.width,large.width);
 for(const tree of [s,t]){
  const wall=find(tree,'surprise-window-wallpaper');assert.equal(wall.props.contentFit,'cover');assert.equal(wall.props.style.top,0);assert.equal(wall.props.style.minHeight,'100%');assert.equal(wall.props.style.width,'100%');assert.equal(wall.props.style.aspectRatio,400/1200);
  const stage=find(tree,'surprise-window-stage').props.style,art=tree.find(n=>n.type==='Window').props.style;
  const gift=find(tree,'surprise-window-gift').props.style[1],giftSize=tree.find(n=>n.type==='Gift').props.size;
  assert.equal(art.bottom,0);
  close(gift.left+gift.width/2,art.left+art.width*256/512);
  close(gift.top+giftSize*138.5/300,stage.height-art.height+art.height*292/512);
  assert.ok(tree.some(n=>n.props.title==='Replay Gift'));assert.ok(tree.some(n=>n.props.title==='Send Sam a gift'));
 }
 short.h.unmount();tall.h.unmount();
});

test('scoped cached messages and known empty pages paint immediately during reopen, offline and foreground refresh',()=>{
 const cached=harness({status:'loading',cachedPage:{items:[latest],loaded:true}});
 const empty=harness({status:'loading',cachedPage:{items:[],loaded:true}});
 for(const state of ['idle','loading','error']){
  cached.setStatus(state);empty.setStatus(state);
  assert.ok(cached.draw().some(n=>n.props.title==='Press to open'));
  assert.ok(empty.draw().some(n=>n.props.children==='Quiet for now.\nCute things can happen here.'));
  for(const tree of [cached.draw(),empty.draw()]){
   assert.ok(tree.every(n=>n.type!=='Loader'&&n.props.children!=='Checking for messages…'&&n.props.children!=='Retry'));
  }
 }
 cached.setStatus('ready');assert.ok(!cached.draw().some(n=>n.type==='Gift'),'a new authoritative empty result wins over an old cache');
 cached.setVerified(false);cached.setStatus('loading');assert.ok(!cached.draw().some(n=>n.type==='Gift'));
 const cold=harness({status:'loading'});assert.ok(cold.draw().some(n=>n.props.children==='Quiet for now.\nCute things can happen here.'));
 cold.setStatus('error');assert.ok(cold.draw().some(n=>n.props.children==='Retry'),'first failed read stays actionable');
 for(const page of [cached,empty,cold])page.h.unmount();
});

test('notification selects its exact authorized item without autoplay and unverified pairing hides controls and message',()=>{
 const g=harness({messages:[first,latest,sent],id:first.id,reduceMotion:true});let tree=g.draw();
 assert.equal(g.pushes.length,0);assert.equal(tree.find(n=>n.type==='Gift').props.wobble,false);
 const opener=tree.find(n=>n.props.title==='Press to open').props;opener.onPressIn();opener.onLongPress();assert.equal(g.pushes[0].params.id,first.id);
 g.setFocus(false);g.draw();g.applyMessages([{...first,opened_at:'now'},latest]);g.setFocus(true);tree=g.draw();
 tree.find(n=>n.props.title==='Replay Gift').props.onPress();assert.equal(g.pushes[1].params.id,first.id);
 g.applyMessages([latest]);tree=g.draw();assert.ok(!tree.some(n=>n.type==='Gift'));
 assert.ok(tree.some(n=>n.props.children==='This message couldn’t be found. Check your Surprise history.'));
 tree.find(n=>n.type==='Back').props.onPress();assert.equal(g.backs[0],'/(main)/(tabs)');
 g.setVerified(false);tree=g.draw();assert.equal(tree.find(n=>n.type==='Window').props.mode,'room');assert.ok(!tree.some(n=>n.type==='Gift'));
 assert.equal(tree.find(n=>n.props.accessibilityLabel==='Surprise history').props.disabled,true);g.h.unmount();
});

test('window expires at the server timestamp plus 24 hours for cached, opened and notification-targeted receipts',()=>{
 const cutoff=Date.parse(latest.sent_at)+24*3600000;
 for(const opened_at of [null,latest.sent_at]){
  const row={...latest,opened_at},page={items:[row],loaded:true};
  const g=harness({now:cutoff-1,id:row.id,status:'loading',cachedPage:page});
  const before=g.draw(),button=before.find(n=>n.type==='Action'&&n.props.title===(opened_at?'Replay Gift':'Press to open'));
  assert.ok(button);assert.ok(before.some(n=>n.props.children==='23h ago'));
  assert.ok(g.timer.timers.size);
  if(!opened_at)button.props.onPressIn();g.timer.advance(1);(opened_at?button.props.onPress:button.props.onLongPress)();assert.equal(g.pushes.length,0);
  const after=g.draw();assert.ok(after.some(n=>n.props.children==='Quiet for now.\nCute things can happen here.'));
  assert.equal(after.find(n=>n.type==='Window').props.mode,'room');assert.ok(!after.some(n=>n.type==='Gift'));
  after.find(n=>n.props.accessibilityLabel==='Surprise history').props.onPress();assert.equal(g.pushes[0].params.history,'1');
  assert.deepEqual(page.items,[row]);g.h.unmount();
 }
 const g=harness({now:cutoff-1000,messages:[latest]});g.draw();g.foreground('background');
 assert.equal(g.timer.timers.size,0);g.timer.advance(1001);g.foreground('active');assert.ok(!g.draw().some(n=>n.type==='Gift'));
 g.applyMessages([{...latest,id:'replacement',sent_at:new Date(cutoff).toISOString()},latest]);assert.ok(g.draw().some(n=>n.props.title==='Press to open'));
 g.h.unmount();
});

test('retained gift hold opens once without native longPress, and background cancels it',()=>{
 const g=harness({messages:[latest]});
 const box=()=>g.draw().find(n=>n.props.testID==='surprise-window-gift').props;
 box().onPressIn();g.timer.advance(2900);g.foreground('background');g.timer.advance(200);
 assert.equal(g.pushes.length,0);
 g.foreground('active');const press=box();press.onPressIn();g.timer.advance(2999);
 assert.equal(g.pushes.length,0);
 g.timer.advance(1);press.onLongPress();press.onPressOut();
 assert.equal(g.pushes.length,1);assert.equal(g.pushes[0].params.id,'latest');g.h.unmount();
});
