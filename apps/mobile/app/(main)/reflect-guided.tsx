import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardDismissView } from '@/components/ui/keyboard-dismiss-view';
import { MaterialIcons } from '@expo/vector-icons';
import { AdventureRulesDialog } from '@/components/burrow/adventure-entry';
import { Pressable } from '@/components/ui/feedback-pressable';
import {useAppViewport as useWindowDimensions} from '@/lib/app-viewport';
import { useReflectExitGuard } from '@/lib/use-reflect-exit-guard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { TAP_YOUR_DAY_QUESTIONS, TAP_YOUR_DAY_VERSION, MAX_TAP_YOUR_DAY_SELECTIONS, type TapYourDayChoice, type CustomTapItem } from '@novame/engine';
import { useCustomTapItems } from '@/lib/custom-tap-items';
import { CustomTapItemSheet } from '@/components/main/custom-tap-item-sheet';
import { customTapGroupsForQuestion } from '@/lib/custom-tap-catalog';

import {
  SELECTION_UNAVAILABLE_MESSAGE,
  type ReflectError,
} from '@/lib/reflect-api';
import { haptics } from '@/lib/haptics';
import { ReflectCelebration } from '@/components/main/reflect-celebration';
import { ADVENTURE_LOG_BACKGROUND } from '@/lib/burrow-surface';
import { warmTapDayIcons } from '@/components/ui/tap-day-icon';
import { MoodPicker } from '@/components/burrow/mood-picker';
import type { Emotion } from '@/lib/emotion-palettes';
import { chooseEmotion } from '@/lib/emotion-jar';
import { pickJournalPhoto, keepJournalPhoto, releaseJournalDraft, type JournalPhotoDraft, type JournalPhotoPreview } from '@/lib/journal-photos';
import { TAP_GRID_PADDING, TAP_ITEM_GAP, TapYourDayItem, tapItemGridMetrics } from '@/components/main/tap-your-day-item';
import { RC, ReflectStepButton, ReflectTopBar } from '@/components/main/reflect-shared';
import { useBurrowSnapshot } from '@/lib/burrow-store';
import { prefetchAdventureRewards } from '@/lib/adventure-prefetch';
import {useAdventureTeamPrefetch} from '@/lib/use-adventure-team-prefetch';
import { AndroidCompactText as Text, AndroidCompactTextInput as TextInput } from '@/components/ui/android-compact-typography';
import { getAdaptiveFrameMetrics } from '@/components/layout/adaptive-app-frame';
import { AdventureRecordCompletion } from '@/components/burrow/adventure-record-completion';
import { keepBurrowTextDraft, readBurrowTextDraft } from '@/lib/burrow-text-drafts';
import { sessionEpoch, sessionUserId } from '@/lib/session-lifecycle';
import { queueAdventureJournal } from '@/lib/adventure-journal-jobs';
import { AdventureStageTransition } from '@/components/burrow/adventure-stage-transition';
import { AdventureReveal } from '@/components/burrow/adventure-reveal';

const INITIAL_DAY_GROUPS = 3;
const MAX_CHARS = 5000;
type Phase = 'mood' | 'steps' | 'note' | 'result';
type DayChoice = TapYourDayChoice & Partial<CustomTapItem>;

const eventQuestions = TAP_YOUR_DAY_QUESTIONS.filter(q=>q.kind!=='feeling');
export default function ReflectGuidedScreen() {
  const {data:burrow}=useBurrowSnapshot();
  useEffect(() => { prefetchAdventureRewards(burrow?.adventureCollection?.enabled); }, [burrow?.adventureCollection?.enabled]);
  const draftScope = useRef(`${sessionUserId()}:adventure-tap`).current;
  const draftTarget = useRef(new Date().toDateString()).current;
  const epoch = useRef(sessionEpoch());
  const [restored] = useState(() => {
    try {
      const saved = readBurrowTextDraft(draftScope, draftTarget);
      const value = JSON.parse(saved?.body || '{}');
      return { shared: value.shared !== false };
    } catch { return { shared: true }; }
  });
  // Preserve the privacy of an existing draft without exposing a sharing control.
  const shareToPartner = restored.shared;
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height, fontScale } = useWindowDimensions();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('mood');
  useAdventureTeamPrefetch(phase !== 'result');
  const [mood,setMood]=useState<Emotion>();
  const [photo,setPhoto]=useState<JournalPhotoDraft|null>(null);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [photoError,setPhotoError]=useState('');
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  useEffect(()=>()=>{if(photo)releaseJournalDraft(photo.uri);},[photo]);
  const direction = useRef<'forward' | 'back'>('forward');
  const custom = useCustomTapItems();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<Map<string, DayChoice>>(() => new Map());
  const [note, setNote] = useState('');
  const [journalJobId, setJournalJobId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingPhoto,setPendingPhoto] = useState<JournalPhotoPreview | null>(null);
  const photoLock = useRef(false);
  const [error, setError] = useState<ReflectError | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const submitLock = useRef(false);
  useReflectExitGuard(submitting, 'Your day is being saved. Please wait a moment.');

  const selectedList = useMemo(() => [...selected.values()], [selected]);
  const groups = useMemo(() => eventQuestions.flatMap(q => customTapGroupsForQuestion(q, custom.items).map(g=>({...g,title:g.title || q.title,question:q}))), [custom.items]);
  useEffect(() => {
    if (phase !== 'mood') return;
    const ids = groups.slice(0, INITIAL_DAY_GROUPS).flatMap(group => group.choices.map(choice => choice.itemId));
    void warmTapDayIcons(ids);
  }, [groups, phase]);
  // The root has 18dp horizontal padding on each side. Compute the content
  // width before the first paint instead of waiting for gridCard.onLayout.
  // Waiting produced one visible Android frame containing only empty white
  // cards; iOS happened to hide that frame behind its transition animation.
  const gridWidth = Math.max(1, getAdaptiveFrameMetrics(windowWidth, height).width - 36);
  const { cellWidth } = tapItemGridMetrics(gridWidth, fontScale);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setToast(null);
  }, [phase]);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  function isSelected(choice: DayChoice) {
    const current = selected.get(choice.itemId);
    return current?.label === choice.label && !!current?.custom === !!choice.custom;
  }
  function toggle(choice: DayChoice) {
    void haptics.light();
    const prior = selected.get(choice.itemId);
    const removing = prior?.label === choice.label && !!prior?.custom === !!choice.custom;
    if (!removing && selected.size >= MAX_TAP_YOUR_DAY_SELECTIONS) {
      setToast(`You can select up to ${MAX_TAP_YOUR_DAY_SELECTIONS} items.`);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 1800);
      return;
    }
    setSelected((current) => {
      const next = new Map(current);
      const prior = next.get(choice.itemId);
      if (prior?.label === choice.label && !!prior?.custom === !!choice.custom) next.delete(choice.itemId);
      else next.set(choice.itemId, choice);
      return next;
    });
    setToast(removing ? `${choice.label} removed` : choice.label);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1000);
  }
  function onBack() {
    if (submitting) return;
    direction.current = 'back';
    if (phase === 'note') setPhase('steps');
    else if (phase === 'steps') setPhase('mood');
    else router.back();
  }
  function onNext() {
    direction.current = 'forward';
    void haptics.light();
    setPhase('note');
  }
  async function selectPhoto(source: 'camera' | 'library') {
    if (photoLock.current || submitLock.current) return;
    photoLock.current = true;
    setPhotoBusy(true);
    setPhotoError('');
    Keyboard.dismiss();
    const current = () => mounted.current && epoch.current === sessionEpoch();
    try {
      const draft = await pickJournalPhoto(source, picked => { if (current()) setPendingPhoto(picked); });
      if (draft) {
        if (current()) setPhoto(draft);
        else releaseJournalDraft(draft.uri);
      }
    } catch (e) {
      if (current()) setPhotoError(e instanceof Error && e.message === 'camera_permission'
        ? 'Allow camera access in Settings to take a photo.'
        : 'Couldn’t open this photo. Please try again.');
    } finally {
      photoLock.current = false;
      if (current()) { setPendingPhoto(null); setPhotoBusy(false); }
    }
  }
  const displayedPhoto = pendingPhoto ?? photo;
  async function onSubmit() {
    if (submitLock.current || photoLock.current || !mood || epoch.current !== sessionEpoch()) return;
    submitLock.current=true;
    setSubmitting(true);
    try {
      if(photo) await keepJournalPhoto(photo);
      if(!mounted.current || epoch.current!==sessionEpoch()) return;
      const local = keepBurrowTextDraft(draftScope, draftTarget, JSON.stringify({ note, mood:mood.name, photoId:photo?.id, choices: selectedList,
        shared: shareToPartner, selectionVersion: TAP_YOUR_DAY_VERSION }));
      const id = queueAdventureJournal({ promptId: 9, body: note, mode: 'prompt',
        journalMood:mood.name, journalPhotoId:photo?.id, ...(photo?.captureDay?{journalCaptureDay:photo.captureDay}:{}), journalPair:burrow?.partner ? burrow.pairVersion??null : null,
        selectedItems: selectedList, selectionVersion: TAP_YOUR_DAY_VERSION,
        idempotencyKey: local.key, shareToPartner: !!burrow?.partner && shareToPartner },
        { scope: draftScope, target: draftTarget, key: local.key });
      submitLock.current = true; direction.current = 'forward'; Keyboard.dismiss(); setJournalJobId(id); setSubmitting(false); setPhase('result');
    } catch { submitLock.current=false; if (mounted.current) { setSubmitting(false); setError('network'); } }
  }

  return (
    <AdventureStageTransition stageKey={phase} direction={direction.current}>
    {phase === 'mood' ? <><MoodPicker adventure onBack={onBack}
      onSave={m=>{chooseEmotion(m.name);setMood(m);direction.current='forward';setPhase('steps');}}/><AdventureRulesDialog/></> : phase === 'result' && journalJobId ? <AdventureRecordCompletion jobId={journalJobId} /> :
    <View style={{ flex: 1, backgroundColor: ADVENTURE_LOG_BACKGROUND }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={phase !== 'result'}>
        <View style={[styles.root, { paddingTop: insets.top + 10 }]}>
          {phase === 'note' && <KeyboardDismissView style={StyleSheet.absoluteFill} />}
          {phase !== 'result' && <View pointerEvents="box-none" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ReflectTopBar onBack={onBack} />
            {phase === 'steps' && <Pressable accessibilityRole="button" accessibilityLabel="Add to Your Day"
              disabled={!custom.ready} style={styles.addButton} onPress={()=>setAdding(true)}>
              <Text style={styles.addLabel}>＋ Add</Text>
            </Pressable>}

          </View>}
          {phase === 'steps' ? (
            <View style={{ flex: 1 }}>
              <AdventureReveal enabled><Text style={styles.title}>What happened today?</Text></AdventureReveal>
              <FlatList data={groups} initialNumToRender={INITIAL_DAY_GROUPS} windowSize={4} contentContainerStyle={styles.sections}
                keyExtractor={g=>g.question.kind+g.title} renderItem={({item:section})=><View style={styles.section}>
                  <View style={styles.sectionPill}><Text style={styles.sectionTitle}>{section.title}</Text></View>
                  <View style={styles.gridCard}>{section.choices.map(choice=><TapYourDayItem key={choice.itemId}
                    choice={choice} width={cellWidth} selected={isSelected(choice)} onPress={()=>toggle(choice)}/>)}</View>
                </View>}/>
              <AdventureReveal enabled delay={300} style={[styles.stepsFooter, { paddingBottom: insets.bottom + 12 }]}>
                <Text style={[styles.hint, styles.passHint]}>You can skip if there is nothing to add on this page.</Text>
                <ReflectStepButton label="Next" onPress={onNext}/>
              </AdventureReveal>
              {toast !== null && <View pointerEvents="none" style={styles.toastWrap}><Text style={styles.toast}>{toast}</Text></View>}
            </View>
          ) : phase === 'note' ? (
            <View pointerEvents="box-none" style={{flex:1,paddingBottom:insets.bottom+12}}><ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.noteContent}>
              <AdventureReveal enabled><Text style={styles.noteTitle}>Anything worth remembering?</Text></AdventureReveal>
              <AdventureReveal enabled delay={180}>
              <TextInput
                style={[styles.input, { height: Math.max(180, Math.min(340, height * 0.38)) }]}
                placeholder="Add a note about your day (optional)" placeholderTextColor="#B7AEA6"
                value={note} onChangeText={(text) => { setNote(text.slice(0, MAX_CHARS)); }}
                editable={!submitting} multiline textAlignVertical="top" maxLength={MAX_CHARS}
              />
              </AdventureReveal>
              <Text style={styles.count}>{note.length} / {MAX_CHARS}</Text>
              <Text style={styles.photoHeading}>Add Photo</Text>
              {displayedPhoto && <View pointerEvents="box-none" style={[styles.photoFrame,{aspectRatio:displayedPhoto.width/displayedPhoto.height}]}>
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Image accessibilityLabel="Selected journal photo" source={{uri:displayedPhoto.uri}} style={StyleSheet.absoluteFill} resizeMode="contain"/>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Remove photo" disabled={photoBusy || submitting}
                  onPress={()=>{Keyboard.dismiss();setPhoto(null);}} hitSlop={8} style={styles.removePhoto}><MaterialIcons name="close" size={20} color="white"/></Pressable>
              </View>}
              <View style={styles.photoActions}>
                <Pressable accessibilityRole="button" accessibilityLabel="Take Photo" disabled={photoBusy || submitting} style={styles.photoAction} onPress={()=>void selectPhoto('camera')}>
                  <MaterialIcons name="photo-camera" size={24} color={RC.ink}/><Text style={styles.photoLabel}>Take Photo</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="From Library" disabled={photoBusy || submitting} style={styles.photoAction} onPress={()=>void selectPhoto('library')}>
                  <MaterialIcons name="image" size={24} color={RC.ink}/><Text style={styles.photoLabel}>From Library</Text>
                </Pressable>
              </View>
              {!!photoError&&<Text accessibilityRole="alert" style={styles.hint}>{photoError}</Text>}
              {!!error && <Text style={styles.errorText}>{error === 'selection_unavailable'
                ? SELECTION_UNAVAILABLE_MESSAGE
                : error === 'daily_adventure_used' ? 'Your adventure has started. Save a new day tomorrow.'
                : error === 'not_paired' ? 'Reconnect with your partner before saving.'
                : error === 'journal_kind_used' ? "You've already used Tap Your Day today. It will be available again tomorrow."
                : error === 'too_long' ? 'That’s a little long. Trim it under 5,000 characters.'
                  : 'Couldn’t save on this device. Please try again.'}</Text>}
            </ScrollView>
              <AdventureReveal enabled delay={300} style={{ marginTop: 20 }}>
                <ReflectStepButton label="Save" onPress={() => void onSubmit()} disabled={submitting || photoBusy} busy={submitting}/>
              </AdventureReveal>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
      {adding && <CustomTapItemSheet addedItems={custom.items} onClose={() => setAdding(false)} onSave={item => {
        custom.save(item);
        if (!selected.has(item.itemId) && selected.size >= MAX_TAP_YOUR_DAY_SELECTIONS) {
          setToast(`Saved. You can select up to ${MAX_TAP_YOUR_DAY_SELECTIONS} items per journal.`);
          if (toastTimer.current) clearTimeout(toastTimer.current);
          toastTimer.current = setTimeout(() => setToast(null), 2200);
          return;
        }
        setSelected(old => new Map(old).set(item.itemId, item));
      }} />}
      <ReflectCelebration active={phase === 'result'} />
    </View>}
    </AdventureStageTransition>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 18 },
  title: { fontSize: 22, fontFamily: 'Inter_800ExtraBold', color: '#FFFFFF', textAlign: 'center', marginBottom: 18 },
  sections: { paddingBottom: 18, gap: 22 },
  section: { gap: 14 },
  sectionPill: { alignSelf: 'center', backgroundColor: '#FFE266', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 20 },
  sectionTitle: { fontSize: 13, fontFamily: 'Inter_700Bold', color: '#493219', textAlign: 'center' },
  gridCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: TAP_GRID_PADDING, flexDirection: 'row', flexWrap: 'wrap', gap: TAP_ITEM_GAP },
  hint: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: '#FFFFFF', textAlign: 'center', marginVertical: 12, lineHeight: 19 },
  stepsFooter: { paddingTop: 2 },
  passHint: { marginTop: 2, marginBottom: 8 },
  toastWrap: { position: 'absolute', left: 12, right: 12, bottom: 112, alignItems: 'center' },
  toast: { backgroundColor: 'rgba(0,0,0,0.82)', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10, color: '#FFFFFF', fontSize: 15, fontFamily: 'Inter_700Bold', overflow: 'hidden' },
  noteContent: { flexGrow: 1 },
  noteTitle: { fontSize: 18, fontFamily: 'Inter_800ExtraBold', color: '#FFFFFF', marginBottom: 12 },
  input: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 18, fontSize: 16, fontFamily: 'Inter_400Regular', lineHeight: 24, color: '#2A2118' },
  count: { fontSize: 14, fontFamily: 'Inter_700Bold', color: '#FFFFFF', textAlign: 'right', marginTop: 6 },
  addButton:{minHeight:44,justifyContent:'center',borderRadius:18,paddingHorizontal:14,backgroundColor:'#C15E3D'},
  addLabel:{color:'white',fontWeight:'700'},
  photoHeading:{fontSize:18,fontWeight:'800',color:'white',marginTop:18,marginBottom:12},
  photoFrame:{width:'100%',marginBottom:12},
  removePhoto:{position:'absolute',right:5,top:5,width:30,height:30,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:'#CF240E'},
  photoActions:{flexDirection:'row',gap:10,marginBottom:10},
  photoAction:{flex:1,minHeight:46,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center',backgroundColor:'#FFF',borderRadius:12},
  photoLabel:{fontSize:14,fontWeight:'700',color:RC.ink},
  errorText: { fontSize: 13, fontFamily: 'Inter_600SemiBold', color: '#FFD9D9', marginTop: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
});
