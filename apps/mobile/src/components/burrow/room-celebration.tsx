import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { ReflectCelebration } from '../main/reflect-celebration';

export function RoomCelebration({ theme, onComplete }: {
  theme: 'gift-sent' | 'date-result';
  onComplete: () => void;
}) {
  const reduced = useReducedMotion();
  const complete = useRef<(() => void) | undefined>(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    if (reduced) {
      complete.current?.();
      complete.current = undefined;
    }
  }, [reduced]);
  if (reduced) return null;
  const source = theme === 'gift-sent'
    ? require('../../../assets/animations/gift-sent-confetti.json')
    : require('../../../assets/animations/date-result-confetti.json');
  return <ReflectCelebration active source={source} onComplete={onComplete}/>;
}
