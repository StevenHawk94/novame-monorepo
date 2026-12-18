// Native display-event boundary tests; device decoding/visual timing needs QA.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const stateFile = 'apps/mobile/src/lib/home-entry-readiness.ts';
const gateFile = 'apps/mobile/src/components/main/home-entry-gate.tsx';
const jsx = (type, props, key) => ({ type, props, key });
const nodes = (node) => !node || typeof node !== 'object' ? [] :
  [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
function load(file, imports = {}, globals = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    module, exports: module.exports, console,
    require(name) {
      if(name==='@/components/ui/feedback-pressable')return imports['react-native'];
      assert.ok(Object.hasOwn(imports, name), name); return imports[name];
    },
    ...globals,
  });
  return module.exports;
}
function harness(platform = 'android') {
  let now=0;
  const api = load(stateFile, {}, {Date:{now:()=>now}}), frames = new Map(), timers = new Map(), appListeners = new Set(), backListeners = new Set(), routes = [];
  let next = 0, owner, cursor, segments = ['(main)', '(tabs)'], externalOverlay = false;
  const overlays = new Set();
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const react = {
    createElement: (type, props, ...children) => jsx(type, { ...props, ...(children.length ? { children } : {}) }, props?.key),
    useState(initial) {
      const scope = owner, i = cursor++;
      scope.slots[i] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [scope.slots[i].value, (v) => { scope.slots[i].value = v; }];
    },
    useRef(initial) { const i = cursor++; return owner.slots[i] ??= { current: initial }; },
    useEffect(fn, deps) {
      const i = cursor++, old = owner.slots[i];
      if (same(old?.deps, deps)) return;
      const slot = owner.slots[i] = { deps };
      owner.effects.push(() => { old?.cleanup?.(); slot.cleanup = fn(); });
    },
  };
  react.useLayoutEffect = react.useEffect;
  const appState = { currentState: 'active', addEventListener(_event, fn) { appListeners.add(fn); return { remove: () => appListeners.delete(fn) }; } };
  const components = load(gateFile, {
    './burrow-launch-screen': { BurrowLaunchScreen: 'BurrowLaunchScreen' },
    '@/lib/burrow-onboarding-design': { BURROW_LAUNCH_BACKGROUND: '#3f150b' },
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'Spinner', Image: 'NativeImage',
      Platform: { OS: platform }, AppState: appState,
      BackHandler: { addEventListener(_event, fn) { backListeners.add(fn); return { remove: () => backListeners.delete(fn) }; } },
      StyleSheet: { create: (x) => x, absoluteFillObject: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 } },
    },
    'expo-image': { Image: 'Image' }, 'expo-router': { router: { push: (route) => routes.push(route) }, useSegments: () => segments },
    '@/lib/home-entry-readiness': api, '@/lib/use-home-entry': { useHomeEntry: api.getHomeEntryState },
    '@/lib/icons': { ICONS: { obBunnyHead: 1 } }, '@/lib/haptics': { haptics: { light() {} } },
    '@/components/ui/grid-background': { GridBackground: 'Grid' },
    '@/lib/splash': { hideSplashOnce() {} },
    '@/lib/overlay-presence': {
      useOverlayPresent: () => externalOverlay || overlays.size > 0,
      registerOverlay(owner) { overlays.add(owner); return () => overlays.delete(owner); },
    },
    '@/lib/rating-navigation': { useRatingTransitionBusy: () => false },
    '@/lib/app-config-api': { fetchAppConfig: async () => ({}) },
    '@/lib/auth': { getCurrentSession: async () => null },
    '@/lib/announcements-api': { prepareUnreadAnnouncement: async () => null },
    '@/lib/download-queue': { markAndroidP0UiReady() {} },
    '@/lib/burrow-store': {getBurrowSnapshot:()=>({data:null}),refreshBurrow:async()=>{}},
    '@/lib/onboarding-announcement-entry':{beginOnboardingAnnouncement(){}},
  }, {
    requestAnimationFrame(fn) { frames.set(++next, fn); return next; }, cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn, ms) { timers.set(++next, { fn, ms }); return next; }, clearTimeout(id) { timers.delete(id); },
  });
  function component(fn, props) {
    const scope = { slots: [], effects: [] };
    return {
      render() { owner = scope; cursor = 0; const tree = fn(props); owner = null; scope.effects.splice(0).forEach((effect) => effect()); return tree; },
      unmount() { scope.slots.forEach((slot) => slot?.cleanup?.()); },
    };
  }
  return {
    ...api, ...components, component, frames, timers, routes, appListeners, backListeners,
    advance(ms){now+=ms;},
    overlays, route(value) { segments = value; }, otherOverlay(value) { externalOverlay = value; },
    ready() { const { attempt } = api.getHomeEntryState(); api.HOME_ENTRY_ASSETS.forEach((asset) => api.markHomeEntryAsset(asset, attempt)); },
    frame() { const batch = [...frames.values()]; frames.clear(); batch.forEach((fn) => fn()); },
    expire(ms) { for (const [id, t] of [...timers]) if (t.ms === ms) { timers.delete(id); t.fn(); } },
    state(value) { appState.currentState = value; [...appListeners].forEach((fn) => fn(value)); },
  };
}

test('ordinary tab returns do not rearm; releasing a prepared Home preserves the native views', () => {
  const h = harness(), home = jsx('Home', {}), gate = h.component(h.HomeEntryGate, { children: home });
  let tree = gate.render();
  assert.equal(tree.props.children[0].props.children, home);
  assert.equal(tree.props.children[1], null);
  assert.equal(h.timers.size, 0);
  h.beginHomeEntry(); gate.render(); const attempt = h.getHomeEntryState().attempt;
  h.ready(); gate.render(); h.frame();
  assert.equal(h.getHomeEntryState().pending, true);
  h.frame(); tree = gate.render();
  assert.equal(h.getHomeEntryState().pending, false);
  assert.equal(h.getHomeEntryState().attempt, attempt);
  assert.equal(tree.props.children[0].props.children, home);
  assert.equal(tree.props.children[1], null);
  assert.equal(h.timers.size, 0);
  gate.unmount(); assert.equal(h.appListeners.size, 0); assert.equal(h.backListeners.size, 0);
  assert.equal(h.overlays.size, 0);
});

test('Android waits for JS data but cannot be blocked by a failed image', () => {
  const h = harness(); h.beginHomeEntry();
  const attempt = h.getHomeEntryState().attempt;
  assert.equal(h.homeEntryIsReady(), false);
  h.markHomeEntryAsset('scene', attempt);
  h.failHomeEntry(attempt);
  assert.equal(h.getHomeEntryState().failed, true);
  const gate = h.component(h.HomeEntryGate, { children: jsx('Home', {}) });
  gate.render(); h.frame(); h.frame(); gate.render();
  assert.equal(h.getHomeEntryState().pending, true);
  h.markHomeEntryAsset('home-data', attempt);
  h.markHomeEntryAsset('home-copy', attempt);
  gate.render(); h.frame(); h.frame(); gate.render();
  assert.equal(h.getHomeEntryState().pending, false);
  gate.unmount();
});

for(const platform of ['ios','android'])test(`${platform}: painted Home waits for its actual input host, not a delayed post-Splash unlock`,()=>{
  const h=harness(platform);h.setHomeEntryExperience('burrow');h.beginHomeEntry();
  const attempt=h.getHomeEntryState().attempt;
  h.HOME_ENTRY_ASSETS.filter(asset=>asset!=='tabs-input').forEach(asset=>h.markHomeEntryAsset(asset,attempt));
  const gate=h.component(h.HomeEntryGate,{children:jsx('Home',{})});gate.render();h.frame();h.frame();
  assert.equal(h.getHomeEntryState().pending,true,'painted images alone cannot expose a non-focused navigator');
  h.markHomeEntryAsset('tabs-input',attempt);gate.render();h.frame();h.frame();const tree=gate.render();
  assert.equal(h.getHomeEntryState().pending,false);assert.equal(tree.props.children[0].props.pointerEvents,'auto');
  assert.equal(tree.props.children[1],null);assert.equal(h.timers.size,0,'no post-reveal unlock timer');gate.unmount();
});

test('an obsolete navigator cleanup cannot revoke a newer Splash attempt input readiness',()=>{
  const h=harness();h.setHomeEntryExperience('burrow');h.beginHomeEntry();const old=h.getHomeEntryState().attempt;
  h.retryHomeEntry();const current=h.getHomeEntryState().attempt;h.markHomeEntryAsset('tabs-input',current);
  h.revokeHomeEntryInput(old);assert.ok(h.getHomeEntryState().ready.includes('tabs-input'));
  h.revokeHomeEntryInput(current);assert.ok(!h.getHomeEntryState().ready.includes('tabs-input'));
});

test('Android bundled art uses the native packaged-resource fallback', () => {
  const h = harness(); h.beginHomeEntry();
  const props = { asset: 'menu', source: 7, onDisplay() { props.displayed = true; } };
  const image = h.HomeEntryImage(props);
  assert.equal(image.type, 'NativeImage');
  assert.equal(image.props.source, 7);
  assert.equal(h.getHomeEntryState().ready.length, 0);
  image.props.onLoad(); assert.equal(props.displayed, true);
  assert.ok(h.getHomeEntryState().ready.includes('menu'));
  h.HomeEntryImage({ asset: 'scene', source: 8 }).props.onError({ nativeEvent: { error: 'decode failed' } });
  assert.equal(h.getHomeEntryState().failed, true);
});

test('iOS keeps expo-image and its existing visual-readiness contract', () => {
  const h = harness('ios'); h.beginHomeEntry();
  const gate = h.component(h.HomeEntryGate, { children: jsx('Home', {}) });
  const image = h.HomeEntryImage({ asset: 'menu', source: 7 });
  assert.equal(image.type, 'Image');
  assert.equal(image.props.transition, 0);
  gate.render(); h.frame(); h.frame(); gate.render();
  assert.equal(h.getHomeEntryState().pending, true);
  h.ready(); gate.render(); h.frame(); h.frame(); gate.render();
  assert.equal(h.getHomeEntryState().pending, false);
  gate.unmount();
});

test('opaque full-screen cover blocks touch/accessibility until ready, never scales Home down', () => {
  const h = harness(); h.beginHomeEntry(); const gate = h.component(h.HomeEntryGate, { children: jsx('Home', {}) });
  const tree = gate.render(), [content, cover] = tree.props.children;
  assert.equal(content.props.pointerEvents, 'none');
  assert.equal(content.props.accessibilityElementsHidden, true);
  assert.equal(content.props.importantForAccessibility, 'no-hide-descendants');
  assert.equal(content.props.style.flex, 1);
  assert.equal(cover.props.style.position, 'absolute'); assert.equal(cover.props.style.bottom, 0);
  assert.equal(cover.props.style.backgroundColor, '#3f150b');
  assert.equal(cover.props.children[0].type, 'BurrowLaunchScreen');
  assert.equal([...h.backListeners][0](), true);
  gate.unmount();
});

test('defensive timeout releases the page and stale image callbacks stay harmless', () => {
  const h = harness(); h.beginHomeEntry(); h.deferHomeEntryNotification();
  const gate = h.component(h.HomeEntryGate, { children: jsx('Home', {}) });
  gate.render(); const oldImage = h.HomeEntryImage({ asset: 'scene' }), oldAttempt = h.getHomeEntryState().attempt;
  h.expire(h.HOME_ENTRY_TIMEOUT_MS); const tree = gate.render();
  assert.equal(h.getHomeEntryState().pending, false);
  assert.equal(nodes(tree).some((n) => n.type === 'Spinner'), false);
  oldImage.props.onDisplay(); oldImage.props.onError({ error: 'late' });
  assert.equal(h.getHomeEntryState().attempt, oldAttempt);
  assert.deepEqual(Array.from(h.getHomeEntryState().ready), ['entry-copy']);
  gate.unmount(); assert.equal(h.timers.size, 0);
});

for(const platform of ['ios','android'])test(`${platform}: modern Home releases at five seconds while network data remains pending`,()=>{
 const h=harness(platform);h.setHomeEntryExperience('burrow');h.beginHomeEntry();
 const gate=h.component(h.HomeEntryGate,{children:jsx('Home',{})});gate.render();
 assert.equal(h.homeEntryTimeoutMs(),5000);
 assert.ok([...h.timers.values()].some(timer=>timer.ms===5000));
 h.expire(5000);gate.render();assert.equal(h.getHomeEntryState().pending,false);
 h.ready();gate.render();h.frame();h.frame();gate.render();
 assert.equal(h.getHomeEntryState().pending,false);
 gate.unmount();assert.equal(h.timers.size,0);
});
test('modern first Home releases to bundled/local visuals even without remote readiness',()=>{
 const h=harness('ios');h.setHomeEntryExperience('burrow');h.beginHomeEntry();
 const gate=h.component(h.HomeEntryGate,{children:jsx('Home',{})});gate.render();
 h.expire(h.homeEntryTimeoutMs());gate.render();
 assert.equal(h.getHomeEntryState().pending,false);
 assert.equal(h.getHomeEntryState().failed,true);gate.unmount();
});
test('onboarding, auth handoff and skin resolution share one five-second budget',()=>{
 const h=harness('ios');h.beginHomeEntry();const gate=h.component(h.HomeEntryGate,{children:null});gate.render();
 assert.ok([...h.timers.values()].some(timer=>timer.ms===5000));
 h.advance(3000);h.setHomeEntryExperience('burrow');h.beginHomeEntry({target:'home',forceHomeData:true});gate.render();
 assert.equal(h.homeEntryRemainingMs(),2000);
 assert.ok([...h.timers.values()].some(timer=>timer.ms===2000));
 h.advance(2000);h.expire(2000);assert.equal(h.getHomeEntryState().pending,false);gate.unmount();
});

test('background cancels timeout/reveal and resumes when active; unmount cancels queued work', () => {
  const h = harness(); h.beginHomeEntry(); const gate = h.component(h.HomeEntryGate, { children: null });
  gate.render(); h.state('background'); gate.render(); assert.equal(h.timers.size, 0);
  h.ready(); gate.render(); h.frame(); h.frame(); assert.equal(h.getHomeEntryState().pending, true);
  h.state('active'); gate.render(); h.frame();
  gate.unmount(); h.frame(); assert.equal(h.getHomeEntryState().pending, true);
  assert.equal(h.frames.size, 0); assert.equal(h.appListeners.size, 0);
});

test('purchased onboarding notification is deferred until after Home paint, exactly once', () => {
  const h = harness(); h.beginHomeEntry(); h.deferHomeEntryNotification(); h.beginHomeEntry();
  assert.equal(h.getHomeEntryState().after, 'notification-settings'); // duplicate auth path must not reset
  const gate = h.component(h.HomeEntryGate, { children: jsx('Home', {}) });
  gate.render(); h.ready(); gate.render(); h.frame(); h.frame();
  assert.equal(h.routes.length, 0);
  const tree = gate.render(); assert.equal(tree.props.children[1], null);
  gate.render(); // overlay cleanup publishes a second render in the native app
  h.frame(); assert.deepEqual(h.routes, ['/(main)/(modals)/notification-settings']);
  gate.render(); h.frame(); h.frame(); assert.equal(h.routes.length, 1);
  gate.unmount();
});

test('launch announcement holds deferred notification settings until its overlay releases',()=>{
 const h=harness();h.otherOverlay(true);h.beginHomeEntry();h.deferHomeEntryNotification();
 const gate=h.component(h.HomeEntryGate,{children:jsx('Home',{})});
 gate.render();h.ready();gate.render();h.frame();h.frame();gate.render();gate.render();h.frame();
 assert.deepEqual(h.routes,[]);assert.equal(h.getHomeEntryState().pending,false,'Home is ready underneath announcement');
 h.otherOverlay(false);gate.render();h.frame();assert.deepEqual(h.routes,['/(main)/(modals)/notification-settings']);gate.unmount();
});

test('late native frames after timeout cannot re-arm or navigate', () => {
  const h = harness(); h.beginHomeEntry(); const gate = h.component(h.HomeEntryGate, { children: null });
  gate.render(); h.expire(750); gate.render(); h.ready(); gate.render(); h.frame(); h.frame(); gate.render();
  assert.equal(h.getHomeEntryState().pending, false); assert.equal(h.routes.length, 0);
  gate.unmount();
});

test('interrupted Home mount invalidates its decoded views and stale native callbacks', () => {
  const h = harness(); h.beginHomeEntry();
  const gate = h.component(h.HomeEntryGate, { children: null }); gate.render();
  const oldImage = h.HomeEntryImage({ asset: 'scene' });
  h.ready(); gate.render(); gate.unmount();
  assert.equal(h.getHomeEntryState().ready.length, 0);
  oldImage.props.onDisplay(); h.frame(); h.frame();
  assert.equal(h.getHomeEntryState().ready.length, 0);
  assert.equal(h.getHomeEntryState().pending, true);
});

test('entry is armed before auth redirects; first Home mounts before notification modal', () => {
  const onboarding = read('apps/mobile/app/(onboarding)/index.tsx');
  const finish = onboarding.slice(onboarding.indexOf('async function finish(verifiedPurchase'), onboarding.indexOf('async function onLinkProvider'));
  assert.ok(finish.indexOf('beginHomeEntry()') < finish.indexOf('markIntroSeen()'));
  assert.ok(finish.indexOf('beginHomeEntry()') < finish.indexOf('withDeadline(ensureSession()'));
  const signing = read('apps/mobile/app/(auth)/signing-in.tsx');
  assert.match(signing, /beginHomeEntry\(\{ target: 'home', forceHomeData: true \}\);[\s\S]*deferHomeEntryNotification\(\);[\s\S]*router.replace\('\/\(main\)\/\(tabs\)'\)/);
  const index = read('apps/mobile/app/index.tsx');
  assert.match(index, /beginHomeEntry\(\{ target: 'home', forceHomeData: true, returning: !pendingEntry\.pending \}\);\s*setRoute\('main'\)/);
  assert.match(read('apps/mobile/app/_layout.tsx'), /observeHomeEntryAppState\(state\)/);
  assert.match(read('apps/mobile/app/(main)/_layout.tsx'), /<HomeEntryGate>[\s\S]*<Stack[\s\S]*<\/HomeEntryGate>/);
  assert.doesNotMatch(read(stateFile), /storage|supabase|fetch\(/);
});

test('short background and long inactive system dialogs do not request Home loading', () => {
  const h = harness();
  h.observeHomeEntryAppState('inactive', 0);
  h.observeHomeEntryAppState('active', h.HOME_RESUME_AFTER_MS * 2);
  assert.equal(h.getHomeEntryState().resumeRequired, false);
  h.observeHomeEntryAppState('background', 0);
  h.observeHomeEntryAppState('active', h.HOME_RESUME_AFTER_MS - 1);
  assert.equal(h.getHomeEntryState().resumeRequired, false);
});

test('long resume queues behind an activity; Home waits for a fresh set of display events once', () => {
  const h = harness(), gate = h.component(h.HomeEntryGate, { children: jsx('Stack', {}) });
  h.route(['(main)', 'reflect-guided']); gate.render();
  h.observeHomeEntryAppState('background', 0);
  h.observeHomeEntryAppState('background', 100); // duplicate does not reset the clock
  h.observeHomeEntryAppState('active', h.HOME_RESUME_AFTER_MS);
  assert.equal(h.getHomeEntryState().resumeRequired, true);
  let tree = gate.render();
  assert.equal(tree.props.children[1], null);
  assert.equal(tree.props.children[0].props.pointerEvents, 'auto');
  assert.equal(h.timers.size, 0);
  h.route(['(main)', '(tabs)']); gate.render(); tree = gate.render();
  assert.equal(tree.props.children[0].props.pointerEvents, 'none');
  assert.deepEqual(Array.from(h.getHomeEntryState().ready), ['entry-copy']);
  assert.equal(h.overlays.size, 1);
  h.ready(); gate.render(); h.frame(); h.frame(); gate.render();
  assert.equal(h.overlays.size, 0);
  assert.equal(h.getHomeEntryState().pending, false);
  const attempt = h.getHomeEntryState().attempt;
  h.observeHomeEntryAppState('active', h.HOME_RESUME_AFTER_MS * 3); gate.render();
  assert.equal(h.getHomeEntryState().attempt, attempt);
  gate.unmount();
});

test('long resume waits for an already visible editor to close without covering it', () => {
  const h = harness(), gate = h.component(h.HomeEntryGate, { children: null });
  h.otherOverlay(true);
  h.observeHomeEntryAppState('background', 0);
  h.observeHomeEntryAppState('active', h.HOME_RESUME_AFTER_MS);
  assert.equal(gate.render().props.children[1], null);
  assert.equal(h.getHomeEntryState().pending, false);
  h.otherOverlay(false); gate.render();
  assert.equal(h.getHomeEntryState().pending, true);
  assert.ok(gate.render().props.children[1]);
  gate.unmount(); assert.equal(h.overlays.size, 0);
});

test('long background interrupts a partly ready attempt and discards its stale callbacks', () => {
  const h = harness(); h.beginHomeEntry(); h.deferHomeEntryNotification();
  const image = h.HomeEntryImage({ asset: 'scene' });
  h.observeHomeEntryAppState('background', 0);
  h.observeHomeEntryAppState('active', h.HOME_RESUME_AFTER_MS);
  h.beginHomeEntry(); image.props.onDisplay();
  assert.equal(h.getHomeEntryState().ready.length, 0);
  assert.equal(h.getHomeEntryState().after, 'notification-settings');
});

test('loading cover belongs to Home only, so external routes have no invisible click lock', () => {
  const h = harness(); h.beginHomeEntry();
  const gate = h.component(h.HomeEntryGate, { children: jsx('Stack', {}) }); gate.render();
  assert.equal(h.overlays.size, 1);
  h.route(['(main)', 'menu']);
  const tree = gate.render();
  assert.equal(tree.props.children[1], null);
  assert.equal(tree.props.children[0].props.pointerEvents, 'auto');
  assert.equal(h.overlays.size, 0);
  assert.equal(h.backListeners.size, 0);
  assert.equal(h.timers.size, 0);
  gate.unmount();
});

test('current Home tracks Burrow art/layout and the current tab artwork, not the retired video', () => {
  const home = read('apps/mobile/src/components/burrow/burrow-screen.tsx');
  for (const asset of ['burrow-data', 'burrow-art', 'burrow-layout']) assert.ok(home.includes("markHomeEntryAsset('" + asset + "'"));
  const tabs = read('apps/mobile/src/components/main/bottom-tab-bar.tsx');
  assert.match(tabs, /asset=\{\`tab:\$\{name\}\`\}/);
  assert.ok(tabs.includes("markHomeEntryAsset('tabs-layout', attempt)"));
  assert.doesNotMatch(read('apps/mobile/app/(main)/(tabs)/index.tsx'), /CompanionVideo/);
});
