import {useEffect, useState} from 'react';
import {AccessibilityInfo} from 'react-native';
import {useReducedMotion} from 'react-native-reanimated';

export function useJarReducedMotion() {
  const initial = useReducedMotion();
  const [reduced, setReduced] = useState(initial);
  useEffect(() => {
    // The Reanimated hook reports the setting at launch. Reconcile on mount
    // and observe subsequent changes, including a return from Settings.
    let awaitingInitial = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      awaitingInitial = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (awaitingInitial) setReduced(value);
    }, () => {});
    return () => { awaitingInitial = false; subscription.remove(); };
  }, []);
  return reduced;
}
