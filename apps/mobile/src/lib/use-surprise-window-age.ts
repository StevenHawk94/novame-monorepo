import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

export function surpriseWindowAge(sentAt?: string, now = Date.now()) {
  const sent = sentAt ? Date.parse(sentAt) : NaN;
  if (!Number.isFinite(sent) || now >= sent + day) return null;
  return Math.max(0, now - sent);
}

export function surpriseAgeLabel(age: number) {
  if (age < minute) return 'Just now';
  return age < hour ? Math.floor(age / minute) + 'm ago' : Math.floor(age / hour) + 'h ago';
}

/** Only the window shows a live time label. Home wakes once, at expiry. */
export function useSurpriseWindowAge(sentAt?: string, showTime = false) {
  const focused = useIsFocused();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!focused || !sentAt) return;
    const sent = Date.parse(sentAt);
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      const now = Date.now();
      const age = surpriseWindowAge(sentAt, now);
      if (age === null || AppState.currentState !== 'active') return;
      const unit = age < hour ? minute : hour;
      const next = showTime ? (Math.floor(age / unit) + 1) * unit : day;
      timer = setTimeout(refresh, Math.min(day, sent + next - now));
    }
    function refresh() {
      tick(value => value + 1);
      schedule();
    }
    refresh();
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
      else clearTimeout(timer);
    });
    return () => { clearTimeout(timer); app.remove(); };
  }, [focused, sentAt, showTime]);
  return surpriseWindowAge(sentAt);
}
