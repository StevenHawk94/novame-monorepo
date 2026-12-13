import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput } from 'react-native';
import { Pressable } from '@/components/ui/feedback-pressable';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused, useNavigation, usePreventRemove } from '@react-navigation/native';

import { appAlert } from '@/components/ui/app-dialog';
import { haptics } from '@/lib/haptics';
import { ConnectAccountView } from '@/components/auth/connect-account-view';
import { supabase } from '@/lib/supabase';
import { storage } from '@/lib/storage';
import { kConnectedAccount } from '@/shared/storage/keys';
import { showAccountSafety } from '@/components/auth/account-connection-dialogs';
import { useAccountConnection } from '@/hooks/use-account-connection';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from '@/lib/session-lifecycle';

/**
 * Connect Account (2026-08-07): standalone entry for binding the anonymous
 * guest account to Apple / Google / email — reachable from the Menu and from
 * the post-purchase safety prompt. Mirrors the onboarding connect step's UI;
 * once the account is already connected it shows a confirmation state.
 */
export default function ConnectAccountScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ source?: string; authError?: string }>();
  const handledAuthError = useRef<string | null>(null);
  const navigation = useNavigation();
  const focused = useIsFocused();
  const entryEpoch = useRef(sessionEpoch());
  const currentEpoch = useSyncExternalStore(subscribeSessionIdentity, sessionEpoch);
  const confirmedConnection = useRef(false);
  const [exit, setExit] = useState<{ run: () => void; epoch: number } | null>(null);
  const [connectedAs, setConnectedAs] = useState<string | null>(
    () => storage.getString(kConnectedAccount.name) ?? null,
  );
  const connection = useAccountConnection((result, continueRestore) => {
    setExit({ run: result.mode === 'linked' ? () => router.back() : continueRestore, epoch: sessionEpoch() });
  });
  const { email, setEmail, code, setCode, challenge, busy, completed, onProvider, onEmail, onVerifyCode, resetEmail } = connection;

  const confirmClose = useCallback(() => {
    showAccountSafety(undefined, () => setExit({ run: () => router.back(), epoch: entryEpoch.current }));
  }, [router]);

  const sameSession = entryEpoch.current === currentEpoch;
  const warnOnClose = sameSession && params.source === 'post-purchase' && !connectedAs;
  usePreventRemove(focused && !exit && ((busy && (sameSession || completed?.user.id === sessionUserId())) || warnOnClose),
    ({ data }) => {
      // A root auth redirect can arrive before React commits the new epoch.
      if (entryEpoch.current !== sessionEpoch() && completed?.user.id !== sessionUserId()) {
        navigation.dispatch(data.action);
      } else if (!busy) {
        confirmClose();
      }
    });

  // The guard must be removed by React Navigation before dispatching Back/Replace.
  const exited = useRef(false);
  useEffect(() => {
    if (!focused || !exit || exited.current || exit.epoch !== sessionEpoch()) return;
    exited.current = true;
    exit.run();
  }, [exit, focused]);

  useEffect(() => {
    const owner = sessionUserId();
    const epoch = sessionEpoch();
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      const user = data.user;
      if (!active || confirmedConnection.current || !user || user.id !== owner || sessionEpoch() !== epoch) return;
      if (user.is_anonymous !== true) {
        const label = user.email ?? 'your account';
        setConnectedAs(label);
        storage.set(kConnectedAccount.name, label);
      } else {
        setConnectedAs(null);
        storage.remove(kConnectedAccount.name);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!completed) return;
    confirmedConnection.current = true;
    const label = completed.user.email ?? 'your account';
    if (completed.user.id !== sessionUserId()) return;
    try { storage.set(kConnectedAccount.name, label); }
    catch { console.warn('[account connection] could not cache linked status'); }
  }, [completed]);

  useEffect(() => {
    if (!params.authError || handledAuthError.current === params.authError) return;
    handledAuthError.current = params.authError;
    appAlert('Could not connect', params.authError);
  }, [params.authError]);

  return <ConnectAccountView onClose={() => router.back()} busy={busy} connectedAs={completed ? completed.user.email ?? 'your account' : connectedAs}
    onProvider={provider => { void onProvider(provider); }}>
    {!challenge ? <>
      <TextInput accessibilityLabel="Email address" style={styles.emailInput} placeholder="you@example.com"
        placeholderTextColor="#B7A88F" value={email} onChangeText={setEmail} autoCapitalize="none"
        keyboardType="email-address" autoComplete="email" autoFocus returnKeyType="done" onSubmitEditing={() => void onEmail()}/>
      <Pressable accessibilityRole="button" onPress={() => void onEmail()} disabled={busy || !email.includes('@')}
        style={[styles.cta, { opacity: !email.includes('@') || busy ? .5 : 1 }]}>
        {busy ? <ActivityIndicator color="#FFFFFF"/> : <Text style={styles.ctaText}>Connect with Email</Text>}
      </Pressable>
    </> : <>
      <Text style={styles.codeHint}>We sent a 6-digit code to {challenge.address}. Enter it below.</Text>
      <TextInput accessibilityLabel="Email verification code" style={[styles.emailInput, styles.codeInput]} placeholder="123456"
        placeholderTextColor="#B7A88F" value={code} onChangeText={t => setCode(t.replace(/[^0-9]/g, '').slice(0, 6))}
        keyboardType="number-pad" textContentType="oneTimeCode" autoFocus maxLength={6}/>
      <Pressable accessibilityRole="button" onPress={() => void onVerifyCode()} disabled={busy || code.length !== 6}
        style={[styles.cta, { opacity: code.length !== 6 || busy ? .5 : 1 }]}>
        {busy ? <ActivityIndicator color="#FFFFFF"/> : <Text style={styles.ctaText}>Verify Code</Text>}
      </Pressable>
      <Pressable onPress={() => { void haptics.pageOpen(); resetEmail(); }} disabled={busy} hitSlop={8}>
        <Text style={styles.backLink}>Use a different email</Text>
      </Pressable>
    </>}
  </ConnectAccountView>;
}

const styles = StyleSheet.create({
  emailInput: {
    backgroundColor: '#FFFFFF', borderRadius: 18, paddingVertical: 17, paddingHorizontal: 18,
    fontSize: 17, fontFamily: 'Inter_600SemiBold', color: '#2A2118',
    marginTop: 6, textAlign: 'center',
  },
  codeHint: {
    fontSize: 14, lineHeight: 21, fontFamily: 'Inter_500Medium', color: '#6B5B44',
    textAlign: 'center', marginBottom: 12,
  },
  codeInput: { letterSpacing: 8, fontSize: 22, fontFamily: 'Inter_800ExtraBold' },
  backLink: {
    fontSize: 14, fontFamily: 'Inter_600SemiBold', color: '#8A6240',
    textAlign: 'center', marginTop: 16, textDecorationLine: 'underline',
  },
  cta: {
    backgroundColor: '#4A3423', borderRadius: 22, alignItems: 'center',
    paddingVertical: 17, marginTop: 14,
  },
  ctaText: { fontSize: 17, fontFamily: 'Inter_800ExtraBold', color: '#FFFFFF' },
});
