import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, type NativeScrollEvent, type NativeSyntheticEvent, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, Alert } from '@/components/ui/feedback-pressable';
import { Ionicons } from '@expo/vector-icons';
import { AppModal } from '@/components/layout/app-modal';
import { UserAvatar } from '@/components/ui/user-avatar';
import { useBurrowSelector } from '@/lib/burrow-store';
import { PRESS_PASS_FONT as face } from '@/lib/press-pass-font';
import { sendTame } from '@/lib/tame-together';
import type { TameSession } from '@/lib/tame-model';
import { useAppViewport } from '@/lib/app-viewport';

import { berry, tameBodyFont } from '@/lib/tame-theme';
export const { ink, text: cream, gold } = berry;
const depth = 4;
export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  center: { justifyContent: 'center', alignItems: 'center' },
  label: { fontFamily: face, color: ink, fontSize: 16, textAlign: 'center' },
  title: { fontFamily: face, color: ink, fontSize: 26, lineHeight: 32, textAlign: 'center' },
  section: { fontFamily: face, color: ink, fontSize: 19, lineHeight: 24 },
  body: { fontFamily: tameBodyFont, color: ink, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  detail: { fontFamily: tameBodyFont, color: '#61566b', fontSize: 15, lineHeight: 21 },
  status: { fontFamily: face, color: gold, fontSize: 22, lineHeight: 27, textAlign: 'center' },
  light: { fontFamily: face, color: cream, fontSize: 15, textAlign: 'center' },
  button: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 17,
    backgroundColor: gold,
    minHeight: 48,
    paddingHorizontal: 14,
    // Reserve the outside shadow even at the end of a clipped ScrollView.
    marginBottom: depth,
    boxShadow: `0 ${depth}px 0 ${berry.edge}`,
    paddingVertical: 7,
  },
  pressed: { transform: [{ translateY: depth - 1 }], boxShadow: `0 1px 0 ${berry.edge}` },
  circle: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff18',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#ffffff39',
  },
  panel: {
    maxWidth: 456,
    width: '100%',
    maxHeight: '100%',
    borderRadius: 26,
    backgroundColor: berry.surface,
    padding: 16,
    borderBottomWidth: 5,
    borderColor: '#ddcdb9',
  },
  input: {
    fontFamily: tameBodyFont,
    color: ink,
    backgroundColor: '#fffbf3',
    fontSize: 16,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
export function Action({
  label,
  onPress,
  sendIcon = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  sendIcon?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pressed && !disabled && styles.pressed,
        disabled && { opacity: 0.55 },
      ]}
    >
      <View style={[styles.row, styles.center]}>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[styles.label, { flexShrink: 1, fontSize: 18, lineHeight: 24 }]}
        >
          {label}
        </Text>
        {sendIcon && <Ionicons name="paper-plane-outline" size={18} color={ink} />}
      </View>
    </Pressable>
  );
}
export function Sheet({
  children,
  close,
  title,
  art,
  dark = false,
  chatHeight,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
  art?: ReactNode;
  dark?: boolean;
  chatHeight?: number;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const { width } = useAppViewport();
  return (
    <AppModal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: '#391e377a' }}
      >
        <View
          style={[
            styles.center,
            { flex: 1, paddingHorizontal: 16 },
            chatHeight
              ? { marginTop: top + 8, marginBottom: bottom + 8 }
              : { paddingTop: top + 8, paddingBottom: bottom + 8 },
          ]}
        >
          <Pressable accessibilityLabel="Dismiss" style={StyleSheet.absoluteFill} onPress={close} />
          <View
            style={[
              styles.panel,
              chatHeight != null && { maxWidth: 488, flex: 1, maxHeight: chatHeight },
              dark && { backgroundColor: berry.panel, borderColor: berry.deep },
            ]}
          >
            {art && <View style={[styles.center, { marginBottom: 10 }]}>{art}</View>}
            <View style={[styles.row, { marginBottom: 10, minHeight: 40 }]}>
              <Text
                accessibilityRole="header"
                style={[
                  styles.title,
                  width < 360 && { fontSize: 23, lineHeight: 29 },
                  { flex: 1, paddingHorizontal: art ? 4 : 38, color: dark ? cream : ink },
                ]}
              >
                {title}
              </Text>
            </View>
            <Pressable
              accessibilityLabel="Close"
              onPress={close}
              style={[
                styles.circle,
                {
                  position: 'absolute',
                  top: 16,
                  right: 12,
                  zIndex: 1,
                  backgroundColor: dark ? '#ffffff22' : '#30294510',
                },
              ]}
            >
              <Text style={{ color: dark ? cream : ink, fontSize: 24 }}>×</Text>
            </Pressable>
            {children}
          </View>
        </View>
      </KeyboardAvoidingView>
    </AppModal>
  );
}
export function Avatar({ me, size }: { me: boolean; size: number }) {
  const person = useBurrowSelector((s) => (me ? s.data?.profile : s.data?.partner));
  return (
    <UserAvatar
      userId={person?.id}
      name={person?.display_name ?? (me ? 'You' : 'Partner')}
      avatarUrl={person?.avatar_url}
      isDefaultAvatar={person?.is_default_avatar}
      size={size}
    />
  );
}
export function failed() {
  Alert.alert('Please try again', 'Your message couldn’t be saved.');
}

function Lines({ s, full }: { s: TameSession; full: boolean }) {
  const ref = useRef<ScrollView>(null),
    bottom = useRef(true);
  const [latest, setLatest] = useState(false);
  const androidLive = !full && Platform?.OS === 'android';
  const frame = useRef<number | null>(null);
  const last = s.messages[s.messages.length - 1];
  const lastKey = useRef(last?.key);
  // A keyboard resize or an appended bubble can emit onScroll before the new layout.
  // Only an explicit drag should opt out of following incoming messages.
  const follow = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (bottom.current) ref.current?.scrollToEnd({ animated: false });
    });
  };
  useEffect(() => {
    if (!androidLive) return;
    if (last && last.key !== lastKey.current) {
      if (last.byA === s.initiator) bottom.current = true;
      setLatest(!bottom.current);
      if (bottom.current) follow();
    }
    lastKey.current = last?.key;
    return () => { if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, [androidLive, last?.key, last?.byA, s.initiator]);
  const trackPosition = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const n = e.nativeEvent;
    bottom.current = n.contentOffset.y + n.layoutMeasurement.height >= n.contentSize.height - 18;
    if (bottom.current) setLatest(false);
  };
  const jump = () => {
    bottom.current = true;
    setLatest(false);
    ref.current?.scrollToEnd({ animated: false });
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={ref}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 8, paddingVertical: 7 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={80}
        // History starts at the first message and never takes over the reader's scroll position.
        onLayout={full ? undefined : () => {
          if (bottom.current) androidLive ? follow() : jump();
        }}
        onContentSizeChange={full ? undefined : () => {
          if (bottom.current) androidLive ? follow() : jump();
          else if (!androidLive) setLatest(true);
        }}
        onScrollBeginDrag={androidLive ? () => { bottom.current = false; } : undefined}
        onScrollEndDrag={androidLive ? trackPosition : undefined}
        onMomentumScrollEnd={androidLive ? trackPosition : undefined}
        onScroll={full || androidLive ? undefined : trackPosition}
      >
        {s.messages.map((m) => {
          const me = s.initiator === m.byA;
          return (
            <View
              key={m.key}
              style={[styles.row, { alignItems: 'flex-end', flexDirection: me ? 'row-reverse' : 'row' }]}
            >
              <Avatar me={me} size={28} />
              <View
                style={{
                  maxWidth: '82%',
                  paddingHorizontal: 11,
                  paddingVertical: 8,
                  borderRadius: 16,
                  borderBottomLeftRadius: me ? 16 : 3,
                  borderBottomRightRadius: me ? 3 : 16,
                  backgroundColor: m.byA ? '#ffd6d1' : '#c5f0ec',
                }}
              >
                <Text style={[styles.body, { textAlign: 'left', lineHeight: 22 }]}>{m.text}</Text>
              </View>
            </View>
          );
        })}
      </ScrollView>
      {latest && (
        <Pressable
          onPress={jump}
          style={{
            position: 'absolute',
            right: 4,
            bottom: 4,
            borderRadius: 14,
            backgroundColor: gold,
            padding: 6,
          }}
        >
          <Text style={styles.label}>Latest ↓</Text>
        </Pressable>
      )}
    </View>
  );
}
export function ChatHistory({ s, close }: { s: TameSession; close: () => void }) {
  const { height } = useAppViewport();
  return (
    <Sheet title="Our chat" close={close} dark chatHeight={height * 0.7}>
      <Lines key={s.id} s={s} full />
    </Sheet>
  );
}

export function Chat({ s, intro }: { s: TameSession; intro?: ReactNode }) {
  const [draft, setDraft] = useState('');
  const input = useRef<TextInput>(null);
  const currentDraft = useRef('');
  function edit(text: string) {
    currentDraft.current = text;
    setDraft(text);
  }
  function submit() {
    const text = currentDraft.current.trim();
    if (!text) return;
    if (!sendTame({ op: 'chat', id: s.id, text })) return failed();
    // Reset the native selection along with the text, including after an iOS suggestion.
    edit('');
    input.current?.clear();
  }
  const live = s.phase !== 'done' && s.messages.length > 0;
  return (
    <View
      style={{
        flex: 1,
        padding: 9,
        backgroundColor: berry.panel,
        boxShadow: '0 4px 0 #542b362e',
        borderRadius: 22,
        borderWidth: 1,
        borderColor: '#ffffff33',
      }}
    >
      <View
        style={[
          styles.row,
          {
            minHeight: 38,
            paddingHorizontal: 14,
            marginHorizontal: -9,
            marginTop: -9,
            backgroundColor: '#10101322',
            borderTopLeftRadius: 21,
            borderTopRightRadius: 21,
          },
        ]}
      >
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={gold} />
        <Text accessibilityRole="header" style={[styles.section, { flex: 1, color: berry.chatText }]}>
          Our chat
        </Text>
        {!!s.messages.length && (
          <Text
            style={[
              styles.light,
              {
                color: berry.chatText,
                fontSize: 13,
                backgroundColor: '#ffffff1c',
                paddingHorizontal: 7,
                paddingVertical: 1,
                borderRadius: 10,
                overflow: 'hidden',
              },
            ]}
          >
            {s.messages.length}
          </Text>
        )}
      </View>
      {s.messages.length ? <Lines s={s} full={false} /> : intro}
      {live && (
        <View
          style={[
            styles.row,
            {
              backgroundColor: berry.surface,
              paddingLeft: 0,
              overflow: 'hidden',
              paddingRight: 4,
              minHeight: 38,
              borderRadius: 19,
              marginTop: 4,
            },
          ]}
        >
          <TextInput
            ref={input}
            style={[styles.input, { flex: 1, minHeight: 40, maxHeight: 62, backgroundColor: 'transparent' }]}
            multiline
            maxLength={180}
            value={draft}
            onChangeText={edit}
            accessibilityLabel="Write a reply"
            placeholder="Write a reply…"
            placeholderTextColor="#756e87"
          />
          <Pressable
            disabled={!draft.trim()}
            style={{
              backgroundColor: draft.trim() ? gold : '#eee5e1',
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 18,
            }}
            onPress={submit}
          >
            <Text style={[styles.label, { color: ink, fontSize: 14 }]}>Send</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
