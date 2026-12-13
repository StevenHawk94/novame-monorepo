import { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppViewport } from '@/lib/app-viewport';

export const DoodleClock = memo(function DoodleClock({ active }: { active: boolean }) {
  const safe = useSafeAreaInsets();
  const { width, height } = useAppViewport();
  // Match the default iPhone lock screen proportions on a 390-point portrait screen.
  const scale = Math.min(width / 390, height / 650, 1.13);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const date = new Date();
      setNow(date);
      timer = setTimeout(refresh, 60_000 - date.getTime() % 60_000);
    }
    refresh();
    return () => clearTimeout(timer);
  }, [active]);

  const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const time = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  const inset = Math.max(safe.left, safe.right) + 12;
  return <View pointerEvents="none" style={[styles.clock, { top: safe.top + 47 * scale, left: inset, right: inset }]}>
    <Text style={[styles.text, { fontSize: 21 * scale, lineHeight: 26 * scale }]}
      numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>{date}</Text>
    <Text style={[styles.text, styles.time, { fontSize: 124 * scale, lineHeight: 130 * scale }]}
      numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>{time}</Text>
  </View>;
});

const styles = StyleSheet.create({
  clock: { position: 'absolute', alignItems: 'center' },
  text: { width: '100%', textAlign: 'center', color: '#fffaf5', textShadowColor: '#42192c4d',
    textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4, fontWeight: '600', includeFontPadding: false },
  time: { fontVariant: ['tabular-nums'] },
});
