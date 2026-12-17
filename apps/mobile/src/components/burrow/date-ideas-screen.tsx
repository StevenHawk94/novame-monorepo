import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { useIsFocused } from '@react-navigation/native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { AppState, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppViewport, useAppWindowGeometry } from '@/lib/app-viewport';
import { usePairEconomyAllowed } from '@/lib/burrow-store';
import { dismissToRetainedTab } from '@/lib/retained-tab-navigation';
import { Pressable } from '@/components/ui/feedback-pressable';
import { RoomCelebration } from './room-celebration';
import { CheckingResultOverlay } from './checking-result-overlay';
import {
  retryDatePicks, availableEarlier, celebrateDateResult, dateIdeasToDo, dateListPickingStatus, dateRoundId, loadDateRound, moveDateIdea, openDateIdeasRound, pickDateIdea, preparedDateRound,
  refreshDateIdeas, refreshDateList, seeDateResult, useDateIdeas, useDateIdeasPair, useDateIdeasPairing, useDateIdeasPartner,
  saveDateMode, visibleDateList, type DateMode, type DateCard, type DateRound,
} from '@/lib/date-ideas';

const brown = '#482715';
const gold = '#FFC44D';
const cream = '#FBF5EC';
const white = '#FFFEFE';
const ink = '#201108';
const listCardGap = 44;
const cardActionGap = 34;
const dateList = '/(main)/date-list' as Href;
const burrow = '/(main)/(tabs)/burrow' as const;
type CardContent = { text: string; position?: string; heart?: boolean };

function back(fallback: Href = burrow) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

function goToBurrow() {
  dismissToRetainedTab(burrow);
}

function openDateList() {
  router.dismissTo(dateList);
}

const heartPath = 'M12 21.35 10.55 20.03C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54Z';

function Calendar({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 32 32" accessible={false}>
    <Rect x={5} y={7} width={25} height={24} rx={4} fill="#FFBF00"/>
    <Rect x={2} y={4} width={25} height={24} rx={4} fill="#FFF1D7"/>
    <Path d="M9 3v5m10-5v5" stroke="#FFBF00" strokeWidth={3.6} strokeLinecap="round"/>
    <Path d={heartPath} transform="translate(6 10) scale(.7)" fill="#E94D29"/>
  </Svg>;
}

function DateIcon({name, size, color}: {name: 'left' | 'right' | 'swap'; size: number; color: string}) {
  const paths = {left:'M15.4 7.4 10.8 12l4.6 4.6L14 18l-6-6 6-6z',
    right:'m8.6 16.6 4.6-4.6-4.6-4.6L10 6l6 6-6 6z',
    swap:'M2 12L7 7V11H17V7L22 12L17 17V13H7V17Z'};
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}><Path d={paths[name]} fill={color}/></Svg>;
}

// The parent navigator already knows these insets before it pushes this route.
function usePageInsets() {
  const {top, right, bottom, left} = useSafeAreaInsets();
  return {paddingTop: top, paddingRight: right, paddingBottom: bottom, paddingLeft: left};
}

function Header({ list = false, onSwitch, onOpenList = openDateList }: { list?: boolean; onSwitch?: () => void; onOpenList?: () => void }) {
  return <View style={styles.header}>
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => back()} style={styles.back}>
      <DateIcon name="left" color={cream} size={32}/>
    </Pressable>
    {list ? <View style={styles.listTitle}><Calendar size={29}/><Text numberOfLines={1} adjustsFontSizeToFit style={styles.headerTitle}>Date List</Text></View> : null}
    {list ? (onSwitch ? <Pressable accessibilityRole="button" accessibilityLabel="Change relationship setting"
      onPress={onSwitch} style={styles.switchButton}><DateIcon name="swap" size={28} color={white}/></Pressable>
      : <View style={styles.headerSpacer}/>) :
      <Pressable accessibilityRole="button" accessibilityLabel="Date List" style={styles.listLink} onPress={onOpenList}>
        <Calendar size={36}/><Text style={styles.listLabel}>Date List</Text>
      </Pressable>}
  </View>;
}

function Button({ label, onPress, light = false, disabled = false, busy = false, standalone = false }: {
  label: string; onPress: () => void; light?: boolean; disabled?: boolean; busy?: boolean; standalone?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, standalone && styles.standaloneButton, light && styles.buttonLight, pressed && styles.buttonPressed, disabled && styles.disabled]}>
    <Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
}

function Card({ text, position, heart, graphic = false, height }: CardContent & { graphic?: boolean; height: number }) {
  const { width } = useAppViewport();
  const baseSize = Math.max(18, Math.min(29, width * .062, height * .075));
  const fontSize = text.length > 154 ? baseSize * .9 : baseSize;
  const heartSize = Math.min(36, height * .1);
  const heartGap = Math.min(12, height * .035);
  const decorationClearance = (heartSize * 42 / 36 + heartGap) * 2;
  const lines = Math.max(2, Math.floor((height - 20 - decorationClearance) / (fontSize * 1.25)));
  return <View style={styles.card} accessibilityElementsHidden={graphic} importantForAccessibility={graphic ? 'no-hide-descendants' : 'auto'}>
    <View style={styles.cardCenter}>
      <View style={styles.cardStatement}>
        {heart ? <View style={[styles.hearts, { width: heartSize * 49 / 36, height: heartSize * 42 / 36, marginBottom: heartGap }]}
          accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 49 42" accessible={false}>
            <Path d={heartPath} transform="translate(17 0) scale(1.33)" fill="#FFBF00"/>
            <Path d={heartPath} transform="translate(0 6) scale(1.5)" fill="#E94D29"/>
          </Svg>
        </View> : null}
        <Text accessibilityLabel={text} adjustsFontSizeToFit minimumFontScale={.55} numberOfLines={lines}
          style={[styles.cardText, { fontSize }]}>{text}</Text>
      </View>
    </View>
    {position ? <Text style={styles.position}>{position}</Text> : null}
  </View>;
}

function Stage({ front, preview, direction, finish, swipe }: {
  front: CardContent; preview?: CardContent; direction?: 1 | -1; finish?: () => void; swipe?: (direction: 1 | -1) => void;
}) {
  const { width, height } = useAppViewport();
  const insets = useSafeAreaInsets();
  // Reference card occupies 55.5% of a 9:19.5 screen. Keep the same frame
  // for both cards throughout a transition, independent of their copy.
  const cardHeight = Math.round(Math.max(124, Math.min(height * .555, height - insets.top - insets.bottom - 208, 600)));
  const progress = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!direction || !finish) { progress.value = 0; return; }
    if (reduced) { finish(); return; }
    progress.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) }, ended => {
      if (ended) runOnJS(finish)();
    });
  }, [direction, finish, progress, reduced]);
  const top = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, .65, 1], [1, 1, 0]),
    transform: [{ translateX: (direction ?? 1) * width * 1.16 * progress.value },
      { translateY: progress.value * 16 }, { rotateZ: `${(direction ?? 1) * progress.value * 14}deg` }],
  }));
  const rear = useAnimatedStyle(() => swipe ? {} : ({
    opacity: interpolate(progress.value, [0, .3, 1], [.65, 1, 1]),
    transform: [{ translateY: (1 - progress.value) * 9 }, { scale: .955 + progress.value * .045 }],
  }));
  const pan = Gesture.Pan().enabled(Boolean(swipe) && !direction).activeOffsetX([-8, 8]).failOffsetY([-16, 16])
    .onEnd(event => {
      const distance = Math.abs(event.translationX);
      if (swipe && distance > Math.abs(event.translationY) &&
          (distance >= 28 || (distance >= 12 && Math.abs(event.velocityX) >= 350))) {
        runOnJS(swipe)(event.translationX > 0 ? 1 : -1);
      }
    });
  const deck = <View style={styles.deck} collapsable={false}>
        {preview && !reduced ? <Animated.View key={preview.text + preview.position} pointerEvents="none" style={[styles.rearCard, rear]}>
          <Card {...preview} height={cardHeight} graphic/>
        </Animated.View> : null}
        <Animated.View style={[styles.frontCard, top]} pointerEvents={direction ? 'none' : 'auto'}>
          <Card {...front} height={cardHeight} graphic={Boolean(direction)}/>
        </Animated.View>
  </View>;
  return <View style={{ flex: 1, maxHeight: cardHeight }}>
    {swipe ? <GestureDetector gesture={pan}>{deck}</GestureDetector> : deck}
  </View>;
}

function Page({ list, onSwitch, onOpenList, title, above, children, footer, paged, overlay, result = false }: {
  list?: boolean; onSwitch?: () => void; onOpenList?: () => void; title?: string; above?: ReactNode; children: ReactNode; footer?: ReactNode; paged?: boolean; overlay?: ReactNode; result?: boolean;
}) {
  const { height } = useAppViewport();
  const behindCards = result && Platform?.OS === 'android';
  const leadHeight = Math.round(Math.max(96, Math.min(112, height * .105)));
  const padding = usePageInsets();
  return <View style={[styles.screen, padding]}>
    <Header list={list} onSwitch={onSwitch} onOpenList={onOpenList}/>
    <View style={[styles.lead, { height: leadHeight }, (list || paged) && styles.listLead]}>
      {above}
      {title ? <Text accessibilityRole="header" style={styles.title} numberOfLines={2}
        adjustsFontSizeToFit minimumFontScale={.65}>{title}</Text> : null}
    </View>
    <View style={[styles.page, styles.pageScroll]}>
      {behindCards ? <View style={{ flex: 1 }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: paged ? listCardGap : 0,
          left: -24, right: -24, overflow: 'hidden' }}>{overlay}</View>
        {children}
      </View> : children}
      {!!footer && <View style={[styles.footer, paged && styles.pagedFooter]}>{footer}</View>}
    </View>
    {!behindCards && overlay}
  </View>;
}

const pickLabel = (card: DateCard, index: number, count: number): CardContent => ({ text: card.body, position: `${index + 1}/${count}` });
function Gallery({ cards, heart = true }: { cards: DateCard[]; heart?: boolean }) {
  const [index, setIndex] = useState(0);
  const [transition, setTransition] = useState<{ next: number; direction: 1 | -1 } | null>(null);
  const active = Math.min(index, cards.length - 1);
  const finish = useCallback(() => {
    if (transition) setIndex(transition.next);
    setTransition(null);
  }, [transition]);
  const browse = useCallback((direction: 1 | -1) => {
    const next = active - direction;
    if (next >= 0 && next < cards.length) setTransition(value => value ?? { next, direction });
  }, [active, cards.length]);
  if (active < 0) return null;
  const next = transition && cards[transition.next] ? { ...pickLabel(cards[transition.next], transition.next, cards.length), heart } : undefined;
  return <>
    <Stage key={cards[active].id} front={{ ...pickLabel(cards[active], active, cards.length), heart }} preview={next}
      direction={transition?.direction} finish={finish} swipe={cards.length > 1 ? browse : undefined}/>
    {cards.length > 1 ? <View style={styles.listPager}><BrowseControls label="idea" previous={active > 0} next={active + 1 < cards.length}
      onPrevious={() => browse(1)} onNext={() => browse(-1)}/></View> : null}
  </>;
}

function BrowseControls({ label, previous, next, onPrevious, onNext }: {
  label: string; previous: boolean; next: boolean; onPrevious: () => void; onNext: () => void;
}) {
  return <View style={styles.browse}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${label}`} accessibilityState={{ disabled: !previous }}
      disabled={!previous} style={[styles.browseControl, !previous && styles.disabled]} onPress={onPrevious}>
      <DateIcon name="left" size={27} color={cream}/>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Next ${label}`} accessibilityState={{ disabled: !next }}
      disabled={!next} style={[styles.browseControl, !next && styles.disabled]} onPress={onNext}>
      <DateIcon name="right" size={27} color={cream}/>
    </Pressable>
  </View>;
}

function ModePicker({ pair, initial, revision, editing, pending, conflict }: {
  pair: string; initial: DateMode | null; revision: number; editing: boolean; pending: boolean; conflict: boolean;
}) {
  const [draft, setChoice] = useState<DateMode | null>(null);
  const choice = draft ?? initial;
  const [failed, setFailed] = useState(false);
  const confirm = () => {
    if (!choice || pending) return;
    if (editing && choice === initial) { back(dateList); return; }
    try {
      if (!saveDateMode(pair, choice, revision)) { setFailed(true); return; }
      if (editing) back(dateList);
    } catch { setFailed(true); }
  };
  const padding = usePageInsets();
  return <View style={[styles.screen, padding]}>
    <Header/>
    <View style={styles.modeChoices}>
      <Text accessibilityRole="header" style={styles.title}>Do you two get to see each other often, or is it a long-distance thing?</Text>
      {(['often', 'ldr'] as const).map(mode => <Pressable key={mode} accessibilityRole="radio"
        accessibilityState={{ checked: choice === mode, disabled: pending }} disabled={pending}
        style={[styles.modeChoice, choice === mode && styles.modeSelected]}
        onPress={() => { setChoice(mode); setFailed(false); }}>
        <Text style={styles.modeLabel}>{mode === 'often' ? 'See each other often' : 'Long distance'}</Text>
      </Pressable>)}
      {editing && <Text style={styles.note}>Changes apply to your next round together.</Text>}
      {failed && <Text style={styles.note}>Couldn’t save your choice. Please try again.</Text>}
      {conflict && <Text style={styles.note}>Your shared setting changed. Check the current choice.</Text>}
    </View>
    <View style={styles.modeActions}><Button label={editing ? 'Save' : 'Start'} disabled={!choice || pending} onPress={confirm}/></View>
  </View>;
}


export function DateIdeasScreen() {
  const params = useLocalSearchParams<{ roundId?: string; roomResult?: string; settings?: string }>();
  const direct = dateRoundId(params.roundId) ? params.roundId.toLowerCase() : undefined;
  const pair = useDateIdeasPair(), paired = useDateIdeasPairing(), partner = useDateIdeasPartner();
  const pairAllowed=usePairEconomyAllowed(pair);
  const focused = useIsFocused();
  const state = useDateIdeas(pair, focused, 12_000);
  const [selected, setSelected] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [directMissing, setDirectMissing] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const requested = !selected && direct && directMissing !== direct ? direct : undefined;
  const prepared = !requested ? preparedDateRound(state) : null;
  const [votedHere, setVotedHere] = useState(false);
  const [waitingFor, setWaitingFor] = useState<{scope:string; round:DateRound} | null>(null);
  useEffect(() => { if (!focused) setWaitingFor(null); }, [focused]);
  const historical = selected && selected !== 'today' ? selected : requested;
  const id = historical ?? prepared?.id ?? state?.today;
  const round = prepared && id === prepared.id ? prepared : id ? state?.rounds[id] : undefined;
  const shownResult = round?.settled ? round.id : null;
  const ordinary = !historical;
  const editing = params.settings === 'edit';
  const modeJob = state?.jobs.find(job => job.action === 'mode');
  const choosing = !requested && (editing || (!round && !modeJob && !state?.mode));
  // A room result follows the active deck at midnight. Only explicit links pin a historical round.
  const roomResult = shownResult !== null && params.roomResult === shownResult;
  const opensList = !choosing && ordinary && !roomResult && !votedHere && dateIdeasToDo(state);

  useEffect(() => {
    if (pair && focused) void refreshDateList(pair, false);
  }, [pair, focused, shownResult]);

  useEffect(() => { setSelected(null); setVotedHere(false); setDirectMissing(null); setLoadError(false); }, [pair, direct]);
  useEffect(() => {
    if (focused && opensList) openDateList();
  }, [focused, opensList]);
  useEffect(() => {
    if (!choosing && focused && pair && round && !round.id.startsWith('local:') && AppState.currentState === 'active') {
      try { openDateIdeasRound(pair, round.id); } catch { /* The unacknowledged deck keeps its badge. */ }
    }
  }, [choosing, focused, pair, round?.id]);
  useEffect(() => {
    if (!focused || !pair) return;
    let active = true;
    if (requested && !selected) void loadDateRound(pair, requested).then(result => {
      if (!active) return;
      if (result === 'missing') setDirectMissing(requested);
      if (result === 'retry') setLoadError(true);
    });
    else void refreshDateIdeas(pair).then(ok => { if (active) setLoadError(!ok); });
    const subscription = AppState.addEventListener('change', status => {
      if (status === 'active' && active && requested && !selected)
        void loadDateRound(pair, requested).then(result => {
          if (!active) return;
          if (result === 'missing') setDirectMissing(requested);
          setLoadError(result === 'retry');
        });
    });
    return () => { active = false; subscription.remove(); };
  }, [pair, focused, requested, retry, selected]);

  if(pairAllowed===false && !round?.mine && !round?.settled)return <Page title="Date Ideas" footer={<Button label="Back to Burrow" onPress={goToBurrow}/>}>
    <Stage front={{text:'These accounts use different purchase environments. Shared picks are unavailable for this pair.'}}/></Page>;
  if (choosing && pair && state && (editing || !modeJob)) {
    return <ModePicker key={pair} pair={pair} initial={modeJob?.mode ?? state.mode ?? null}
      revision={state.revision ?? 0} pending={Boolean(modeJob)} editing={editing} conflict={Boolean(state.modeConflict)}/>;
  }
  if (!round || !pair || !state) return <Page title="Date Ideas"
    footer={paired === false ? <Button label="Connect with your partner" onPress={() => router.push('/(main)/pair-partner' as Href)}/> :
      loadError ? <Button label="Try again" onPress={() => { setLoadError(false); setRetry(value => value + 1); }}/> : null}>
    <Stage front={{ text: paired === false ? 'Pick ideas for your next date together.' :
      loadError ? 'Date Ideas couldn’t load right now.' : requested ? 'Opening your shared round…' : 'Pick ideas for your next date together.' }}/>
  </Page>;

  const earlier = availableEarlier(state).filter(item => item.id !== round.id && (item.settled ? !item.seen : true));
  const extra = historical && round.id !== state.today && state.today ? <Button light label="Today’s ideas" onPress={() => setSelected('today')}/> :
    state.picksChanged ? <Text style={styles.note}>Your shared cards changed. Pick again on this round.</Text> :
    earlier.length > 0 ? <ScrollView horizontal directionalLockEnabled alwaysBounceVertical={false} style={styles.earlier} contentContainerStyle={styles.earlierLinks} showsHorizontalScrollIndicator={false}>{earlier.map(item => <Pressable accessibilityRole="button"
      style={styles.earlierLink} key={item.id} onPress={() => setSelected(item.id)}>
      <Text style={styles.earlierText}>{item.settled ? 'See earlier results' : 'Open earlier ideas'} · {item.day}</Text>
    </Pressable>)}</ScrollView> : null;
  return <Round key={`${pair}:${round.id}`} pair={pair} round={round} partner={partner}
    picked={state.preparedPicks?.deck === round.id ? state.preparedPicks.votes.length : state.drafts[round.id]?.length ?? 0} problem={state.rejected[round.id]}
    expired={round.expired || (!round.settled && Date.now() + state.clockOffset >= Date.parse(round.expiresAt))}
    focused={focused} holdWaiting={!!waitingFor && waitingFor.scope === state.scope && (waitingFor.round.id === round.id ||
      (waitingFor.round.id.startsWith('local:') && waitingFor.round.cards.length === round.cards.length &&
       waitingFor.round.cards.every((card,i) => card.id === round.cards[i].id && card.body === round.cards[i].body)))}
    onVote={lastWithoutPartner => {
      setVotedHere(true);
      if (lastWithoutPartner) setWaitingFor({scope:state.scope, round});
    }} extra={extra}/>;
}

function Round({ pair, round, partner, picked, problem, expired, focused, holdWaiting, onVote, extra }: {
  pair: string; round: DateRound; partner: string; picked: number; problem?: string; expired: boolean; focused: boolean;
  holdWaiting: boolean; onVote: (lastWithoutPartner: boolean) => void; extra?: ReactNode;
}) {
  const [outgoing, setOutgoing] = useState<{ index: number; direction: 1 | -1 } | null>(null);
  const [showPartner, setShowPartner] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [confetti, setConfetti] = useState(false);
  const locked = useRef(false);
  const geometry = useAppWindowGeometry();
  const finish = useCallback(() => { setOutgoing(null); locked.current = false; }, []);
  const resultVisible = focused && round.settled && !holdWaiting && !outgoing;
  useEffect(() => {
    if (!resultVisible || round.seen) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (AppState.currentState !== 'active') return;
      timer = setTimeout(() => {
        if (AppState.currentState !== 'active') return;
        try {
          if (seeDateResult(pair, round.id)) {
            setConfetti(true);
            celebrateDateResult(pair, round.id, { x: geometry.nativeWidth / 2, y: geometry.nativeHeight / 2 });
          }
        } catch { /* The result stays unread. */ }
      }, 250);
    };
    schedule();
    const subscription = AppState.addEventListener('change', schedule);
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [pair, resultVisible, round.id, round.seen, geometry.nativeWidth, geometry.nativeHeight]);
  useEffect(() => {
    if (!focused) setConfetti(false);
  }, [focused]);
  const choose = useCallback((direction: 1 | -1) => {
    if (locked.current) return;
    locked.current = true;
    try {
      if (pickDateIdea(pair, round, picked, direction === 1)) {
        onVote(picked + 1 === round.cards.length && !round.partnerSubmitted);
        setSaveError(false);
        if (picked + 1 < round.cards.length) setOutgoing({ index: picked, direction });
        else locked.current = false;
        return;
      }
    } catch { setSaveError(true); }
    locked.current = false;
  }, [onVote, pair, picked, round]);
  // Only the settled receipt contains both users’ answers. If the partner has
  // already submitted, keep the final card in place until it can turn into the result.
  const receiptPending = !expired && !problem && !round.settled && !holdWaiting && round.partnerSubmitted &&
    (Boolean(round.mine) || picked === round.cards.length);
  const readyToVote = !holdWaiting && !round.mine && !round.settled && !expired && !problem && picked < round.cards.length;
  if (readyToVote || outgoing || receiptPending) {
    const index = outgoing?.index ?? (receiptPending ? round.cards.length - 1 : Math.min(picked, round.cards.length - 1));
    const current = round.cards[index];
    const behind = round.cards[index + 1];
    return <Page title="Would you two be up for this?"
      overlay={focused && receiptPending && <CheckingResultOverlay key={pair + ':' + round.id}/>} footer={<>
      <View style={styles.buttonRow}>
        <Button light label="Pass for now" disabled={Boolean(outgoing)} busy={receiptPending} onPress={() => choose(-1)}/>
        <Button label="I’m in 💗" disabled={Boolean(outgoing)} busy={receiptPending} onPress={() => choose(1)}/>
      </View>
      <Text style={styles.note}>{saveError ? 'Couldn’t save your pick. Try again.' : 'Date ideas you both say yes to will be added to your date list.'}</Text>
      {extra}
    </>}>
      <Stage key={current.id} front={pickLabel(current, index, round.cards.length)} preview={behind ? pickLabel(behind, index + 1, round.cards.length) : undefined}
        direction={outgoing?.direction} finish={finish}/>
    </Page>;
  }

  if (round.settled && !holdWaiting) {
    const other = round.partnerPicks ?? [];
    const common = round.cards.filter(card => round.mine?.includes(card.id) && other.includes(card.id));
    const bothPassed = !round.mine?.length && !other.length;
    const title = showPartner ? `${partner}’s picks` : common.length
      ? `${common.length} ${common.length === 1 ? 'idea' : 'ideas'} you’re both up for!`
      : bothPassed ? 'Nothing caught your vibe today' : 'Different picks today!';
    const copy = bothPassed ? 'You both passed on today’s ideas. A cozy do-nothing date counts too.'
      : 'Nothing you’re both up for this time. Let’s see what tomorrow brings!';
    const gallery = showPartner ? round.cards.filter(card => other.includes(card.id)) : common;
    const leaveResultForList = () => {
      // An explicit tap can precede the passive visibility timer.
      try { seeDateResult(pair, round.id); } catch { /* Preserve the unread result if local storage fails. */ }
      openDateList();
    };
    return <Page result title={title} onOpenList={leaveResultForList} paged={gallery.length > 1} overlay={confetti && <RoomCelebration theme="date-result" onComplete={() => setConfetti(false)}/>} footer={<>
      {showPartner ? <Button label="Back to results" onPress={() => setShowPartner(false)}/> :
        common.length ? <><Button label="Now make it a date!" onPress={leaveResultForList}/><Text style={styles.note}>Ideas saved to your date list!</Text></>
          : <Button label={other.length ? `Check ${partner}’s picks` : 'Back to Burrow'}
              onPress={other.length ? () => setShowPartner(true) : goToBurrow}/>}
      {bothPassed && <Text style={styles.note}>Come back for fresh ideas tomorrow</Text>}
      {extra}
    </>}>
      {gallery.length ? <Gallery key={showPartner ? 'partner' : 'matches'} cards={gallery}/> : <Stage front={{ text: copy }}/>}
    </Page>;
  }

  const closed = (!round.settled && expired) || problem === 'round_expired';
  const title = closed ? 'This round has ended' : problem && !round.mine ? 'Couldn’t submit these picks' : 'Your picks are in!';
  const copy = closed ? 'This round has closed. You can still pick today’s ideas.' : problem && !round.mine
    ? (problem==='economy_not_available'?'These picks are saved. Try again when your accounts can share rewards.':
      problem==='choices_already_submitted'?'This round already has picks from your account.':'These picks couldn’t be accepted for this round.') : `Once ${partner} finishes, we’ll reveal what you’re both up for.`;
  return <Page title={title} footer={<>
    {!closed&&!round.mine&&problem==='economy_not_available'&&<Button label="Retry saved picks" onPress={()=>retryDatePicks(pair,round.id)}/>}
    <Button label="Back to Burrow" onPress={goToBurrow}/>
    <Text style={styles.note}>Date ideas you both say yes to will be added to your date list.</Text>
    {extra}
  </>}><Stage front={{ text: copy }}/></Page>;
}

export function DateListScreen() {
  const [done, setDone] = useState(false);
  const [index, setIndex] = useState(0);
  const [issue, setIssue] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const pair = useDateIdeasPair(), focused = useIsFocused();
  const state = useDateIdeas(pair, focused);
  const pickingStatus = dateListPickingStatus(state);
  const { items, before, counts } = visibleDateList(state, done);
  const active = Math.max(0, Math.min(index, items.length - 1));
  const item = items[active];
  const cached = state?.lists[done ? 'done' : 'todo'];
  const [transition, setTransition] = useState<{ next: number; direction: 1 | -1 } | null>(null);
  useEffect(() => {
    if (pair && focused) void refreshDateList(pair, true);
  }, [pair, focused]);
  const finish = useCallback(() => {
    if (transition) setIndex(transition.next);
    setTransition(null);
  }, [transition]);

  useEffect(() => {
    if (!pair || !focused) return;
    let current = true;
    const refresh = () => {
      if (AppState.currentState !== 'active') return;
      void refreshDateList(pair, done).then(ok => { if (current && !ok) setIssue('Couldn’t refresh your date list.'); });
    };
    refresh();
    const subscription = AppState.addEventListener('change', status => { if (status === 'active') refresh(); });
    const interval = setInterval(refresh, 30_000);
    return () => { current = false; subscription.remove(); clearInterval(interval); };
  }, [pair, focused, done, retry]);

  useEffect(() => {
    if (pair && focused && before && items.length - active < 4) void refreshDateList(pair, done, true);
  }, [pair, focused, before, items.length, active, done]);

  const browse = useCallback((direction: 1 | -1) => {
    const next = active - direction;
    if (next >= 0 && next < items.length) setTransition(value => value ?? { next, direction });
    else if (pair && direction === -1 && before) {
      void refreshDateList(pair, done, true).then(ok => {
        if (ok) setIndex(next);
        else setIssue('Couldn’t load more ideas. Tap Next to retry.');
      });
    }
  }, [active, items.length, pair, before, done]);
  const toggle = (value: boolean) => {
    setDone(value); setIndex(0); setIssue(null); setTransition(null);
  };
  const move = () => {
    if (!pair || !item || transition) return;
    try {
      if (moveDateIdea(pair, item)) {
        setIndex(active);
        setIssue(null);
      }
    } catch { setIssue('Couldn’t save the change. Try again.'); }
  };
  const pending = item && state?.jobs.some(job => 'item' in job && job.item.id === item.id);
  const moveIssue = Object.entries(state?.rejected ?? {}).some(([id, code]) =>
    !state?.rounds[id] && ['idea_changed', 'idea_not_found', 'economy_not_available'].includes(code));
  const next = transition && items[transition.next];
  const count = done ? counts.done : counts.todo;
  const action = item ? <Button standalone label={done ? 'Reschedule (Add to To do Again)' : 'Mark as Done'}
    light={done} onPress={move} disabled={Boolean(pending || transition)}/> :
    !cached && issue ? <Button standalone label="Try again" onPress={() => { setIssue(null); setRetry(value => value + 1); }}/> : null;
  return <Page list onSwitch={pair && state?.revision !== undefined ? () => router.push({
    pathname: '/(main)/date-ideas', params: { settings: 'edit' },
  }) : undefined} above={<View style={styles.tabs}>
    {[false, true].map(value => <Pressable key={String(value)} accessibilityRole="tab" accessibilityState={{ selected: done === value }}
      onPress={() => toggle(value)} style={[styles.tab, done === value && styles.selectedTab]}>
      <Text style={styles.tabText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.7}>
        {value ? `Done: ${counts.done}` : `To do: ${counts.todo}`}
      </Text>
    </Pressable>)}
  </View>}>
    {item ? <Stage key={item.id} front={{ ...pickLabel(item, active, Math.max(items.length, count)), heart: true }}
        preview={next ? { ...pickLabel(next, transition.next, Math.max(items.length, count)), heart: true } : undefined}
        direction={transition?.direction} finish={finish} swipe={browse}/> :
      <Stage front={{ text: !pair ? 'Connect with your partner to start a date list.' : !cached ?
      (issue || 'Getting your date list ready…') : done ? 'Dates you finish together will appear here.' : 'Your shared date ideas will appear here.' }}/>}
    <View style={styles.listPager}>
      {items.length > 1 || before ? <BrowseControls label="date" previous={active > 0} next={active + 1 < items.length || !!before}
        onPrevious={() => browse(1)} onNext={() => browse(-1)}/> : null}
    </View>
    {done ? <View>{action}</View> : <View style={styles.listActions}>
      {action}
      {pickingStatus === 'picking' && <Button standalone light label="Continue picking" onPress={() => router.dismissTo('/(main)/date-ideas')}/>}
      {pickingStatus === 'sending' && <Text style={styles.note}>Your picks are saved on this phone.</Text>}
      {pickingStatus === 'waiting' && <Text style={styles.note}>Waiting for your partner’s picks.</Text>}
      {pickingStatus === 'no-match' && <Text style={styles.note}>No shared picks this round. New ideas tomorrow.</Text>}
      {pickingStatus === 'finished' && <Text style={styles.note}>Come back tomorrow for more new ideas</Text>}
    </View>}
    {state?.modeConflict && <Text style={styles.note}>Your shared setting changed. Reopen the setting to review it.</Text>}
    {(issue && cached) || moveIssue ? <Text style={[styles.note, styles.listIssue]}>
      {issue ?? 'A date changed on another device. The list will refresh.'}
    </Text> : null}
  </Page>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: brown },
  header: { minHeight: 61, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.17)', alignItems: 'center', justifyContent: 'center' },
  modeChoices: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 20, gap: 18 },
  modeChoice: { minHeight: 66, borderWidth: 4, borderColor: white, borderRadius: 17, backgroundColor: white,
    justifyContent: 'center', alignItems: 'center', padding: 8 },
  modeSelected: { borderColor: gold },
  modeLabel: { color: ink, fontWeight: '800', textAlign: 'center', fontSize: 19 },
  switchButton: { flexShrink: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerSpacer: { width: 44 },
  listTitle: { flexShrink: 1, alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'center' },
  headerTitle: { flexShrink: 1, color: white, fontSize: 21, fontWeight: '800' },
  listLink: { minWidth: 55, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  listLabel: { color: white, fontWeight: '700', fontSize: 12 },
  lead: { paddingHorizontal: 24, justifyContent: 'flex-end', paddingBottom: cardActionGap },
  listLead: { justifyContent: 'flex-end', paddingBottom: listCardGap },
  pageScroll: { flex: 1 },
  page: { paddingHorizontal: 24, paddingBottom: 20 },
  listActions: { gap: 10 },
  modeActions: { flexDirection: 'row', flexShrink: 0, paddingHorizontal: 24, paddingBottom: 48 },
  title: { color: white, fontSize: 23, fontWeight: '800', textAlign: 'center', paddingHorizontal: 4 },
  deck: { flex: 1 },
  card: { flex: 1, borderRadius: 18, borderWidth: 10, borderColor: '#FFBC3C', backgroundColor: white, overflow: 'hidden' },
  cardCenter: { flex: 1, paddingHorizontal: 20, paddingVertical: 23, alignItems: 'center', justifyContent: 'center' },
  cardStatement: { flexShrink: 1, maxWidth: '100%', alignItems: 'center' },
  cardText: { flexShrink: 1, textAlign: 'center', color: '#0D0A08', fontWeight: '800', maxWidth: 510 },
  frontCard: { flex: 1 },
  rearCard: { ...StyleSheet.absoluteFillObject },
  position: { position: 'absolute', bottom: 9, left: 0, right: 0, fontSize: 16, lineHeight: 20,
    textAlign: 'center', fontWeight: '800', color: '#555251' },
  footer: { gap: 10, marginTop: cardActionGap },
  buttonRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  button: { backgroundColor: gold, minHeight: 52, flexGrow: 1, flexBasis: 0,
    borderRadius: 15, paddingHorizontal: 9, paddingVertical: 10, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#D8872C', shadowOpacity: 1, shadowRadius: 0, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  standaloneButton: { flexBasis: 'auto', flexGrow: 0 },
  buttonLight: { backgroundColor: cream },
  buttonPressed: { transform: [{ translateY: 3 }, { scale: .98 }], shadowOpacity: 0,
    shadowOffset: { width: 0, height: 0 }, elevation: 0 },
  buttonText: { color: ink, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  disabled: { opacity: .58 },
  note: { color: cream, fontSize: 12, lineHeight: 16, textAlign: 'center', paddingHorizontal: 1 },
  hearts: { position: 'absolute', bottom: '100%', alignItems: 'flex-start', justifyContent: 'flex-end', alignSelf: 'center' },
  earlier: { maxHeight: 72, flexGrow: 0 },
  earlierLinks: { gap: 12 },
  earlierLink: { alignItems: 'center', minHeight: 28, justifyContent: 'center' },
  earlierText: { color: gold, textAlign: 'center', fontSize: 12, fontWeight: '700' },
  browse: { flexDirection: 'row', gap: 14, justifyContent: 'center', alignItems: 'center' },
  pagedFooter: { marginTop: 0 },
  listPager: { height: listCardGap, justifyContent: 'center' },
  listIssue: { marginTop: 10 },
  browseControl: { width: 48, height: listCardGap, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderRadius: 12, backgroundColor: cream, overflow: 'hidden' },
  tab: { flex: 1, height: 44, alignItems: 'center', padding: 6, justifyContent: 'center' },
  selectedTab: { backgroundColor: gold },
  tabText: { fontSize: 15, fontWeight: '800', color: ink },
});
