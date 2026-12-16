import { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, type LayoutRectangle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { beginMonsterSwipe, moveMonsterSwipe, monsterTrailPath, MONSTER_TRAIL_POINTS, type MonsterSwipe, type SwipePoint } from '@/lib/monster-swipe-model';
const AnimatedPath = Animated.createAnimatedComponent(Path), AnimatedCircle = Animated.createAnimatedComponent(Circle);
const SEGMENTS = Array.from({ length: MONSTER_TRAIL_POINTS - 1 }, (_, i) => i);
type Props = { enabled: boolean; target: LayoutRectangle | null; onHit: (dx: number, dy: number) => void; variant?: 'attack' | 'comfort' };
function TrailSegment({ points, index, white }: { white: boolean; points: SharedValue<SwipePoint[]>; index: number }) {
  const props = useAnimatedProps(() => {
    const a = points.value[index], b = points.value[index + 1], progress = (index + 1) / Math.max(1, points.value.length - 1);
    return { d: a && b ? `M ${a.x} ${a.y} L ${b.x} ${b.y}` : '', stroke: white || progress > .76 ? '#FFFFFF' : '#ff7a1a',
      strokeOpacity: a && b ? .12 + progress * .88 : 0, strokeWidth: 2 + progress * 9 };
  });
  return <AnimatedPath animatedProps={props} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
}
/** Stable SVG nodes: samples/trail/impact/expiry stay on UI; only valid hits
 * cross to the original page business guard. No React render per sample. */
export function SwipeAttackLayer({ enabled, target, onHit, variant = 'attack' }: Props) {
  const white = variant === 'comfort';
  const hitRef = useRef(onHit); hitRef.current = onHit;
  const dispatchHit = useCallback((dx: number, dy: number) => hitRef.current(dx, dy), []);
  const state = useSharedValue<MonsterSwipe | null>(null), points = useSharedValue<SwipePoint[]>([]);
  const impact = useSharedValue<SwipePoint | null>(null), impactOpacity = useSharedValue(0), opacity = useSharedValue(0);
  useEffect(() => () => { cancelAnimation(opacity); cancelAnimation(impactOpacity); }, [opacity, impactOpacity]);
  useEffect(() => {
    if (!enabled) { cancelAnimation(opacity); cancelAnimation(impactOpacity); opacity.value = 0; impactOpacity.value = 0; points.value = []; state.value = null; }
  }, [enabled, opacity, impactOpacity, points, state]);
  const gesture = useMemo(() => Gesture.Pan().enabled(enabled)
    .minDistance(1)
    .onBegin(event => {
      cancelAnimation(opacity); cancelAnimation(impactOpacity);
      state.value = beginMonsterSwipe(event.x, event.y, Date.now()); points.value = state.value.points;
      impact.value = null; impactOpacity.value = 0; opacity.value = 1;
    })
    .onUpdate(event => {
      if (!enabled || !state.value) return;
      const next = moveMonsterSwipe(state.value, event.x, event.y, event.velocityX, event.velocityY, Date.now(), target);
      state.value = next.state; points.value = next.state.points;
      if (next.hit) {
        impact.value = next.state.points[next.state.points.length - 1];
        cancelAnimation(impactOpacity); impactOpacity.value = 1;
        impactOpacity.value = withDelay(130, withTiming(0, { duration: 0 }));
        runOnJS(dispatchHit)(next.state.direction?.x ?? 0, next.state.direction?.y ?? 0);
      }
    })
    .onFinalize(() => {
      opacity.value = withTiming(0, { duration: 210 }, finished => {
        if (finished) { points.value = []; impact.value = null; state.value = null; }
      });
    }), [enabled, target, dispatchHit, state, points, impact, impactOpacity, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const trail = useAnimatedProps(() => ({ d: monsterTrailPath(points.value) }));
  const head = useAnimatedProps(() => {
    const p = points.value[points.value.length - 1]; return { cx: p?.x ?? 0, cy: p?.y ?? 0, opacity: p ? 1 : 0 };
  });
  const flash = useAnimatedProps(() => ({ cx: impact.value?.x ?? 0, cy: impact.value?.y ?? 0, opacity: impactOpacity.value }));
  return <GestureDetector gesture={gesture}><View collapsable={false} pointerEvents={enabled ? 'box-only' : 'none'}
    accessible={enabled} accessibilityRole="button" accessibilityLabel={white ? 'Swipe to comfort' : 'Attack the monster'}
    accessibilityHint={white ? 'Swipe back and forth across the monster to comfort your partner.' : 'Swipe back and forth across the monster to lower its negative power.'}
    onAccessibilityTap={() => { if (enabled) onHit(1, 0); }} style={[StyleSheet.absoluteFill, styles.layer]}>
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none"><Svg width="100%" height="100%">
      <AnimatedPath animatedProps={trail} fill="none" stroke={white ? '#FFFFFF' : '#ff5a1f'} strokeOpacity={white ? .18 : .34} strokeWidth={white ? 14 : 20} strokeLinecap="round" strokeLinejoin="round" />
      {SEGMENTS.map(index => <TrailSegment key={index} white={white} points={points} index={index} />)}
      <AnimatedCircle animatedProps={head} r={14} fill={white ? '#FFFFFF' : '#ff7a1a'} fillOpacity={.24} />
      <AnimatedCircle animatedProps={head} r={6} fill="#FFFFFF" fillOpacity={.94} />
      <AnimatedCircle animatedProps={flash} r={24} fill={white ? '#FFFFFF' : '#ff7a1a'} fillOpacity={.26} />
      <AnimatedCircle animatedProps={flash} r={12} fill="#FFFFFF" fillOpacity={.88} />
    </Svg></Animated.View>
  </View></GestureDetector>;
}
const styles = StyleSheet.create({ layer: { zIndex: 20, backgroundColor: 'transparent' } });
