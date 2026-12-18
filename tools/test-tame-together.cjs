const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { load, deferred, flush } = require('./lifecycle-test-utils.cjs');
const model = load('apps/mobile/src/lib/tame-model.ts');
const palette = load('apps/mobile/src/lib/tame-theme.ts');
const copy = require('../apps/mobile/src/lib/tame-copy.json'),
  topics = require('../apps/mobile/src/lib/tame-topics.json');
const pair = 'a'.repeat(32),
  id = '11000000-0000-4000-8000-000000000001';
const pending = {
  id,
  scene: 'OT-01',
  rev: 1,
  round: 1,
  phase: 'waiting',
  ended: null,
  initiator: false,
  unread: 1,
  messages: [],
};
const sync = (sessions = []) => ({ day: '2026-12-15', limit: 1, used: 0, sessions, pair });
const { device, ApiError } = require('./tame-test-device.cjs');
const tones = ['Soft', 'Playful', 'Sincere'];
test('Pouty Monsters scales the two-column lobby, chat and ending within the safe canvas', () => {
  const screens = [
    [320, 568, 20, 0],
    [375, 667, 20, 0],
    [390, 844, 47, 34],
    [430, 932, 59, 34],
    [440, 956, 62, 34],
    [520, 1155, 24, 20],
  ];
  let previous;
  for (const [width, height, top, bottom] of screens) {
    const available = height - top - bottom - 56;
    const layout = palette.tameLayout(width, available);
    const { size, columnGap, rowGap, headingGap, chatHeight, hero, stageGap, avatar, dockGap } = layout;
    assert.ok(2 * size + columnGap <= width - 32);
    assert.ok(3 * size + 2 * rowGap + headingGap + (width < 360 ? 108 : 92) <= available);
    assert.ok(hero + 28 <= width - 52);
    // Reserve the avatar, caption, action, hint and dock padding before the play field.
    assert.ok(available - chatHeight - avatar - 3 * stageGap - dockGap - 155 >= 100);
    if (previous) {
      assert.ok(size > previous.size && chatHeight > previous.chatHeight && hero > previous.hero);
      assert.ok(rowGap >= previous.rowGap && columnGap >= previous.columnGap);
    }
    previous = layout;
  }
  assert.ok(palette.tameLayout(430, 783).rowGap > palette.tameLayout(390, 707).rowGap);
});

test('V3 preserves all legacy scene ids and rotates ten endings independently per initiator and topic', () => {
  assert.equal(topics.length, 6);
  assert.equal(Object.keys(copy).length, 6);
  for (const t of topics) {
    const catalog = copy[t.code];
    assert.equal(t.name, catalog.topic);
    for (const field of ['question', 'name', 'monster', 'feeling', 'action', 'tip'])
      assert.ok(t[field].trim());
    for (const pose of ['Calm', 'Monster']) {
      const art = require('fs').readFileSync(
        'apps/mobile/assets/tame-together/' + t.key + '-' + pose + '.webp',
      );
      assert.equal(art.toString('ascii', 8, 12), 'WEBP');
      assert.ok(art.length >= 30000 && art.length <= 50000);
    }
    const history = [];
    assert.equal(new Set(Object.values(catalog.endings)).size, 10);
    for (let i = 1; i <= 10; i++) {
      const scene = t.code + '-' + String(i).padStart(2, '0');
      assert.equal(model.nextScene(t.code, history), scene);
      const a = { scene, initiator: true };
      assert.ok(catalog.endings[scene].trim());
      assert.equal(model.endingMessage(a, 'Sam', catalog), catalog.endings[scene]);
      assert.equal(
        model.endingMessage({ ...a, initiator: false }, 'Sam', catalog),
        'Sam feels better right now with your love.',
      );
      history.unshift({ scene: 'XX-02', initiator: true }, { scene: t.code + '-08', initiator: false }, a);
    }
    assert.equal(model.nextScene(t.code, history), t.code + '-01');
  }
});
test('V3 draws one per tone without replacement, avoids repeats across refills and skips previously sent lines', () => {
  for (const t of topics) {
    const topic = copy[t.code];
    const all = tones.flatMap((tone) => topic[tone]);
    assert.equal(new Set(all).size, 300);
    assert.ok(all.every((text) => text.trim() && text.length <= 180));
    const draw = model.createReplyDeck(topic, []);
    let last = [];
    for (let cycle = 0; cycle < 2; cycle++) {
      const seen = new Set();
      for (let i = 0; i < 100; i++) {
        const next = draw();
        assert.equal(next.length, 3);
        next.forEach((line, i) => {
          assert.ok(topic[tones[i]].includes(line));
          assert.ok(!last.includes(line));
          assert.ok(!seen.has(line));
          seen.add(line);
        });
        last = next;
      }
      assert.equal(seen.size, 300);
    }
    const messages = tones.flatMap((tone) => topic[tone].slice(1).map((text) => ({ byA: false, text })));
    messages.push({ byA: true, text: topic.Soft[0] }, { byA: false, text: 'Custom' });
    assert.deepEqual(
      [...model.createReplyDeck(topic, messages)()],
      tones.map((tone) => topic[tone][0]),
    );
  }
});
test('comfort uses the original attack thresholds and accepts repeated passes without lifting', () => {
  const swipe = load('apps/mobile/src/lib/monster-swipe-model.ts');
  for (const [w, h] of [
    [288, 170],
    [358, 270],
    [396, 360],
  ]) {
    const target = model.tameTarget(w, h);
    const pass = (x, y, dx, dy, time = 140) =>
      swipe.moveMonsterSwipe(swipe.beginMonsterSwipe(x, y, 0), x + dx, y + dy, 0, 0, time, target).hit;
    assert.equal(pass(w / 2, h / 2, 10, 10), false);
    assert.equal(pass(0, 0, w, 0), false);
    assert.equal(pass(0, h / 2, w, 0), true);
    assert.equal(pass(w / 2, h, 0, -h), true);
    assert.equal(pass(w / 2, h / 2, 49, 0), false);
    assert.equal(pass(w / 2, h / 2, 55, 0, 400), false);
    let state = swipe.beginMonsterSwipe(0, h / 2, 0);
    for (let i = 0; i < 20; i++) {
      const result = swipe.moveMonsterSwipe(state, i % 2 ? 0 : w, h / 2, 0, 0, 140 * (i + 1), target);
      assert.ok(result.hit);
      state = result.state;
    }
    assert.match(swipe.monsterTrailPath(state.points), / Q /);
  }
});
function fieldHarness(holdEntrance = false) {
  const { hooks, clock } = require('./lifecycle-test-utils.cjs');
  const h = hooks(), timer = clock();
  let update;
  const app = {
    currentState: 'active',
    addEventListener(_, fn) {
      update = fn;
      return { remove() { update = null; } };
    },
  };
  const jsx = (type, props) => ({ type, props });
  let finishEntrance, endings = 0;
  const timings = [];
  const onSettled = () => { endings++; };
  const animation = () => ({
    start(done) {
      if (holdEntrance && done) finishEntrance = () => done({ finished: true });
      else done?.({ finished: true });
    },
    stop() {},
  });
  let focused = true, reduced = false,
    pulses = 0,
    hits = 0;
  const { Field } = load('apps/mobile/src/components/burrow/tame-art.tsx', {
    react: h.react,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      View: 'View',
      StyleSheet: {},
      AppState: app,
      Animated: {
        Value: class {
          interpolate(spec) { return spec; }
          setValue() {}
        },
        timing: (_, { toValue, duration }) => {
          timings.push([toValue, duration]);
          return animation();
        },
        parallel: animation,
        sequence: animation,
      },
    },
    'react-native-svg': { Path: 'Path', Ellipse: 'Ellipse', Circle: 'Circle' },
    './burrow-image': {},
    '@react-navigation/native': { useIsFocused: () => focused },
    '@/components/tame-enemy/swipe-attack-layer': { SwipeAttackLayer: 'Swipe' },
    '@/lib/tame-model': model,
    '@/lib/tame-theme': palette,
    '@/lib/tame-artwork': { sprites: { Tin: [1, 2] } },
    'react-native-reanimated': {
      useReducedMotion: () => reduced,
      useAnimatedStyle: (fn) => fn,
      useSharedValue: (value) => h.react.useRef({ value }).current,
      cancelAnimation() {},
      withTiming: (value) => value,
      withSequence: (...values) => {
        assert.deepEqual(values, [1, -0.36, 0]);
        pulses++;
        return values[0];
      },
    },
  }, timer.globals);
  const render = (session = pending) =>
    h.settle(() => Field({
      name: 'Tin', session, enabled: model.offering(session), weak: session.phase !== 'waiting', settledSize: 230,
      onSettled, onHit: () => ++hits <= 20,
    }));
  const mount = (session) => {
    render(session).props.onLayout({ nativeEvent: { layout: { width: 358, height: 230 } } });
    return render(session).props.children;
  };
  return {
    mount, render, timer, timings, unmount: h.unmount,
    get endings() { return endings; },
    enter() { finishEntrance(); },
    focus(value) { focused = value; },
    reduce(value) { reduced = value; },
    background(value) { app.currentState = value ? 'background' : 'active'; update(app.currentState); },
    get pulses() { return pulses; },
    get hits() { return hits; },
  };
}
test('resolve shrinks then regrows over 1500ms while the weakened chat stage stays fixed', () => {
  const f = fieldHarness(true);
  const chat = { ...pending, phase: 'chat' };
  const before = f.mount(chat);
  f.enter();
  assert.deepEqual(f.timings.slice(0, 2), [[0.5, 360], [1, 430]]);
  f.timings.length = 0;
  assert.equal(before[1].props.style[1]().transform[0].scale, 0.75);
  const done = { ...chat, phase: 'done' };
  f.render(done).props.onLayout({ nativeEvent: { layout: { width: 358, height: 252 } } });
  const [stage, art] = f.render(done).props.children;
  assert.equal(stage.props.size, 230);
  assert.equal(stage.props.weak, true);
  assert.equal(art.props.style[1]().transform[0].scale, 0.75);
  for (const layer of art.props.children) {
    const curve = layer.props.style.transform[0].scale;
    assert.equal(curve.inputRange[2], 0.5);
    assert.deepEqual([...curve.outputRange], [1, 1.07, 0.18, 1.12, 1]);
  }
  assert.deepEqual(f.timings.slice(0, 2), [[0.5, 680], [0, 820]]);
  f.timer.advance(2000);
  assert.equal(f.endings, 0);
  f.enter();
  assert.equal(f.endings, 1);
  f.unmount();
});

test('reduced motion holds the calm pose for 1500ms and leaving cancels completion', () => {
  for (const leave of [false, true]) {
    const f = fieldHarness();
    f.reduce(true);
    f.mount({ ...pending, phase: 'done' });
    assert.equal(f.timings.length, 0);
    f.timer.advance(1499);
    assert.equal(f.endings, 0);
    if (leave) f.unmount();
    f.timer.advance(1);
    assert.equal(f.endings, leave ? 0 : 1);
    if (!leave) f.unmount();
  }
  const interrupted = fieldHarness(true);
  interrupted.mount({ ...pending, phase: 'done' });
  interrupted.unmount();
  interrupted.enter();
  assert.equal(interrupted.endings, 0);
});

test('comfort field restarts directional squash and rebound on hits, with no input when blurred', () => {
  const f = fieldHarness();
  const field = f.mount();
  const stage = field[0];
  for (const weak of [false, true]) {
    const shapes = stage.type({ ...stage.props, weak }).props.children.props.children;
    assert.equal(shapes[0].props.fill, palette.berry.moon);
    assert.ok(shapes.some((shape) => shape.props.fill === palette.berry.floor));
    assert.ok(!shapes.some((shape) => shape.type === 'Circle'));
  }
  const layer = field.find((node) => node.type === 'Swipe').props;
  assert.equal(layer.variant, 'comfort');
  for (let i = 0; i < 20; i++) {
    const dx = i % 2 ? 1 : -1;
    layer.onHit(dx, 0);
    const t = Object.assign({}, ...field[1].props.style[1]().transform);
    assert.equal(Math.sign(t.translateX), dx);
    assert.ok(t.scaleX < 1 && t.scaleY > 1);
  }
  layer.onHit(1, 0);
  assert.equal(f.pulses, 20);
  f.focus(false);
  const blurred = f.render().props.children.find((node) => node.type === 'Swipe').props;
  assert.equal(blurred.enabled, false);
  blurred.onHit(1, 0);
  assert.equal(f.hits, 21);
  f.unmount();
});
test('the swipe layer waits for entrance and new chat messages arriving during the morph play afterwards', () => {
  const f = fieldHarness(true);
  const swipe = (body) => body.find((node) => node.type === 'Swipe').props;
  assert.equal(swipe(f.mount()).enabled, false);
  f.enter();
  assert.equal(swipe(f.render().props.children).enabled, true);
  f.unmount();
  const a = fieldHarness(true);
  a.mount({ ...pending, initiator: true });
  const chat = { ...pending, initiator: true, phase: 'chat', messages: [{ key: 'first', byA: false }] };
  a.render(chat);
  assert.equal(a.pulses, 0);
  a.enter();
  a.render(chat);
  assert.equal(a.pulses, 1);
  a.unmount();
});
test('both partners see one hit per new comfort or chat key without another swipe, including batched sync', () => {
  for (const initiator of [true, false]) {
    const f = fieldHarness();
    const waiting = { ...pending, initiator };
    f.mount(waiting);
    const first = model.project(pending, { id, key: '1', op: 'comfort', hits: 20, round: 1, text: 'Hi' });
    const chat = { ...first, initiator };
    const body = f.render(chat).props.children;
    const direction = () => Math.sign(Object.assign({}, ...body[1].props.style[1]().transform).translateX);
    assert.equal(body.find((n) => n.type === 'Swipe').props.enabled, false);
    assert.equal(f.pulses, 1);
    assert.equal(direction(), initiator ? 1 : -1);
    f.timer.advance(300);
    const local = model.project(chat, { id, key: '2', op: 'chat', text: 'Hi' });
    f.render(local);
    assert.equal(f.pulses, 2);
    assert.equal(direction(), -1);
    const echo = { ...local, messages: local.messages.map((line) => ({ ...line })) };
    f.render(echo);
    const synced = { ...echo, messages: [...echo.messages,
      ...['3', '4'].map((key) => ({ key, byA: !initiator, text: 'Hi', comfort: false })),
    ] };
    f.render(synced);
    assert.equal(f.pulses, 2);
    for (const expected of [3, 4, 4]) {
      f.timer.advance(300);
      f.render(synced);
      assert.equal(f.pulses, expected);
      assert.equal(direction(), 1);
    }
    assert.equal(f.hits, 0);
    f.unmount();
    const reopened = fieldHarness();
    reopened.mount(synced);
    assert.equal(reopened.pulses, 0);
    reopened.unmount();
  }
});
test('chat drops queued hits on blur, background, reduced motion and ending without replaying hidden messages', () => {
  for (const mode of ['focus', 'background', 'reduce', 'done']) {
    const f = fieldHarness();
    let session = { ...pending, phase: 'chat', messages: [{ key: 'old', byA: true }] };
    f.mount(session);
    const add = (key) => { session = model.project(session, { id, key, op: 'chat', text: 'Hello' }); };
    add('now');
    add('queued');
    f.render(session);
    assert.equal(f.pulses, 1);
    if (mode === 'done') session = { ...session, phase: 'done' };
    else f[mode](mode !== 'focus');
    f.render(session);
    assert.equal(f.timer.timers.size, 0);
    add('hidden');
    f.render(session);
    if (mode !== 'done') f[mode](mode === 'focus');
    f.render(session);
    f.timer.advance(1000);
    f.render(session);
    assert.equal(f.pulses, 1);
    add('back');
    f.render(session);
    assert.equal(f.pulses, mode === 'done' ? 1 : 2);
    f.unmount();
    assert.equal(f.timer.timers.size, 0);
  }
});
function chatHarness({ sendTame, alert, android = false } = {}) {
  const h = require('./lifecycle-test-utils.cjs').hooks();
  const jsx = (type, props) => ({ type, props });
  const { Chat, ChatHistory, Avatar, Action, styles } = load('apps/mobile/src/components/burrow/tame-chat.tsx', {
    react: h.react,
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      StyleSheet: { create: (s) => s },
      Platform: { OS: android ? 'android' : 'ios' },
      View: 'View',
      ScrollView: 'ScrollView',
      Text: 'Text',
      TextInput: 'TextInput',
    },
    '@expo/vector-icons': { Ionicons: 'Icon' },
    'react-native-safe-area-context': {},
    '@/components/ui/feedback-pressable': { Alert: { alert } },
    '@/components/layout/app-modal': {},
    '@/components/ui/user-avatar': {},
    '@/lib/burrow-store': {},
    '@/lib/press-pass-font': { PRESS_PASS_FONT: 'PressPassNunito' },
    '@/lib/tame-together': { sendTame },
    '@/lib/tame-theme': palette,
    '@/lib/app-viewport': { useAppViewport: () => ({ height: 844 }) },
  }, {requestAnimationFrame: fn => { fn(); return 1; }, cancelAnimationFrame() {}});
  return { h, Chat, ChatHistory, Avatar, Action, styles };
}
test('Monster headings stand apart from body copy and the action shadow stays outside on press', () => {
  const { Action, styles } = chatHarness();
  for (const [heading, body, gap] of [
    [styles.title, styles.body, 8],
    [styles.status, styles.detail, 6],
    [styles.section, styles.body, 3],
  ]) {
    assert.ok(heading.fontSize - body.fontSize >= gap);
    assert.notEqual(heading.fontFamily, body.fontFamily);
    assert.ok(body.lineHeight >= body.fontSize * 1.3);
  }
  const button = Action({ label: 'Send Love', sendIcon: true, onPress() {} });
  for (const pressed of [false, true]) {
    const style = Object.assign({}, ...button.props.style({ pressed }));
    assert.equal(style.borderBottomWidth, undefined);
    assert.ok(style.minHeight >= 48);
    assert.equal(style.justifyContent, 'center');
    const offset = style.transform?.[0].translateY ?? 0;
    const depth = Number(style.boxShadow.match(/^0 (\d+)px 0 /)[1]);
    assert.equal(depth, pressed ? 1 : 4);
    assert.equal(offset + depth, style.marginBottom);
  }
});
test('Write a reply focuses a native inline input, retains the draft on sync and keeps history read-only', () => {
  const { h, Chat, ChatHistory } = chatHarness();
  const s = { ...pending, phase: 'chat', messages: [{ key: 'a', byA: false, text: 'Hello' }] };
  const render = () => h.render(() => Chat({ s })).props;
  const inline = render();
  assert.equal(inline.children[0].props.onPress, undefined);
  assert.doesNotMatch(JSON.stringify(inline), /View all|Team chat/);
  const input = inline.children[2].props.children[0];
  assert.equal(input.type, 'TextInput');
  assert.equal(input.props.accessibilityLabel, 'Write a reply');
  assert.ok(!input.props.autoFocus);
  input.props.onChangeText('Hi there');
  s.messages.push({ key: 'b', byA: true, text: 'Hello again' });
  assert.equal(render().children[2].props.children[0].props.value, 'Hi there');
  s.phase = 'done';
  assert.equal(render().children[2], false);
  const sheet = ChatHistory({ s, close() {} }).props;
  assert.equal(sheet.title, 'Our chat');
  assert.equal(sheet.chatHeight, 844 * 0.7);
  assert.equal(sheet.children.props.full, true);
  h.unmount();
});
test('history opens at the top for short and long transcripts, only live chat follows new messages', () => {
  for (const count of [1, 80]) {
    for (const history of [true, false]) {
      const { h, ChatHistory, Chat } = chatHarness();
      const messages = Array.from({ length: count }, (_, i) => ({
        key: String(i), byA: i % 2 === 0, text: 'Message ' + i,
      }));
      const s = { ...pending, phase: history ? 'done' : 'chat', messages };
      const render = () => h.render(() => {
        const lines = history ? ChatHistory({ s }).props.children : Chat({ s }).props.children[1];
        return lines.type(lines.props);
      }).props.children;
      const scroll = render()[0].props;
      assert.equal(scroll.children[0].props.children[1].props.children.props.children, 'Message 0');
      assert.notEqual(scroll.contentContainerStyle.justifyContent, 'flex-end');
      let jumps = 0;
      scroll.ref.current = { scrollToEnd() { jumps++; } };
      scroll.onLayout?.();
      scroll.onContentSizeChange?.();
      assert.equal(jumps, history ? 0 : 2);
      scroll.onScroll?.({ nativeEvent: { contentOffset: { y: 20 }, layoutMeasurement: { height: 300 }, contentSize: { height: 950 } } });
      scroll.onContentSizeChange?.();
      assert.equal(jumps, history ? 0 : 2);
      assert.equal(Boolean(render()[1]), !history);
      h.unmount();
    }
  }
});
test('inline chat and history use avatars and unprefixed message bodies', () => {
  const { Chat, ChatHistory, Avatar } = chatHarness();
  const messages = [
    { key: 'a', byA: true, text: 'Hello' },
    { key: 'b', byA: false, text: 'Hi!' },
  ];
  for (const [full, phase] of [
    [false, 'chat'],
    [false, 'done'],
    [true, 'done'],
  ]) {
    const chat = (full ? ChatHistory : Chat)({ s: { ...pending, phase, messages } });
    const lines = full ? chat.props.children : chat.props.children[1];
    const rows = lines.type(lines.props).props.children[0].props.children;
    assert.equal(rows.length, 2);
    rows.forEach(({ props }, i) => {
      const [avatar, bubble] = props.children;
      assert.equal(avatar.type, Avatar);
      assert.equal(avatar.props.me, !messages[i].byA);
      assert.equal(bubble.props.children.props.children, messages[i].text);
    });
  }
});
test('a suggestion immediately before Send wins, only saved messages reset native text and selection', () => {
  const events = [];
  let saved = true;
  const { h, Chat } = chatHarness({
    sendTame(job) {
      events.push(job.text);
      return saved;
    },
    alert() {
      events.push('retry');
    },
  });
  const s = { ...pending, phase: 'chat', messages: [{ key: 'a', byA: false, text: 'Hi' }] };
  const render = () => h.render(() => Chat({ s })).props;
  const sheet = render();
  const [input, send] = sheet.children[2].props.children;
  input.props.ref.current = {
    clear() {
      events.push('clear');
    },
  };
  input.props.onChangeText('Ki');
  const press = render().children[2].props.children[1].props.onPress;
  input.props.onChangeText('Kid ');
  press();
  press();
  assert.deepEqual(events, ['Kid', 'clear']);
  assert.equal(render().children[2].props.children[0].props.value, '');
  assert.equal(send.props.disabled, true);
  s.messages.push({ key: 'b', text: 'Kid', byA: true });
  assert.equal(sheet.chatHeight, undefined);
  assert.deepEqual(render().style, sheet.style);
  saved = false;
  input.props.onChangeText('Next');
  press();
  assert.equal(render().children[2].props.children[0].props.value, 'Next');
  assert.deepEqual(events, ['Kid', 'clear', 'Next', 'retry']);
  h.unmount();
});
test('only the initiator resolves and only the receiver can cycle suggestions without requesting another round', () => {
  const { hooks, clock } = require('./lifecycle-test-utils.cjs');
  const [width, height] = [390, 844];
  const jsx = (type, props) => ({ type, props });
  const walk = (x) => (!x ? [] : Array.isArray(x) ? x.flatMap(walk) : [x, ...walk(x.props?.children)]);
  const find = (tree, name) => walk(tree).find((x) => (x.type?.name || x.type) === name);
  const action = (tree, label) =>
    walk(tree)
      .find((x) => x.props?.label === label)
      .props.onPress();
  let h, state;
  let plus = false, day = 'today';
  const routes = [];
  const actions = [];
  const timer = clock();
  const mod = load(
    'apps/mobile/src/components/burrow/tame-together-screen.tsx',
    {
      react: new Proxy({}, { get: (_, k) => h.react[k] }),
      'react/jsx-runtime': { jsx, jsxs: jsx },
      'react-native': {
        Keyboard: { dismiss() {} },
        View: 'View',
        Text: 'Text',
        ScrollView: 'Scroll',
        TextInput: 'Input',
      },
      'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) },
      '@react-navigation/native': { useIsFocused: () => false },
      'expo-router': { router: { canGoBack: () => true, back: () => routes.push('back'), push: path => routes.push(path) } },
      '@expo/vector-icons': {},
      'expo-crypto': { randomUUID: () => 'session' },
      'expo-font': { isLoaded: () => true },
      '@/components/ui/feedback-pressable': { Pressable: 'Pressable' },
      '@/lib/app-viewport': { useAppViewport: () => ({ width, height }) },
      '@/lib/partner-pairing': { requirePartner: () => false },
      '@/lib/use-page-back-gesture': { usePageBackGesture() {} },
      '@/lib/burrow-store': {
        useBurrowSelector: (f) => f({ data: { partner: { display_name: 'Sam' }, hasPlus: plus, serverNow: '2026-12-16T00:00:00Z' }, receivedAt: 0 }),
        burrowClock: () => 0,
      },
      '@/lib/burrow-local-day': { burrowEconomicDay: () => day },
      '@/lib/use-monster-attack-sound': { useMonsterAttackSound: () => () => {} },
      '@/lib/haptics': { haptics: { light() {}, heavy() {}, success() {} } },
      '@/lib/press-pass-font': {},
      '@/lib/tame-together': {
        useTamePair: () => 'p',
        useTame: () => state,
        syncTame() {},
        transcript: (id) => state.history.find((item) => item.id === id),
        sendTame: (j) => actions.push(j),
      },
      '@/lib/tame-model': model,
      '@/lib/tame-theme': palette,
      '@/lib/tame-topics.json': topics,
      '@/lib/tame-copy.json': copy,
      './tame-art': { Night: 'Night', SettledMonster: 'SettledMonster', Field: 'Field', Creature: 'Creature', LobbyMonster: 'LobbyMonster', PromptMonster: 'PromptMonster' },
      './tame-chat': {
        styles: {},
        Action: 'Action',
        Chat: 'Chat',
        ChatHistory: 'ChatHistory',
        Sheet: 'Sheet',
      },
    },
    timer.globals,
  );

  const topic = topics[0];
  state = {
    day: 'today',
    used: 0,
    history: [],
    jobs: [],
    hits: 0,
    active: {
      ...pending,
      scene: topic.code + '-01',
      phase: 'chat',
      messages: [{ key: 'first', byA: false, text: copy[topic.code].Soft[0] }],
    },
  };
  const root = hooks(),
    room = hooks(),
    team = hooks();
  const render = (host, el) => {
    h = host;
    return host.settle(() => el.type(el.props));
  };
  const page = () => render(room, render(root, { type: mod.TameTogetherScreen, props: {} }));
  const play = () => render(team, find(page(), 'Team'));
  const buttons = () =>
    walk(play())
      .filter((x) => x.type === 'Action')
      .map((x) => x.props.label);
  const firstTeam = hooks(),
    firstSheet = hooks();
  const firstEntry = () =>
    render(firstTeam, {
      ...find(page(), 'Team'),
      props: {
        ...find(page(), 'Team').props,
        s: pending,
        hits: 20,
      },
    });
  firstEntry();
  timer.advance(950);
  const almost = render(firstSheet, find(firstEntry(), 'Offer'));
  assert.equal(almost.props.title, 'Almost Tamed!');
  assert.ok(walk(almost).includes('Send Sam a little love.'));
  assert.equal(find(almost, 'Input').props.placeholder, 'Or write your own…');
  firstSheet.unmount();
  firstTeam.unmount();
  let previous = [];
  for (const phase of ['chat', 'more']) {
    state.active.phase = phase;
    assert.equal(find(play(), 'Field').props.session, state.active);
    assert.deepEqual(buttons(), ['Send More Love']);
    assert.ok(walk(play()).includes('Chat at their pace until they feel better.'));
    for (let i = 0; i < 2; i++) {
      action(play(), 'Send More Love');
      const popup = find(play(), 'Offer');
      assert.ok(
        popup.props.options.every(
          (text, index) => !previous.includes(text) && copy[topic.code][tones[index]].includes(text),
        ),
      );
      previous = popup.props.options;
      assert.deepEqual(find(play(), 'Offer').props.options, previous);
      popup.props.close();
    }
    assert.equal(actions.length, 0);
  }
  action(play(), 'Send More Love');
  const picker = hooks();
  const selected = find(play(), 'Offer').props.options[0];
  const more = render(picker, find(play(), 'Offer'));
  assert.equal(find(more, 'Input'), undefined);
  assert.doesNotMatch(JSON.stringify(more), /write your own/i);
  assert.equal(walk(more).filter((el) => el.props?.accessibilityRole === 'radio').length, 3);
  action(more, 'Send Love');
  assert.equal(actions[0].op, 'chat');
  assert.equal(actions[0].text, selected);
  state.active = { ...state.active, initiator: true, phase: 'chat' };
  assert.deepEqual(buttons(), ['I Feel Better']);
  const fieldWrapper = walk(play()).find((el) => el.props?.children?.type === 'Field');
  fieldWrapper.props.onLayout({ nativeEvent: { layout: { width: 358, height: 243 } } });
  assert.equal(find(page(), 'Night').props.scene, 'fight');
  assert.equal(find(play(), 'Field').props.weak, true);
  action(play(), 'I Feel Better');
  assert.equal(actions.at(-1).op, 'resolve');
  state.active = model.project(state.active, actions.at(-1));
  assert.equal(find(play(), 'Field').props.weak, true);
  assert.equal(find(play(), 'Field').props.settledSize, 243);
  assert.equal(find(page(), 'Night').props.scene, 'fight');
  timer.advance(1499);
  assert.equal(find(play(), 'SettledMonster'), undefined);
  find(play(), 'Field').props.onSettled();
  assert.equal(find(page(), 'Night').props.scene, 'fight');
  assert.equal(find(play(), 'SettledMonster').props.size, 243);
  assert.ok(walk(play()).includes(copy[topic.code].endings[state.active.scene]));
  assert.deepEqual(buttons(), ['Back to Burrow']);
  assert.ok(!walk(play()).includes('View Our Chat'));
  state.active = { ...state.active, initiator: false };
  assert.ok(walk(play()).includes('Sam feels better right now with your love.'));
  const past = { ...state.active, ended: '2026-12-15T01:00:00Z', unread: 1 };
  state = { ...state, active: null, history: [past] };
  // An unread ending takes priority over the lobby. Return after it has been read.
  assert.equal(find(page(), 'Team').props.s, past);
  past.unread = 0;
  const lobby = hooks();
  const choose = () => render(lobby, find(page(), 'Lobby'));
  const header = walk(page()).filter((el) => el.props?.accessibilityLabel);
  assert.deepEqual(
    header.map((el) => el.props.accessibilityLabel),
    ['Back', 'How to play', 'History'],
  );
  assert.equal(header[2].props.accessibilityHint, undefined);
  assert.equal(walk(choose()).filter((el) => el.type === 'LobbyMonster').length, 6);
  for (const [i, topic] of topics.entries()) {
    walk(choose()).filter((el) => el.type === 'Pressable')[i].props.onPress();
    const prompt = find(choose(), 'Choose');
    const sheet = prompt.type(prompt.props);
    assert.equal(sheet.props.art.type, 'PromptMonster');
    assert.equal(sheet.props.art.props.name, topic.key);
    sheet.props.close();
  }
  state.used = 1;
  past.unread = 1;
  state.active = { ...past, phase: 'chat', initiator: true, ended: null };
  assert.equal(find(page(), 'Team').props.s, state.active);
  state.jobs = [{ op: 'resolve', id: past.id, key: 'offline' }];
  assert.ok(walk(choose()).includes("You've tamed your monster today!"));
  state.jobs = [];
  state.active = null;
  const free = choose();
  assert.ok(walk(free).includes("You've tamed your monster today!"));
  assert.ok(walk(free).includes('Join Plus to tame more monsters.'));
  assert.ok(!find(free, 'LobbyMonster'));
  action(free, 'Join Plus');
  past.unread = 0;
  plus = true;
  state.used = 2;
  assert.equal(walk(choose()).filter((el) => el.type === 'LobbyMonster').length, 6);
  state.used = 3;
  const capped = choose();
  assert.ok(walk(capped).includes("You've tamed three monsters today!"));
  assert.ok(walk(capped).includes('Take a little break and come back tomorrow.'));
  assert.ok(!find(capped, 'LobbyMonster'));
  action(capped, 'Back to Burrow');
  assert.deepEqual(routes, ['/(main)/(modals)/subscription-paywall', 'back']);
  day = 'tomorrow';
  assert.equal(walk(choose()).filter((el) => el.type === 'LobbyMonster').length, 6);
  day = 'today';
  assert.deepEqual(walk(page()).filter((el) => el.props?.accessibilityLabel).map(el => el.props.accessibilityLabel),
    ['Back', 'How to play', 'History']);
  header[1].props.onPress();
  const help = find(choose(), 'Sheet');
  assert.equal(help.props.title, 'How to play');
  for (const step of ['Ask for some love', 'Send the monster', 'Sweet chat', 'Feel better'])
    assert.ok(walk(help).includes(step));
  help.props.close();
  header[2].props.onPress();
  const history = find(choose(), 'Sheet');
  assert.equal(history.props.title, 'History');
  assert.equal(actions.at(-1).op, 'resolve');
  find(history, 'Pressable').props.onPress();
  assert.equal(find(choose(), 'ChatHistory').props.s, past);
  assert.equal(actions.at(-1).op, 'resolve');
  for (const host of [root, room, team, picker, lobby]) host.unmount();
});
test('one breathing clock per scene, staggered doors, no animation while hidden or reduced', () => {
  const h = require('./lifecycle-test-utils.cjs').hooks();
  const jsx = (type, props) => ({ type, props });
  let focused = true,
    reduced = false,
    change,
    clock;
  const app = {
    currentState: 'active',
    addEventListener(_, fn) {
      change = fn;
      return {
        remove() {
          change = null;
        },
      };
    },
  };
  const { Creature, BreathCycle, PromptMonster, SettledMonster } = load('apps/mobile/src/components/burrow/tame-art.tsx', {
    react: { ...h.react, useContext: () => clock },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: {}, AppState: app },
    'react-native-svg': {},
    './burrow-image': {},
    '@react-navigation/native': { useIsFocused: () => focused },
    '@/components/tame-enemy/swipe-attack-layer': {},
    '@/lib/tame-model': model,
    '@/lib/tame-theme': palette,
    '@/lib/tame-artwork': { sprites: Object.fromEntries(topics.map(({ key }) => [key, [1, 2]])) },
    'react-native-reanimated': {
      Easing: { linear: (x) => x },
      useReducedMotion: () => reduced,
      useAnimatedStyle: (fn) => fn,
      useSharedValue: (value) => h.react.useRef({ value }).current,
      withTiming: (_, opts) => opts.duration,
      withRepeat: (ms, count) => [ms, count],
      cancelAnimation() {},
    },
  });
  for (const { key } of topics) {
    const frame = PromptMonster({ name: key }).props;
    const layer = frame.children.props;
    const { name, size } = layer.children.props;
    const height = ['Root', 'Reed'].includes(key) ? 680 : key === 'Teacup' ? 899 : 900;
    assert.equal(name, key);
    for (const size of [137, 243, 348]) {
      const [stage, art] = SettledMonster({ name: key, size }).props.children;
      assert.equal(stage.props.size, size);
      assert.equal(art.props.style.transform[0].scale, 0.75);
      const calm = art.props.children.props.children;
      const image = calm.type(calm.props).props.children.props.style;
      const angryHeight = key === 'Root' ? 774 : key === 'Cork' ? 887 : 900;
      const baseline = key === 'Teacup' ? 961 : 962;
      assert.ok(Math.abs(image.height * height / 1024 - size * angryHeight / 1024) < 0.01);
      assert.ok(Math.abs(image.top + image.height * baseline / 1024 - size * 962 / 1024) < 0.01);
    }
    assert.equal(frame.style.backgroundColor, undefined);
    assert.equal(frame.style.alignItems, 'center');
    assert.ok(Math.abs(size * height / 1024 - 96) < 0.2);
    assert.ok(Math.abs(layer.style.bottom + size * 62 / 1024 - 8) < 0.2);
  }
  const render = (inRoom, weak = false) => h.render(() => BreathCycle({ inRoom, weak })).props.value;
  clock = render(false);
  assert.deepEqual(clock.value, [3800, -1]);
  const pose = (door) => {
    const el = Creature({ name: 'Tin', size: 96, door });
    return Object.assign({}, ...el.type(el.props).props.style[1]().transform);
  };
  clock.value = 0;
  assert.notEqual(pose(0).rotate, pose(1).rotate);
  assert.equal(Math.abs(pose(0).translateY), 0);
  clock.value = 0.5;
  assert.equal(pose(0).translateY, -4);
  clock = render(true);
  assert.deepEqual(clock.value, [2400, -1]);
  clock.value = 0.5;
  assert.deepEqual(pose(), { scaleX: 1.014, scaleY: 0.976, rotate: '1.4deg' });
  app.currentState = 'background';
  change();
  assert.equal(clock.value, 0);
  app.currentState = 'active';
  change();
  assert.deepEqual(clock.value, [2400, -1]);
  assert.deepEqual(render(true, true).value, [5000, -1]);
  focused = false;
  assert.equal(render(true), null);
  assert.equal(change, null);
  focused = true;
  reduced = true;
  assert.equal(render(true), null);
  h.unmount();
});
test('valid comfort hits use Menu audio preferences without a separate mute switch', () => {
  const screen = require('fs').readFileSync(
    'apps/mobile/src/components/burrow/tame-together-screen.tsx',
    'utf8',
  );
  assert.doesNotMatch(screen, /Mute sound|Enable sound|volume-mute|volume-high|\bmuted\b/);
  assert.match(screen, /const attack = useMonsterAttackSound\(\)/);
  assert.match(screen, /if \(!count\) return false;\s*attack\(\);/);
  const settings = load('apps/mobile/src/lib/interaction-preferences.ts', {
    './storage': { storage: { getString: () => undefined, set() {} } },
    '../shared/storage/keys': { kInteractionPreferences: { name: 'prefs' } },
  });
  const { monsterSlaps } = load('apps/mobile/src/lib/monster-sounds.ts', {
    'react-native': { AppState: { currentState: 'active' } },
    expo: { requireOptionalNativeModule: () => null },
    'expo-asset': {},
    'expo-crypto': {},
    'expo-audio': {},
    './foreground-audio-mode': {},
    './interaction-preferences': settings,
    './burrow-audio-focus': { privateAudioFocused: () => false },
    './monster-sound-controller': { createMonsterSound: (options) => options },
  });
  assert.equal(monsterSlaps.allowed(), true);
  settings.setInteractionPreference('sound', false);
  assert.equal(monsterSlaps.allowed(), false);
  settings.setInteractionPreference('sound', true);
  assert.equal(monsterSlaps.allowed(), true);
});
test('both roles remain locked until Resolve, free dialogue after first comfort, no duplicate comfort', () => {
  const start = { op: 'start', id: 'next', scene: 'FB-01' };
  for (const initiator of [true, false]) {
    const s = { ...pending, initiator };
    assert.equal(model.project(s, start), s);
    assert.equal(model.project(s, { op: 'resolve', id }), s);
    assert.equal(model.project(s, { op: 'chat', id, text: 'No' }), s);
  }
  const response = { op: 'comfort', id, key: 'a', round: 1, text: 'Hi', hits: 20 };
  const chat = model.project(pending, response);
  assert.equal(model.project(chat, response), chat);
  assert.equal(model.project(chat, { op: 'resolve', id }), chat);
  const more = model.project({ ...chat, initiator: true }, { op: 'more', round: 1, id });
  assert.equal(more.round, 2);
  assert.equal(model.project(more, start), more);
  for (const initiator of [true, false])
    assert.equal(
      model.project({ ...more, initiator }, { op: 'chat', key: 'b', text: 'Hey', id }).messages.length,
      2,
    );
  const receiver = { ...more, initiator: false };
  assert.equal(model.offering(receiver), false);
  const reply = { op: 'chat', key: 'c', id, text: 'Always', round: 2 };
  assert.equal(model.project(more, reply).phase, 'more');
  assert.equal(model.project(receiver, { ...reply, round: 1 }).phase, 'more');
  assert.equal(model.project(receiver, reply).phase, 'chat');
  const done = model.project(more, { op: 'resolve', id });
  assert.equal(done.phase, 'done');
  assert.equal(model.project(done, start), done);
});
test('losing a simultaneous start adopts the winning invitation. Loading is not reading. Progress survives re-entry', async () => {
  const h = device(async (body) => {
    if (body.op === 'start') throw new ApiError('active_session');
    return sync([{ ...pending }]);
  });
  h.fail(true);
  assert.equal(h.sendTame({ op: 'start', id, scene: 'OT-01' }), false);
  assert.equal(h.calls.length, 0);
  h.fail(false);
  assert.ok(h.sendTame({ op: 'start', id: 'mine', scene: 'OT-02' }));
  await flush();
  assert.equal(h.useTame().active.id, id);
  assert.ok(h.useTameBadge());
  assert.equal(h.sendTame({ op: 'start', id: 'other', scene: 'OT-02' }), false);
  assert.equal(h.sendTame({ op: 'seen', id, rev: 0 }), false);
  for (let i = 0; i < 19; i++) assert.equal(h.hitMonster(id, 1), i + 1);
  const reopened = device(async () => ({ accepted: true }), h.disk);
  const job = { op: 'comfort', id, hits: 20, round: 1, text: 'Love you' };
  assert.equal(reopened.sendTame(job), false);
  assert.equal(reopened.hitMonster(id, 1), 20);
  assert.equal(reopened.hitMonster(id, 1), 0, 'a queued swipe cannot retrigger the picker after hit 20');
  assert.ok(reopened.sendTame(job));
  assert.equal(reopened.sendTame(job), false);
  reopened.pauseTame();
  h.invalidate();
  assert.equal(h.useTame(), null);
  assert.equal(h.useTameBadge(), false);
});
test('ambiguous start replays identical intent after restart and a late reply cannot cross accounts', async () => {
  const h = device(async () => {
    throw Error('timeout');
  });
  h.sendTame({ op: 'start', id, scene: 'OT-01' });
  await flush();
  h.pauseTame();
  const result = deferred();
  const second = device(
    async (b) => (b.op === 'start' ? { accepted: true, replay: true } : result.promise),
    h.disk,
  );
  second.syncTame();
  await flush();
  assert.deepEqual(h.calls[0], second.calls[0]);
  second.logout();
  result.resolve(sync([pending]));
  await flush();
  assert.equal(second.useTame().active, null);
  assert.equal(second.useTameBadge(), false);
});
test('a durable archive is required before delivery ACK and never acknowledges reading', async () => {
  const row = {
    ...pending,
    phase: 'done',
    rev: 3,
    ended: '2026-12-15T10:00:00Z',
    messages: [{ text: 'hello', byA: false, key: 'a' }],
  };
  const h = device(async (b) => sync(b.saved.length ? [] : [row]));
  h.fail(true);
  h.syncTame();
  await flush();
  assert.equal(h.calls.length, 1);
  h.fail(false);
  h.syncTame();
  await flush();
  assert.deepEqual(h.calls.at(-1).saved, [id]);
  assert.equal(h.transcript(id).messages[0].text, 'hello');
  assert.ok(h.useTameBadge());
  assert.ok(h.calls.every((b) => b.op === 'sync'));
  h.pauseTame();
});
test('only authenticated bounded API messages, no private fields in notification copy', async () => {
  let user = 'me';
  const calls = [],
    after = [];
  const api = load(
    'apps/api/src/app/api/vnext/tame-together/route.js',
    {
      'next/server': {
        NextResponse: { json: (body, options) => ({ body, ...options }) },
        after: (fn) => after.push(fn),
      },
      '@/lib/app-major-update': {
        authenticatedUserId: async () => user,
        majorUpdateEnabled: async () => true,
        appMajorUpdateServiceClient: () => ({
          rpc: async (name, args) => {
            calls.push(args);
            return { data: { accepted: true } };
          },
        }),
      },
      '@/lib/push-notifications': { drainPushNotificationOutbox: async () => {} },
    },
    { TextDecoder },
  );
  const send = (changes) =>
    api.POST({
      body: new ReadableStream({
        start(c) {
          c.enqueue(
            new TextEncoder().encode(
              JSON.stringify({ op: 'chat', key: id, pair, id, text: 'Hello', ...changes }),
            ),
          );
          c.close();
        },
      }),
    });
  for (const body of [
    { text: ' ' },
    { text: 'x'.repeat(181) },
    { op: 'comfort', hits: 19, round: 1 },
    { op: 'chat', round: 0 },
    { op: 'sync', saved: [], backup: false, weakened: true },
    { op: 'sync', saved: [], backup: false, current: id, rev: 1, weakened: 'yes' },
    { op: 'cancel' },
    { op: 'expire' },
    { id: 'bad' },
  ])
    assert.equal((await send(body)).status, 400);
  assert.equal((await send({ u: 'someone' })).status, 200);
  assert.equal(calls[0].u, 'me');
  assert.equal(after.length, 1);
  user = null;
  assert.equal((await send({})).status, 401);
  const notification = load('apps/api/src/lib/system-notification-copy.mjs').systemNotificationCopy(
    'tame_update',
    { kind: 'chat', pairVersion: pair, sessionId: id, text: 'private', scene: 'OT-01' },
    'Sam',
  );
  assert.doesNotMatch(JSON.stringify(notification), /private|OT-01/);
  assert.equal(
    load('apps/mobile/src/lib/system-notification-routing.ts').systemNotificationDestination(
      notification.data,
    ).params.sessionId,
    id,
  );
});

test('Pouty Monsters foreground chat banner shows the room icon and partner name, without message content', () => {
  let partner = ' Kim ', path = '/home', banner = '', opened, timeout;
  const inbox = { owner:'a', pair, day:'today', active:{id:'test',phase:'chat',unread:0,initiator:false} };
  const ref = {current:null},jsx = (type,props)=>({type,props});
  const {TameGate}=load('apps/mobile/src/components/burrow/tame-gate.tsx',{
    react:{useRef:()=>ref,useState:()=>[banner,value=>{banner=value;}],useEffect:fn=>fn()},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'react-native':{Text:'Text',View:'View',AppState:{addEventListener(){}}},
    'expo-router':{usePathname:()=>path,router:{push:route=>{opened=route;}}},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0})},
    '@/lib/burrow-store':{useBurrowSelector:f=>f({data:{partner:{display_name:partner}}})},
    '@/lib/tame-together':{useTameInbox:()=>inbox},
    '@/lib/ui-idle':{afterUiSettles(){}},
    '@/components/ui/feedback-pressable':{Pressable:'Button'},
    '@/lib/burrow-ui-assets':{BURROW_ROOM_ICONS:{rage_room:77}},
    './burrow-image':{Image:'Image'},'./live-touch-banner':{touchBannerStyles:{}},
  },{setTimeout:(fn,ms)=>{timeout={fn,ms};}});
  assert.equal(TameGate(),null);
  const receive=()=>{
    inbox.active.unread++;
    TameGate();
    return TameGate()?.props.children.props;
  };
  const row=receive();
  assert.equal(row.children[0].props.source,77);
  assert.equal(row.children[1].props.children,'Kim sent you a message in Pouty Monsters.');
  assert.equal(timeout.ms,5000);
  row.onPress();
  assert.equal(opened,'/(main)/tame-enemy');
  partner=' ';
  assert.equal(receive().children[1].props.children,'Your partner sent you a message in Pouty Monsters.');
  timeout.fn();assert.equal(TameGate(),null);
  inbox.active.phase='waiting';
  assert.equal(receive().children[1].props.children,'Your partner could use a little comfort.');
  path='/(main)/tame-enemy';assert.equal(receive(),undefined);
});

test('Android live chat follows own replies after keyboard resize and leaves partner replies pending while reading', () => {
  const { h, Chat } = chatHarness({ android: true });
  const s = { ...pending, phase: 'chat', messages: [{ key: '1', byA: true, text: 'Hello' }] };
  const render = () => h.render(() => {
    const lines = Chat({ s }).props.children[1];
    return lines.type(lines.props);
  }).props.children;
  const scroll = render()[0].props;
  let jumps = 0;
  scroll.ref.current = { scrollToEnd() { jumps++; } };
  const away = { nativeEvent: { contentOffset: { y: 20 }, layoutMeasurement: { height: 300 }, contentSize: { height: 950 } } };
  scroll.onScroll?.(away);
  scroll.onLayout();
  assert.equal(jumps, 1);
  scroll.onScrollBeginDrag();
  scroll.onScrollEndDrag(away);
  s.messages.push({ key: '2', byA: true, text: 'From partner' });
  render();
  scroll.onContentSizeChange();
  assert.equal(jumps, 1);
  assert.ok(render()[1]);
  s.messages.push({ key: '3', byA: false, text: 'My reply' });
  render();
  scroll.onContentSizeChange();
  scroll.onLayout();
  assert.ok(jumps > 2);
  assert.ok(!render()[1]);
  h.unmount();
});
