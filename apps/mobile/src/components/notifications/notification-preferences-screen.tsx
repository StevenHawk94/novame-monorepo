import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NOTIFICATION_CATEGORIES, defaultNotificationPreferences, notificationTimeLabel, type NotificationPreferences } from '@novame/domain';
import { Pressable } from '@/components/ui/feedback-pressable';
import { checkNotificationPermission, requestNotificationPermission } from '@/lib/notification-settings';
import { getNotificationPreferences, reloadNotificationPreferences, saveNotificationPreferences, subscribeNotificationPreferences,
  syncNotificationPreferences,ensureNotificationDefaults } from '@/lib/notification-preferences';
import { sessionEpoch, sessionUserId } from '@/lib/session-lifecycle';
import {useAppViewport} from '@/lib/app-viewport';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
const ink = '#3E2115', cream = '#FFF7E7', rowHeight = 44;
function Check({ checked }: { checked: boolean }) {
  return <View style={[s.check, !checked && s.unchecked]}>{checked && <MaterialIcons name="check" size={23} color={cream}/>}</View>;
}
export function Wheel({ values, selected, onSelect, label }: { values: string[]; selected: number; onSelect: (n: number) => void; label: string }) {
  const ref = useRef<ScrollView>(null), dragging = useRef(false);
  const [preview,setPreview]=useState(selected);
  const selectOffset=(offset:number)=>onSelect(Math.max(0,Math.min(values.length-1,Math.round(offset/rowHeight))));
  useEffect(() => { if (!dragging.current) {setPreview(selected);ref.current?.scrollTo({ y: selected * rowHeight, animated: false });} }, [selected]);
  return <View style={{ flex: 1 }}><Text style={s.wheelLabel}>{label}</Text>
    {/* The bounded 12/60/2 rows are a picker, not another virtualized page. */}
    <ScrollView ref={ref} style={{ height: rowHeight * 3, flexGrow:0 }} contentContainerStyle={{ paddingVertical: rowHeight }}
      contentOffset={{x:0,y:selected*rowHeight}} snapToInterval={rowHeight} decelerationRate="fast" showsVerticalScrollIndicator={false} nestedScrollEnabled
      onScrollBeginDrag={() => { dragging.current = true; }}
      scrollEventThrottle={32} onScroll={e => {
        if(!dragging.current)return;
        const index=Math.max(0,Math.min(values.length-1,Math.round(e.nativeEvent.contentOffset.y/rowHeight)));
        setPreview(index);
      }}
      onScrollEndDrag={e=>{if(!e.nativeEvent.velocity?.y){dragging.current=false;selectOffset(e.nativeEvent.contentOffset.y);}}}
      onMomentumScrollEnd={e => { dragging.current = false; selectOffset(e.nativeEvent.contentOffset.y); }}>
      {values.map((item,index)=><Pressable key={item} onPress={() => { dragging.current=false;ref.current?.scrollTo({ y: index * rowHeight, animated: false }); onSelect(index); }}
        accessibilityLabel={`${label} ${item}`} accessibilityState={{ selected: preview === index }} style={s.wheelItem}>
        <Text maxFontSizeMultiplier={1.15} style={[s.wheelText, preview !== index && s.wheelMuted]}>{item}</Text></Pressable>)}</ScrollView></View>;
}
export function NotificationPreferencesScreen({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets(), snapshot = useSyncExternalStore(subscribeNotificationPreferences, getNotificationPreferences, getNotificationPreferences);
  const [draft, setDraft] = useState<NotificationPreferences>(() => snapshot?.preferences ?? defaultNotificationPreferences());
  const [error, setError] = useState(''), touched = useRef(false);
  useEffect(() => { void syncNotificationPreferences(); }, []);
  useEffect(() => { if (!touched.current && snapshot?.configured) setDraft(snapshot.preferences); }, [snapshot]);
  function change(next: NotificationPreferences) { touched.current = true; setDraft(next); }
  const all = NOTIFICATION_CATEGORIES.every(([key]) => draft.categories[key]), daily = draft.dailyReminder;
  const hour = (daily.hour % 12 || 12) - 1, pm = daily.hour >= 12;
  const time = (h = hour, m = daily.min, p = pm) => change({ ...draft, dailyReminder: { ...daily, hour: (h + 1) % 12 + (p ? 12 : 0), min: m } });
  const save = () => { try { saveNotificationPreferences(draft); onClose(); } catch { setError('Your preferences could not be saved on this device. Please try again.'); } };
  return <LinearGradient colors={['#351405', '#6A321C', '#351405']} style={{ flex: 1 }}>
    <ScrollView style={{flex:1}} contentContainerStyle={[s.page, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
      <View style={s.header}><Pressable onPress={onClose} accessibilityLabel="Back" style={s.back}><MaterialIcons name="chevron-left" size={34} color={cream}/></Pressable><Text maxFontSizeMultiplier={1.2} style={s.title}>Notifications</Text></View>
      <Text style={s.subtitle}>Choose what you’d like to hear about.</Text>
      <View style={s.panel}><View style={s.panelHeading}><Text style={s.heading}>Notify me about</Text>
        <Pressable accessibilityRole="checkbox" accessibilityLabel="Select all" accessibilityState={{ checked: all }} style={s.selectAll}
          onPress={() => change({ ...draft, categories: Object.fromEntries(NOTIFICATION_CATEGORIES.map(([key]) => [key, !all])) as NotificationPreferences['categories'] })}>
          <Text style={{ fontSize: 13, color: ink }}>Select all</Text><Check checked={all}/></Pressable></View>
        {NOTIFICATION_CATEGORIES.map(([key, label, icon]) => <Pressable key={key} style={s.category} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: draft.categories[key] }}
          onPress={() => change({ ...draft, categories: { ...draft.categories, [key]: !draft.categories[key] } })}>
          <Text style={s.icon}>{icon}</Text><Text style={s.categoryText}>{label}</Text><Check checked={draft.categories[key]}/></Pressable>)}
      </View>
      <View style={s.panel}><Pressable style={s.dailyHeading} accessibilityRole="checkbox" accessibilityLabel="Daily adventure reminder" accessibilityState={{ checked: daily.enabled }}
        onPress={() => change({ ...draft, dailyReminder: { ...daily, enabled: !daily.enabled } })}><Text style={[s.heading, { flex: 1 }]}>Daily adventure reminder</Text><Check checked={daily.enabled}/></Pressable>
        <Text style={s.description}>A little nudge to start your adventure.</Text>
        <View style={[s.timePanel, !daily.enabled && { opacity: .45 }]} pointerEvents={daily.enabled ? 'auto' : 'none'} accessibilityElementsHidden={!daily.enabled}>
          <View pointerEvents="none" style={s.timeSelection}/>
          <Wheel label="Hour" values={Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))} selected={hour} onSelect={h => time(h)}/>
          <Wheel label="Minute" values={Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))} selected={daily.min} onSelect={m => time(hour, m)}/>
          <Wheel label="AM / PM" values={['AM', 'PM']} selected={pm ? 1 : 0} onSelect={p => time(hour, daily.min, p === 1)}/>
        </View><Text style={s.timeSummary}>{daily.enabled ? `Every day at ${notificationTimeLabel(daily.hour, daily.min)}` : 'Daily reminder is off'}</Text></View>
      {snapshot?.conflict && <View style={s.panel}><Text style={s.description}>Preferences changed on another device. Review the latest settings before saving again.</Text><Pressable style={s.button}
        onPress={() => { touched.current = false; void reloadNotificationPreferences().catch(() => setError('Please reconnect and try again.')); }}><Text style={s.buttonText}>Review latest settings</Text></Pressable></View>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Pressable onPress={save} disabled={!!snapshot?.conflict} accessibilityRole="button" style={[s.button, s.save, snapshot?.conflict && { opacity: .5 }]}><Text style={s.buttonText}>Save preferences</Text></Pressable>
    </ScrollView></LinearGradient>;
}
/** Shared OS permission path; permission is never confused with account choices. */
export function NotificationSetup({ invitation = false, overlay = false, onClose, onPreferences, initialError = '' }: {
  invitation?: boolean; overlay?: boolean; onClose: () => void; onPreferences?: () => boolean | void; initialError?: string;
}) {
  const {height}=useAppViewport(),insets=useSafeAreaInsets();
  const [phase, setPhase] = useState<'ask' | 'checking' | 'settings' | 'preferences'>(invitation ? 'ask' : 'checking');
  const [error, setError] = useState(initialError), mounted = useRef(true), waitingSettings = useRef(false), lock = useRef(false);
  const scope = useRef({ owner: sessionUserId(), epoch: sessionEpoch() }).current;
  const completed = useRef(false), preferencesCallback = useRef(onPreferences);
  preferencesCallback.current = onPreferences;
  const valid = () => mounted.current && scope.owner === sessionUserId() && scope.epoch === sessionEpoch();
  async function enable() {
    if (lock.current) return; lock.current = true; setPhase('checking'); setError('');
    try {
      const current = await checkNotificationPermission();
      if (!valid()) return;
      const permission = current === 'undetermined' ? await requestNotificationPermission() : current;
      if(valid()&&permission==='granted')ensureNotificationDefaults();
      if (valid()) setPhase(permission === 'granted' ? 'preferences' : 'settings');
    } catch { if (valid()) { setPhase('settings'); setError('Could not check notification permission. Please try again.'); } }
    finally { lock.current = false; }
  }
  useEffect(() => {
    mounted.current = true; if (!invitation) void enable();
    const sub = AppState.addEventListener('change', value => { if (value === 'active' && waitingSettings.current) { waitingSettings.current = false; void enable(); } });
    return () => { mounted.current = false; sub.remove(); };
  }, []);
  useEffect(() => {
    if (phase !== 'preferences' || !valid() || completed.current || !preferencesCallback.current) return;
    // The source must ACCEPT the handoff before this child is considered done.
    // A rejected/throwing navigation keeps a visible retry/Not Now, never an
    // empty fullscreen invitation with its source still locked underneath.
    try {
      if (preferencesCallback.current() !== false) { completed.current = true; return; }
    } catch { /* Recover in the same invitation; permission remains granted. */ }
    if (valid()) { setError('Couldn’t open notification preferences. Please try again.'); setPhase('ask'); }
  }, [phase]);
  // Menu has no custom pre-prompt, even for the first frame while checking.
  // Leave its existing page visible underneath the native OS permission dialog.
  if (phase === 'checking') return null;
  if (phase === 'preferences' && onPreferences) return null;
  if (phase === 'preferences') return <NotificationPreferencesScreen onClose={onClose}/>;
  const prompt = <View style={s.backdrop}><ScrollView bounces={false} showsVerticalScrollIndicator={false}
    style={{width:'100%',maxWidth:440,maxHeight:Math.max(160,height-insets.top-insets.bottom-32),flexGrow:0}}><View style={s.invitation}>
    <View style={s.bellBox}><MaterialIcons name="notifications" size={64} color="#FFC400"/><View style={s.badge}><Text style={s.badgeText}>1</Text></View></View>
    <Text style={s.inviteTitle}>{phase === 'settings' ? 'Notifications are off' : 'Never Miss a Moment of Love'}</Text>
    <Text style={s.inviteDescription}>{phase === 'settings' ? 'Allow notifications in your device settings, then choose what you’d like to hear about.' : 'We’ll only ping you for the sweet stuff: love from your partner, game invitations, and little surprises.'}</Text>
    {!!error && <Text style={s.description}>{error}</Text>}
    <Pressable onPress={() => {
      if (phase === 'settings') { waitingSettings.current = true; void Linking.openSettings().catch(() => { waitingSettings.current = false; setError('Please open your device settings to enable notifications.'); }); }
      else void enable();
    }} style={[s.button, s.enable]}><Text style={[s.buttonText, { color: cream }]}>{phase === 'settings' ? 'Open Settings' : 'Turn On Notifications'}</Text></Pressable>
    <Pressable onPress={onClose} style={[s.button, s.later]}><Text style={s.buttonText}>Not Now</Text></Pressable>
  </View></ScrollView></View>;
  return overlay ? <ScreenOverlay visible onRequestClose={onClose}>{prompt}</ScreenOverlay> : prompt;
}
const s = StyleSheet.create({
  page: { paddingHorizontal: 14, alignSelf: 'center', width: '100%', maxWidth: 650, gap: 14 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 50 }, back: { position: 'absolute', left: 0, width: 44, height: 48, justifyContent: 'center' },
  title: { fontFamily: 'Inter_800ExtraBold', fontSize: 28, color: cream }, subtitle: { textAlign: 'center', color: '#E9DBC6', fontFamily: 'Inter_500Medium', fontSize: 15, marginBottom: 4 }, panel: { backgroundColor: cream, borderRadius: 20, padding: 16 }, panelHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 }, heading: { fontFamily: 'Inter_700Bold', fontSize: 18, color: ink, flexShrink: 1 }, selectAll: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  check: { width: 28, height: 28, borderRadius: 7, backgroundColor: '#858B62', alignItems: 'center', justifyContent: 'center' }, unchecked: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#92946F' }, category: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderColor: '#E8D6B5', paddingVertical: 12 }, icon: { fontSize: 29, width: 38, textAlign: 'center' }, categoryText: { flex: 1, color: ink, fontSize: 16, lineHeight: 23, fontFamily: 'Inter_700Bold' }, dailyHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }, description: { color: ink, fontSize: 15, lineHeight: 22 },
  timePanel: { marginTop: 14, borderRadius: 20, backgroundColor: '#E3E0C7', paddingTop: 12, paddingBottom: 8, flexDirection: 'row', overflow: 'hidden' }, timeSelection: { position: 'absolute', left: 8, right: 8, top: 78, height: rowHeight, borderRadius: 18, backgroundColor: '#F5F0DC' }, wheelLabel: { fontSize: 12, textAlign: 'center', height: 22, color: ink }, wheelItem: { height: rowHeight, justifyContent: 'center', alignItems: 'center' }, wheelText: { color: ink, fontSize: 26, fontFamily: 'Inter_700Bold' }, wheelMuted: { color: '#A69B82', fontSize: 22 }, timeSummary: { textAlign: 'center', marginTop: 12, fontSize: 14, color: ink },
  button: { minHeight: 52, borderRadius: 14, justifyContent: 'center', alignItems: 'center', padding: 12 }, buttonText: { color: ink, fontSize: 17, fontFamily: 'Inter_700Bold', textAlign: 'center' }, save: { backgroundColor: '#FFB079', borderRadius: 25 }, error: { color: '#FFF0D8', textAlign: 'center', fontSize: 14 }, backdrop: { flex: 1, backgroundColor: '#0009', justifyContent: 'center', alignItems: 'center', padding: 22 }, invitation: { backgroundColor: '#FFF5E8', borderRadius: 24, padding: 24, width: '100%', maxWidth: 440 },
  bellBox: { alignSelf: 'center', marginBottom: 16 }, bell: { fontSize: 56 }, badge: { position: 'absolute', right: 0, top: 2, backgroundColor: '#FF263D', borderRadius: 12, width: 23, height: 23, alignItems: 'center', justifyContent: 'center' }, badgeText: { color: 'white', fontFamily: 'Inter_700Bold', fontSize: 16 }, inviteTitle: { fontSize: 20, lineHeight: 27, fontFamily: 'Inter_700Bold', textAlign: 'center', color: '#111', marginBottom: 20 }, inviteDescription: { fontSize: 16, lineHeight: 24, color: '#111', textAlign: 'center', marginBottom: 28 }, enable: { backgroundColor: '#65301A', borderRadius: 10 }, later: { backgroundColor: '#FFD32D', borderRadius: 10, marginTop: 8 },
});
