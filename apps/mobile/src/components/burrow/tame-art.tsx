import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, AppState, StyleSheet, View } from 'react-native';
import Svg, { Ellipse, G, Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { useIsFocused } from '@react-navigation/native';
import { SwipeAttackLayer } from '@/components/tame-enemy/swipe-attack-layer';
import Reanimated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Image } from './burrow-image';
import { tameTarget } from '@/lib/tame-model';

import { sprites } from '@/lib/tame-artwork';
import { berry } from '@/lib/tame-theme';
type Scene = 'choose' | 'fight' | 'ending';
const star = 'M0 -1Q.17 -.13 .78 0Q.16 .12 0 1Q-.16 .12 -.78 0Q-.17 -.13 0 -1';
const cloud =
  'M-12 18V-30C0 -53 28 -58 42 -27C56 -35 75 -30 81 -13C94 -19 112 -14 117 -5C132 -5 148 2 155 12Q73 20 -12 19Z';
const clouds = {
  fight: [
    [396, 353, -0.69, 0.77, 0.21],
    [0, 432, 0.96, 0.93, 0.24],
    [396, 506, -1.05, 1.12, 0.22],
    [0, 515, 0.62, 0.58, 0.15],
  ],
  rest: [
    [396, 180, -0.84, 0.82, 0.17],
    [0, 311, 0.74, 1, 0.14],
    [396, 484, -0.75, 0.86, 0.16],
    [0, 644, 1.26, 1.27, 0.22],
    [396, 687, -1.55, 1.35, 0.25],
    [0, 717, 1.75, 1.14, 0.19],
  ],
};
const highlights = {
  choose: [
    [183, 32, 5],
    [204, 23, 8],
    [225, 36, 4],
    [16, 234, 7],
    [379, 313, 7],
    [15, 492, 6],
    [378, 602, 7],
    [219, 685, 5],
  ],
  fight: [
    [48, 322, 9],
    [62, 308, 4],
    [349, 391, 8],
    [369, 378, 4],
    [28, 470, 5],
    [328, 294, 5],
  ],
  ending: [
    [59, 220, 9],
    [43, 203, 4],
    [348, 275, 9],
    [362, 256, 4],
    [278, 68, 6],
    [38, 520, 6],
    [330, 589, 5],
  ],
};

// Batch the two colors of stardust into paths instead of mounting 82 native views.
function dustPaths(scene: Scene) {
  const paths = ['', ''];
  for (let i = 1; i < 83; i++) {
    const x = (139 * i + 7 * i * i) % 396,
      y = (251 * i + 17 * i * i) % 704;
    if (scene === 'choose' && y > 53 && y < 157 && x > 24 && x < 372) continue;
    if (scene === 'ending' && x > 49 && x < 347 && y > 314) continue;
    const r = (52 + (i % 4) * 27) / 100;
    paths[i % 3 ? 0 : 1] += `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  }
  return paths;
}

export const Night = memo(function Night({ scene }: { scene: Scene }) {
  const fight = scene === 'fight';
  const [pale, peach] = useMemo(() => dustPaths(scene), [scene]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 396 704" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor={berry.sky} />
            <Stop offset={0.54} stopColor={fight ? berry.arena : berry.mid} />
            <Stop offset="1" stopColor={berry.horizon} />
          </LinearGradient>
          <LinearGradient id="mist" gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={-56} y2={19}>
            <Stop offset="0" stopColor="#ffecd9" />
            <Stop offset={0.56} stopColor="#ffdbd2" stopOpacity={0.66} />
            <Stop offset="1" stopColor="#ffe4da" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width={396} height={704} fill="url(#sky)" />
        {(fight ? clouds.fight : clouds.rest).map(([x, y, k, h, opacity]) => (
          <Path
            key={y}
            d={cloud}
            fill="url(#mist)"
            opacity={opacity}
            transform={`translate(${x} ${y}) scale(${k} ${h})`}
          />
        ))}
        <Path d={pale} fill="#fff2ce87" />
        <Path d={peach} fill="#ffd3adad" />
        {highlights[scene].map(([x, y, r]) => (
          <Path
            key={x}
            d={star}
            transform={`translate(${x} ${y}) scale(${r})`}
            fill={r > 6 ? berry.spark : '#ffefd3'}
          />
        ))}
      </Svg>
    </View>
  );
});

export function Lights({ width }: { width: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width, height: 40 }}>
      <Svg width={width} height={40}>
        {[1, -1].map((side) => (
          <G key={side} x={width / 2 + side * (width / 2 - 16)} y={20}>
            <Path d={star} scale={8} fill={berry.spark} />
            <Path d={star} transform={'translate(' + side * 11 + ',-12) scale(3.6)'} fill="#fff4cf" />
          </G>
        ))}
      </Svg>
    </View>
  );
}

function Stage({ size, weak }: { size: number; weak: boolean }) {
  if (!size) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute' }}>
      <Svg width={(size * 258) / 229} height={size} viewBox="-6 -11 258 229">
        <Path
          d="M123 206.8C99.48 190 11 131.76 11 70.16C11 -.4 87.16 -13.84 123 44.4C158.84 -13.84 235 -.4 235 70.16C235 131.76 146.52 190 123 206.8Z"
          fill={berry.moon}
          stroke="#fff5de65"
          strokeWidth={18}
          strokeLinejoin="round"
        />
        <Ellipse cx={123} cy={204} rx={119} ry={14} fill="#57314d88" />
        <Ellipse cx={123} cy={200} rx={119} ry={14} fill={berry.floor} />
        <Ellipse cx={123} cy={200} rx={weak ? 43 : 59} ry={5.5} fill="#27223838" />
      </Svg>
    </View>
  );
}

export function EnergyFill({ energy }: { energy: number }) {
  const fraction = useSharedValue(energy / 20);
  const reduced = useReducedMotion();
  useEffect(() => {
    fraction.value = reduced ? energy / 20 : withTiming(energy / 20, { duration: 120 });
    return () => cancelAnimation(fraction);
  }, [fraction, energy, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fraction.value }] }));
  return (
    <Reanimated.View
      style={[
        {
          flex: 1,
          transformOrigin: 'left center',
          backgroundColor: energy <= 5 ? '#ffaea6' : energy <= 10 ? berry.gold : '#99e7e3',
        },
        style,
      ]}
    />
  );
}

export function WaitingDots() {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} />
      ))}
    </View>
  );
}
function Dot({ index }: { index: number }) {
  const clock = useContext(BreathClock);
  const style = useAnimatedStyle(() => ({
    opacity: clock ? 0.65 + 0.35 * Math.cos(2 * Math.PI * (2 * clock.value - (index * 160) / 1200)) : 1,
  }));
  return (
    <Reanimated.View style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: berry.gold }, style]} />
  );
}
const tween = (v: Animated.Value, toValue: number, duration: number) =>
  Animated.timing(v, { toValue, duration, useNativeDriver: true, isInteraction: false });
const BreathClock = createContext<SharedValue<number> | null>(null);

// One UI-thread clock for all six doors, or the current creature in the room.
export function BreathCycle({
  children,
  inRoom,
  weak,
}: {
  children: ReactNode;
  inRoom: boolean;
  weak?: boolean;
}) {
  const clock = useSharedValue(0);
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!focused || reduced) return;
    const update = () => {
      cancelAnimation(clock);
      clock.value = 0;
      if (AppState.currentState === 'active') {
        clock.value = withRepeat(
          withTiming(1, { duration: weak ? 5000 : inRoom ? 2400 : 3800, easing: Easing.linear }),
          -1,
        );
      }
    };
    const sub = AppState.addEventListener('change', update);
    update();
    return () => {
      sub.remove();
      cancelAnimation(clock);
      clock.value = 0;
    };
  }, [clock, focused, inRoom, reduced, weak]);
  return <BreathClock.Provider value={focused && !reduced ? clock : null}>{children}</BreathClock.Provider>;
}

function BreathingArt({ children, door }: { children: ReactNode; door?: number }) {
  const clock = useContext(BreathClock);
  const offset = ((door ?? 0) * 700) / 3800;
  const style = useAnimatedStyle(() => {
    const k = clock ? (1 - Math.cos(2 * Math.PI * (clock.value + offset))) / 2 : 0;
    return {
      transform: [
        ...(door == null ? [] : [{ translateY: -4 * k }]),
        { scaleX: 1 + 0.014 * k },
        { scaleY: 1 - 0.024 * k },
        { rotate: 1.4 * k + 'deg' },
      ],
    };
  });
  return (
    <Reanimated.View
      pointerEvents="none"
      style={[{ transformOrigin: door == null ? '50% 89%' : '50% 91%' }, style]}
    >
      {children}
    </Reanimated.View>
  );
}
// The scarf and candle sprites have 680px of artwork on a 1024px canvas.
// The other four have 900px. Each pair shares the same 62px bottom inset.
function calmSide(name: string, height: number) {
  const visible = name === 'Reed' || name === 'Root' ? 680 : 900;
  return (height * 1024) / visible;
}
export function PromptMonster({ name }: { name: string }) {
  const side = calmSide(name, 96);
  return (
    <View pointerEvents="none" style={{ width: 112, height: 112, alignItems: 'center' }}>
      <View style={{ position: 'absolute', bottom: 8 - (side * 62) / 1024 }}>
        <Creature name={name} size={side} />
      </View>
    </View>
  );
}
export function LobbyMonster({ name, size, index }: { name: string; size: number; index: number }) {
  const side = calmSide(name, size * 0.59);
  const shadow = size * 0.306;
  return (
    <>
      <Svg
        pointerEvents="none"
        width={size * 0.55}
        height={size * 0.06}
        viewBox="0 0 110 12"
        style={{ position: 'absolute', bottom: shadow - size * 0.03 }}
      >
        <Ellipse cx={55} cy={6} rx={55} ry={6} fill={berry.dock} fillOpacity={0.13} />
      </Svg>
      <View pointerEvents="none" style={{ position: 'absolute', bottom: shadow - (side * 62) / 1024 + 1 }}>
        <Creature name={name} size={side} door={index} />
      </View>
    </>
  );
}
export function Creature({
  name,
  size,
  door,
  thumbnail,
}: {
  name: string;
  size: number;
  door?: number;
  thumbnail?: boolean;
}) {
  const art = <Image source={sprites[name][0]} contentFit="contain" style={{ width: size, height: size }} />;
  return thumbnail ? art : <BreathingArt door={door}>{art}</BreathingArt>;
}
function Sparks({ progress }: { progress: Animated.Value }) {
  return (
    <Animated.View
      style={{
        position: 'absolute',
        width: 180,
        height: 180,
        opacity: progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 0] }),
        transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1.55] }) }],
      }}
    >
      <Svg width={180} height={180}>
        {Array.from({ length: 18 }, (_, i) => (
          <Path
            key={i}
            x={90 + Math.cos((i * Math.PI) / 9) * (84 - (i % 3) * 9)}
            y={90 + Math.sin((i * Math.PI) / 9) * (84 - (i % 3) * 9)}
            fill={['#fff7d6', '#ff9d9f', '#ffda73', '#b2f5eb'][i % 4]}
            d="M0 -8L2 -2L5 0L2 2L0 8L-2 2L-5 0L-2 -2Z"
          />
        ))}
      </Svg>
    </Animated.View>
  );
}
export function Field({
  name,
  enabled,
  done,
  weak = false,
  onHit,
}: {
  name: string;
  enabled: boolean;
  done: boolean;
  weak?: boolean;
  onHit: () => boolean;
}) {
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [area, setArea] = useState({ width: 0, height: 0 });
  const target = useMemo(() => tameTarget(area.width, area.height), [area.width, area.height]);
  const [morph] = useState(() => new Animated.Value(0)),
    [burst] = useState(() => new Animated.Value(1));
  const shrink = useSharedValue(weak ? 0.75 : 1);
  useEffect(() => {
    const targetScale = weak ? 0.75 : 1;
    shrink.value =
      reduced || !focused || !foreground ? targetScale : withTiming(targetScale, { duration: 420 });
    return () => cancelAnimation(shrink);
  }, [weak, shrink, reduced, focused, foreground]);
  const impact = useSharedValue(0);
  const direction = useSharedValue({ x: 0, y: 0 });
  const locked = useRef(true);
  const active = enabled && focused && foreground && !done && !!target;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!focused || !foreground || done) {
      cancelAnimation(impact);
      impact.value = 0;
    }
    return () => cancelAnimation(impact);
  }, [focused, foreground, done, impact]);
  useEffect(() => {
    locked.current = true;
    if (reduced) {
      morph.setValue(done ? 0 : 1);
      locked.current = false;
      return;
    }
    const animation = Animated.sequence([
      tween(morph, 0.5, 360),
      Animated.parallel([
        tween(morph, done ? 0 : 1, 430),
        Animated.sequence([tween(burst, 0, 0), tween(burst, 1, 560)]),
      ]),
    ]);
    animation.start(({ finished }) => {
      if (finished) locked.current = false;
    });
    return () => animation.stop();
  }, [done, reduced, morph, burst]);
  function hit(dx: number, dy: number) {
    if (!active || locked.current || AppState.currentState !== 'active' || !onHit() || reduced) return;
    direction.value = { x: dx, y: dy };
    cancelAnimation(impact);
    impact.value = 0;
    impact.value = withSequence(
      withTiming(1, { duration: 44 }),
      withTiming(-0.36, { duration: 76 }),
      withTiming(0, { duration: 92 }),
    );
    burst.setValue(0);
    tween(burst, 1, 285).start();
  }
  const reaction = useAnimatedStyle(() => {
    const k = impact.value;
    const { x, y } = direction.value;
    const squash = (Math.abs(x) - Math.abs(y)) * k;
    return {
      transform: [
        { scale: shrink.value },
        { translateX: x * k * 11 },
        { translateY: y * k * 9 },
        { rotate: x * k * 7 + 'deg' },
        { scaleX: 1 - squash * 0.15 - k * 0.04 },
        { scaleY: 1 + squash * 0.15 - k * 0.04 },
      ],
    };
  });
  const size = Math.min(area.width, area.height);
  const scale = morph.interpolate({
    inputRange: [0, 0.22, 0.5, 0.82, 1],
    outputRange: [1, 1.07, 0.18, 1.12, 1],
  });
  return (
    <View
      collapsable={false}
      style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
      onLayout={(e) => setArea(e.nativeEvent.layout)}
    >
      <Stage size={size} weak={weak} />
      <Reanimated.View
        pointerEvents="none"
        style={[
          { width: size, height: size, transformOrigin: '50% 93%', opacity: weak ? 0.88 : 1 },
          reaction,
        ]}
      >
        {[0, 1].map((i) => (
          <Animated.View
            key={i}
            pointerEvents="none"
            style={{
              position: 'absolute',
              opacity: morph.interpolate({
                inputRange: [0.49, 0.51],
                outputRange: [1 - i, i],
                extrapolate: 'clamp',
              }),
              transform: [{ scale }],
            }}
          >
            <BreathingArt>
              <Image source={sprites[name][i]} contentFit="contain" style={{ width: size, height: size }} />
            </BreathingArt>
          </Animated.View>
        ))}
      </Reanimated.View>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
      >
        <Sparks progress={burst} />
      </View>
      <SwipeAttackLayer variant="comfort" enabled={active} target={target} onHit={hit} />
    </View>
  );
}
