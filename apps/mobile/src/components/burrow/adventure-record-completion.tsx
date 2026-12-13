import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, usePreventRemove } from '@react-navigation/native';
import { presentAdventureJournalReward, requestAdventureJournalStart, retryAdventureJournalJob, useAdventureJournalJob } from '@/lib/adventure-journal-jobs';
import { useAdventureStartPresentation } from '@/lib/use-adventure-start-presentation';
import { useAdventureTeamPrefetch } from '@/lib/use-adventure-team-prefetch';
import { ADVENTURE_LOG_BACKGROUND } from '@/lib/burrow-surface';
import { useAdventureBunnyVariant } from '@/lib/bunny-identity';
import { ReflectCelebration } from '@/components/main/reflect-celebration';
import { AdventureReveal } from './adventure-reveal';
import { openStartedAdventure } from '@/lib/adventure-navigation';
import { HORIZONTAL_EDGE_BACK_OPTIONS } from '@/lib/page-edge-gesture';
import { ADVENTURE_PROGRESS_ART } from '@/lib/adventure-progress-assets';

const READY_MAP = require('../../../assets/burrow-webp/adventure-page/map.webp');

export function AdventureReady({ onStart, onLoggedVisible, disabled = false, waiting = false, allowNavigation = false }: {
  onStart: () => void; onLoggedVisible?: () => void; disabled?: boolean; waiting?: boolean; allowNavigation?: boolean;
}) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const variant = useAdventureBunnyVariant();
  // This committed record must continue into Adventure, including restored
  // ready records. Do not carry the restriction into the ongoing page.
  usePreventRemove(focused && !allowNavigation, () => {});
  useLayoutEffect(() => {
    if (!focused) return;
    navigation.setOptions({ ...HORIZONTAL_EDGE_BACK_OPTIONS, gestureEnabled: false });
    return () => navigation.setOptions(HORIZONTAL_EDGE_BACK_OPTIONS);
  }, [navigation, focused]);
  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => !allowNavigation);
    return () => back.remove();
  }, [allowNavigation]));
  return <View style={s.ready}>
    <View style={s.message}>
      <View style={s.map} accessible accessibilityRole="image" accessibilityLabel="Treasure map with a trail from the burrow to a chest">
        <Image source={READY_MAP} contentFit="contain" style={StyleSheet.absoluteFillObject}/>
        {variant && <Image source={ADVENTURE_PROGRESS_ART[variant]} contentFit="contain" style={s.marker}/>}
      </View>
      <AdventureReveal onVisible={onLoggedVisible} style={s.badge}><Text style={s.badgeText}>Day Logged</Text></AdventureReveal>
      <AdventureReveal><Text accessibilityRole="header" style={s.title}>Your Bunny Found a Spot to Dig!</Text></AdventureReveal>
      <AdventureReveal delay={180}><Text style={s.description}>Your daily log held a clue to hidden treasure in the burrow. Ready to head out?</Text></AdventureReveal>
    </View>
    <AdventureReveal delay={300} style={{alignSelf:"stretch"}}><Pressable accessibilityRole="button"
      accessibilityState={{busy:waiting,disabled:disabled||waiting}}
      disabled={disabled||waiting} onPress={onStart} style={({pressed})=>[s.start,pressed&&!disabled&&!waiting&&{transform:[{translateY:4}],shadowOpacity:0,opacity:.9}]}>
      <Text style={s.startText}>Send Your Bunny</Text>
      {waiting&&<ActivityIndicator color="#74421C" style={s.spinner}/>}
    </Pressable></AdventureReveal>
  </View>;
}

/** The local journal receipt owns this screen. Upload completion never navigates. */
export function AdventureRecordCompletion({ jobId }: { jobId: string }) {
  const router = useRouter(), navigation = useNavigation(), insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const startPresentation = useAdventureStartPresentation(focused);
  useAdventureTeamPrefetch(!startPresentation.enter);
  const savedJob = useAdventureJournalJob(jobId);
  const navigationSent = useRef(false);
  const [localError, setLocalError] = useState(false);
  // Commit the removal-guard change before replace/dismiss, otherwise native
  // navigation would also block the one permitted Start Adventure action.
  useEffect(() => {
    if (!startPresentation.enter || !focused || navigationSent.current) return;
    navigationSent.current = true;
    openStartedAdventure(router, navigation.getState());
  }, [startPresentation.enter, focused, router, navigation]);
  function start() {
    setLocalError(false);
    startPresentation.start(decision => requestAdventureJournalStart(jobId, decision), () => setLocalError(true));
  }
  return <View style={s.root}>
    <ScrollView contentContainerStyle={[s.scroll, { paddingTop: insets.top + 12, paddingBottom: Math.max(16, insets.bottom + 4) }]}>
      <AdventureReady onStart={start} onLoggedVisible={()=>presentAdventureJournalReward(jobId)} disabled={startPresentation.enter}
        waiting={startPresentation.waiting} allowNavigation={startPresentation.enter} />
      {localError&&<Text accessibilityRole="alert" style={s.description}>Couldn’t save the start on this device. Please try again.</Text>}
      {savedJob?.blocked && <Pressable accessibilityRole="button" onPress={() => retryAdventureJournalJob(jobId)}>
        <Text accessibilityRole="alert" style={s.description}>Your day is saved on this device. Tap to retry syncing.</Text>
      </Pressable>}
    </ScrollView>
    <ReflectCelebration active />
  </View>;
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ADVENTURE_LOG_BACKGROUND },
  scroll: { flexGrow: 1, paddingHorizontal: 24 },
  ready: { flexGrow: 1, alignItems: 'center', backgroundColor: ADVENTURE_LOG_BACKGROUND },
  message: { flexGrow: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center',
    gap: 22, paddingTop: 16, paddingBottom: 64 },
  map: { width: '92%', maxWidth: 420, aspectRatio: 500 / 400 },
  // Coordinates include the transparent margins of the map and both 300px markers.
  marker: { position: 'absolute', left: '10.4%', top: '13.5%', width: '16%', aspectRatio: 1 },
  badge: { backgroundColor: '#FFC44A', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { color: '#613018', fontSize: 14, lineHeight: 18, fontWeight: '800' },
  title: { color: '#FFF', fontSize: 20, lineHeight: 25, fontWeight: '800', textAlign: 'center' },
  description: { color: '#FFF9EF', fontSize: 14, lineHeight: 18, textAlign: 'center', maxWidth: 320, paddingHorizontal: 8 },
  start: { alignSelf: 'stretch', backgroundColor: '#FFC44A', minHeight: 52, padding: 12, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center', shadowColor: '#A85C24', shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 1, shadowRadius: 0, elevation: 3 },
  startText: { color: '#553010', fontSize: 19, lineHeight: 24, fontWeight: '800', textAlign: 'center' },
  spinner: { position: 'absolute', right: 20, alignSelf: 'flex-end', top: '50%', marginTop: -10 },
});
