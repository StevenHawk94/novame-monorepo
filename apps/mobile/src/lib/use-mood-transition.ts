import {useLayoutEffect, useMemo, useState} from 'react';
import {Animated} from 'react-native';
import {cancelAnimation, runOnJS, useSharedValue, withSequence, withTiming} from 'react-native-reanimated';
import {useJarReducedMotion} from './use-jar-reduced-motion';
import type {Emotion} from './emotion-palettes';

export function useMoodTransition(mood?: Emotion, at?: number) {
  const latest = useMemo(() => ({mood, at}), [mood, at]);
  const [paint, setPaint] = useState(latest);
  const [incoming, setIncoming] = useState<{ target: typeof latest; progress: Animated.Value } | null>(null);
  const rotation = useSharedValue(0);
  const reduced = useJarReducedMotion();
  const immediate = reduced || !mood;

  useLayoutEffect(() => {
    if (immediate) {
      setPaint(latest);
      setIncoming(null);
      return;
    }
    if (incoming || paint === latest) return;
    let active = true;
    const finish = () => {
      if (!active) return;
      if (paint.mood === latest.mood) setPaint(latest);
      else setIncoming({target: latest, progress: new Animated.Value(0)});
    };
    const beat = {duration: 97.5};
    rotation.value = withSequence(withTiming(-7, beat), withTiming(7, beat), withTiming(-3.85, beat),
      withTiming(0, beat, finished => { if (finished) runOnJS(finish)(); }));
    return () => { active = false; cancelAnimation(rotation); rotation.value = 0; };
  }, [latest, paint, incoming, immediate, rotation]);

  useLayoutEffect(() => {
    if (!incoming || immediate) return;
    let active = true;
    const fade = Animated.timing(incoming.progress, {toValue: 1, duration: 360, useNativeDriver: true});
    fade.start(({finished}) => {
      if (active && finished) { setPaint(incoming.target); setIncoming(null); }
    });
    return () => { active = false; fade.stop(); };
  }, [incoming, immediate]);

  const displayed = immediate ? latest : incoming?.target ?? paint;
  return {
    from: immediate ? mood : paint.mood,
    to: displayed.mood,
    displayAt: displayed.at,
    progress: immediate ? undefined : incoming?.progress,
    rotation,
  };
}
