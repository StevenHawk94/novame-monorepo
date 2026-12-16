import { useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { usePathname, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBurrowSelector } from '@/lib/burrow-store';
import { pauseTame, syncTame, useTameInbox } from '@/lib/tame-together';
import { afterUiSettles } from '@/lib/ui-idle';
import { Pressable } from '@/components/ui/feedback-pressable';
import { touchBannerStyles as styles } from './live-touch-banner';

export function TameGate() {
  const s = useTameInbox(),
    pair = s?.pair,
    owner = s?.owner,
    session = s?.active;
  const day = useBurrowSelector((b) => b.data?.localDate),
    plus = useBurrowSelector((b) => b.data?.hasPlus);
  const pathname = usePathname(),
    { top } = useSafeAreaInsets();
  const previous = useRef<string | null>(null);
  const version = session?.unread ? pair + ':' + session.id + ':' + session.unread : '';
  const [banner, setBanner] = useState('');
  useEffect(() => {
    if (!pair) return;
    const cancel = afterUiSettles(() => syncTame(!s?.day), { delayMs: 1500 });
    const app = AppState.addEventListener('change', (v) => {
      if (v === 'active') syncTame();
      else {
        previous.current = null;
        setBanner('');
        pauseTame();
      }
    });
    return () => {
      cancel();
      app.remove();
      pauseTame();
      previous.current = null;
    };
  }, [pair, owner, plus, day]);
  useEffect(() => {
    if (!s?.day) return;
    if (pathname.endsWith('/tame-enemy')) setBanner('');
    if (previous.current !== null && version && previous.current !== version && !pathname.endsWith('/tame-enemy'))
      setBanner(version);
    previous.current = version;
  }, [version, s?.day, pathname]);
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(''), 5000);
    return () => clearTimeout(timer);
  }, [banner]);
  if (!version || s?.error || banner !== version || pathname.endsWith('/tame-enemy')) return null;
  return (
    <View pointerEvents="box-none" style={[styles.position, { top: top + 8 }]}>
      <Pressable
        style={styles.banner}
        onPress={() => {
          setBanner('');
          router.push('/(main)/tame-enemy');
        }}
      >
        <Text style={styles.copy}>
          {!session?.initiator && session?.phase !== 'chat'
            ? 'Your partner could use a little comfort.'
            : 'Your partner sent a message in Tame Together.'}
        </Text>
        <View style={styles.button}>
          <Text style={styles.buttonText}>Open</Text>
        </View>
      </Pressable>
    </View>
  );
}
