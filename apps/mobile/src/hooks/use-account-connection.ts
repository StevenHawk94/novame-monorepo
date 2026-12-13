import { useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { appAlert } from '@/components/ui/app-dialog';
import { showAccountConnectionSuccess } from '@/components/auth/account-connection-dialogs';
import { beginAccountRestore } from '@/lib/account-restore-handoff';
import { logRegistration } from '@/lib/ad-measurement';
import {
  connectProviderOrSignIn, sendPasswordlessEmailOtp, verifyPasswordlessEmailOtp,
  type ConnectResult,
} from '@/lib/auth';
import { retainPendingOnboardingOwner } from '@/lib/onboarding';
import { haptics } from '@/lib/haptics';
import { sessionEpoch, sessionUserId } from '@/lib/session-lifecycle';

type Completion = Extract<ConnectResult, { ok: true }>;

export function useAccountConnection(onComplete: (result: Completion, continueRestore: () => void) => void) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<{ address: string; mode: 'change' | 'login'; ownerId: string; epoch: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState<Completion | null>(null);
  const mounted = useRef(true);
  const locked = useRef(false);
  const confirmation = useRef<((accepted: boolean) => void) | null>(null);
  const restore = useRef<ReturnType<typeof beginAccountRestore>>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      confirmation.current?.(false);
      restore.current?.release();
    };
  }, []);

  function start() {
    if (locked.current || !mounted.current) return null;
    const ownerId = sessionUserId();
    if (!ownerId) {
      appAlert('Could not connect', 'Could not reconnect to your guest account. Please try again.');
      return null;
    }
    const epoch = sessionEpoch();
    const isCurrent = () => mounted.current && sessionUserId() === ownerId && sessionEpoch() === epoch;
    locked.current = true;
    setBusy(true);
    Keyboard.dismiss();
    return {
      ownerId, epoch, isCurrent,
      confirmExisting: () => new Promise<boolean>(resolve => {
        if (!isCurrent()) return resolve(false);
        const answer = (accepted: boolean) => {
          if (confirmation.current !== answer) return;
          confirmation.current = null;
          resolve(accepted && isCurrent());
        };
        confirmation.current = answer;
        appAlert(
          'Switch accounts?',
          'This sign-in is connected to another Burrow account. Your current data and purchases stay with your guest account.',
          [{ text: 'Cancel', style: 'cancel', onPress: () => answer(false) },
            { text: 'Switch Account', onPress: () => answer(true) }],
        );
      }),
      beginRestore: () => {
        if (!isCurrent()) return false;
        retainPendingOnboardingOwner(ownerId);
        restore.current = beginAccountRestore(ownerId, epoch);
        return restore.current !== null;
      },
    };
  }

  function unlock() {
    locked.current = false;
    if (mounted.current) setBusy(false);
  }

  function present(result: Completion, scope: NonNullable<ReturnType<typeof start>>) {
    const valid = () => mounted.current && (result.mode === 'linked'
      ? scope.isCurrent() && result.user.id === scope.ownerId
      : Boolean(restore.current?.hasArrived(result.user.id)));
    if (!valid() || result.user.is_anonymous === true) return false;
    setCompleted(result);
    if (result.mode === 'linked') {
      try { logRegistration(result.user.id); }
      catch { console.warn('[account connection] registration measurement failed'); }
    }
    void haptics.success();
    let acknowledged = false;
    showAccountConnectionSuccess(result.mode, () => {
      if (acknowledged || !valid()) return;
      acknowledged = true;
      onComplete(result, () => restore.current?.release());
    });
    return true;
  }

  function failed(scope: NonNullable<ReturnType<typeof start>>, title: string, message: string) {
    if (scope.isCurrent()) appAlert(title, message);
    restore.current?.release();
    restore.current = null;
    unlock();
  }

  async function onProvider(provider: 'apple' | 'google') {
    const scope = start();
    if (!scope) return;
    void haptics.pageOpen();
    try {
      const result = await connectProviderOrSignIn(provider, scope);
      if (result.ok && present(result, scope)) return;
      if (!result.ok && result.cancelled) return unlock();
      failed(scope, 'Could not connect', (!result.ok && result.error) || 'Please try again.');
    } catch {
      failed(scope, 'Could not connect', 'Please try again.');
    }
  }

  async function onEmail() {
    const address = email.trim();
    if (!address.includes('@')) return;
    const scope = start();
    if (!scope) return;
    void haptics.light();
    try {
      const result = await sendPasswordlessEmailOtp(address, scope);
      if (!scope.isCurrent() || result.cancelled) return;
      if (!result.ok || !result.mode) {
        appAlert('Could not connect', result.error ?? 'Please try again.');
        return;
      }
      setChallenge({ address, mode: result.mode, ownerId: scope.ownerId, epoch: scope.epoch });
    } catch {
      if (scope.isCurrent()) appAlert('Could not connect', 'Please try again.');
    } finally {
      unlock();
    }
  }

  async function onVerifyCode() {
    const token = code.trim();
    if (!challenge || token.length !== 6) return;
    if (challenge.ownerId !== sessionUserId() || challenge.epoch !== sessionEpoch()) {
      resetEmail();
      return;
    }
    const scope = start();
    if (!scope) return;
    void haptics.light();
    try {
      const result = await verifyPasswordlessEmailOtp(challenge.address, token, challenge.mode, scope);
      if (result.ok && result.user && present({
        ok: true, mode: challenge.mode === 'change' ? 'linked' : 'signedIn', user: result.user,
      }, scope)) return;
      if (result.cancelled) return unlock();
      if (result.ok) {
        failed(scope, 'Could not connect', 'Please try again.');
        return;
      }
      failed(scope, 'Wrong code', result.error ?? 'Double-check the 6-digit code and try again.');
    } catch {
      failed(scope, 'Could not connect', 'Please try again.');
    }
  }

  function resetEmail() {
    if (locked.current) return;
    setChallenge(null);
    setCode('');
  }

  return { email, setEmail, code, setCode, challenge, busy, completed, onProvider, onEmail, onVerifyCode, resetEmail };
}
