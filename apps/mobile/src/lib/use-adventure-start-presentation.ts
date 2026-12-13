import { useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { adventureScope } from './adventure-entry-state';
import { readAdventureStartDecision, waitForAdventureStartDecision, type AdventureStartDecision } from './adventure-team-prefetch';
import { getBurrowSnapshot, useBurrowSelector } from './burrow-store';
import { sessionEpoch } from './session-lifecycle';

/** Both Start surfaces share the cache-first handoff and click-only wait budget. */
export function useAdventureStartPresentation(focused: boolean, enabled = true) {
  const scope = useBurrowSelector(({ data }) => enabled && data ? adventureScope(data) : '');
  const attempt = useRef<object | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [enteredScope, setEnteredScope] = useState('');
  const enter = !!scope && enteredScope === scope;
  useLayoutEffect(() => {
    attempt.current = null;
    setWaiting(false);
    setEnteredScope('');
    if (!focused || !enabled) return;
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') return;
      attempt.current = null;
      setWaiting(false);
      setEnteredScope('');
    });
    return () => { attempt.current = null; listener.remove(); };
  }, [scope, focused, enabled]);

  function start(commit: (decision: AdventureStartDecision) => boolean, onFailure: () => void) {
    if (!focused || !scope || AppState.currentState !== 'active' || attempt.current || enter) return;
    const token = {}, epoch = sessionEpoch();
    attempt.current = token;
    function apply(decision: AdventureStartDecision) {
      if (attempt.current !== token) return;
      setWaiting(false);
      const data = getBurrowSnapshot().data;
      if (AppState.currentState !== 'active' || sessionEpoch() !== epoch || !data || adventureScope(data) !== scope) {
        attempt.current = null;
        return;
      }
      try {
        if (commit(decision)) { setEnteredScope(scope); return; }
      } catch { /* A failed local commit leaves the saved journal available. */ }
      attempt.current = null;
      onFailure();
    }
    const decision = readAdventureStartDecision();
    if (decision) apply(decision);
    else {
      setWaiting(true);
      void waitForAdventureStartDecision().then(apply);
    }
  }

  return { start, enter, waiting };
}
