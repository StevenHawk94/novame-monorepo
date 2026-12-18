const {test}=require('node:test'),assert=require('node:assert/strict');
const {load,hooks,flush}=require('./lifecycle-test-utils.cjs');
const nodes=tree=>!tree||typeof tree!=='object'?[]:Array.isArray(tree)?tree.flatMap(nodes):[tree,...nodes(tree.props?.children)];
function view(os='ios',height=812,extra={}){
 const h=hooks(),providers=[],legal=[];let closes=0;
 const jsx=(type,props)=>({type,props});
 const api=load('apps/mobile/src/components/auth/connect-account-view.tsx',{
  react:h.react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react-native':{...Object.fromEntries(['ActivityIndicator','KeyboardAvoidingView','Pressable','ScrollView','Text','View'].map(x=>[x,x])),
   Platform:{OS:os},StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:height===568?320:375,height}),Linking:{openURL:async url=>legal.push(url)}},
  '@/lib/haptics':{},'@/lib/app-viewport':{useAppViewport:()=>({width:375,height})},
  '@expo/vector-icons':{MaterialCommunityIcons:'Icon',MaterialIcons:'Icon'},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:20,bottom:0})},'./account-provider-logo':{GoogleLogo:'GoogleLogo'},
 });
 return {render:()=>h.render(()=>api.ConnectAccountView({onClose:()=>closes++,onProvider:p=>providers.push(p),busy:false,
  children:{type:'EmailForm',props:{}},...extra})),providers,legal,closes:()=>closes};
}
for(const os of ['ios','android'])for(const height of [568,812])test(`${os}/${height}: account UI is scrollable, provider-specific and reveals email only after a tap`,()=>{
 const h=view(os,height);let tree=h.render(),all=nodes(tree);
 assert.equal(all.find(n=>n.type==='ScrollView').props.keyboardShouldPersistTaps,'handled');
 assert.equal(all.find(n=>n.type==='KeyboardAvoidingView').props.behavior,os==='ios'?'padding':'height');
 assert.ok(all.some(n=>n.props?.children==='To keep your data safe.'));
 const apple=all.find(n=>n.props?.accessibilityLabel==='Sign in with Apple');assert.equal(!!apple,os==='ios');
 if(apple)apple.props.onPress();
 all.find(n=>n.props?.accessibilityLabel==='Continue with Google').props.onPress();
 assert.deepEqual(h.providers,os==='ios'?['apple','google']:['google']);
 assert.ok(!all.some(n=>n.type==='EmailForm'));
 const email=all.find(n=>n.type==='Pressable'&&nodes(n).some(v=>v.type==='Text'&&v.props.children==='Connect with Email'));
 email.props.onPress();assert.ok(nodes(h.render()).some(n=>n.type==='EmailForm'));
 all.find(n=>n.props?.accessibilityLabel==='Close account connection').props.onPress();assert.equal(h.closes(),1);
});
test('login reveals the existing smart-connect/restore form; legal links use Burrow, not the reference brand',async()=>{
 const h=view();let all=nodes(h.render());
 all.find(n=>n.type==='Pressable'&&nodes(n).some(v=>v.props?.children==='Already have an account? Log in')).props.onPress();
 all=nodes(h.render());assert.ok(all.some(n=>n.type==='EmailForm'));
 for(const link of all.filter(n=>n.props?.accessibilityRole==='link'))link.props.onPress();
 await flush();assert.deepEqual(h.legal,['https://www.burrow-app.com/terms','https://www.burrow-app.com/privacy']);
});
test('connected state and busy state preserve provider safety',()=>{
 const connected=nodes(view('ios',812,{connectedAs:'qa@example.invalid'}).render());
 assert.ok(connected.some(n=>typeof n.props?.children==='string'&&n.props.children.includes('qa@example.invalid')));
 assert.ok(!connected.some(n=>n.props?.accessibilityLabel==='Continue with Google'));
 const busy=nodes(view('ios',812,{busy:true}).render());
 for(const p of busy.filter(n=>n.type==='Pressable'&&n.props?.accessibilityLabel!=='Close account connection'))assert.equal(p.props.disabled,true);
});

function bindingFlow({ conflict = false, source = 'post-purchase', platform = 'ios' } = {}) {
 const h = hooks(), alerts = [], calls = [], routes = [], values = new Map();
 const guest = { id: 'guest', is_anonymous: true };
 const linked = { id: 'guest', email: 'example@burrow.test', is_anonymous: false };
 const restored = { id: 'existing', email: 'previous@burrow.test', is_anonymous: false };
 const life = load('apps/mobile/src/lib/session-lifecycle.ts');
 life.observeSessionIdentity(guest.id);
 const handoff = load('apps/mobile/src/lib/account-restore-handoff.ts', { './session-lifecycle': life });
 const appDialog = { appAlert: (...args) => alerts.push(args) };
 const dialogs = load('apps/mobile/src/components/auth/account-connection-dialogs.ts', { '@/components/ui/app-dialog': appDialog });
 const native = { Keyboard: { dismiss() {} }, StyleSheet: { create: x => x }, Platform: { OS: platform }, Pressable: 'Pressable', Text: 'Text', TextInput: 'Input' };
 let current = guest, guard, wrongCode = false;
 const conflictError = code => ({ data: { session: null, user: null }, error: { code, message: 'Credential conflict' } });
 const reply = user => ({ data: { user, session: { user } }, error: null });
 function arrive(user) {
  const previous = life.sessionUserId();
  current = user;
  if (life.observeSessionIdentity(user.id)) return reply(user);
  values.clear();
  const navigate = () => {
   assert.equal(guard.enabled, false, 'navigation must follow guard removal');
   routes.push('restored-home');
  };
  assert.equal(handoff.deferAccountRestoreNavigation(previous, user.id, navigate), true);
  return reply(user);
 }
 const authBackend = {
  getUser: async () => ({ data: { user: current } }),
  getSession: async () => reply(current),
  linkIdentity: async credential => {
   calls.push(['link', credential]);
   if (conflict) return conflictError('identity_already_exists');
   current = linked;
   return reply(linked);
  },
  signInWithIdToken: async credential => { calls.push(['restore', credential]); return arrive(restored); },
  updateUser: async payload => {
   calls.push(['update-email', payload.email]);
   return conflict ? conflictError('email_exists') : { error: null };
  },
  signInWithOtp: async payload => { calls.push(['request-login-code', payload]); return { error: null }; },
  verifyOtp: async payload => {
   calls.push(['verify', payload]);
   if (wrongCode) return conflictError('otp_expired');
   return arrive(payload.type === 'email' ? restored : linked);
  },
 };
 const supabase = { supabase: { auth: authBackend } };
 const auth = load('apps/mobile/src/lib/auth.ts', {
  './session-lifecycle': load('apps/mobile/src/lib/session-lifecycle.ts'),   './supabase': supabase, 'react-native': native,
  'expo-apple-authentication': {
   isAvailableAsync: async () => true, AppleAuthenticationScope: {},
   signInAsync: async () => { calls.push(['native', 'apple']); return { identityToken: 'apple-test-token' }; },
  },
  'expo-crypto': { CryptoDigestAlgorithm: {}, digestStringAsync: async () => 'hash', randomUUID: () => 'test-nonce' },
  '@react-native-google-signin/google-signin': {
   statusCodes: {},
   GoogleSignin: {
    configure() {}, hasPlayServices: async () => true,
    signIn: async () => { calls.push(['native', 'google']); return { type: 'success', data: { idToken: 'google-test-token' } }; },
    getTokens: async () => ({ accessToken: 'google-test-access' }),
   },
  },
 }, { process: { env: { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'test-web', EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: 'test-ios' } } });
 const haptics = { haptics: { pageOpen() {}, light() {}, success() {} } };
 const accountConnection = load('apps/mobile/src/hooks/use-account-connection.ts', {
  react: h.react, 'react-native': native, '@/components/ui/app-dialog': appDialog, '@/components/auth/account-connection-dialogs': dialogs,
  '@/lib/onboarding':{retainPendingOnboardingOwner(){}}, '@/lib/account-restore-handoff': handoff, '@/lib/session-lifecycle': life, '@/lib/auth': auth, '@/lib/haptics': haptics,
  '@/lib/ad-measurement': { logRegistration: userId => calls.push(['registration', userId]) },
 });
 const jsx = (type, props) => ({ type, props });
 const screen = load('apps/mobile/app/(main)/(modals)/connect-account.tsx', {
  react: h.react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, 'react-native': native,
  'expo-router': {
   useLocalSearchParams: () => ({ source }), useRouter: () => ({ back() {
    assert.equal(guard.enabled, false, 'Back must follow guard removal');
    routes.push('original-page');
   } }),
  },
  '@react-navigation/native': {
   useIsFocused: () => true, useNavigation: () => ({ dispatch: action => routes.push(action) }),
   usePreventRemove: (enabled, handler) => { guard = { enabled, handler }; },
  },
  '@/components/ui/app-dialog': appDialog, '@/lib/supabase': supabase,
  '@/components/auth/account-connection-dialogs': dialogs, '@/components/auth/connect-account-view': { ConnectAccountView: 'ConnectAccountView' },
  '@/hooks/use-account-connection': accountConnection, '@/lib/session-lifecycle': life, '@/lib/haptics': haptics,
  '@/shared/storage/keys': { kConnectedAccount: { name: 'connected' } },
  '@/lib/storage': { storage: { getString: key => values.get(key), set: (key, value) => values.set(key, value), remove: key => values.delete(key) } },
 });
 const render = () => h.settle(screen.default);
 return {
  alerts, calls, routes, life, handoff, render, values, guard: () => guard, rejectCode: value => { wrongCode = value; }, unmount: h.unmount,
  press(label) { alerts.at(-1)[2].find(button => button.text === label).onPress?.(); },
  enter(label, value) { nodes(render()).find(node => node.props?.accessibilityLabel === label).props.onChangeText(value); },
  submit(label) {
   nodes(render()).find(node => node.type === 'Pressable' && nodes(node).some(child => child.props?.children === label)).props.onPress();
  },
 };
}

for (const [provider, platform] of [['apple', 'ios'], ['google', 'ios'], ['google', 'android']]) {
 test(`${provider}/${platform}: links the guest, presents success once, and returns to the source`, async () => {
  const flow = bindingFlow({ platform });
  const choose = flow.render().props.onProvider;
  choose(provider); choose(provider);
  await flush();
  assert.equal(flow.calls.filter(([kind]) => kind === 'native').length, 1);
  assert.deepEqual(flow.alerts.map(alert => alert.slice(0, 2)), [['Account Connected!', 'Enjoy your couple adventure in burrow.']]);
  assert.equal(flow.life.sessionUserId(), 'guest');
  assert.equal(flow.render().props.connectedAs, 'example@burrow.test');
  assert.deepEqual(flow.routes, []);
  flow.press('OK'); flow.press('OK'); flow.render(); flow.render();
  assert.deepEqual(flow.routes, ['original-page']);
  flow.unmount();
 });
 test(`${provider}/${platform}: conflicting credential waits for confirmation; cancel keeps guest and retry restores once`, async () => {
  const flow = bindingFlow({ conflict: true, platform });
  flow.render().props.onProvider(provider); await flush();
  assert.equal(flow.alerts.at(-1)[0], 'Switch accounts?');
  assert.deepEqual(flow.calls.map(call => call[0]), ['native', 'link']);
  flow.press('Cancel'); await flush();
  assert.equal(flow.life.sessionUserId(), 'guest');
  assert.equal(flow.render().props.busy, false);
  flow.render().props.onProvider(provider); await flush();
  flow.press('Switch Account'); await flush();
  assert.equal(flow.life.sessionUserId(), 'existing');
  assert.equal(flow.calls.filter(([kind]) => kind === 'native').length, 2);
  const [link, restore] = flow.calls.slice(-2);
  assert.deepEqual(link[1], restore[1], 'fallback reuses the same provider credential');
  assert.deepEqual(flow.alerts.at(-1).slice(0, 2), ['Welcome back！', 'Your account and data has been restored.']);
  assert.deepEqual(flow.routes, []);
  flow.render(); flow.press('OK'); flow.press('OK'); flow.render();
  assert.deepEqual(flow.routes, ['restored-home']);
  assert.equal(flow.alerts.length, 3);
  flow.unmount();
 });
}

for (const platform of ['ios', 'android']) for (const conflict of [false, true]) {
 test(`email/${platform}: ${conflict ? 'confirmed recovery' : 'linking'} uses the correct OTP and leaves only after OK`, async () => {
  const flow = bindingFlow({ conflict, platform });
  flow.enter('Email address', 'example@burrow.test');
  flow.submit('Connect with Email'); await flush();
  if (conflict) {
   assert.equal(flow.alerts.at(-1)[0], 'Switch accounts?');
   assert.equal(flow.calls.length, 1, 'no login OTP before consent');
   flow.press('Cancel'); await flush();
   assert.equal(flow.life.sessionUserId(), 'guest');
   flow.submit('Connect with Email'); await flush();
   flow.press('Switch Account'); await flush();
   assert.equal(flow.calls.at(-1)[1].options.shouldCreateUser, false);
  }
  flow.enter('Email verification code', '123456');
  flow.rejectCode(true); flow.submit('Verify Code'); await flush();
  assert.equal(flow.alerts.at(-1)[0], 'Wrong code');
  assert.equal(flow.life.sessionUserId(), 'guest');
  flow.rejectCode(false); flow.submit('Verify Code'); await flush();
  const verifies = flow.calls.filter(([kind]) => kind === 'verify');
  assert.deepEqual(verifies.map(([, payload]) => payload.type), Array(2).fill(conflict ? 'email' : 'email_change'));
  assert.equal(flow.alerts.at(-1)[0], conflict ? 'Welcome back！' : 'Account Connected!');
  assert.equal(flow.alerts.filter(([title]) => title === 'Welcome back！' || title === 'Account Connected!').length, 1);
  assert.deepEqual(flow.routes, []);
  flow.render(); flow.press('OK'); flow.render();
  assert.deepEqual(flow.routes, [conflict ? 'restored-home' : 'original-page']);
  assert.ok(!flow.alerts.some(([title]) => title === 'Keep your account safe'));
  flow.unmount();
 });
}

test('post-purchase dismissal offers Close or Connect, while Menu is freely dismissible', async () => {
 const menu = bindingFlow({ source: 'menu' }); menu.render();
 assert.equal(menu.guard().enabled, false);
 menu.unmount();
 const flow = bindingFlow();
 flow.render(); await flush(); flow.render();
 assert.equal(flow.guard().enabled, true);
 flow.guard().handler({ data: {} });
 assert.deepEqual(flow.alerts[0].slice(0, 2), [
  'Keep your account safe', 'We recommend you to connect an account to help your data safe and recoverable.',
 ]);
 assert.deepEqual(Array.from(flow.alerts[0][2], button => button.text), ['Close', 'Connect']);
 flow.press('Connect');
 assert.deepEqual(flow.routes, []);
 flow.guard().handler({ data: {} }); flow.press('Close'); flow.render();
 assert.deepEqual(flow.routes, ['original-page']);
 flow.unmount();
});

test('restore handoff is one-shot and never navigates a later identity', () => {
 const life = load('apps/mobile/src/lib/session-lifecycle.ts');
 const handoff = load('apps/mobile/src/lib/account-restore-handoff.ts', { './session-lifecycle': life });
 life.observeSessionIdentity('guest');
 assert.equal(handoff.beginAccountRestore('wrong-owner', life.sessionEpoch()), null);
 const pending = handoff.beginAccountRestore('guest', life.sessionEpoch());
 life.observeSessionIdentity('restored');
 let navigations = 0;
 assert.equal(handoff.deferAccountRestoreNavigation('guest', 'restored', () => navigations++), true);
 assert.equal(pending.hasArrived('restored'), true);
 life.observeSessionIdentity('other');
 assert.equal(pending.hasArrived('restored'), false);
 pending.release(); pending.release();
 assert.equal(navigations, 0);
});

test('restored Home cannot adopt pending onboarding setup from the guest', async () => {
 const values = new Map(), calls = [];
 const onboarding = load('apps/mobile/src/lib/onboarding.ts', {
  './api': { apiClient: { post: async (...args) => calls.push(args) } },
  './storage': { storage: { getString: key => values.get(key), set: (key, value) => values.set(key, value) } },
  '../shared/storage/keys': { kOnboardingState: { name: 'draft' } },
 });
 onboarding.setChosenCompanion('pet1');
 onboarding.queueOnboardingProfile({ displayName: 'Guest' });
 onboarding.retainPendingOnboardingOwner('guest');
 await onboarding.syncOnboardingCompanion('restored');
 await onboarding.syncOnboardingProfile('restored');
 assert.deepEqual(calls, []);
 await onboarding.syncOnboardingCompanion('guest');
 await onboarding.syncOnboardingProfile('guest');
 assert.deepEqual(calls.map(([, body]) => body.userId), ['guest', 'guest']);
});
