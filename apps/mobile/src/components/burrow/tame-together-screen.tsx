import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, Platform, ScrollView, StatusBar, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { router } from 'expo-router';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { isLoaded, loadAsync } from 'expo-font';
import { Pressable, Alert } from '@/components/ui/feedback-pressable';
import { useAppViewport } from '@/lib/app-viewport';
import { requirePartner } from '@/lib/partner-pairing';
import { usePageBackGesture } from '@/lib/use-page-back-gesture';
import { useBurrowSelector, burrowClock } from '@/lib/burrow-store';
import { burrowEconomicDay } from '@/lib/burrow-local-day';
import { useMonsterAttackSound } from '@/lib/use-monster-attack-sound';
import { haptics } from '@/lib/haptics';
import { PRESS_PASS_FONT, preparePressFont } from '@/lib/press-pass-font';
import {
  dismissTameError,
  hitMonster,
  sendTame,
  syncTame,
  transcript,
  useTame,
  useTamePair,
} from '@/lib/tame-together';
import {
  offering,
  createReplyDeck,
  nextScene,
  type TameCopy,
  endingMessage,
  project,
  type TameSession,
  type TameState,
} from '@/lib/tame-model';
import topics from '@/lib/tame-topics.json';
import { berry, tameBodyAsset, tameBodyFont, tameLayout } from '@/lib/tame-theme';
import copy from '@/lib/tame-copy.json';
import {
  BreathCycle,
  Creature,
  LobbyMonster,
  PromptMonster,
  EnergyFill,
  Field,
  Lights,
  Night,
  WaitingDots,
} from './tame-art';
import {
  Action,
  Avatar,
  Chat,
  ChatHistory,
  Sheet,
  failed,
  styles as st,
  cream,
  gold,
  ink,
} from './tame-chat';

type Topic = (typeof topics)[number];
const copyByCode: Record<string, TameCopy> = copy;
const topicFor = (id: string) => topics.find((t) => id.startsWith(t.code + '-'))!;
const back = () => (router.canGoBack() ? router.back() : router.replace('/(main)/(tabs)/burrow'));

function Choose({
  topic,
  history,
  onClose,
}: {
  topic: Topic;
  history: TameState['history'];
  onClose: () => void;
}) {
  return (
    <Sheet
      title={topic.name}
      close={onClose}
      art={<PromptMonster name={topic.key} />}
    >
      <ScrollView contentContainerStyle={{ gap: 16, padding: 6 }}>
        <Text style={st.body}>{topic.question}</Text>
        <Action
          label="Ask for Some Love"
          onPress={() => {
            if (requirePartner()) return;
            if (sendTame({ op: 'start', id: randomUUID(), scene: nextScene(topic.code, history) })) onClose();
            else failed();
          }}
        />
      </ScrollView>
    </Sheet>
  );
}
function Lobby({
  s,
  exhausted,
  available,
  help,
  setHelp,
  history,
  closeHistory,
}: {
  s: TameState | null;
  exhausted: 'free' | 'plus' | null;
  available: number;
  help: boolean;
  setHelp: (v: boolean) => void;
  history: boolean;
  closeHistory: () => void;
}) {
  const { width } = useAppViewport();
  const [prompt, setPrompt] = useState<Topic | null>(null);
  const [review, setReview] = useState<TameSession | null>(null);
  const { size, columnGap, rowGap, headingGap, titleSize } = tameLayout(width, available);
  useEffect(() => {
    if (exhausted) setPrompt(null);
  }, [exhausted]);
  function choose(topic: Topic) {
    if (requirePartner()) return;
    if (!s) {
      syncTame();
      return;
    }
    setPrompt(topic);
  }
  return (
    <>
      {exhausted ? (
        <ScrollView contentContainerStyle={[st.center, { flexGrow: 1, paddingHorizontal: 12, paddingVertical: 24 }]}>
          <Text accessibilityRole="header" style={[st.light, { fontSize: width < 360 ? 26 : 30, lineHeight: 37 }]}>
            {exhausted === 'plus' ? "You've tamed three monsters today!" : "You've tamed your monster today!"}
          </Text>
          <Text style={[st.body, { color: cream, marginTop: 12, marginBottom: 28 }]}>
            {exhausted === 'plus'
              ? 'Take a little break and come back tomorrow.'
              : 'Join Plus to tame more monsters.'}
          </Text>
          <View style={{ width: '100%', maxWidth: 320 }}>
            {exhausted === 'plus' ? (
              <Action label="Back to Burrow" onPress={back} />
            ) : (
              <Action label="Join Plus" onPress={() => router.push('/(main)/(modals)/subscription-paywall')} />
            )}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={[st.center, { flexGrow: 1, paddingVertical: 8, gap: headingGap }]}>
          <View style={st.center}>
            <View style={st.center}>
              <Lights width={Math.min(466, width - 32)} />
              <Text
                accessibilityRole="header"
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[
                  st.light,
                  { fontSize: titleSize, maxWidth: Math.min(406, width - 92) },
                ]}
              >
                What’s bothering you?
              </Text>
            </View>
            <Text style={[st.body, { color: cream, marginTop: 6 }]}>Pick a monster for your partner to tame.</Text>
          </View>
          <View
            style={{ width: 2 * size + columnGap, flexDirection: 'row', flexWrap: 'wrap', columnGap, rowGap }}
          >
            {topics.map((t, i) => (
              <Pressable
                key={t.code}
                onPress={() => choose(t)}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: size,
                  height: size,
                  borderRadius: 29,
                  backgroundColor: '#fffaf1e8',
                  borderWidth: 1.5,
                  borderColor: '#ffffff99',
                  boxShadow: pressed ? '0 1px #873f501e' : '0 4px 0 #873f501e, 0 8px 16px #903f4710',
                  transform: [{ translateY: pressed ? 3 : 0 }],
                })}
              >
                <LobbyMonster name={t.key} size={size} index={i} />
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[
                    st.label,
                    {
                      fontSize: Math.min(20, size * 0.101),
                      letterSpacing: -0.35,
                      maxWidth: '96%',
                      color: '#513344',
                      position: 'absolute',
                      bottom: '10%',
                    },
                  ]}
                >
                  {t.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
      {!exhausted && prompt && <Choose history={s?.history ?? []} topic={prompt} onClose={() => setPrompt(null)} />}
      {help && (
        <Sheet title="How to play" close={() => setHelp(false)}>
          <ScrollView contentContainerStyle={{ gap: 20 }}>
            {[
              ['Ask for some love', 'Choose what’s bothering you right now.'],
              [
                'Send the monster',
                'Your monster will visit your partner’s room and tell them how you’re feeling.',
              ],
              [
                'Sweet chat',
                'Your partner will send you a sweet message. You can keep chatting for as long as you like.',
              ],
              ['Feel better', 'When you’re ready, tap “I Feel Better” to let your partner tame the monster.'],
            ].map(([title, detail], i) => (
              <View key={title} style={[st.row, { alignItems: 'flex-start' }]}>
                <View style={[st.center, { backgroundColor: gold, borderRadius: 15, width: 30, height: 30 }]}>
                  <Text style={st.label}>{i + 1}</Text>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={st.section}>{title}</Text>
                  <Text style={st.detail}>{detail}</Text>
                </View>
              </View>
            ))}
            <Action label="Got it" onPress={() => setHelp(false)} />
          </ScrollView>
        </Sheet>
      )}
      {history && !review && (
        <Sheet title="History" close={closeHistory}>
          <ScrollView contentContainerStyle={{ gap: 9 }}>
            {!s?.history.length && <Text style={st.body}>Your completed check-ins will appear here.</Text>}
            {s?.history.map((h) => (
              <Pressable
                key={h.id}
                style={[st.row, { backgroundColor: topicFor(h.scene).color, padding: 10, borderRadius: 16 }]}
                onPress={() => {
                  const item = transcript(h.id);
                  if (!item) return;
                  setReview(item);
                  if (h.unread) sendTame({ op: 'seen', id: h.id, rev: h.rev });
                }}
              >
                <Creature name={topicFor(h.scene).key} size={44} thumbnail />
                <View style={{ flex: 1 }}>
                  <Text style={st.section}>
                    {topicFor(h.scene).name}
                    {h.unread ? ' •' : ''}
                  </Text>
                  <Text style={[st.detail, { fontSize: 14 }]}>{new Date(h.ended!).toLocaleDateString()}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={ink} />
              </Pressable>
            ))}
          </ScrollView>
        </Sheet>
      )}
      {review && <ChatHistory s={review} close={() => setReview(null)} />}
    </>
  );
}

function Offer({
  s,
  options,
  close,
  pick,
  partner,
  draft,
  change,
}: {
  s: TameSession;
  close: () => void;
  options: string[];
  pick: number;
  partner: string;
  draft: string;
  change: (index: number, text: string) => void;
}) {
  const own = useRef<ScrollView>(null);
  const submitted = useRef(false);
  const first = s.phase === 'waiting';
  const text = first && pick === -1 ? draft.trim() : options[pick];
  return (
    <Sheet title={first ? 'Almost Tamed!' : 'Send More Love'} close={close}>
      <ScrollView
        ref={own}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 9 }}
        onLayout={() => {
          if (pick < 0) own.current?.scrollToEnd();
        }}
      >
        {first && (
          <Text style={[st.body, { color: '#61566b', marginBottom: 6 }]}>
            {'Send ' + partner + ' a little love.'}
          </Text>
        )}
        {options.map((line, i) => (
          <Pressable
            key={line}
            accessibilityRole="radio"
            accessibilityState={{ checked: pick === i }}
            onPress={() => {
              Keyboard.dismiss();
              change(i, '');
            }}
            style={[
              st.row,
              {
                padding: 10,
                borderRadius: 16,
                borderWidth: 2,
                borderColor: pick === i ? '#378179' : 'transparent',
                backgroundColor: pick === i ? '#cbefed' : '#f2ece4',
              },
            ]}
          >
            <Ionicons
              name={pick === i ? 'checkmark-circle' : 'ellipse-outline'}
              size={20}
              color={pick === i ? '#378179' : '#bfb3aa'}
            />
            <Text style={[st.body, { flex: 1, lineHeight: 22, textAlign: 'left' }]}>
              {line}
            </Text>
          </Pressable>
        ))}
        {first && (
          <TextInput
            style={[
              st.input,
              {
                minHeight: 66,
                maxHeight: 110,
                borderWidth: 2,
                borderColor: '#ddced4',
                backgroundColor: 'white',
              },
            ]}
            multiline
            placeholder="Or write your own…"
            placeholderTextColor="#716c78"
            value={draft}
            maxLength={180}
            onFocus={() => change(-1, draft)}
            onChangeText={(t) => change(-1, t)}
          />
        )}
        <Action
          label="Send Love"
          sendIcon
          disabled={!text}
          onPress={() => {
            if (submitted.current) return;
            if (
              sendTame(
                first
                  ? { op: 'comfort', id: s.id, round: s.round, hits: 20, text }
                  : { op: 'chat', id: s.id, text },
              )
            ) {
              submitted.current = true;
              close();
            } else failed();
          }}
        />
      </ScrollView>
    </Sheet>
  );
}
function Team({
  s,
  hits,
  available,
  onDone,
}: {
  s: TameSession;
  hits: number;
  available: number;
  onDone: () => void;
}) {
  const partner = useBurrowSelector((b) => b.data?.partner?.display_name?.trim() || 'Your partner');
  const topic = topicFor(s.scene);
  const { bottom } = useSafeAreaInsets();
  const waiting = s.initiator && s.phase === 'waiting';
  const energy = 20 - hits;
  const swipe = offering(s),
    done = s.phase === 'done';
  const partnerTurn = s.phase === 'waiting' ? s.initiator : !s.initiator;
  const [ended, setEnded] = useState(false);
  const [invite, setInvite] = useState(false),
    [picker, setPicker] = useState<string[] | null>(null);
  const copyForTopic = copyByCode[topic.code];
  // Team is keyed by session id. Neither sync nor typing should redraw an open set.
  const [draw] = useState(() => createReplyDeck(copyForTopic, s.messages));
  const initial = useRef<string[] | null>(null);
  function openFirst() {
    initial.current ??= draw();
    setPicker(initial.current);
  }
  const [entering, setEntering] = useState(swipe && (hits === 0 || hits === 20));
  const [choice, change] = useState({ pick: 0, draft: '' });
  const attack = useMonsterAttackSound();
  const short = available < 590;
  const { width } = useAppViewport();
  const { hero, avatar, chatHeight, stageGap, dockGap } = tameLayout(width, available);
  usePageBackGesture(!swipe || hits === 20 || !!picker || invite);
  useEffect(() => {
    setInvite(false);
    setPicker(null);
    if (done || s.initiator) return;
    if (!swipe || !entering) return;
    const timer = setTimeout(() => {
      setEntering(false);
      if (hits === 0) setInvite(true);
      else if (hits === 20) openFirst();
    }, 950);
    return () => clearTimeout(timer);
  }, [swipe, done, s.initiator]);
  const sentReplies = s.initiator ? 0 : s.messages.filter((m) => !m.byA).length;
  useEffect(() => {
    change({ pick: 0, draft: '' });
  }, [sentReplies]);
  useEffect(() => {
    if (!done) {
      setEnded(false);
      return;
    }
    Keyboard.dismiss();
    void haptics.success();
    const timer = setTimeout(() => setEnded(true), 1350);
    return () => clearTimeout(timer);
  }, [done]);
  function openSuggestions() {
    Keyboard.dismiss();
    const next = draw();
    change({ pick: 0, draft: '' });
    setPicker(next);
  }
  function handleHit() {
    if (entering || !!picker || invite || !swipe || hits === 20) return false;
    const count = hitMonster(s.id, s.round);
    if (!count) return false;
    attack();
    if (count === 20) {
      void haptics.heavy();
      openFirst();
    } else void haptics.light();
    return true;
  }
  const title = partner + ' ' + topic.feeling + '.';
  const hint = done
    ? 'All settled'
    : waiting
      ? s.weakened
        ? 'Your monster is feeling calmer.'
        : 'Your ' + topic.monster + ' Monster is here.'
      : swipe
        ? !energy
          ? ''
          : energy <= 5
            ? 'Almost there!'
            : energy <= 10
              ? 'Keep going!'
              : 'Swipe to weaken the monster'
        : s.initiator
          ? 'Feeling a little better?'
          : 'Chat at their pace until they feel better.';
  const chat = (
    <Chat
      s={s}
      intro={
        <ScrollView
          contentContainerStyle={[
            st.center,
            { flexGrow: 1, paddingHorizontal: 6, gap: short ? 3 : 6, paddingVertical: 4 },
          ]}
        >
          <Text style={[st.status, short && { fontSize: 20, lineHeight: 25 }]}>
            {waiting ? (s.joined ? 'Your partner is here.' : 'Request sent!') : title}
          </Text>
          <Text style={[st.detail, { maxWidth: Math.max(280, width - 90), textAlign: 'center', color: cream }]}>
            {waiting
              ? s.joined
                ? 'Take a breath. You’re in this together.'
                : 'You’ve shared what’s on your mind. Take a little breather while you wait.'
              : topic.tip}
          </Text>
        </ScrollView>
      }
    />
  );
  if (done && ended)
    return (
      <ScrollView
        contentContainerStyle={[
          st.center,
          { flexGrow: 1, gap: 2 * stageGap + 6, paddingHorizontal: 10, paddingVertical: 20 },
        ]}
      >
        <View
          style={[
            st.center,
            { width: hero + 28, height: hero + 28, borderRadius: hero, backgroundColor: '#ffffff11' },
          ]}
        >
          <View
            style={[
              st.center,
              { width: hero, height: hero, borderRadius: hero, backgroundColor: '#ffffff22' },
            ]}
          >
            <Creature name={topic.key} size={hero * 0.98} />
          </View>
        </View>
        <View style={{ gap: 13 }}>
          <Text accessibilityRole="header" style={[st.light, { fontSize: 32, lineHeight: 39 }]}>
            Monster tamed!
          </Text>
          <Text style={[st.body, { color: cream, fontSize: 17, lineHeight: 25 }]}>
            {endingMessage(s, partner, copyForTopic)}
          </Text>
        </View>
        <View style={{ width: '100%' }}>
          <Action label="Back to Burrow" onPress={onDone} />
        </View>
      </ScrollView>
    );
  return (
    <View style={{ flex: 1, gap: stageGap, paddingVertical: 6 }}>
      <View style={{ height: chatHeight }}>{chat}</View>
      <View style={{ flex: 1 }} onTouchStart={swipe ? undefined : Keyboard.dismiss}>
        <Field
          name={topic.key}
          done={done}
          weak={isWeak(s, hits)}
          enabled={swipe && !entering && hits < 20 && !invite && !picker}
          onHit={handleHit}
        />
      </View>
      {swipe && !energy ? (
        <Pressable
          accessibilityRole="button"
          onPress={openFirst}
          style={[
            st.center,
            {
              alignSelf: 'center',
              borderRadius: 28,
              paddingHorizontal: 20,
              backgroundColor: gold,
              minHeight: 40,
            },
          ]}
        >
          <Text style={st.label}>Choose a Message</Text>
        </Pressable>
      ) : (
        <View
          style={{
            backgroundColor: '#49264b77',
            borderRadius: 18,
            paddingHorizontal: 10,
            paddingVertical: 4,
            alignSelf: 'center',
            maxWidth: '100%',
          }}
        >
          <Text style={[st.light, { fontSize: 14, lineHeight: 18 }]}>{hint}</Text>
        </View>
      )}
      <View
        style={{
          backgroundColor: berry.dock,
          marginBottom: -bottom - 10,
          paddingBottom: bottom + 10,
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          paddingTop: short ? 8 : 12,
          paddingHorizontal: 16,
          marginHorizontal: -16,
          gap: dockGap,
        }}
      >
        <View style={[st.row, st.center, { gap: 14 }]}>
          {[true, false].map((me) => {
            const active = !done && me !== partnerTurn;
            return (
              <View key={String(me)} style={[st.center, { width: '39%', gap: 3 }]}>
                <View
                  style={{
                    borderRadius: 50,
                    borderWidth: 3,
                    borderColor: active ? gold : '#ffffff55',
                    padding: 3,
                  }}
                >
                  <Avatar me={me} size={avatar} />
                </View>
                <Text numberOfLines={1} style={[st.light, { color: active ? gold : berry.chatText }]}>
                  {me ? 'You' : partner}
                </Text>
              </View>
            );
          })}
          <View style={{ position: 'absolute' }}>
            <Ionicons name="heart" size={27} color={berry.love} />
          </View>
        </View>
        {done ? (
          <View style={{ height: 48 }} />
        ) : waiting ? (
          <View
            style={[
              st.row,
              st.center,
              { backgroundColor: berry.deep, borderRadius: 16, minHeight: 48, paddingHorizontal: 10 },
            ]}
          >
            <WaitingDots />
            <Text style={[st.body, { color: cream, flexShrink: 1 }]}>
              {!s.joined
                ? 'Waiting for your partner'
                : s.weakened
                  ? 'Waiting for your partner’s message'
                  : 'Your partner is taming the monster'}
            </Text>
          </View>
        ) : swipe ? (
          <View
            style={[
              st.row,
              { minHeight: 48, backgroundColor: berry.deep, borderRadius: 17, paddingHorizontal: 13 },
            ]}
          >
            <Text style={[st.light, { fontSize: 14 }]}>Monster Energy</Text>
            <View
              accessibilityRole="progressbar"
              accessibilityLabel="Monster Energy"
              accessibilityValue={{ min: 0, max: 20, now: energy }}
              style={{
                flex: 1,
                height: 10,
                borderRadius: 8,
                backgroundColor: '#ffffff22',
                overflow: 'hidden',
              }}
            >
              <EnergyFill energy={energy} />
            </View>
            <Text
              style={[
                st.light,
                { fontSize: 14, minWidth: 49, textAlign: 'right', fontVariant: ['tabular-nums'] },
              ]}
            >
              {energy} / 20
            </Text>
          </View>
        ) : s.initiator ? (
          <View>
            <Action
              label="I Feel Better"
              onPress={() => {
                if (!sendTame({ op: 'resolve', id: s.id })) failed();
              }}
            />
          </View>
        ) : (
          <View>
            <Action label="Send More Love" onPress={openSuggestions} />
          </View>
        )}
      </View>
      {swipe && !hits && invite && (
        <Sheet title={title} close={() => setInvite(false)} art={<Avatar me={false} size={76} />}>
          <ScrollView contentContainerStyle={{ gap: 18, padding: 5 }}>
            <Text style={st.body}>Help tame the monster and {topic.action}.</Text>
            <Action label="Start" onPress={() => setInvite(false)} />
          </ScrollView>
        </Sheet>
      )}
      {!s.initiator && !done && (!swipe || !energy) && picker && (
        <Offer
          s={s}
          options={picker}
          partner={partner}
          close={() => setPicker(null)}
          {...choice}
          change={(pick, draft) => change({ pick, draft })}
        />
      )}
    </View>
  );
}

function isWeak(s: TameSession, hits: number) {
  return s.phase !== 'done' && (s.phase !== 'waiting' || (s.initiator ? !!s.weakened : hits === 20));
}

function Room({ requested }: { requested?: string }) {
  const state = useTame(),
    focused = useIsFocused(),
    safe = useSafeAreaInsets(),
    { height } = useAppViewport();
  const projected = state?.jobs.reduce(project, state.active);
  const [last, setLast] = useState(requested);
  const [ready, setReady] = useState(() => isLoaded(PRESS_PASS_FONT) && isLoaded(tameBodyFont));
  const [rules, showRules] = useState(false);
  const [history, showHistory] = useState(false);
  const available = height - safe.top - safe.bottom - 56;
  const pending = state?.history.find((r) => r.unread);
  const exhausted = useBurrowSelector<'free' | 'plus' | null>(({ data, receivedAt }) => {
    if (!data || !state?.day || state.used < (data.hasPlus ? 3 : 1)) return null;
    const now = Date.parse(data.serverNow) + Math.max(0, burrowClock() - receivedAt);
    if (state.day !== burrowEconomicDay(data, now)) return null;
    return data.hasPlus ? 'plus' : 'free';
  });
  // Reopening while resolve is still queued must not replay the completion screen.
  const current = exhausted && projected?.phase === 'done' && last !== projected.id ? null : projected;
  // Keep an explicit notification or the ending just reached in this room.
  // A normal exhausted entry leaves older unread endings available in History.
  const previous = last ?? (exhausted ? undefined : pending?.id);
  const review =
    !current && previous && state?.history.some((r) => r.id === previous) ? transcript(previous) : null;
  const s = current ?? review;
  useEffect(() => {
    if (s) {
      showHistory(false);
      showRules(false);
    }
  }, [s?.id]);
  const unread = state?.history.some((item) => item.unread > 0);
  const cold = !!state && !state.day && !s;
  const [retry, setRetry] = useState(false);
  useEffect(() => {
    if (!cold || retry) return;
    const timer = setTimeout(() => setRetry(true), 7000);
    return () => clearTimeout(timer);
  }, [cold, retry]);
  const blocked =
    state?.error && ['pair_changed', 'feature_disabled', 'economy_not_available'].includes(state.error);
  useEffect(() => {
    if (!ready)
      void Promise.allSettled([preparePressFont(), loadAsync(tameBodyFont, tameBodyAsset())])
        .then(() => setReady(true));
  }, [ready]);
  useEffect(() => {
    if (!focused) return;
    syncTame(!state?.day);
    const timer = setInterval(() => syncTame(), current ? 18000 : 45000);
    return () => clearInterval(timer);
  }, [focused, !!current]);
  useEffect(() => {
    if (!focused || !ready || blocked || !s) return;
    setLast(s.id);
    const seen = () => {
      if (s.unread && AppState.currentState === 'active') sendTame({ op: 'seen', id: s.id, rev: s.rev });
    };
    const frame = requestAnimationFrame(seen);
    const sub = AppState.addEventListener('change', (v) => {
      if (v === 'active') seen();
    });
    return () => {
      cancelAnimationFrame(frame);
      sub.remove();
    };
  }, [focused, ready, blocked, s?.id, s?.rev, s?.unread]);
  useEffect(() => {
    if (!focused || !state?.error || blocked) return;
    if (state.error === 'daily_limit' && exhausted) {
      dismissTameError();
      return;
    }
    Alert.alert(
      'Tame Together',
      state.error === 'daily_limit'
        ? 'Start another check-in tomorrow.'
        : 'This check-in has changed. Please try again.',
    );
    dismissTameError();
  }, [focused, state?.error, blocked, exhausted]);
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: berry.sky,
        paddingTop: safe.top + 4,
        paddingBottom: safe.bottom + 4,
      }}
    >
      {focused && Platform?.OS === 'android' && <StatusBar barStyle="light-content" />}
      <Night scene={!s ? 'choose' : s.phase === 'done' ? 'ending' : 'fight'} />
      <View style={{ flex: 1, width: '100%', maxWidth: 530, paddingHorizontal: 16, alignSelf: 'center' }}>
        <View style={[st.row, { height: 48 }]}>
          <Pressable style={st.circle} accessibilityLabel="Back" onPress={back}>
            <Ionicons name="chevron-back" size={23} color={cream} />
          </Pressable>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[st.light, { flex: 1, fontSize: 23 }]}
          >
            {s && !blocked && s.phase !== 'done' ? topicFor(s.scene).name : ''}
          </Text>
          {s ? (
            <View style={{ width: 40 }} />
          ) : (
            <>
              <Pressable
                style={st.circle}
                accessibilityRole="button"
                accessibilityLabel="How to play"
                onPress={() => showRules(true)}
              >
                <Ionicons name="help" color={cream} size={22} />
              </Pressable>
              <Pressable
                style={st.circle}
                accessibilityRole="button"
                accessibilityLabel="History"
                accessibilityHint={unread ? 'Unread check-ins' : undefined}
                onPress={() => {
                  showHistory(true);
                  syncTame(true);
                }}
              >
                <MaterialIcons name="history" size={26} color={cream} />
                {unread && (
                  <View
                    style={{
                      position: 'absolute',
                      right: 1,
                      top: 1,
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: '#ff706e',
                    }}
                  />
                )}
              </Pressable>
            </>
          )}
        </View>
        {ready &&
          (cold && !blocked ? (
            <View style={[st.center, { flex: 1 }]}>
              {retry ? (
                <View>
                  <Action
                    label="Try again"
                    onPress={() => {
                      setRetry(false);
                      syncTame(true);
                    }}
                  />
                </View>
              ) : (
                <ActivityIndicator size="large" color={cream} />
              )}
            </View>
          ) : blocked ? (
            <View style={[st.center, { flex: 1, gap: 14 }]}>
              <Text style={[st.body, { color: cream }]}>This check-in isn’t available right now.</Text>
              <View>
                <Action
                  label="Try again"
                  onPress={() => {
                    dismissTameError();
                    syncTame();
                  }}
                />
              </View>
            </View>
          ) : s ? (
            <BreathCycle inRoom weak={isWeak(s, state?.hits ?? 0)}>
              <Team key={s.id} s={s} hits={state?.hits ?? 0} available={available} onDone={back} />
            </BreathCycle>
          ) : (
            <BreathCycle inRoom={false}>
              <Lobby
                s={state}
                exhausted={exhausted}
                available={available}
                help={rules}
                setHelp={showRules}
                history={history}
                closeHistory={() => showHistory(false)}
              />
            </BreathCycle>
          ))}
      </View>
    </View>
  );
}
export function TameTogetherScreen({ pair, requested }: { pair?: string; requested?: string }) {
  const current = useTamePair();
  if (pair && pair !== current)
    return (
      <View style={[st.center, { backgroundColor: berry.sky, flex: 1 }]}>
        <Night scene="choose" />
        <View>
          <Action label="Back to the burrow" onPress={back} />
        </View>
      </View>
    );
  return <Room key={current ?? 'solo'} requested={requested} />;
}
