import { AppState, type AppStateStatus } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { kGrowthOpens } from '../shared/storage/keys';
import { storage } from './storage';
import { apiClient } from './api';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';

type Open = { id: string; at: string };
const key = kGrowthOpens.name;
function read(owner: string): Open[] {
  const raw = storage.getString(key);
  if (raw) {
    try {
      const data = JSON.parse(raw);
      if (data?.owner === owner && Array.isArray(data.events)) return data.events;
    } catch { /* discard unreadable analytics only */ }
  }
  return [];
}
function save(owner: string, events: Open[]) {
  if (events.length) storage.set(key, JSON.stringify({owner, events: events.slice(-512)}));
  else storage.remove(key);
}

// Process lifetime, independent of root remounts, auth refresh and presence throttling.
let armed = true;
let pending = false;
export function watchGrowthOpens() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  function schedule(delay: number) {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void flush(), delay);
  }
  async function flush() {
    const owner = sessionUserId(), epoch = sessionEpoch();
    if (!owner || stopped) return;
    try {
      const events = read(owner).slice(0, 64);
      if (!events.length) return;
      const result = await apiClient.post<{success:boolean}>('/api/app-opens', {userId:owner, events});
      if (stopped || epoch !== sessionEpoch() || owner !== sessionUserId()) return;
      if (!result.success) throw Error('opens_pending');
      const ids = new Set(events.map(e => e.id));
      const remaining = read(owner).filter(e => !ids.has(e.id));
      save(owner, remaining);
      if (remaining.length) schedule(3000);
    } catch {
      if (epoch === sessionEpoch() && AppState.currentState === 'active') schedule(60000);
    }
  }
  function capture() {
    const owner = sessionUserId();
    if (!owner) return;
    try {
      if (pending) {
        save(owner, [...read(owner), {id:randomUUID(), at:new Date().toISOString()}]);
        pending = false;
      }
      schedule(3500);
    } catch { /* analytics must never block a launch */ }
  }
  function state(next: AppStateStatus) {
    if (next === 'background') armed = true;
    if (next !== 'active') return;
    if (armed) { armed = false; pending = true; }
    capture();
  }
  const sub = AppState.addEventListener('change', state);
  const unsubscribe = subscribeSessionIdentity(() => {
    clearTimeout(timer);
    // Let synchronous account cleanup finish before writing the user-scoped key.
    timer = setTimeout(capture, 0);
  });
  state(AppState.currentState);
  return () => { stopped = true; clearTimeout(timer); unsubscribe(); sub.remove(); };
}
