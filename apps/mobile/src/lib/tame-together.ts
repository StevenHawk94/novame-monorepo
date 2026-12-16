import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { ApiError } from '@novame/api-client';
import { kTameTogether } from '@/shared/storage';
import { apiClient } from './api';
import { storage } from './storage';
import { getBurrowSnapshot, refreshBurrow, useBurrowSelector } from './burrow-store';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { project, offering, type TameJob, type TameSession, type TameState } from './tame-model';

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const emit = () =>
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      /* A listener cannot roll back a persisted intent. */
    }
  });
const scopeOf = (s: ReturnType<typeof getBurrowSnapshot>) =>
  !s.pairInvalidated &&
  s.data?.pairAccessVerified &&
  s.data?.profile.id === sessionUserId() &&
  s.data?.partner
    ? (s.data.pairVersion ?? null)
    : null;
export const useTamePair = () => useBurrowSelector(scopeOf);
let cache: TameState | null = null;
const name = (s: TameState, id = '') => kTameTogether.keyFor(s.owner + ':' + s.pair + ':' + id);
function read(): TameState | null {
  const pair = scopeOf(getBurrowSnapshot()),
    owner = sessionUserId();
  if (!owner || !pair) return null;
  if (cache?.owner === owner && cache.pair === pair) return cache;
  const blank: TameState = {
    owner,
    pair,
    day: '',
    active: null,
    history: [],
    saved: [],
    jobs: [],
    limit: 1,
    used: 0,
    hits: 0,
  };
  try {
    const stored = JSON.parse(storage.getString(name(blank)) ?? 'null');
    if (stored?.owner === owner && stored.pair === pair) return (cache = stored);
  } catch {}
  return (cache = blank);
}
function save(next: TameState) {
  if (next.owner !== sessionUserId() || next.pair !== scopeOf(getBurrowSnapshot())) return false;
  storage.set(name(next), JSON.stringify(next));
  cache = next;
  emit();
  return true;
}
export function transcript(id: string) {
  const s = read();
  if (!s || !id) return null;
  try {
    return JSON.parse(storage.getString(name(s, id)) ?? 'null') as TameSession | null;
  } catch {
    return null;
  }
}
export function useTame() {
  useTamePair();
  return useSyncExternalStore(subscribe, read);
}
function badge() {
  const s = read();
  return !!s && !s.error && !!(s.active?.unread || s.history.some((r) => r.unread > 0));
}
// Do not re-render the root overlay on swipe progress, drafts or outgoing messages.
function inbox() {
  const s = read();
  return s
    ? [s.owner, s.pair, s.day, s.error, s.active?.id, s.active?.unread, s.active?.phase].join(':')
    : '';
}
export function useTameInbox() {
  useTamePair();
  useSyncExternalStore(subscribe, inbox);
  return read();
}
export function useTameBadge() {
  useTamePair();
  return useSyncExternalStore(subscribe, badge);
}
export function hitMonster(id: string, round: number) {
  const s = read();
  if (!s) return 0;
  const current = s.jobs.reduce(project, s.active);
  if (!current || current.id !== id || current.round !== round || !offering(current) || s.hits >= 20)
    return 0;
  const hits = Math.min(20, s.hits + 1);
  try {
    if (!save({ ...s, hits })) return 0;
  } catch {
    return 0;
  }
  if (hits === 20) syncTame();
  return hits;
}
type Intent<T> = T extends TameJob ? Omit<T, 'key'> : never;
export function sendTame(intent: Intent<TameJob>) {
  const s = read();
  if (!s) return false;
  const job = { ...intent, key: randomUUID() };
  const active = s.jobs.reduce(project, s.active);
  if (job.op === 'chat' && active?.phase === 'more' && !active.initiator) job.round = active.round;
  if (job.op === 'seen') {
    if (
      !(s.active?.id === job.id && s.active.rev === job.rev && s.active.unread) &&
      !s.history.some((r) => r.id === job.id && r.rev === job.rev && r.unread)
    )
      return false;
  } else if (
    project(active, job) === active ||
    (job.op === 'comfort' && (active?.phase !== 'waiting' || s.hits !== 20))
  )
    return false;
  try {
    const next = { ...s, error: undefined, jobs: [...s.jobs, job] };
    if (job.op === 'seen') {
      if (next.active?.id === job.id) next.active = { ...next.active, unread: 0 };
      next.history = s.history.map((r) => (r.id === job.id ? { ...r, unread: 0 } : r));
    }
    if (!save(next)) return false;
  } catch {
    return false;
  }
  syncTame();
  return true;
}
type Sync = Pick<TameState, 'pair' | 'day' | 'used' | 'limit'> & {
  sessions: (TameSession & { since?: number })[];
};
type Worker = {
  owner: string;
  pair: string;
  epoch: number;
  again: boolean;
  backup: boolean;
  abort?: AbortController;
};
let running: Worker | undefined,
  timer: ReturnType<typeof setTimeout> | undefined,
  failures = 0;
function valid(w: Worker) {
  return (
    running === w &&
    w.epoch === sessionEpoch() &&
    w.owner === sessionUserId() &&
    w.pair === scopeOf(getBurrowSnapshot())
  );
}
export function pauseTame() {
  clearTimeout(timer);
  running?.abort?.abort();
  running = undefined;
}
subscribeSessionIdentity(() => {
  pauseTame();
  cache = null;
  failures = 0;
  emit();
});
async function request<T>(w: Worker, input: object) {
  if (!valid(w)) throw Error();
  const controller = (w.abort = new AbortController()),
    timeout = setTimeout(() => controller.abort(), 10000);
  try {
    return await apiClient.post<T>(
      '/api/vnext/tame-together',
      { pair: w.pair, ...input },
      { signal: controller.signal },
    );
  } finally {
    clearTimeout(timeout);
  }
}
function denial(e: unknown) {
  return e instanceof ApiError && [400, 403, 409, 422].includes(e.status ?? 0)
    ? String((e.body as { error?: string })?.error ?? 'rejected')
    : null;
}
function reconcile(w: Worker, result: Sync, handled: Set<string>, sent: string[], error?: string) {
  const s = read();
  if (!s || !valid(w) || result.pair !== s.pair) return;
  let active: TameSession | null = null;
  const history = new Map(s.history.map((r) => [r.id, r]));
  const saved = new Set(s.saved.filter((id) => !sent.includes(id)));
  const jobs = s.jobs.filter((j) => !handled.has(j.key));
  for (const item of result.sessions) {
    if (!item.messages) {
      if (item.id !== s.active?.id || item.rev !== s.active.rev) throw Error('missing transcript');
      item.messages = s.active.messages;
    } else if (item.since != null) {
      if (item.id !== s.active?.id || item.since !== s.active.rev) throw Error('stale transcript');
      item.messages = [...s.active.messages, ...item.messages];
      delete item.since;
    }
    if (jobs.some((j) => j.op === 'seen' && j.id === item.id && j.rev === item.rev)) item.unread = 0;
    if (item.phase !== 'done') {
      active = item;
      continue;
    }
    // The index and delivery intent are committed only after the transcript.
    storage.set(name(s, item.id), JSON.stringify(item));
    if (!item.saved) saved.add(item.id);
    const { id, scene, ended, rev, initiator, unread } = item;
    history.set(id, { id, scene, ended, rev, initiator, unread });
  }
  const latest = [...history.values()].sort((a, b) => String(b.ended).localeCompare(String(a.ended)));
  const settled = result.sessions.some(
    (t) => t.phase === 'done' && !s.history.some((entry) => entry.id === t.id),
  );
  const same = active && active.id === s.active?.id && active.round === s.active.round && offering(active);
  save({
    ...s,
    day: result.day,
    limit: result.limit,
    used: result.used,
    history: latest,
    active,
    jobs,
    saved: [...saved],
    hits: same ? s.hits : 0,
    error:
      error ??
      (s.error && ['pair_changed', 'feature_disabled', 'economy_not_available'].includes(s.error)
        ? undefined
        : s.error),
  });
  if (saved.size || jobs.length) w.again = true;
  if (settled) void refreshBurrow({ silent: true }).catch(() => {});
}
async function drain(w: Worker) {
  try {
    do {
      w.again = false;
      const s = read();
      if (!s || !valid(w)) return;
      const handled = new Set<string>();
      let error: string | undefined;
      for (const job of s.jobs) {
        try {
          const receipt = await request<{ accepted: boolean }>(w, job);
          if (!receipt.accepted) throw Error();
        } catch (e) {
          const reason = denial(e);
          if (
            !reason ||
            reason === 'pair_changed' ||
            reason === 'economy_not_available' ||
            reason === 'feature_disabled'
          )
            throw e;
          if (reason !== 'active_session' && reason !== 'closed') error = reason;
        }
        handled.add(job.key);
      }
      const sent = s.saved.slice(0, 50),
        backup = w.backup;
      w.backup = false;
      const result = await request<Sync>(w, {
        op: 'sync',
        saved: sent,
        backup,
        current: s.active?.id,
        rev: s.active?.rev,
        // Piggyback the single visual milestone on sync. Retry from local progress on reconnect.
        weakened: s.active && offering(s.active) && s.hits === 20 && !s.active.weakened ? true : undefined,
      });
      if (!valid(w)) return;
      reconcile(w, result, handled, sent, error);
      failures = 0;
    } while (valid(w) && w.again);
  } catch (e) {
    if (!valid(w)) return;
    const reason = denial(e),
      s = read();
    if (reason && s) {
      save({ ...s, error: reason });
      if (reason === 'pair_changed') void refreshBurrow({ silent: true }).catch(() => {});
    } else {
      timer = setTimeout(
        () => {
          if (
            w.owner === sessionUserId() &&
            w.epoch === sessionEpoch() &&
            w.pair === scopeOf(getBurrowSnapshot())
          )
            syncTame(w.backup);
        },
        Math.min(60000, 2000 * 2 ** Math.min(5, failures++)),
      );
    }
  } finally {
    if (running === w) running = undefined;
  }
}
export function syncTame(backup = false) {
  const s = read();
  if (!s || AppState.currentState !== 'active') return;
  if (running && valid(running)) {
    running.again = true;
    running.backup ||= backup;
    return;
  }
  pauseTame();
  running = { owner: s.owner, pair: s.pair, epoch: sessionEpoch(), again: false, backup };
  void drain(running);
}
export function notifyTameChanged(owner: string) {
  if (owner === sessionUserId()) syncTame();
}
export function dismissTameError() {
  const s = read();
  if (s) save({ ...s, error: undefined });
}
