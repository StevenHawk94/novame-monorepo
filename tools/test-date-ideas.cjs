const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load, clock, deferred, flush } = require('./lifecycle-test-utils.cjs');

const id = '00000000-0000-4000-8000-000000000339';
const pair = 'a'.repeat(32);
const choices = [true, false, true, false, false];
const clone = value => JSON.parse(JSON.stringify(value));

function harness({ disk = new Map(), post = async () => { throw Error('offline'); } } = {}) {
  const time = clock();
  const calls = [], wallets = [], rewards = [];
  let owner = 'owner', verified = true, version = pair, epoch = 1, storageFailed = false, identityListener, lifecycle;
  const round = {
    id, day: '2026-11-20', expiresAt: '2050-11-22T00:00:00Z', turnoverAt: '2050-11-21T00:00:00Z',
    cards: choices.map((_, index) => ({ id: String(index), body: 'Date ' + index })), mine: null, partnerSubmitted: true,
    settled: false, expired: false, seen: false, partnerPicks: null, coins: null,
  };
  let get = async () => ({ round, earlier: [], serverNow: new Date().toISOString() });
  const app = { currentState: 'active', addEventListener: (_, fn) => { lifecycle = fn; return { remove() {} }; } };
  const store = {
    getBurrowSnapshot: () => ({ data: { profile: { id: owner }, partner: { id: 'partner' }, pairVersion: version, pairAccessVerified: verified } }),
    useBurrowSelector: selector => selector(store.getBurrowSnapshot()),
  };
  class ApiError extends Error {}
  const api = load('apps/mobile/src/lib/date-ideas.ts', {
    './date-ideas-decks.json': require('../apps/mobile/src/lib/date-ideas-decks.json'),
    'react': { useState: () => [0, () => {}], useEffect() {}, useSyncExternalStore: (_, snapshot) => snapshot() },
    'react-native': { AppState: app }, 'expo-crypto': { randomUUID: () => id },
    '@novame/api-client': { ApiError }, '@/shared/storage': { kDateIdeas: { name: 'date-ideas' } },
    './api': { apiClient: { get: (...args) => get(...args), post: (_, body) => { calls.push(clone(body)); return post(body); } } },
    './storage': { storage: { getString: key => disk.get(key), set: (key, value) => {
      if (storageFailed) throw Error('disk_full');
      disk.set(key, value);
    } } },
    './session-lifecycle': { sessionUserId: () => owner, sessionEpoch: () => epoch, subscribeSessionIdentity: fn => { identityListener = fn; } },
    './burrow-store': store, './coin-reward-store': { syncCoinWallet: wallet => wallets.push(wallet), presentConfirmedCoinReward: (...args) => rewards.push(args) },
  }, { ...time.globals, AbortController, Error });
  return { api, time, calls, wallets, rewards, round, disk, economyError: () => Object.assign(new ApiError(), {status:403,body:{error:"economy_not_available"}}), state: () => api.useDateIdeas(pair, false),
    failDisk: () => { storageFailed = true; },
    identity: () => { epoch++; owner = 'next'; identityListener(); },
    foreground: () => { app.currentState = 'active'; lifecycle('active'); },
    invalidate: () => { verified = false; version = 'b'.repeat(32); },
    read: fn => { get = fn; },
  };
}

test('all five votes persist synchronously, restart retries identical payload, and server confirmation clears pending', async () => {
  const first = harness();
  await first.api.refreshDateIdeas(pair);
  assert.equal(first.api.dateIdeasAttention(first.state()), true);
  assert.equal(first.api.enterDateIdeas(), false);
  assert.equal(first.api.dateIdeasAttention(first.state()), false);
  for (const [index, liked] of choices.entries()) {
    assert.equal(first.api.pickDateIdea(pair, first.round, index, liked), true);
    assert.equal(first.api.pickDateIdea(pair, first.round, index, liked), false);
    if (index < 4) assert.equal(first.calls.length, 0);
    assert.equal(JSON.parse(first.disk.get('date-ideas')).drafts[id].length, index + 1);
  }
  assert.equal(first.api.dateIdeasAttention(first.state()), false);
  assert.equal(first.api.enterDateIdeas(), true);
  await flush();
  assert.equal(first.calls.length, 1);
  assert.deepEqual(first.calls[0].votes, choices);
  assert.equal(first.state().jobs.length, 1);
  const receipt = { ...first.round, mine: ['0','2'], wallet: { balance: 100, version: 1 } };
  const restored = harness({ disk: first.disk, post: async () => receipt });
  restored.foreground();
  await flush();
  assert.deepEqual(restored.calls[0], first.calls[0]);
  assert.deepEqual(clone(restored.state().rounds[id].mine), ['0','2']);
  assert.equal(restored.state().jobs.length, 0);
  assert.equal(restored.state().drafts[id], undefined);
  assert.deepEqual(restored.wallets, [receipt.wallet]);
});

test('economic admission can recover on the same round with the original votes and one explicit resubmission', async () => {
  let allowed=false;
  const h=harness({post:async () => {
    if (!allowed) throw h.economyError();
    return {...h.round,mine:['0','2']};
  }});
  await h.api.refreshDateIdeas(pair);
  choices.forEach((vote,i)=>h.api.pickDateIdea(pair,h.round,i,vote));
  await flush();assert.equal(h.state().rejected[id],'economy_not_available');
  allowed=true;h.api.retryDatePicks(pair,id);h.api.retryDatePicks(pair,id);
  await flush();assert.deepEqual(h.calls,[h.calls[0],h.calls[0]]);
  assert.deepEqual(h.calls[1].votes,choices);assert.deepEqual(clone(h.state().rounds[id].mine),['0','2']);
});

test('storage failure cannot advance a card, and a changed pairing cannot write private responses back', async () => {
  const h = harness();
  await h.api.refreshDateIdeas(pair);
  h.failDisk();
  assert.throws(() => h.api.pickDateIdea(pair, h.round, 0, true), /disk_full/);
  assert.equal(h.state().drafts[id], undefined);
  const incoming = deferred();
  h.read(() => incoming.promise);
  const pending = h.api.refreshDateIdeas(pair);
  h.invalidate();
  incoming.resolve({ round: h.round, earlier: [], serverNow: new Date().toISOString() });
  assert.equal(await pending, false);
  assert.equal(h.state(), null);
  assert.equal(h.calls.length, 0);
});

test('an unread result only clears when exposed and can be synced from the same persisted scope', async () => {
  const h = harness({ post: async () => ({ seen: true }) });
  h.read(async () => ({ round: { ...h.round, settled: true, mine: [], partnerPicks: [], coins: 10 }, earlier: [], serverNow: new Date().toISOString() }));
  await h.api.refreshDateIdeas(pair);
  assert.equal(h.state().rounds[id].seen, false);
  assert.equal(h.api.dateIdeasAttention(h.state()), true);
  assert.equal(h.api.enterDateIdeas(), id);
  assert.equal(h.state().rounds[id].seen, false);
  h.api.seeDateResult(pair, id);
  assert.equal(h.api.dateIdeasAttention(h.state()), false);
  assert.equal(h.state().rounds[id].seen, true);
  h.api.seeDateResult(pair, id);
  await flush();
  assert.deepEqual(h.calls, [{ pair, action: 'seen', id }]);
});

test('a red dot opens only a locally complete deck or result',async()=>{
  const h=harness();
  for(const settled of [false,true]){
    const round={...h.round,settled,mine:settled?['0']:null,partnerPicks:settled?['1']:null};
    for(const cards of [round.cards.slice(0,2),round.cards.map((c,i)=>i===0?{...c,body:' '}:c),
      round.cards.map((c,i)=>i===0?round.cards[1]:c)]){
      h.read(async()=>({round:{...round,cards},earlier:[],serverNow:new Date().toISOString()}));
      await h.api.refreshDateIdeas(pair);
      assert.equal(h.api.dateIdeasAttention(h.state()),false);
      assert.notEqual(h.api.enterDateIdeas(),id);
    }
  }
});

test('a ready deck has one local badge until opened, then a new round earns its own badge', async () => {
  const h = harness();
  await h.api.refreshDateIdeas(pair);
  assert.equal(h.api.dateIdeasAttention(h.state()), true);
  h.api.enterDateIdeas();
  const restored = harness({ disk: h.disk });
  await restored.api.refreshDateIdeas(pair);
  assert.equal(restored.api.dateIdeasAttention(restored.state()), false);
  restored.read(async () => ({
    round: { ...h.round, id: '00000000-0000-4000-8000-000000000340', partnerSubmitted: false },
    earlier: [], serverNow: new Date().toISOString(),
  }));
  await restored.api.refreshDateIdeas(pair);
  assert.equal(restored.api.dateIdeasAttention(restored.state()), true);
  assert.equal(restored.api.enterDateIdeas(), false);
  assert.equal(restored.api.dateIdeasAttention(restored.state()), false);
});

test('rescheduling an older date preserves newest-first order in the optimistic To do list', async () => {
  const h = harness();
  const recent = { id, body: 'Recent', done: false, version: 1, createdAt: '2026-11-20T12:00:00+00:00' };
  const old = { ...recent, id: '00000000-0000-4000-8000-000000000338', body: 'Earlier', done: true, createdAt: '2026-11-19T12:00:00+00:00' };
  h.read(async path => ({ items: path.includes('done=true') ? [old] : [recent], todoCount: 1, doneCount: 1 }));
  await h.api.refreshDateList(pair, false);
  await h.api.refreshDateList(pair, true);
  assert.equal(h.api.moveDateIdea(pair, old), true);
  assert.deepEqual(clone(h.api.visibleDateList(h.state(), false).items.map(item => item.id)), [recent.id, old.id]);
  await flush();
});

test('Date Ideas notification deep-links precisely and shares the existing Game Room preference', () => {
  const { systemNotificationDestination } = load('apps/mobile/src/lib/system-notification-routing.ts');
  const { NOTIFICATION_EVENT_CATEGORY, defaultNotificationPreferences } = load('packages/domain/src/notification-preferences.ts');
  for (const type of ['date_ideas_invite', 'date_ideas_result']) {
    const destination = systemNotificationDestination({ type, roundId: id });
    assert.deepEqual(clone(destination), { pathname: '/(main)/date-ideas', params: { roundId: id } });
    assert.equal(systemNotificationDestination({ type, roundId: '/(main)/game-room' }), null);
    assert.equal(NOTIFICATION_EVENT_CATEGORY[type], 'games');
  }
  assert.equal(Object.keys(defaultNotificationPreferences().categories).length, 8);
});

test('service route binds actor to auth, validates the five votes, and schedules push after commit', async () => {
  const after = [], calls = [], deliveries = [];
  const db = { async rpc(name, args) { calls.push({ name, args }); return { data: { id, settled: true } }; } };
  const route = load('apps/api/src/app/api/vnext/date-ideas/route.js', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) }, after: job => after.push(job) },
    '@/lib/app-major-update': { appMajorUpdateServiceClient: () => db, majorUpdateEnabled: async () => true,
      authenticatedUserId: async request => request.headers.get('authorization') ? 'verified-actor' : null },
    '@/lib/push-notifications': { drainPushNotificationOutbox: async (...args) => deliveries.push(args) },
  }, { URL, TextDecoder });
  const url = 'https://isolated.invalid/api/vnext/date-ideas';
  const post = (body, bearer = true) => route.POST(new Request(url, {
    method: 'POST', headers: bearer ? { authorization: 'Bearer fixture' } : {}, body: JSON.stringify(body),
  }));
  assert.equal((await post({ action: 'submit', pair, id, votes: choices }, false)).status, 401);
  assert.equal((await post({ action: 'submit', pair, id, votes: [true] })).status, 400);
  assert.equal((await post({ action: 'submit', pair, id, votes: choices, unexpected: 'x'.repeat(2500) })).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await post({ action: 'submit', pair, id, votes: choices, userId: 'untrusted' })).status, 200);
  assert.equal(calls[0].name, 'burrow_date_ideas_v1');
  assert.deepEqual(clone(calls[0].args), { p_user: 'verified-actor', p_pair: pair, p_action: 'submit', p_input: { id, votes: choices } });
  assert.equal(deliveries.length, 0);
  assert.equal(after.length, 1);
  await after[0]();
  assert.deepEqual(clone(deliveries[0][2].eventTypes), ['date_ideas_invite', 'date_ideas_result']);
  await post({ action: 'done', pair, id, version: 1, key: id });
  assert.equal(after.length, 1);
});

test('the API forwards deck capability, validates the shared setting and accepts three boolean votes', async () => {
  const calls = [];
  const db = { rpc: async (_, args) => { calls.push(args); return { data: { ok: true } }; } };
  const route = load('apps/api/src/app/api/vnext/date-ideas/route.js', {
    'next/server': { NextResponse: { json: (body, init) => ({ body, ...init }) }, after() {} },
    '@/lib/app-major-update': { appMajorUpdateServiceClient: () => db, majorUpdateEnabled: async () => true,
      authenticatedUserId: async () => 'actor' },
    '@/lib/push-notifications': {},
  }, { URL, TextDecoder });
  const url = 'https://local.invalid/api/vnext/date-ideas?pair=' + pair + '&deckVersion=2';
  await route.GET(new Request(url));
  assert.deepEqual(clone(calls[0].p_input), { deckVersion: 2 });
  const post = data => route.POST(new Request(url, { method: 'POST', body: JSON.stringify({ pair, id, ...data }) }));
  for (const data of [{ action: 'mode', mode: 'unknown', version: 0 }, { action: 'mode', mode: 'ldr', version: -1 },
    { action: 'submit', votes: [true, true, 1] }]) assert.equal((await post(data)).status, 400);
  assert.equal((await post({ action: 'mode', mode: 'ldr', version: 0 })).status, 200);
  assert.deepEqual(clone(calls[1].p_input), { id, mode: 'ldr', version: 0 });
  const selectedAt = Date.now();
  assert.equal((await post({ action:'mode', mode:'often', version:0, selectedAt })).status,200);
  assert.equal(calls[2].p_input.selectedAt,selectedAt);
  assert.equal((await post({ action:'mode', mode:'often', version:0, selectedAt:'yesterday' })).status,400);
  assert.equal((await post({ action: 'submit', votes: [false, true, true] })).status, 200);
});

test('device registration explicitly clears downgraded capability and falls back on the preceding schema', async () => {
  const attempts = [];
  let oldSchema = false;
  const client = {
    rpc: async () => ({ error: null }),
    from: () => ({ upsert: async entry => {
      attempts.push(entry);
      return { error: oldSchema && 'date_ideas_version' in entry
        ? { code: 'PGRST204', message: 'Missing date_ideas_version column' } : null };
    } }),
  };
  const route = load('apps/api/src/app/api/notifications/register/route.js', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
    '@/lib/auth-guard': { verifyToken: async () => ({ id: 'account' }) },
    '@/lib/reflect-draft': { serviceClient: () => client },
  });
  const register = (dateIdeasVersion, notificationVersion) => route.POST(new Request('https://local.invalid', {
    method: 'POST', headers: { authorization: 'Bearer fixture' },
    body: JSON.stringify({ userId: 'account', token: 'ExpoPushToken[fixture]', platform: 'ios', dateIdeasVersion, notificationVersion }),
  }));
  assert.equal((await register(1, 3)).body.notificationVersion, 3);
  assert.equal(attempts.at(-1).date_ideas_version, 1);
  assert.equal((await register(undefined, 3)).body.notificationVersion, 3);
  assert.equal(attempts.at(-1).date_ideas_version, 0);
  oldSchema = true;
  assert.equal((await register(1, 3)).body.notificationVersion, 3);
  assert.equal('date_ideas_version' in attempts.at(-1), false);
  assert.equal(attempts.at(-1).notification_version, 3);
});

test('Date List distinguishes unfinished votes, unsent picks, partner wait, and settled or stale rounds',async()=>{
 const h=harness();await h.api.refreshDateIdeas(pair);
 const state=h.state(),round=state.rounds[id];
 const status=(patch={},overrides={})=>h.api.dateListPickingStatus({...state,rounds:{[id]:{...round,...patch}},...overrides});
 assert.equal(status({}, {drafts:{[id]:[true,false]}}),'picking');
 assert.equal(status({}, {drafts:{[id]:choices}}),'sending');
 assert.equal(status({mine:[],partnerSubmitted:false}),'waiting');
 assert.equal(status({mine:[],settled:true}),'no-match');
 assert.equal(status({mine:['1'],partnerPicks:['1'],settled:true}),'finished');
 assert.equal(status({mine:[],settled:true,turnoverAt:'2001-01-01T00:00:00Z'}),null);
 assert.equal(status({expired:true}),null);
 assert.equal(status({},{rejected:{[id]:'pair_changed'}}),null);
 assert.equal(h.api.dateListPickingStatus(null),null);
});

function makeDateScreen(h, router, params = {}) {
   let view=require('./lifecycle-test-utils.cjs').hooks();
   const react = new Proxy({}, {get:(_,key)=>view.react[key]});
   const jsx=(type,props)=>({type,props});
   const screens=load('apps/mobile/src/components/burrow/date-ideas-screen.tsx',{
     react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
     '@expo/vector-icons':{},'@react-navigation/native':{useIsFocused:()=>false},
     'expo-router':{router,useLocalSearchParams:()=>params},
     'react-native':{View:'View',Text:'Text',AppState:{currentState:'active',addEventListener:()=>({remove(){}})},StyleSheet:{create:x=>x}},
     'react-native-svg':{},'react-native-gesture-handler':{},'react-native-reanimated':{},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34,left:0,right:0})},
     '@/lib/app-viewport':{useAppViewport:()=>({width:390,height:844}),useAppWindowGeometry:()=>({nativeWidth:390,nativeHeight:844})},
     '@/lib/burrow-ui-assets':{BURROW_ROOM_ICONS:{}},'@/lib/retained-tab-navigation':{},
     '@/components/ui/feedback-pressable':{Pressable:'Pressable'},'./burrow-image':{},'./room-celebration':{},'./checking-result-overlay':{CheckingResultOverlay:'CheckingResultOverlay'},
     '@/lib/burrow-store':{usePairEconomyAllowed:()=>true},
     '@/lib/date-ideas':{...h.api,useDateIdeasPair:()=>pair,useDateIdeasPairing:()=>true,
       useDateIdeasPartner:()=>'Sky',useDateIdeas:()=>h.state()},
   },h.time.globals);
   return {get view(){return view;},screens,remount(){view.unmount();view=require('./lifecycle-test-utils.cjs').hooks();}};
}

test('the first visible Date Ideas result starts the coin flight and confetti together', async () => {
  const h = harness({ post: async () => ({ seen: true }) });
  h.read(async () => ({ round: { ...h.round, settled: true, mine: ['1'], partnerPicks: ['1'], coins: 10 }, earlier: [], serverNow: new Date().toISOString() }));
  await h.api.refreshDateIdeas(pair);
  const host = makeDateScreen(h, {}, { roundId: id });
  const render = () => host.view.render(() => {
    const round = host.screens.DateIdeasScreen();
    return round.type({ ...round.props, focused: true });
  });
  assert.equal(render().props.overlay, false);
  h.time.advance(249);
  assert.equal(h.rewards.length, 0);
  h.time.advance(1);
  const effect = render().props.overlay;
  assert.equal(effect.props.theme, 'date-result');
  assert.deepEqual(clone(h.rewards), [[`date-ideas-round:${id}`, 10, { x: 195, y: 422 }]]);
  effect.props.onComplete();
  assert.equal(render().props.overlay, false);
  host.remount();
  assert.equal(render().props.overlay, false);
  h.time.advance(5000);
  assert.equal(h.rewards.length, 1);
  host.view.unmount();
});

test('leaving a visible result via either Date List control consumes it and one native back returns to Burrow', async () => {
  const { createRequire } = require('node:module');
  const fromMobile = createRequire(require.resolve('../apps/mobile/package.json'));
  const fromRouter = createRequire(fromMobile.resolve('expo-router'));
  const { StackRouter, StackActions } = await import(require('node:url').pathToFileURL(fromRouter.resolve('@react-navigation/routers')).href);
  const options = { routeNames: ['burrow', 'date-ideas', 'date-list'], routeParamList: {}, routeGetIdList: {} };
  for (const viaHeader of [true, false]) for (const listAlreadyOpen of [true, false]) {
    const stack = StackRouter({ initialRouteName: 'burrow' });
    let state = stack.getInitialState(options);
    const burrowKey = state.routes[0].key;
    const dispatch = action => { state = stack.getStateForAction(state, action, options); };
    if (listAlreadyOpen) dispatch(StackActions.push('date-list'));
    const listKey = listAlreadyOpen && state.routes.at(-1).key;
    dispatch(StackActions.push('date-ideas', { roundId: id }));
    const h = harness({ post: async () => ({ seen: true }) });
    h.read(async () => ({ round: { ...h.round, settled: true, mine: ['1'], partnerPicks: ['1'] }, earlier: [], serverNow: new Date().toISOString() }));
    await h.api.refreshDateIdeas(pair);
    const router = { dismissTo: href => {
      assert.equal(href, '/(main)/date-list');
      dispatch(StackActions.popTo('date-list'));
    } };
    const host = makeDateScreen(h, router, { roundId: id }), card = makeDateScreen(h, router);
    const round = host.view.render(host.screens.DateIdeasScreen);
    const page = card.view.render(() => round.type(round.props));
    assert.equal(h.api.enterDateIdeas(), id);
    if (viaHeader) {
      const [header] = page.type(page.props).props.children;
      header.type(header.props).props.children[2].props.onPress();
    } else {
      const button = page.props.footer.props.children[0].props.children[0];
      assert.equal(button.props.label, 'Now make it a date!');
      button.props.onPress();
    }
    assert.equal(h.state().rounds[id].seen, true);
    assert.notEqual(h.api.enterDateIdeas(), id);
    assert.deepEqual(state.routes.map(route => route.name), ['burrow', 'date-list']);
    if (listAlreadyOpen) assert.equal(state.routes.at(-1).key, listKey);
    dispatch(StackActions.pop(1));
    assert.equal(state.routes.at(-1).key, burrowKey);
    host.view.unmount(); card.view.unmount();
  }
});

test('Continue picking in Date List reopens the third card from the saved two votes', async()=>{
 const h=harness();
 await h.api.refreshDateIdeas(pair);
 assert.equal(h.api.pickDateIdea(pair,h.round,0,true),true);
 assert.equal(h.api.pickDateIdea(pair,h.round,1,false),true);
 const routes=[];
 const makeScreen=()=>makeDateScreen(h,{dismissTo:path=>routes.push(path)});
 const list=makeScreen(),deck=makeScreen(),card=makeScreen();
 const listPage=list.view.render(list.screens.DateListScreen);
 const [listCard,pager,footer]=listPage.props.children;
 const [,tabs,scroll]=listPage.type(listPage.props).props.children;
 assert.ok(listCard.props.front);
 assert.equal(scroll.type,'View');
 assert.equal(scroll.props.children[0],listPage.props.children);
 assert.equal(scroll.props.children[1],false);
 assert.equal(pager.props.style.height,44);
 assert.equal(Object.assign({},...tabs.props.style).paddingBottom,pager.props.style.height);
 const resume=footer.props.children.find(child=>child?.props?.label==='Continue picking');
 assert.ok(resume);
 assert.doesNotMatch(JSON.stringify(footer),/tomorrow/);
 resume.props.onPress();
 assert.deepEqual(routes,['/(main)/date-ideas']);
 const round=deck.view.render(deck.screens.DateIdeasScreen);
 const rendered=card.view.render(()=>round.type(round.props));
 const [,heading,voteScroll]=rendered.type(rendered.props).props.children;
 assert.equal(voteScroll.type,'View');
 const votingButtons=voteScroll.props.children[1];
 assert.equal(Object.assign({},...heading.props.style).paddingBottom,34);
 assert.equal(Object.assign({},...votingButtons.props.style).marginTop,34);
 const stage=[rendered.props.children].flat().find(child=>child?.props?.front);
 assert.equal(stage.props.front.position,'3/5');
 assert.equal(stage.props.front.text,h.round.cards[2].body);
 assert.deepEqual(clone(h.state().drafts[id]),[true,false]);
 for(const instance of [card,deck,list])instance.view.unmount();
});

test('a shared mode edit persists before confirmation, retries its original revision, and fetches the assigned trio', async () => {
  const h = harness();
  const empty = { mode: null, revision: 0, round: null, earlier: [], serverNow: new Date().toISOString() };
  h.read(async () => empty);
  await h.api.refreshDateIdeas(pair);
  assert.equal(h.api.dateIdeasAttention(h.state()), false);
  assert.equal(h.api.saveDateMode(pair, 'ldr', 0), true);
  assert.equal(h.api.saveDateMode(pair, 'often', 0), false);
  await flush();
  const stored = JSON.parse(h.disk.get('date-ideas')).jobs[0];
  assert.ok(Number.isFinite(stored.selectedAt));
  assert.deepEqual(stored, { action: 'mode', mode: 'ldr', version: 0, selectedAt: stored.selectedAt, id });
  const trio = { ...h.round, cards: h.round.cards.slice(0, 3) };
  const next = harness({ disk: h.disk, post: async job => job.action === 'mode'
    ? { mode: 'ldr', revision: 1 } : { ...trio, mine: ['0'] } });
  next.read(async () => ({ ...empty, mode: 'ldr', revision: 1, round: trio }));
  next.foreground();
  await flush();
  assert.deepEqual(next.calls[0], { pair, ...stored });
  assert.equal(next.state().mode, 'ldr');
  assert.equal(next.api.dateIdeasAttention(next.state()), true);
  for (const [i, vote] of [true, false, false].entries()) assert.equal(next.api.pickDateIdea(pair, trio, i, vote), true);
  assert.equal(next.api.dateListPickingStatus(next.state()), 'sending');
  await flush();
  assert.deepEqual(next.calls[1].votes, [true, false, false]);
  assert.equal(next.api.dateListPickingStatus(next.state()), 'waiting');
  assert.equal(next.state().jobs.length, 0);
});

test('first entry requires a deliberate choice and the Date List switch reopens the shared choice', async () => {
  const h = harness();
  h.read(async () => ({ mode: null, revision: 0, round: null, earlier: [], serverNow: new Date().toISOString() }));
  await h.api.refreshDateIdeas(pair);
  const navigation = [];
  const router = { push: path => navigation.push(path), canGoBack: () => true, back: () => navigation.push('back') };
  const entry = makeDateScreen(h, router);
  const renderPicker = host => host.view.render(() => {
    const picker = host.screens.DateIdeasScreen();
    return picker.type(picker.props);
  });
  const render = () => renderPicker(entry);
  const options = tree => tree.props.children[1].props.children[1];
  const confirmation = tree => tree.props.children[2].props.children;
  assert.equal(confirmation(render()).props.disabled, true);
  options(render())[1].props.onPress();
  assert.equal(options(render())[1].props.accessibilityState.checked, true);
  assert.equal(h.calls.length, 0);
  confirmation(render()).props.onPress();
  assert.equal(h.calls[0].mode, 'ldr');
  const shared = harness();
  shared.read(async () => ({ mode: 'ldr', revision: 1, round: shared.round, earlier: [], serverNow: new Date().toISOString() }));
  await shared.api.refreshDateIdeas(pair);
  const list = makeDateScreen(shared, router);
  const page = list.view.render(list.screens.DateListScreen);
  const header = page.type(page.props).props.children[0];
  const toggle = header.type(header.props).props.children[2];
  assert.equal(toggle.props.style.flexShrink, 0);
  const icon = toggle.props.children;
  const svg = icon.type(icon.props).props;
  assert.deepEqual([svg.width, svg.height, svg.viewBox], [28, 28, '0 0 24 24']);
  assert.equal(svg.children.props.d, 'M2 12L7 7V11H17V7L22 12L17 17V13H7V17Z');
  toggle.props.onPress();
  assert.deepEqual(clone(navigation[0]), { pathname: '/(main)/date-ideas', params: { settings: 'edit' } });
  const edit = makeDateScreen(shared, router, navigation[0].params);
  const renderEdit = () => renderPicker(edit);
  assert.equal(options(renderEdit())[1].props.accessibilityState.checked, true);
  options(renderEdit())[0].props.onPress();
  confirmation(renderEdit()).props.onPress();
  assert.equal(navigation.at(-1), 'back');
  assert.equal(shared.calls[0].mode, 'often');
  for (const instance of [entry, list, edit]) instance.view.unmount();
});

test('bundled cards match every assigned track, group, position and body from migration 398', () => {
  const decks = require('../apps/mobile/src/lib/date-ideas-decks.json');
  const sql = require('node:fs').readFileSync('supabase/migrations/20261216000398_date_ideas_v6.sql', 'utf8');
  const rows = [...sql.matchAll(/\('(often|ldr)',(\d+),(\d+),'((?:''|[^'])*)'\)/g)];
  assert.equal(rows.length, 600);
  for (const [, mode, group, pos, body] of rows)
    assert.equal(decks[mode][group - 1][pos - 1], body.replaceAll("''", "'"));
});

test('cold first entry and all three picks work before any network reply, restart binds one exact submission', async () => {
  const h = harness();
  const pending = deferred();
  h.read(() => pending.promise);
  const screen = makeDateScreen(h, {});
  const picker = screen.view.render(screen.screens.DateIdeasScreen);
  assert.equal(picker.props.revision, 0);
  assert.equal(picker.props.editing, false);
  assert.ok(h.api.saveDateMode(pair, 'often', 0));
  const local = h.api.preparedDateRound(h.state());
  assert.equal(local.cards[0].id, 'v6-often-1-1');
  for (const [i, vote] of [true, false, true].entries()) assert.ok(h.api.pickDateIdea(pair, local, i, vote));
  assert.equal(h.calls.filter(job => job.action === 'submit').length, 0);
  assert.equal(h.api.dateListPickingStatus(h.state()), 'sending');

  const round = { ...h.round, cards: local.cards };
  const restored = harness({ disk: h.disk, post: async job => job.action === 'mode'
    ? { mode: 'often', revision: 1 } : { ...round, mine: [local.cards[0].id, local.cards[2].id] } });
  restored.read(async () => ({ mode: 'often', revision: 1, round, earlier: [], serverNow: new Date().toISOString() }));
  assert.deepEqual(clone(restored.state().preparedPicks.votes), [true, false, true]);
  restored.foreground();
  await flush();
  await restored.api.refreshDateIdeas(pair);
  await flush();
  assert.deepEqual(restored.calls.filter(job => job.action === 'submit'), [{ pair, action: 'submit', id, votes: [true, false, true] }]);
  assert.equal(restored.state().preparedPicks, undefined);
  screen.view.unmount();
});

test('a settled round exposes its prepared track at turnover offline, and never submits a changed deck', async () => {
  const h = harness();
  const now = Date.now();
  const base = { ...h.round, cards: [{ id: 'often-100-1', body: 'last group' }], mine: [], settled: true,
    turnoverAt: new Date(now + 60000).toISOString() };
  const response = { mode: 'often', revision: 2, round: base, earlier: [], serverNow: new Date(now).toISOString(),
    nextGroups: { often: 1, ldr: 17 } };
  h.read(async () => response);
  await h.api.refreshDateIdeas(pair);
  assert.equal(h.api.preparedDateRound(h.state()), null);
  h.time.advance(60001);
  assert.equal(h.api.preparedDateRound(h.state()).cards[0].id, 'v6-often-1-1');
  for (const prefix of ['', 'v6-']) {
    const previous = { ...base, cards: [{ id: prefix + 'often-42-1', body: 'old' }] };
    const offline = { ...h.state(), nextGroups: undefined, rounds: { [id]: previous } };
    assert.equal(h.api.preparedDateRound(offline).cards[0].id, 'v6-often-43-1');
  }
  assert.equal(h.api.preparedDateRound({ ...h.state(), mode: 'ldr' }).cards[0].id, 'v6-ldr-17-1');
  assert.equal(h.api.preparedDateRound({ ...h.state(), rounds: { [id]: { ...base, settled: false } } }), null);
  h.read(async () => { throw Error('offline'); });
  const local = h.api.preparedDateRound(h.state());
  assert.ok(h.api.pickDateIdea(pair, local, 0, true));
  await flush();
  const assigned = { ...h.round, id: '00000000-0000-4000-8000-000000000777', cards: local.cards.map(c => ({ ...c, body: 'changed' })) };
  h.read(async () => ({ ...response, round: assigned }));
  await h.api.refreshDateIdeas(pair);
  assert.equal(h.state().preparedPicks, undefined);
  assert.equal(h.state().picksChanged, true);
  assert.equal(h.state().drafts[assigned.id], undefined);
  assert.equal(h.calls.length, 0);
});

test('waiting, expired, unsuccessful and matched result cards share the same action spacing, with a pager inside the larger gap', async () => {
  for (const [patch, paged] of [
    [{ mine: ['1'] }, false], [{ expired: true }, false], [{ mine: [], settled: true, partnerPicks: [] }, false],
    [{ mine: ['1'], settled: true, partnerPicks: ['0'] }, false], [{ mine: ['1'], settled: true, partnerPicks: ['1'] }, false],
    [{ mine: ['1','2'], settled: true, partnerPicks: ['1','2'] }, true],
  ]) {
    const h = harness();
    h.read(async () => ({ round: { ...h.round, ...patch }, earlier: [], serverNow: new Date().toISOString() }));
    await h.api.refreshDateIdeas(pair);
    const screen = makeDateScreen(h, {}, { roundId: id });
    const round = screen.view.render(screen.screens.DateIdeasScreen);
    const card = makeDateScreen(h, {});
    const page = card.view.render(() => round.type(round.props));
    const [, lead, scroll] = page.type(page.props).props.children;
    assert.equal(Boolean(page.props.paged), paged);
    const top = Object.assign({}, ...lead.props.style).paddingBottom;
    const bottom = Object.assign({}, ...scroll.props.children[1].props.style).marginTop;
    if (paged) {
      const gallery = page.props.children;
      screen.remount();
      const draw=()=>screen.view.render(()=>gallery.type(gallery.props));
      const [first,pager] = draw().props.children;
      assert.equal(typeof first.props.swipe,'function');
      first.props.swipe(-1);
      const [moving] = draw().props.children;
      assert.equal(moving.props.preview.position,'2/2');
      moving.props.finish();
      const [second] = draw().props.children;
      assert.equal(second.props.front.position,'2/2');

      assert.equal(pager.props.style.height + bottom, top);
      assert.equal(top, 44);
    } else {
      assert.equal(bottom, top);
      assert.equal(top, 34);
    }
    card.view.unmount(); screen.view.unmount();
  }
});

test('today plan reads only the verified pair and matching preference revision and does not affect older clients', async () => {
  const reads = [];
  const track = { select(fields) { reads.push(fields); return this; }, eq(key, value) { reads.push([key, value]); return this; },
    or(filter) { reads.push(filter); return this; }, async maybeSingle() { return { data: { next_often: 7, next_ldr: 13 } }; } };
  const db = { rpc: async () => ({ data: { mode: 'ldr', revision: 4, round: { id } } }), from(table) { reads.push(table); return track; } };
  const route = load('apps/api/src/app/api/vnext/date-ideas/route.js', {
    'next/server': { NextResponse: { json: body => body } },
    '@/lib/app-major-update': { appMajorUpdateServiceClient: () => db, majorUpdateEnabled: async () => true, authenticatedUserId: async () => id },
    '@/lib/push-notifications': {},
  }, { URL });
  const url = 'https://local.invalid/api/vnext/date-ideas?deckVersion=2&pair=' + pair;
  assert.equal((await route.GET(new Request(url))).nextGroups, undefined);
  assert.deepEqual(reads, []);
  assert.deepEqual(clone((await route.GET(new Request(url + '&plan=1'))).nextGroups), { often: 7, ldr: 13 });
  assert.deepEqual(reads, ['date_ideas_tracks', 'next_often,next_ldr', ['pair_version', pair],
    'pair_low.eq.' + id + ',pair_high.eq.' + id, ['revision', 4]]);
  track.maybeSingle = async () => { throw Error('cursor read unavailable'); };
  assert.equal((await route.GET(new Request(url + '&plan=1'))).round.id, id);
});

for (const count of [3, 5]) test(`invitee goes directly from card ${count} to the result across a delayed receipt`, async () => {
  const receipt = deferred(), h = harness({ post: () => receipt.promise });
  const invited = { ...h.round, cards: h.round.cards.slice(0, count), partnerSubmitted: true };
  h.read(async () => ({ round: invited, earlier: [], serverNow: new Date().toISOString() }));
  await h.api.refreshDateIdeas(pair);
  choices.slice(0, count - 1).forEach((liked, i) => h.api.pickDateIdea(pair, invited, i, liked));
  const host = makeDateScreen(h, {}, { roundId: id }), card = makeDateScreen(h, {});
  const render = () => {
    const round = host.view.render(host.screens.DateIdeasScreen);
    return card.view.render(() => round.type({ ...round.props, focused: true }));
  };
  const buttons = page => page.props.footer.props.children[0].props.children;
  const before = render();
  assert.ok(!before.props.overlay);
  const vote = buttons(before)[1].props.onPress;
  vote(); vote();
  for (const delay of [0, 1200, 2000]) {
    h.time.advance(delay);
    const pending = render();
    assert.equal(pending.props.overlay.type, 'CheckingResultOverlay');
    assert.equal(pending.props.title, before.props.title);
    assert.deepEqual(pending.props.children.props.front, before.props.children.props.front);
    assert.equal(pending.props.children.props.front.position, `${count}/${count}`);
    assert.equal(pending.props.footer.props.children[1].props.children, before.props.footer.props.children[1].props.children);
    assert.deepEqual(buttons(pending).map(b => b.props.label), buttons(before).map(b => b.props.label));
    for (const b of buttons(pending)) assert.equal(b.type(b.props).props.disabled, true);
    assert.doesNotMatch(JSON.stringify(pending), /Back to Burrow|Your picks are saved|Once Sky finishes/);
  }
  assert.equal(h.calls.filter(job => job.action === 'submit').length, 1);
  receipt.resolve({ ...invited, mine: ['0','2'], partnerPicks: ['0'], settled: true });
  await flush();
  assert.match(render().props.title, /1 idea you’re both up for/);
  host.view.unmount(); card.view.unmount();
});

test('a final vote with no partner signal stays on the waiting page until exit, even if the receipt settles immediately',async()=>{
  const receipt=deferred(),h=harness({post:()=>receipt.promise});
  const round={...h.round,cards:h.round.cards.slice(0,3),partnerSubmitted:false};
  h.read(async()=>({round,earlier:[],mode:'often',serverNow:new Date().toISOString()}));
  await h.api.refreshDateIdeas(pair);
  h.api.pickDateIdea(pair,round,0,true);h.api.pickDateIdea(pair,round,1,false);
  const host=makeDateScreen(h,{}, {roundId:id}),card=makeDateScreen(h,{});
  const render=()=>{const view=host.view.render(host.screens.DateIdeasScreen);return card.view.render(()=>view.type(view.props));};
  render().props.footer.props.children[0].props.children[1].props.onPress();
  assert.equal(render().props.title,'Your picks are in!');
  assert.equal(h.api.dateIdeasAttention(h.state()),false);
  receipt.resolve({...round,mine:['0','2'],partnerSubmitted:true,partnerPicks:['0'],settled:true});
  await flush();
  assert.equal(render().props.title,'Your picks are in!');
  host.view.unmount();card.view.unmount();
  assert.equal(h.api.dateIdeasAttention(h.state()),true);
  const entry=h.api.enterDateIdeas();
  assert.equal(entry,id);
  const reopened=makeDateScreen(h,{}, {roundId:entry}),result=makeDateScreen(h,{});
  const view=reopened.view.render(reopened.screens.DateIdeasScreen);
  assert.match(result.view.render(()=>view.type(view.props)).props.title,/1 idea you’re both up for/);
  reopened.view.unmount();result.view.unmount();
});

test('shared choice signal supersedes an older in-flight read and skips the picker',async()=>{
  const h=harness(), old=deferred();
  h.read(()=>old.promise);
  const pending=h.api.refreshDateIdeas(pair);
  h.read(async()=>({round:h.round,mode:'ldr',revision:1,earlier:[],serverNow:new Date().toISOString()}));
  h.api.notifyDateIdeasChanged('not-owner');assert.equal(h.state().revision,undefined);
  h.api.notifyDateIdeasChanged('owner');await flush();
  old.resolve({round:null,mode:null,revision:0,earlier:[],serverNow:new Date().toISOString()});
  assert.equal(await pending,false);
  assert.equal(h.state().mode,'ldr');
  const host=makeDateScreen(h,{}),page=host.view.render(host.screens.DateIdeasScreen);
  assert.equal(page.props.round.id,id);
  host.view.unmount();
});

test('an unacknowledged match yields to the next deck offline and after refresh without marking it seen',async()=>{
  const h=harness(),now=Date.now();
  const match={...h.round,settled:true,mine:['1'],partnerPicks:['1'],turnoverAt:new Date(now+60000).toISOString()};
  const reply={mode:'often',round:match,earlier:[],serverNow:new Date(now).toISOString(),nextGroups:{often:2}};
  h.read(async()=>reply);
  await h.api.refreshDateIdeas(pair);
  assert.equal(h.api.enterDateIdeas(),id);
  const room=makeDateScreen(h,{}, {roomResult:id});
  const current=()=>room.view.render(room.screens.DateIdeasScreen).props.round;
  assert.equal(current().id,id);
  h.time.advance(60000);
  assert.equal(h.api.dateIdeasAttention(h.state()),false);
  assert.equal(h.api.enterDateIdeas(),false);
  assert.equal(current().cards[0].id,'v6-often-2-1');
  const next={...h.round,id:'00000000-0000-4000-8000-000000000888',cards:current().cards};
  h.read(async()=>({...reply,round:next,earlier:[match],serverNow:new Date(now+60000).toISOString()}));
  await h.api.refreshDateIdeas(pair);
  assert.equal(current().id,next.id);
  assert.equal(h.api.dateIdeasAttention(h.state()),true);
  assert.equal(h.api.enterDateIdeas(),false);
  assert.equal(h.api.dateIdeasAttention(h.state()),false);
  assert.equal(h.state().rounds[id].seen,false);
  assert.deepEqual(h.calls,[]);
  const push=makeDateScreen(h,{}, {roundId:id});
  assert.equal(push.view.render(push.screens.DateIdeasScreen).props.round.id,id);
  room.view.unmount();push.view.unmount();
});
