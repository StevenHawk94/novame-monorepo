const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { load, hooks, clock, deferred, flush } = require('./lifecycle-test-utils.cjs');
const jsx = (type, props) => ({ type, props });
const PRODUCTS = ['burrow.coin.200', 'burrow.coin.400', 'burrow.coin.1000'];
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}
function harness(options = {}) {
  let h = hooks(); const time = clock(), products = deferred(), checkout = deferred(), calls = [];
  const appState = { currentState: 'active' };
  let refreshReadiness, priceFlight, checkoutScope;
  const storefront = { id: 'USA' };
  let epoch = 1;
  let hasPlus = options.hasPlus ?? false;
  let purchase = { busy: false, message: null }, subscriptionBusy = false;
  let cache = options.cachedPrices ?? {};
  let quote={pricing:Object.keys(cache).length?cache:null,status:Object.keys(cache).length?'ready':'idle'};
  const priceModule = {
    coinStorePrices:{read:()=>quote,subscribe:()=>()=>{}},
    cachedCoinPrices: () => cache,
    loadCoinPrices: async force => {
      if (priceFlight) return priceFlight;
      if (!force && Object.keys(cache).length) return cache;
      quote={pricing:force?null:quote.pricing,status:'loading'};
      calls.push('products');
      priceFlight = products.promise.then(rows => {
        cache = Object.fromEntries(rows.filter(p => PRODUCTS.includes(p.id) && p.displayPrice).map(p => [p.id, p.displayPrice]));
        quote={pricing:cache,status:'ready'};
        return cache;
      }, error => { quote={pricing:null,status:'error'}; throw error; }).finally(() => { priceFlight = undefined; });
      return priceFlight;
    },
  };
  const react = {...Object.fromEntries(['useState', 'useRef', 'useEffect'].map(k => [k, (...args) => h.react[k](...args)])),useSyncExternalStore:(_sub,read)=>read()};
  const api = load('apps/mobile/src/components/burrow/carrot-shop.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { AppState: appState, ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
      StyleSheet: { create: x => x }, useWindowDimensions: () => ({ width: options.width ?? 390, height: options.height ?? 844 }) },
    '@expo/vector-icons': { Feather: 'Feather', MaterialCommunityIcons: 'Crown' },
    'expo-linear-gradient': { LinearGradient: 'Gradient' }, './coin-pack-art': { CoinPackArt: 'CoinPackArt' },
    '@/lib/haptics': { haptics: { selection() {}, light() {} } },
    '@/lib/coin-store-prices': priceModule,
    '@/lib/storefront-state': { storeFront: { read: () => storefront } },
    '@/lib/carrot-iap': { CARROT_PRODUCTS: PRODUCTS,
      prewarmCarrotPurchase: force => calls.push(['prewarm',force]),
      dismissPresentedCoinSuccess: expected => {
        if (purchase === expected && purchase.status === 'success') purchase = { ...purchase, message: null };
      },
      clearMissingCoinPurchase: expected => { if (purchase === expected) purchase = {busy:false,status:'idle',message:null}; },
      purchaseCarrots: async (id, canStart, prepare) => {
        checkoutScope = { canStart, prepare };
        calls.push(['buy', id]);
        return checkout.promise;
      }, useCarrotPurchase: () => purchase, useCoinSalesStatus: () => options.sales ?? 'ready' },
    '@/lib/async-lifecycle': load('apps/mobile/src/lib/async-lifecycle.ts', {}, time.globals),
    '@/lib/session-lifecycle': { sessionEpoch: () => epoch },
    '@/lib/iap': { initIAP: async () => calls.push('init'), checkPendingCoinPurchases: async () => {calls.push('reconcile');return options.checkResult ?? 'empty';},
      isSubscriptionPurchaseBusy: () => subscriptionBusy },
  }, { ...time.globals, Error,
    setInterval: callback => { refreshReadiness = callback; return 1; },
    clearInterval: () => { refreshReadiness = undefined; },
  });
  const render = () => h.render(() => api.CarrotShop({ balance: options.balance ?? 0, hasPlus, canStartPurchase: () => true,
    onClose: () => calls.push('close'), onTryPlus: () => calls.push('plus') }));
  const all = () => nodes(render());
  const labelled = label => all().find(n => n.props?.accessibilityLabel === label);
  const packs = () => all().filter(n => n.type === 'Pressable' && n.props?.accessibilityLabel?.startsWith('Buy '));
  const pressText = text => {
    const n = all().find(n => n.type === 'Pressable' && nodes(n.props.children).some(c => c.type === 'Text' && c.props.children === text));
    assert.ok(n, text); n.props.onPress();
  };
  render();
  return { render, all, labelled, packs, pressText, calls, products, checkout, time, appState,
    checkoutScope: () => checkoutScope,
    tickReadiness: () => refreshReadiness?.(),
    setQuote:next=>{quote=next;cache=next.pricing??{};},
    switchAccount: () => epoch++,
    setHasPlus: value => { hasPlus = value; },
    setPurchase: state => { purchase = state; }, setSubscriptionBusy: value => { subscriptionBusy = value; },
    async ready(rows = PRODUCTS.map((id, i) => ({ id, displayPrice: ['€2,99', '€4,99', '€9,99'][i] }))) {
      products.resolve(rows); await flush(); render();
    }, remount() { h.unmount(); h = hooks(); render(); }, unmount: () => h.unmount() };
}

test('three compact cards use store-localized prices; each card directly opens its exact consumable', async () => {
  for (let i = 0; i < PRODUCTS.length; i++) {
    const h = harness(); await h.ready();
    assert.equal(h.packs().length, 3);
    assert.ok(h.packs()[0].props.accessibilityLabel.includes('€2,99'));
    assert.ok(h.packs()[2].props.accessibilityLabel.includes('1,000'));
    assert.equal(h.all().filter(n => n.type === 'CoinPackArt').length, 4);
    assert.deepEqual(h.all().filter(n => n.type === 'CoinPackArt').map(n => n.props.amount), [1000, 200, 400, 1000]);
    assert.equal(h.all().some(n => n.props?.children === 'Reload store prices'), false);
    h.packs()[i].props.onPress(); await flush();
    assert.deepEqual(h.calls.filter(x => Array.isArray(x)&&x[0]==='buy'), [['buy', PRODUCTS[i]]]);
    h.checkout.resolve(); await flush(); h.unmount();
  }
});
test('a mounted shop uses the new shared currency and an old rendered purchase callback cannot buy a stale quote',async()=>{
 const h=harness();await h.ready();const old=h.packs()[0];
 const next=Object.fromEntries(PRODUCTS.map(id=>[id,'£3.49']));
 h.setQuote({pricing:next,status:'ready'});old.props.onPress();await flush();
 assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='buy').length,0);
 assert.ok(h.packs()[0].props.accessibilityLabel.includes('£3.49'));
 h.packs()[0].props.onPress();await flush();assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='buy').length,1);
 h.checkout.resolve();await flush();h.unmount();
});
test('Burrow Coins explains quests and unlocks with the requested exact copy',()=>{
 const h=harness();assert.ok(h.all().some(n=>n.props?.children==='Complete quests to earn coins and unlock new items, gifts and games!'));h.unmount();
});
test('effective Plus hides the upgrade footer while coin packs stay available', async () => {
  const h = harness({ hasPlus: true });
  await h.ready();
  const hasBonusCopy = () => h.all().some(n => n.type === 'Text' && n.props.children === 'Get daily bonus coins with Plus.');
  assert.equal(h.labelled('Try Plus'), undefined);
  assert.equal(hasBonusCopy(), false);
  assert.equal(h.packs().length, 3);
  assert.ok(h.packs().every(pack => !pack.props.disabled));

  h.setHasPlus(false);
  assert.ok(h.labelled('Try Plus'));
  assert.ok(hasBonusCopy());
  h.setHasPlus(true);
  assert.equal(h.labelled('Try Plus'), undefined);
  assert.equal(hasBonusCopy(), false);
  h.unmount();
});
test('Plus balances the visible coin artwork and pack row without changing Free spacing',()=>{
 for(const height of [568,699,700,844,1024]){
  const h=harness({height,hasPlus:true});
  const content=()=>Object.assign({},...h.all().find(n=>n.type==='ScrollView').props.contentContainerStyle);
  const hero=h.all().find(n=>n.type==='View'&&n.props.children?.type==='CoinPackArt');
  const size=Object.assign({},...[hero.props.style].flat()).height;
  const plus=content();
  assert.ok(Math.abs(plus.paddingBottom-(plus.paddingTop+size*46/300))<=.5);
  h.setHasPlus(false);
  const free=content();
  assert.equal(free.paddingBottom??free.padding,height<700?16:20);
  assert.equal(free.paddingTop,plus.paddingTop);
  h.setHasPlus(true);assert.equal(content().paddingBottom,plus.paddingBottom);
  h.unmount();
 }
});
test('cold URI and warm ImageRef pack art have identical square viewports on all supported sizes',()=>{
 const flatten=s=>Object.assign({},...(Array.isArray(s)?s:[s]).filter(Boolean));
 for(const height of [568,844,1024]){
  const h=harness({height});
  const viewports=h.all().filter(n=>n.type==='View'&&n.props.children?.type==='CoinPackArt');
  assert.equal(viewports.length,4);
  for(const viewport of viewports){const style=flatten(viewport.props.style);assert.equal(style.width,style.height);assert.equal(typeof style.width,'number');}
  assert.equal(flatten(viewports[1].props.style).width,height<700?44:48);h.unmount();
 }
});
test('coin purchase card has no balance wallet or empty header row and shrinks to content on small and large screens',()=>{
 for(const height of [568,844,1024]){
  const h=harness({height,balance:12345}),all=h.all(),scroll=all.find(n=>n.type==='ScrollView');
  assert.equal(all.some(n=>n.type==='CoinWallet'||n.props?.testID==='coin-wallet-face'),false);
  assert.equal(all.some(n=>n.type==='Text'&&n.props.children===12345),false);
  assert.equal(scroll.props.style.flexGrow,0);assert.equal(scroll.props.style.flexShrink,1);
  assert.equal(h.labelled('Close coin shop').props.style.position,'absolute');
  assert.equal(nodes(scroll).some(n=>n.props?.accessibilityLabel==='Close coin shop'),false,'close remains fixed while content scrolls');h.unmount();
 }
});
test('rapid taps cannot open another purchase or Plus while first checkout starts', async () => {
  const h = harness(); await h.ready(); const [first, second] = h.packs();
  first.props.onPress(); second.props.onPress(); h.labelled('Try Plus').props.onPress(); await flush();
  assert.equal(h.calls.filter(x => Array.isArray(x)&&x[0]==='buy').length, 1);
  assert.equal(h.calls.includes('plus'), false);
  assert.ok(h.packs().every(n => n.props.disabled));
  h.checkout.resolve(); await flush(); h.setPurchase({ busy: true, message: 'Waiting for the store…' });
  assert.equal(h.labelled('Try Plus').props.disabled, true); h.unmount();
});
test('only an open foreground shop schedules checkout readiness refreshes', async () => {
  const h = harness(); await h.ready();
  const checks = () => h.calls.filter(call => call[0] === 'prewarm').length;
  const initial = checks();
  h.tickReadiness(); assert.equal(checks(), initial + 1);
  h.appState.currentState = 'background';
  h.tickReadiness(); assert.equal(checks(), initial + 1);
  h.unmount(); h.appState.currentState = 'active';
  h.tickReadiness(); assert.equal(checks(), initial + 1);
});
test('checkout shows a centered spinner immediately, hides connection/status copy and retains terminal recovery',async()=>{
  const h=harness();await h.ready();
  assert.ok(h.calls.some(x=>Array.isArray(x)&&x[0]==='prewarm'),'opening warms authenticated readiness alongside prices');
  h.packs()[0].props.onPress();
  let loader=h.labelled('Processing purchase');assert.equal(loader.props.accessibilityRole,'progressbar');
  assert.equal(loader.props.style.alignItems,'center');assert.equal(loader.props.style.justifyContent,'center');
  assert.equal(nodes(loader).filter(n=>n.type==='ActivityIndicator').length,1);
  assert.ok(!h.all().some(n=>n.type==='Text'&&/Connecting|Waiting for the store/.test(n.props.children)));
  h.checkout.resolve();await flush();
  for(const message of ['Waiting for the store…','Connecting to the store…','Sandbox testing: this purchase credits a separate test balance, not Home coins.']){
    h.setPurchase({busy:true,message});assert.ok(h.labelled('Processing purchase'));
    assert.ok(!h.all().some(n=>n.type==='Text'&&n.props.children===message));
  }
  const message='Your payment is not confirmed yet. Check pending purchases to retry safely; you will not be credited twice.';
  h.setPurchase({busy:false,message,status:'unconfirmed'});assert.equal(h.labelled('Processing purchase'),undefined);
  assert.ok(h.all().some(n=>n.type==='Text'&&n.props.children===message));
  h.pressText('Check pending purchases');assert.ok(h.labelled('Checking purchases'));
  await flush();assert.ok(h.calls.includes('reconcile'));
  assert.equal(h.all().some(n=>n.props?.children==='Check pending purchases'),false);
  assert.ok(h.packs().every(n=>!n.props.disabled));
  h.unmount();
});
test('slow or unavailable store never blocks Plus; missing products cannot be purchased', async () => {
  const h = harness(); assert.ok(h.packs().every(n => !n.props.disabled));
  assert.equal(h.labelled('Try Plus').props.disabled, false);
  h.labelled('Try Plus').props.onPress(); assert.ok(h.calls.includes('plus'));
  await h.ready([{ id: PRODUCTS[0], displayPrice: '¥18.00' }, { id: 'other.product', displayPrice: '$1' }]);
  assert.equal(h.packs()[0].props.disabled, false);
  assert.equal(h.packs()[1].props.disabled, true);
  h.packs()[1].props.onPress(); assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='buy').length, 0); h.unmount();
});
test('opening while sales and quotes prepare leaves all packs actionable and shows no waiting UI until tapped',async()=>{
 const h=harness({sales:'preparing'});await flush();
 assert.ok(h.packs().every(n=>!n.props.disabled));
 assert.equal(h.labelled('Processing purchase'),undefined);
 assert.ok(!h.all().some(n=>n.type==='Text'&&/getting ready|Loading|Retry store/.test(n.props.children)));
 h.packs()[2].props.onPress();assert.ok(h.labelled('Processing purchase'));
 assert.deepEqual(h.calls.filter(x=>Array.isArray(x)&&x[0]==='buy'),[['buy',PRODUCTS[2]]]);
 h.checkout.reject(Error('The store is taking longer than expected. Please try again.'));await flush();
 assert.equal(h.labelled('Processing purchase'),undefined);
 assert.ok(h.packs().every(n=>!n.props.disabled));
 assert.ok(h.all().some(n=>n.props.children==='The store is taking longer than expected. Please try again.'));
 h.unmount();
});
test('a confirmed sales denial still disables every pack',async()=>{
 const h=harness({sales:'unavailable'});await h.ready();
 assert.ok(h.packs().every(n=>n.props.disabled));
 assert.ok(h.all().some(n=>n.props.children==='Coin purchases are temporarily unavailable. Please try again later.'));
 h.packs()[0].props.onPress();assert.equal(h.calls.some(x=>x[0]==='buy'),false);h.unmount();
});
test('checkout uses the existing quote flight and invalidates handoff on background or close',async()=>{
 const h=harness({sales:'preparing'});await flush();
 h.packs()[0].props.onPress();
 const scope=h.checkoutScope(), prepared=scope.prepare();
 await flush();assert.equal(h.calls.filter(x=>x==='products').length,1);
 await h.ready();const quote=await prepared;
 assert.equal(quote.storefront.id,'USA');assert.equal(quote.isCurrent(),true);
 h.setQuote({pricing:{[PRODUCTS[0]]:'£3.49'},status:'ready'});
 assert.equal(quote.isCurrent(),false);
 h.appState.currentState='background';assert.equal(scope.canStart(),false);
 h.appState.currentState='active';assert.equal(scope.canStart(),true);
 h.labelled('Close coin shop').props.onPress();assert.equal(scope.canStart(),false);
 h.checkout.resolve();await flush();h.unmount();
});
test('a missing coin pack keeps its price-retry action after buying an available pack; recovery does not overwrite payment success',async()=>{
 const h=harness();await h.ready(PRODUCTS.slice(0,2).map((id,i)=>({id,displayPrice:['$2.99','$4.99'][i]})));
 h.packs()[0].props.onPress();h.checkout.resolve();await flush();h.render();
 assert.ok(h.all().some(n=>n.type==='Text'&&n.props.children==='Retry store'));
 assert.equal(h.packs()[2].props.disabled,true);
 h.setPurchase({busy:false,message:'Coins added to your balance.',status:'success'});
 assert.ok(h.all().some(n=>n.props.children==='Coins added to your balance.'));
 assert.ok(h.all().some(n=>n.type==='Text'&&n.props.children==='Retry store'));
 h.setQuote({pricing:Object.fromEntries(PRODUCTS.map((id,i)=>[id,['$2.99','$4.99','$9.99'][i]])),status:'ready'});
 assert.equal(h.packs()[2].props.disabled,false);
 assert.ok(!h.all().some(n=>n.props.children==='Some coin packs are unavailable in this store.'));
 assert.ok(h.all().some(n=>n.props.children==='Coins added to your balance.'));h.unmount();
});
test('subscription ownership blocks coin checkout and Plus navigation', async () => {
  const h = harness(); await h.ready(); h.setSubscriptionBusy(true);
  h.packs()[0].props.onPress(); h.labelled('Try Plus').props.onPress();
  assert.equal(h.calls.includes('plus'), false); assert.equal(h.calls.filter(x=>Array.isArray(x)&&x[0]==='buy').length, 0);
  assert.ok(h.all().some(n => n.props?.children === 'Please finish your subscription purchase first.')); h.unmount();
});
test('store failure shows bounded recovery actions; pending check reuses transaction reconciliation', async () => {
  const h = harness(); h.products.reject(Error('Store offline')); await flush();
  assert.ok(h.packs().every(n => !n.props.disabled));
  assert.ok(h.all().some(n => n.props?.children === 'The store is unavailable. Please try again.'));
  h.pressText('Retry store'); await flush(); assert.equal(h.calls.includes('reconcile'),false); h.unmount();
});
test('coin checkout shows approved reconnect/unavailable copy instead of generic failure',async()=>{
 for(const message of ['We couldn’t reconnect to your account. Please try again.','Coin purchases are temporarily unavailable. Please try again later.','The store is still getting ready. Please try again in a moment.']){
  const h=harness();await h.ready();h.packs()[0].props.onPress();h.checkout.reject(Error(message));await flush();
  assert.ok(h.all().some(n=>n.type==='Text'&&n.props.children===message));
  assert.equal(h.all().some(n=>n.type==='Text'&&n.props.children==='Couldn’t start this purchase. Please try again.'),false);
  h.unmount();
 }
});
test('pending coin-approval copy keeps purchase-recovery access without granting coins',async()=>{
 const h=harness();await h.ready();
 const message='Payment is pending approval. Coins will arrive after the store confirms it.';
 h.setPurchase({busy:false,status:'pending',message});
 assert.ok(h.all().some(n=>n.type==='Text'&&n.props.children===message));
 h.pressText('Check pending purchases');assert.ok(h.labelled('Checking purchases'));
  await flush();assert.ok(h.calls.includes('reconcile'));
  assert.equal(h.all().some(n=>n.props?.children==='Check pending purchases'),false);
  assert.ok(h.packs().every(n=>!n.props.disabled));
  h.unmount();
});
test('cancelled checkout returns to the same shop without messages or recovery buttons',async()=>{
  const h=harness();await h.ready();h.packs()[0].props.onPress();h.checkout.resolve();await flush();
  h.setPurchase({busy:false,message:null,status:'idle'});
  assert.equal(h.labelled('Processing purchase'),undefined);
  assert.ok(h.packs().every(n=>!n.props.disabled));
  assert.ok(!h.all().some(n=>n.type==='Text'&&/cancelled|Retry store|Check pending purchases/i.test(n.props.children)));
  assert.equal(h.calls.includes('close'),false);h.unmount();
});
test('prefetched prices are instant on first opening and reopen; closed shops do not cancel global prefetch', async () => {
  const prefetched = harness({ cachedPrices: Object.fromEntries(PRODUCTS.map(id => [id, '€2,99'])) });
  assert.ok(prefetched.packs().every(n => !n.props.disabled));
  assert.equal(prefetched.calls.includes('products'), false); prefetched.unmount();
  const h = harness(); await h.ready(); h.remount(); await flush();
  assert.equal(h.calls.filter(x => x === 'products').length, 1);
  assert.ok(h.packs().every(n => !n.props.disabled)); h.unmount();
  const abandoned = harness(); await flush(); abandoned.unmount();
  abandoned.products.resolve(PRODUCTS.map(id => ({ id, displayPrice: '$99' }))); await flush();
  abandoned.remount(); await flush();
  assert.equal(abandoned.calls.filter(x => x === 'products').length, 1);
  assert.ok(abandoned.packs().every(n => !n.props.disabled)); abandoned.unmount();
});
test('small screen stays scrollable, refunded balances are explained and close works', async () => {
  const h = harness({ width: 320, height: 568, balance: -30 }); await h.ready();
  const root = h.render(); assert.equal(root.props.style[1].width, 288); assert.equal(root.props.style[1].maxHeight, '100%');
  assert.ok(h.all().some(n => n.type === 'ScrollView' && n.props.bounces === false));
  h.labelled('Close coin shop').props.onPress(); assert.ok(h.calls.includes('close')); h.unmount();
});
test('transparent route preserves underlying page and replaces itself with subscription paywall', () => {
  const calls = [],h=hooks();let overlays=0;
  const snapshot = { data: null };
  let insets={top:44,bottom:34};
  const route = load('apps/mobile/app/(main)/coin-shop.tsx', {
    react:h.react,'@react-navigation/native':{useIsFocused:()=>true,useNavigation:()=>({isFocused:()=>true})},'@/lib/overlay-presence':{registerOverlay:()=>{overlays++;return()=>overlays--;}},
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'expo-router': { router: { canGoBack: () => true, back: () => calls.push('back'), replace: x => calls.push(x) } },
    'react-native': { Pressable: 'Pressable', View: 'View', StyleSheet: { create: x => x, absoluteFill: {} } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => insets },
    '@/components/burrow/carrot-shop': { CarrotShop: 'CarrotShop' }, '@/lib/burrow-store': { useBurrowSelector: select => select(snapshot) },
  });
  const tree = nodes(h.render(route.default)); const card = tree.find(n => n.type === 'CarrotShop');assert.equal(overlays,1,'incoming pairing waits until the native shop window closes');
  assert.equal(card.props.balance, 0); assert.equal(card.props.canStartPurchase(),true);
  assert.equal(card.props.hasPlus, false);
  const free=Object.assign({},...tree[0].props.style);
  assert.equal(free.paddingTop,60);assert.equal(free.paddingBottom,50);
  snapshot.data = { wallet: { balance: 15 }, hasPlus: true };
  assert.equal(nodes(h.render(route.default)).find(n => n.type === 'CarrotShop').props.hasPlus, true);
  for(insets of [{top:59,bottom:34},{top:20,bottom:0},{top:0,bottom:48}]){
    const overlay=Object.assign({},...h.render(route.default).props.style);
    assert.equal(overlay.justifyContent,'center');assert.equal(overlay.alignItems,'center');
    assert.equal(overlay.paddingTop??overlay.paddingVertical,Math.max(insets.top,insets.bottom)+16);
    assert.equal(overlay.paddingBottom??overlay.paddingVertical,Math.max(insets.top,insets.bottom)+16);
  }
  card.props.onTryPlus(); card.props.onClose(); assert.equal(card.props.canStartPurchase(),false);
  assert.deepEqual(calls, ['/(main)/(modals)/subscription-paywall', 'back']);
  assert.match(fs.readFileSync('apps/mobile/app/(main)/_layout.tsx', 'utf8'), /name="coin-shop" options=\{\{ presentation: 'transparentModal'/);
  assert.match(fs.readFileSync('apps/mobile/app/(main)/burrow-detail.tsx', 'utf8'), /section==='carrot_shop'.*Redirect href="\/\(main\)\/coin-shop"/);
  h.unmount();assert.equal(overlays,0);
});

test('a pending check reports timeout and never replaces a subsequent credited result', async () => {
 const check=deferred(),h=harness({checkResult:check.promise});await h.ready();
 h.setPurchase({busy:false,status:'pending',message:'Waiting for approval'});
 h.pressText('Check pending purchases');assert.ok(h.labelled('Checking purchases'));
 h.time.advance(10_000);await flush();
 assert.ok(h.all().some(n=>n.props?.children==='Couldn’t check purchases right now. Please try again.'));
 assert.equal(h.labelled('Checking purchases'),undefined);
 h.setPurchase({busy:false,status:'success',message:'Coins added to your balance.'});
 check.resolve('empty');await flush();
 assert.ok(h.all().some(n=>n.props?.children==='Coins added to your balance.'));
 h.unmount();
});

test('credited feedback is consumed on exit while pending feedback survives reopening the shop', async () => {
 const h=harness();await h.ready();
 const visible=message=>h.all().some(node=>node.props?.children===message);
 const success='Coins added to your balance.', pending='Waiting for approval';
 h.setPurchase({busy:false,status:'success',message:success});
 assert.ok(visible(success));h.remount();assert.equal(visible(success),false);
 h.setPurchase({busy:false,status:'pending',message:pending});
 assert.ok(visible(pending));h.remount();assert.ok(visible(pending));h.unmount();
});

test('a pending check from a previous account cannot publish a result', async () => {
 const check=deferred(),h=harness({checkResult:check.promise});await h.ready();
 h.setPurchase({busy:false,status:'unconfirmed',message:'Store outcome unknown'});
 h.pressText('Check pending purchases');h.switchAccount();
 h.setPurchase({busy:false,status:'idle',message:null});
 check.resolve('unavailable');await flush();
 assert.equal(h.labelled('Checking purchases'),undefined);
 assert.equal(h.all().some(n=>n.props?.children==='Couldn’t check purchases right now. Please try again.'),false);
 h.unmount();
});
