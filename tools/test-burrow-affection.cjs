const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, hooks, clock } = require('./lifecycle-test-utils.cjs');

test('all six Affection icons use the replacement WebPs with exact filename casing, including Miss You',()=>{
  const registry='apps/mobile/src/lib/burrow-ui-assets.ts';
  const source=fs.readFileSync(registry,'utf8');
  const imports=Object.fromEntries([...source.matchAll(/require\((['"])(.*?)\1\)/g)].map(match=>[match[2],match[2]]));
  imports['./adventure-friend-bounds.json']={};
  const icons=load(registry,imports).BURROW_AFFECTION_ICONS;
  const expected={hug:'Hug.webp',kiss:'Kiss.webp',cuddle:'Cuddle.webp',spicy:'Spicy.webp',miss_you:'Miss You.webp',gratitude:'Gratitude.webp'};
  for(const [type,file] of Object.entries(expected)){
    assert.equal(path.basename(icons[type]),file);
    const absolute=path.resolve(path.dirname(registry),icons[type]);
    assert.ok(fs.readdirSync(path.dirname(absolute)).includes(file),'case-sensitive Metro path: '+file);
  }
  const hub=fs.readFileSync('apps/mobile/src/components/burrow/affection-hub.tsx','utf8');
  assert.equal([...hub.matchAll(/source=\{BURROW_AFFECTION_ICONS\[type\]\}/g)].length,2,'selection and receipt both use supplied art');
  assert.doesNotMatch(hub,/MissYouIcon|react-native-svg/,'legacy SVG must not override the new Miss You icon');
});

const stroke = load('apps/mobile/src/lib/affection-stroke.ts');
function harness(type = 'kiss', initialAppState = 'active', reduced = false) {
  const h = hooks(), time = clock(), calls = [], hapticCalls = [], springs = [];
  let handlers, appListener, tick, focused = true, status = 'ready', done = 0;
  const app = { currentState: initialAppState, addEventListener: (_name, fn) => {
    appListener = fn; return { remove() {} };
  } };
  const jsx = (kind, props) => ({ type: kind, props });
  class AnimatedValue {
    constructor(value) { this.value = value; }
    setValue(value) { this.value = value; }
    stopAnimation() {}
    interpolate() { return this.value; }
  }
  const Animated = { Value: AnimatedValue, View: 'AnimatedView', Text: 'AnimatedText',
    spring: (value, config) => {
      const spring = { value, config, starts: 0, start() { this.starts++; }, stop() {} };
      springs.push(spring); return spring;
    },
    timing: () => ({ start() {}, stop() {} }),
    parallel: () => ({ start() {}, stop() {} }),
  };
  const motion = require('./motion-test-utils.cjs').motionHarness(h,time);
  const { AffectionGesture, kissArtScale, cuddleFill, hugArtPose } = load('apps/mobile/src/components/burrow/affection-gesture.tsx', {
    './burrow-image':{Image:'Image'},
    '@/lib/affection-stroke':stroke,
    './affection-touch-art':{SpiceFire:'SpiceFire',KissLips:'KissLips'},
    '@/lib/affection-touch-art':load('apps/mobile/src/lib/affection-touch-art.ts'),
    '../../../assets/burrow-webp/affection page icons/finger.webp':'finger.webp',
    './affection-sent-visual':{AffectionSentVisual:function AffectionSentVisual(){}},
    'react-native-reanimated':{...motion.reanimated,useReducedMotion:()=>reduced},
    react: { ...h.react, useMemo: fn => fn() },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
      AppState: app,
      PanResponder: { create: value => { handlers = value; return { panHandlers: value }; } },
      Animated,
      Pressable: 'Button', Text: 'Text', View: 'View',
      StyleSheet: { create: value => value, absoluteFillObject: {} },
    },
    '@react-navigation/native': { useIsFocused: () => focused },
    '@/lib/haptics': { haptics: Object.fromEntries(['light', 'medium', 'selection', 'success'].map(name =>
      [name, async () => { hapticCalls.push(name); }])) },
    'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
    'react-native-svg': { default: 'Svg', Circle: 'Circle', ClipPath: 'ClipPath', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop' },
  }, {
    ...time.globals,
    performance: { now: () => time.globals.Date.now() },
    setInterval: fn => { tick = fn; return 1; },
    clearInterval: () => { tick = null; },
  });
  const render = () => h.render(() => AffectionGesture({ type, disabled: status !== 'ready', status,
    recipientName: 'Alex', onComplete: metrics => calls.push(metrics), onDone: () => done++ }));
  function find(node, label) {
    if (!node) return;
    if (Array.isArray(node)) return node.map(child => find(child, label)).find(Boolean);
    if (node.props?.accessibilityLabel === label) return node;
    return find(node.props?.children, label);
  }
  const labels = {
    hug: 'Press and hold until the hearts meet', spicy: 'Tap 10 times', cuddle: 'Sway the heart left and right',
    gratitude: 'Pinch two fingers in and hold', kiss: 'Spread two fingers apart and hold',
    miss_you: 'Draw freely in one stroke',
  };
  return {
    calls, hapticCalls, springs, motion, kissArtScale, cuddleFill, hugArtPose, render, done: () => done, setStatus(value) { status = value; }, handlers: () => handlers,
    advance(ms) {
      while (ms > 0) {
        const step = Math.min(40, ms);
        time.advance(step);
        tick?.();
        ms -= step;
      }
    },
    activateGesture() {
      const node = find(render(), `${labels[type]}. Gesture area.`);
      assert.ok(node); node.props.onAccessibilityAction();
    },
    tapSpark() { const node = find(render(), 'Tap to add a spark'); assert.ok(node); node.props.onPress(); },
    sparkPress() { const node = find(render(), 'Tap to add a spark'); assert.ok(node); return node.props.onPress; },
    accessiblePress() { const node = find(render(), `${labels[type]}. Gesture area.`); assert.ok(node); return node.props.onAccessibilityAction; },
    appState(value) { app.currentState = value; appListener(value); },
    background() { app.currentState = 'background'; appListener('background'); },
    blur() { focused = false; render(); },
    focus() { focused = true; render(); },
    unmount: h.unmount,
  };
}

function renderedText(node) {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(renderedText).join(' ');
  return renderedText(node.props?.children);
}

function hasComponent(node, name) {
  if (node == null) return false;
  if (Array.isArray(node)) return node.some(child => hasComponent(child, name));
  return node.type?.name === name || hasComponent(node.props?.children, name);
}

test('each card keeps its heading, instruction and footer visible', () => {
  const copy = {
    kiss: ['Make the kiss bigger', 'Spread two fingers apart and hold', 'Hold for 3 seconds'],
    hug: ['Pull them close', 'Press and hold until the hearts meet', 'Hold for 3 seconds'],
    spicy: ['Turn up the heat', 'Tap 10 times', 'Sends on the 10th tap'],
    cuddle: ['Fill the heart', 'Sway the heart left and right', 'Sends on the 10th swipe'],
    gratitude: ['Grow the heart', 'Pinch two fingers in and hold', 'Hold for 3 seconds'],
    miss_you: ['Draw a heart', 'Draw freely in one stroke', 'Lift your finger to send'],
  };
  for (const [type, captions] of Object.entries(copy)) {
    const h = harness(type);
    const text = renderedText(h.render());
    for (const caption of captions) assert.ok(text.includes(caption), `${type}: ${caption}`);
  }
});

for (const initial of [null, 'inactive', 'background']) test(`Spice accepts native taps after ${initial} becomes active without a parent render`, () => {
  const h = harness('spicy', initial), press = h.sparkPress();
  h.appState('active');
  for (let i = 0; i < 10; i++) press();
  h.advance(80);
  assert.equal(h.calls.length, 1);assert.equal(h.calls[0].taps, 10);h.unmount();
});

test('Spice resumes after an inactive render; the existing native callback can count ten taps', () => {
  const h = harness('spicy'), press = h.sparkPress();
  h.appState('inactive');h.render();h.appState('active');
  for (let i = 0; i < 10; i++) press();
  h.advance(80);assert.equal(h.calls.length, 1);assert.equal(h.calls[0].taps, 10);h.unmount();
});

for (const type of ['hug','spicy','cuddle','gratitude','kiss','miss_you']) test(`${type} foreground enables the existing accessible input without relying on a render`, () => {
  const h = harness(type, 'inactive'), activate = h.accessiblePress();
  h.appState('active');activate();h.advance(3000);
  assert.equal(h.calls.length, 1);assert.ok(h.calls[0].assistedHoldMs >= 3000);h.unmount();
});

test('foreground cannot enable a blurred or unmounted Spice callback', () => {
  const h = harness('spicy'), press = h.sparkPress();h.blur();h.appState('active');
  for (let i = 0; i < 10; i++) press();h.advance(1000);assert.equal(h.calls.length, 0);
  h.focus();const activePress = h.sparkPress();h.unmount();h.appState('active');
  for (let i = 0; i < 10; i++) activePress();h.advance(1000);assert.equal(h.calls.length, 0);
});

test('inactive and active in one batch cancels the old hold, then accepts a fresh hold', () => {
  const h = harness('hug');h.render();h.handlers().onPanResponderGrant({nativeEvent:{touches:[{}]}});h.advance(2000);
  h.appState('inactive');h.appState('active');h.advance(4000);assert.equal(h.calls.length, 0);
  h.handlers().onPanResponderGrant({nativeEvent:{touches:[{}]}});h.advance(3000);assert.equal(h.calls.length, 1);h.unmount();
});

test('Spice foreground starts a fresh count instead of sending the interrupted partial gesture', () => {
  const h = harness('spicy'), press = h.sparkPress();for (let i = 0; i < 8; i++) press();
  h.appState('inactive');h.render();h.appState('active');press();h.advance(200);assert.equal(h.calls.length, 0);
  for (let i = 0; i < 9; i++) press();h.advance(80);assert.equal(h.calls.length, 1);assert.equal(h.calls[0].taps, 10);h.unmount();
});

test('all six first-use demos share supplied finger.webp, preserving aspect and mirrored two-finger poses',()=>{
  const file='apps/mobile/src/components/burrow/affection-gesture.tsx',source=fs.readFileSync(file,'utf8');
  const asset=source.match(/const GESTURE_FINGER=require\('([^']+)'\)/)[1];
  assert.ok(fs.existsSync(path.resolve(path.dirname(file),asset)));
  const hand=source.slice(source.indexOf('function Finger('),source.indexOf('const HEART_D ='));
  assert.match(hand,/<Image source=\{GESTURE_FINGER\}/);assert.match(hand,/contentFit="contain"/);
  assert.match(hand,/width:76,height:114/);assert.equal(76/114,200/300);
  assert.match(hand,/scaleX:flip\?-1:1/);assert.doesNotMatch(hand,/<Path|<Ellipse|<Svg/);
  const demo=source.slice(source.indexOf('function GestureDemo('),source.indexOf('function TapSparks('));
  assert.match(demo,/<Finger flip=\{flip\}/);
  for(const type of ['gratitude','kiss','cuddle','miss_you'])assert.ok(demo.includes(`type === '${type}'`));
  assert.match(demo,/finger\('press', 0, tap\)/,'Hug and Spicy share the same replacement');
  assert.match(demo,/left:flip\?-53:-23,top:-10/,'all six motions anchor at the fingertip, not the image centre');
  assert.match(demo,/finger\('left', inward, 0, true\)/);assert.match(demo,/finger\('right', inwardRight, 0\)/);
  assert.match(demo,/finger\('left', outward, 0, true\)/);assert.match(demo,/finger\('right', outwardRight, 0\)/);
});

test('sending keeps the final gesture card in place during delivery', () => {
  const h = harness('kiss');
  h.render();
  h.setStatus('sending');
  const text = renderedText(h.render());
  assert.match(text, /Make the kiss bigger/);
  assert.doesNotMatch(text, /Kiss Sent|Sending/);
});

test('Kiss and Cuddle gesture arrows disappear as soon as interaction starts', () => {
  for (const type of ['kiss', 'cuddle']) {
    const h = harness(type);
    assert.equal(hasComponent(h.render(), 'GestureGuides'), true, type);
    h.handlers().onPanResponderGrant({ nativeEvent: { touches: [] } });
    assert.equal(hasComponent(h.render(), 'GestureGuides'), false, type);
  }
});

test('each completed gesture has its own recipient-specific Sent copy', () => {
  const copy = {
    kiss: ['Kiss Sent', 'Your kiss is on its way to Alex.'],
    hug: ['Hug Sent', 'A warm hug is on its way to Alex.'],
    spicy: ['Spice Sent', 'Ten sparks are flying over to Alex.'],
    cuddle: ['Cuddle Sent', 'All that warmth is heading to Alex.'],
    gratitude: ['Gratitude Sent', 'Your thanks are on their way to Alex.'],
    miss_you: ['Miss You Sent', 'Alex will know you were thinking of them.'],
  };
  for (const [type, captions] of Object.entries(copy)) {
    const h = harness(type);
    h.setStatus('sent');
    const text = renderedText(h.render());
    for (const caption of captions) assert.ok(text.includes(caption), `${type}: ${caption}`);
    assert.match(text, /Done/);
  }
});

test('accessible affection still requires three seconds', () => {
  const h = harness();
  h.activateGesture();
  h.advance(2999);
  assert.equal(h.calls.length, 0);
  h.advance(1);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].assistedHoldMs, 3000);
});

test('all six Sent Done buttons depress on touch, restore on release/cancel, and keep the original exit callback', () => {
  const findDone = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.map(findDone).find(Boolean);
    if (node.type === 'Button' && renderedText(node) === 'Done') return node;
    return findDone(node.props?.children);
  };
  for (const type of ['kiss', 'hug', 'spicy', 'cuddle', 'gratitude', 'miss_you']) {
    const h = harness(type); h.setStatus('sent');
    const button = findDone(h.render()); assert.ok(button, type);
    const style = pressed => Object.assign({}, ...button.props.style({pressed}).filter(Boolean));
    const idle = style(false), down = style(true), released = style(false);
    assert.equal(idle.shadowOffset.height,3.5,'Done shadow is half its old 7px height');
    assert.equal(down.transform[0].translateY, 2.5, type);
    assert.equal(down.transform[0].translateY + down.shadowOffset.height, idle.shadowOffset.height, 'shadow base stays fixed');
    assert.equal(down.minHeight, idle.minHeight, 'press feedback does not reflow the Sent page');
    assert.deepEqual(released, idle); assert.equal(h.done(), 0, 'press/cancel feedback never navigates');
    button.props.onPress(); assert.equal(h.done(), 1); assert.equal(h.calls.length, 0, 'Done cannot resend affection');
  }
});
test('a completed hold yields its responder to Sent Done; the decorative gradient cannot intercept taps',()=>{
 const h=harness('hug');h.activateGesture();assert.equal(h.handlers().onPanResponderTerminationRequest(),false);
 const old=h.handlers();h.advance(3000);assert.equal(old.onPanResponderTerminationRequest(),true,'completed pad must release even before finger-up');
 h.setStatus('sent');const tree=h.render();assert.equal(old.onPanResponderTerminationRequest(),true);
 const all=t=>Array.isArray(t)?t.flatMap(all):t&&typeof t==='object'?[t,...all(t.props?.children)]:[];
 const list=all(tree);assert.equal(list.find(n=>n.type==='LinearGradient').props.pointerEvents,'none');
 assert.equal(list.some(n=>n.props?.onStartShouldSetPanResponder),false,'Sent mounts no gesture pad');
 assert.ok(list.some(n=>n.props?.collapsable===false&&n.props.style.zIndex===1),'success has its own foreground native view');
});

test('ten spicy taps send on the completed visual frame, with one final success haptic', () => {
  const h = harness('spicy');
  for (let i = 0; i < 9; i++) h.tapSpark();
  assert.equal(h.calls.length, 0);
  h.tapSpark();
  assert.equal(h.calls.length, 0);
  h.advance(80);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].taps, 10);
  assert.equal(h.hapticCalls.filter(value => value === 'light').length, 9);
  assert.equal(h.hapticCalls.at(-1),'success');
});

test('background cancels an accessible gesture', () => {
  const h = harness();
  h.activateGesture();
  h.background();
  h.render();
  h.advance(10000);
  assert.equal(h.calls.length, 0);
});

test('background or blur prevents an old hold release from completing', () => {
  for (const change of ['background', 'blur']) {
    const h = harness('hug');
    h.render();
    h.handlers().onPanResponderGrant({ nativeEvent: { touches: [] } });
    h.advance(2000);
    h[change]();
    h.handlers().onPanResponderRelease();
    h.advance(5000);
    assert.equal(h.calls.length, 0);
  }
});

test('hug sends after a continuous three-second hold', () => {
  const h = harness('hug'); h.render();
  h.handlers().onPanResponderGrant({ nativeEvent: { touches: [] } });
  h.advance(2999); assert.equal(h.calls.length, 0);
  h.advance(1); assert.equal(h.calls.length, 1);
  assert.ok(h.hapticCalls.filter(value => value === 'selection').length >= 10);
});

test('cuddle counts the first valid stroke, fills on the tenth, then sends exactly once', () => {
  const h = harness('cuddle'); h.render();
  h.handlers().onPanResponderGrant({ nativeEvent: { touches: [{}] } });
  for (let i = 0; i < 9; i++) {
    h.handlers().onPanResponderMove({ nativeEvent: { touches: [{}] } }, { dx: i % 2 ? -40 : 40 });
  }
  assert.equal(h.calls.length, 0);
  h.advance(80);assert.equal(h.calls.length,0);
  assert.ok(h.cuddleFill(.9).y>72,'nine strokes must still leave the top unfilled');
  h.handlers().onPanResponderMove({ nativeEvent: { touches: [{}] } }, { dx: -40 });
  h.advance(79);assert.equal(h.calls.length,0);
  assert.equal(h.springs.length,0,'keep following the finger until the final fill frame');
  h.advance(1);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].turns, 10);
  assert.equal(h.hapticCalls.filter(value => value === 'light').length, 9);
  assert.equal(h.hapticCalls.at(-1),'success');
  assert.equal(h.springs.length,1,'full heart springs upright before finger-up');
  const spring=h.springs[0];assert.equal(spring.config.toValue,0);assert.equal(spring.config.useNativeDriver,true);
  assert.equal(spring.config.friction,5);assert.equal(spring.starts,1);
  h.handlers().onPanResponderMove({nativeEvent:{touches:[{}]}},{dx:40});
  h.handlers().onPanResponderRelease();
  assert.equal(h.springs.length,1,'late move/release must not interrupt or restart the completion bounce');
  h.advance(1000);assert.equal(h.calls.length,1);
});

test('gratitude needs an inward pinch held for three seconds', () => {
  const h = harness('gratitude'); h.render();
  const pair = distance => [{ pageX: 0, pageY: 0 }, { pageX: distance, pageY: 0 }];
  h.handlers().onPanResponderGrant({ nativeEvent: { touches: pair(100) } });
  h.handlers().onPanResponderMove({ nativeEvent: { touches: pair(40) } }, { dx: 0 });
  h.advance(2999); assert.equal(h.calls.length, 0);
  h.advance(1); assert.equal(h.calls.length, 1);
  assert.ok(h.calls[0].holdMs >= 3000);
  assert.ok(h.hapticCalls.filter(value => value === 'selection').length >= 10);
});

test('kiss sends as soon as an outward pinch completes a three-second hold', () => {
  const h = harness('kiss'); h.render();
  const pair = distance => [{ pageX: 0, pageY: 0 }, { pageX: distance, pageY: 0 }];
  h.handlers().onPanResponderGrant({ nativeEvent: { touches: pair(100) } });
  h.handlers().onPanResponderMove({ nativeEvent: { touches: pair(160) } }, { dx: 0 });
  h.advance(2999); assert.equal(h.calls.length, 0);
  h.advance(1); assert.equal(h.calls.length, 1);
  h.handlers().onPanResponderRelease();
  h.advance(80);
  assert.equal(h.calls.length, 1);
  assert.ok(h.calls[0].scale >= 1.5);
  assert.ok(h.calls[0].holdMs >= 3000);
  assert.ok(h.hapticCalls.filter(value => value === 'selection').length >= 10);
});

test('Kiss retains its original .82..1.24 bounds and distributes growth through the whole hold',()=>{
 const h=harness('kiss');
 assert.equal(h.kissArtScale(0),.82);assert.equal(h.kissArtScale(1),1.24);
 for(const p of [.25,.5,.75,.9,.99]){
  assert.ok(h.kissArtScale(p)<1.24);assert.ok(150-105*h.kissArtScale(p)>=18);
  assert.ok(Math.abs(h.kissArtScale(p)-(.82+.42*p))<1e-12);
 }
});
test('Cuddle uses the visible heart bounds and Hug only fully merges at progress one',()=>{
 const h=harness();
 assert.equal(h.cuddleFill(0).height,0);assert.ok(h.cuddleFill(.8).y>72);assert.equal(h.cuddleFill(1).y,70);
 for(const p of [0,.5,.8,.95,.999])assert.ok(h.hugArtPose(p,1).matrix[4]>h.hugArtPose(p,-1).matrix[4]);
 assert.deepEqual(h.hugArtPose(1,1),h.hugArtPose(1,-1));
});
test('Hug translates and scales at a constant speed, including the final second',()=>{
 const h=harness('hug');
 for(const side of [-1,1]){
  const start=h.hugArtPose(0,side).matrix,end=h.hugArtPose(1,side).matrix;
  for(const p of [.1,.25,.5,.66,.75,.9,.99]){
   const actual=h.hugArtPose(p,side).matrix;
   for(let i=0;i<actual.length;i++)assert.ok(Math.abs(actual[i]-(start[i]+(end[i]-start[i])*p))<1e-10,'every transform channel stays linear');
  }
 }
});
test('qualified holds use a single visual clock; unqualified two-finger input never vibrates',()=>{
 for(const type of ['hug','kiss','gratitude']){
  const h=harness(type);h.render();
  const pair=n=>[{pageX:0,pageY:0},{pageX:n,pageY:0}];
  h.handlers().onPanResponderGrant({nativeEvent:{touches:type==='hug'?[{}]:pair(100)}});
  if(type!=='hug'){
   h.advance(600);assert.equal(h.hapticCalls.length,0);
   h.handlers().onPanResponderMove({nativeEvent:{touches:pair(type==='kiss'?160:40)}},{dx:0});
  }
  h.advance(2999);assert.equal(h.calls.length,0);
  assert.equal(h.motion.timings.filter(t=>t.config.duration>100).length,1,'refreshes cannot restart the hold');
  h.advance(1);assert.equal(h.calls.length,1);assert.equal(h.hapticCalls.at(-1),'success');
  const count=h.hapticCalls.length;h.advance(1000);assert.equal(h.hapticCalls.length,count);
 }
});
test('lifting either finger cancels Kiss/Gratitude even without another move event',()=>{
 for(const type of ['kiss','gratitude']){
  const h=harness(type);h.render();const pair=n=>[{pageX:0,pageY:0},{pageX:n,pageY:0}];
  h.handlers().onPanResponderGrant({nativeEvent:{touches:pair(100)}});
  h.handlers().onPanResponderMove({nativeEvent:{touches:pair(type==='kiss'?160:40)}},{dx:0});
  h.advance(2999);h.handlers().onPanResponderEnd({nativeEvent:{touches:[{}]}});
  const haptics=h.hapticCalls.length;h.advance(5000);assert.equal(h.calls.length,0);assert.equal(h.hapticCalls.length,haptics);
 }
});
test('small cuddle jitter does not count and repeated moves in one direction cannot fill the heart',()=>{
 const h=harness('cuddle');h.render();h.handlers().onPanResponderGrant({nativeEvent:{touches:[{}]}});
 for(const dx of [5,-5,10,-10,24,-24,40,80,120])h.handlers().onPanResponderMove({nativeEvent:{touches:[{}]}},{dx});
 assert.equal(h.hapticCalls.filter(x=>x==='light').length,1);h.advance(1000);assert.equal(h.calls.length,0);
});

test('kiss resets if fingers release early and stays inside the artwork bounds', () => {
  const h = harness('kiss'); h.render();
  const pair = distance => [{ pageX: 0, pageY: 0 }, { pageX: distance, pageY: 0 }];
  h.handlers().onPanResponderGrant({ nativeEvent: { touches: pair(100) } });
  h.handlers().onPanResponderMove({ nativeEvent: { touches: pair(160) } }, { dx: 0 });
  h.advance(2500);
  h.handlers().onPanResponderRelease();
  h.advance(1000);
  assert.equal(h.calls.length, 0);
  assert.equal(h.kissArtScale(0), .82);
  assert.ok(h.kissArtScale(.5) < 1.1);
  assert.ok(h.kissArtScale(1) <= 1.25);
  assert.ok(150 - 105 * h.kissArtScale(1) >= 18);
});

// A hand-drawn outline with a higher right lobe and a gap at the tip.
const freeHeart=[[168,215],[109,178],[66,121],[61,95],[74,68],[100,54],[125,60],
 [146,85],[161,61],[184,40],[209,39],[232,62],[237,99],[210,144],[181,187]];
const finger=([locationX,locationY],count=1)=>({nativeEvent:{locationX,locationY,touches:Array(count).fill({})}});
function draw(h,points){
 h.handlers().onPanResponderGrant(finger(points[0]));
 for(const p of points.slice(1))h.handlers().onPanResponderMove(finger(p),{dx:0});
}
test('Miss You has no drawable corner heart before drawing, after reset or during hidden replay phases',()=>{
 const h=harness('miss_you');
 const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
 const stage=nodes(h.render()).find(n=>n.type?.name==='GestureArt');
 const art=nodes(stage.type(stage.props)).find(n=>n.type?.name==='MissYouArt');
 function check(tip,pop){
  const tree=nodes(art.type(art.props));
  const hearts=tree.filter(n=>n.type==='G');
  assert.equal(hearts.length,2);
  for(const [i,visible] of [tip,pop].entries()){
   const {animatedProps,children}=hearts[i].props;
   const path=children.props.animatedProps.d;
   assert.equal(animatedProps.opacity>0,visible);
   assert.ok(animatedProps.matrix[0]>0,'no singular matrix');
   if(visible)assert.match(path,/C.*Z$/);
   else assert.match(path,/^M[0-9. ]+$/,'no painted segments even without opacity');
  }
 }
 check(false,false);
 draw(h,freeHeart.slice(0,1));check(false,false);
 h.handlers().onPanResponderRelease();check(false,false);
 draw(h,freeHeart.slice(0,3));check(true,false);
 h.handlers().onPanResponderTerminate();check(false,false);
 draw(h,freeHeart);check(true,false);
 h.handlers().onPanResponderRelease();check(true,false);
 stage.props.progress.value=0.96;check(false,true);
 h.background();check(false,false);
 h.unmount();
});
test('Miss You sends only after a one-stroke heart is finished and lifted', () => {
 for (const points of [freeHeart,[...freeHeart].reverse(),freeHeart.slice(7).concat(freeHeart.slice(0,7)).map(([x,y])=>[x*.5+6,y*.4+60])]){
  const h=harness('miss_you');h.render();
  draw(h,points);h.advance(4000);assert.equal(h.calls.length,0);
  h.handlers().onPanResponderRelease(finger(points.at(-1),0));
  h.advance(1200);assert.equal(h.calls.length,0);
  h.handlers().onPanResponderRelease();
  h.advance(359);assert.equal(h.calls.length,0);
  h.advance(1);assert.equal(h.calls.length,1);
  assert.equal(h.calls[0].pathPoints,points.length);
  assert.equal(h.hapticCalls.filter(x=>x==='success').length,1);
  if(points===freeHeart)assert.ok(h.hapticCalls.filter(x=>x==='selection').length>=10);
  h.unmount();
 }
});
test('Miss You rejects incidental touches, lines, cancelled and multi-touch gestures, then accepts a fresh stroke',()=>{
 const h=harness('miss_you');h.render();
 for(const points of [[[100,80]],Array(19).fill([69,45]),Array.from({length:14},(_,i)=>[i*12,i*12]),freeHeart.slice(0,9)]){
  draw(h,points);h.handlers().onPanResponderRelease();h.advance(2000);assert.equal(h.calls.length,0);
 }
 draw(h,freeHeart);h.handlers().onPanResponderTerminate();h.advance(2000);
 draw(h,freeHeart);h.handlers().onPanResponderStart(finger([120,130],2));h.handlers().onPanResponderRelease();h.advance(2000);
 assert.equal(h.calls.length,0);
 draw(h,freeHeart);h.handlers().onPanResponderRelease();h.advance(2000);assert.equal(h.calls.length,1);
 h.unmount();
});
test('Miss You cancels replay on background, blur or unmount, and skips the replay under reduced motion',()=>{
 for(const event of ['background','blur','unmount']){
  const h=harness('miss_you');h.render();draw(h,freeHeart);h.handlers().onPanResponderRelease();
  h.advance(600);h[event]();h.advance(2000);assert.equal(h.calls.length,0);
  if(event!=='unmount')h.unmount();
 }
 const h=harness('miss_you','active',true);h.render();draw(h,freeHeart);
 h.handlers().onPanResponderRelease();h.advance(80);assert.equal(h.calls.length,1);h.unmount();
});
test('real pad coordinates drive the pen and replay, with the existing heart popping at the end',()=>{
 for(const [width,height] of [[280,165],[300,250],[390,420]]){
  const scale=Math.min(width/300,height/250),path=stroke.emptyStroke();
  for(const [x,y] of freeHeart){
   const live=stroke.sampleStroke(path,{width,height},width/2+(x-150)*scale,height/2+(y-125)*scale);
   assert.deepEqual([live.x,live.y],[x,y]);
   assert.ok(live.d.endsWith(x+' '+y));
  }
  const ink=stroke.prepareHeartReplay(path);
  assert.equal(ink.d,path.d);
  const start=stroke.heartPose(ink,0),end=stroke.heartPose(ink,1200/1560);
  assert.deepEqual([start.x,start.y],freeHeart[0]);assert.deepEqual([end.x,end.y],freeHeart.at(-1));
  assert.equal(start.scale,0);assert.ok(stroke.heartPose(ink,1416/1560).scale>1);
  assert.equal(stroke.heartPose(ink,1).scale,1);
 }
});

test('actual gesture retains one full-card prepared Sent layer across transit and measures the real icon slot',()=>{
 const h=harness('spicy'),nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
 const visual=t=>nodes(t).find(n=>n.type?.name==='AffectionSentVisual');
 assert.equal(visual(h.render()),undefined,'ordinary gesture entry does not mount particles');
 h.setStatus('sending');const warm=visual(h.render());assert.equal(warm.props.active,false);assert.equal(warm.props.source,undefined);
 h.setStatus('sent');let tree=h.render();assert.equal(visual(tree).type,warm.type);assert.equal(tree.props.children[1],visual(tree),'canvas is full card, outside the small success slot');
 const content=nodes(tree).find(n=>n.props.style?.justifyContent==='space-between'&&n.props.onLayout);
 assert.ok(content);content.props.onLayout({nativeEvent:{layout:{x:20,y:26,width:350,height:310}}});
 const slot=nodes(tree).find(n=>n.props.style?.height==='38%');slot.props.onLayout({nativeEvent:{layout:{x:0,y:20,width:350,height:118}}});
 tree=h.render();assert.equal(visual(tree).props.active,true);assert.deepEqual(JSON.parse(JSON.stringify(visual(tree).props.source)),{x:195,y:105});
 h.unmount();
});
