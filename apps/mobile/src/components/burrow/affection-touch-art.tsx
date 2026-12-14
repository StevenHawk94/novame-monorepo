import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Animated, { cancelAnimation, Easing, useAnimatedProps, useFrameCallback, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { G, Path } from 'react-native-svg';
import { burningFlame, KISS_LIP_PATHS, SPICE_FLAMES, SPICE_HEART_D } from '@/lib/affection-touch-art';

const FlamePath = Animated.createAnimatedComponent(Path);
function Flame({ layer, time, heat }: { layer: typeof SPICE_FLAMES[number]; time: SharedValue<number>; heat: SharedValue<number> }) {
  const props = useAnimatedProps(() => ({ d: burningFlame(layer.contour, time.value, heat.value, layer.phase) }));
  return <FlamePath fill={layer.fill} animatedProps={props}/>;
}

/** Three fixed native paths and one UI clock. No WebView/filter/snapshot,
 * per-frame React/JS work, or changes to the parent interaction controller. */
export function SpiceFire({ taps }: { taps: number }) {
  const lit = taps >= 10;
  const focused = useIsFocused(), initialReduced = useReducedMotion();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [reduced, setReduced] = useState(initialReduced);
  const time = useSharedValue(0), heat = useSharedValue(0);
  const tick = useCallback((frame: { timeSincePreviousFrame: number | null }) => {
    'worklet';
    time.value += Math.max(0, Math.min(60, frame.timeSincePreviousFrame ?? 0)) / 1000;
  }, [time]);
  const ticker = useFrameCallback(tick, false);
  useEffect(() => {
    const app = AppState.addEventListener('change', state => {
      if (state !== 'active') ticker.setActive(false);
      setForeground(state === 'active');
    });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { app.remove(); motion.remove(); ticker.setActive(false); cancelAnimation(heat); };
  }, [ticker, heat]);
  useEffect(() => {
    const active = lit && focused && foreground && !reduced;
    ticker.setActive(active);
    if (!active) { cancelAnimation(heat); heat.value = 0; }
    if (!lit || reduced) time.value = 0;
    return () => ticker.setActive(false);
  }, [lit, focused, foreground, reduced, ticker, heat, time]);
  useEffect(() => {
    cancelAnimation(heat);
    if (lit && focused && foreground && !reduced) {
      heat.value = 1;
      heat.value = withTiming(0, { duration: 560, easing: Easing.linear });
    } else heat.value = 0;
  }, [lit, focused, foreground, reduced, heat]);
  // Normalize the original HTML geometry into the existing 300×250 stage.
  // Keep room for the parent's unchanged 1.16× size and 1.18× tap pulse.
  return <G transform="translate(32.24 -6.2) scale(.32)">
    {lit && SPICE_FLAMES.map((layer, index) => <Flame key={index} layer={layer} time={time} heat={heat}/>)}
    <Path d={SPICE_HEART_D} fill="#f3212e"/>
    {!lit && <Path d={SPICE_HEART_D} fill="#ff8cb8" opacity={1-taps/10}/>}
  </G>;
}

export function KissLips() {
  // Preserve the existing growth curve and transparent side margins.
  return <G transform="translate(37.5 5) scale(.75)" fill="#e53935">
    {KISS_LIP_PATHS.map((d, index) => <Path key={index} d={d}/>)}
  </G>;
}
