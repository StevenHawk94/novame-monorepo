import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { ApiError } from '@novame/api-client';
import { kDateIdeas } from '@/shared/storage';
import { refreshRoomQuests } from './quest-progress-store';
import { apiClient } from './api';
import { getBurrowSnapshot, refreshBurrow, useBurrowSelector } from './burrow-store';
import { presentConfirmedCoinReward, syncCoinWallet, type CoinRewardPoint } from './coin-reward-store';
import type { CoinWallet } from './coin-reward-ledger';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { storage } from './storage';

import bundledDecks from './date-ideas-decks.json';

const path = '/api/vnext/date-ideas';
const pageSize = 20;
export const dateRoundId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export type DateCard = { id: string; body: string };
export type DateRound = {
  id: string; day: string; expiresAt: string; turnoverAt: string; cards: DateCard[];
  mine: string[] | null; partnerSubmitted: boolean; settled: boolean; expired: boolean;
  seen: boolean; partnerPicks: string[] | null; coins: number | null;
};
export type DateMode = 'often' | 'ldr';
type ModeReceipt = { mode: DateMode; revision: number };
type ModeJob = { action: 'mode'; id: string; mode: DateMode; version: number; selectedAt?: number };
type GroupCursors = Partial<Record<DateMode, number>>;
type Today = { nextGroups?: GroupCursors; mode?: DateMode | null; revision?: number; round: DateRound | null; earlier: DateRound[]; serverNow: string; wallet?: CoinWallet | null };
export type ListItem = DateCard & { version: number; done: boolean; createdAt?: string };
type ListPage = { items: ListItem[]; todoCount: number; doneCount: number; wallet?: CoinWallet | null };
type ListCommand = { action: 'done' | 'reschedule'; item: ListItem; key: string };
type Job = ModeJob | { action: 'submit'; id: string; votes: boolean[] } | { action: 'seen'; id: string } | ListCommand;
type MoveReceipt = { id: string; version: number; done: boolean; coins: number; wallet: CoinWallet | null };
type JobReceipt = ModeReceipt | (DateRound & { wallet?: CoinWallet }) | MoveReceipt | { seen: true };
type Scope = { key: string; pair: string; epoch: number };
type ListState = { items: ListItem[]; before: string | null };
type State = {
  scope: string; today: string | null; earlier: string[]; clockOffset: number;
  rounds: Record<string, DateRound>; drafts: Record<string, boolean[]>; jobs: Job[];
  lists: Partial<Record<'todo' | 'done', ListState>>; counts: { todo: number; done: number };
  rejected: Record<string, string>;
  openedRound?: string;
  mode?: DateMode | null;
  revision?: number;
  modeConflict?: boolean;
  nextGroups?: GroupCursors;
  preparedPicks?: { deck: string; cards: DateCard[]; votes: boolean[] };
  picksChanged?: boolean;
};

function selectPair(snapshot: ReturnType<typeof getBurrowSnapshot>) {
  const data = snapshot.data;
  return !snapshot.pairInvalidated && data?.pairAccessVerified === true && data.profile.id === sessionUserId() && data.partner
    ? data.pairVersion ?? null : null;
}

export const useDateIdeasPair = () => useBurrowSelector(selectPair);
export const useDateIdeasPartner = () => useBurrowSelector(snapshot => snapshot.data?.partner?.display_name || 'your partner');
export const useDateIdeasPairing = () => useBurrowSelector(snapshot =>
  snapshot.data?.profile.id === sessionUserId() && !snapshot.pairInvalidated ? Boolean(snapshot.data?.partner) : null);

function scopeFor(pair: string): Scope {
  return { key: `${sessionUserId()}:${pair}`, pair, epoch: sessionEpoch() };
}
let deniedScope: Scope | null = null;
function isCurrent(scope: Scope) {
  return scope.epoch === sessionEpoch() && scope.key === scopeFor(scope.pair).key
    && selectPair(getBurrowSnapshot()) === scope.pair
    && !(deniedScope?.key === scope.key && deniedScope.epoch === scope.epoch);
}
function empty(scope: Scope): State {
  return { scope: scope.key, today: null, earlier: [], clockOffset: 0, rounds: {}, drafts: {}, jobs: [], lists: {},
    counts: { todo: 0, done: 0 }, rejected: {} };
}

let preparedDeck: Pick<DateRound, 'id' | 'cards'> | null = null;
let cache: State | null = null;
const listeners = new Set<() => void>();
function publish() { listeners.forEach(listener => listener()); }
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function read(scope: Scope) {
  if (!isCurrent(scope)) return null;
  if (cache?.scope === scope.key) return cache;
  try {
    const stored = JSON.parse(storage.getString(kDateIdeas.name) ?? 'null') as State | null;
    cache = stored?.scope === scope.key ? stored : empty(scope);
  } catch { cache = empty(scope); }
  planDeck(cache);
  return cache;
}
function commit(scope: Scope, state: State) {
  if (!isCurrent(scope)) return false;
  storage.set(kDateIdeas.name, JSON.stringify(state));
  cache = state;
  planDeck(state);
  publish();
  return true;
}
function update(scope: Scope, apply: (state: State) => State) {
  const previous = read(scope);
  if (previous) return commit(scope, apply(previous));
  return false;
}

const definitiveStatuses = new Set([400, 403, 404, 409, 422]);
function rejection(error: unknown) {
  if (!(error instanceof ApiError) || !definitiveStatuses.has(error.status ?? 0)) return null;
  const body = error.body as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : null;
}
function withDeadline<T>(request: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  return request(controller.signal).finally(() => clearTimeout(timer));
}
function invalidateScope(scope: Scope, error: unknown) {
  if (rejection(error) !== 'pair_changed' || !isCurrent(scope)) return;
  deniedScope = scope;
  cache = null;
  try { storage.remove(kDateIdeas.name); } catch { /* Scope still guards existing disk data. */ }
  publish();
  void refreshBurrow({ silent: true }).catch(() => {});
}
function query<T>(scope: Scope, params: string) {
  if (!isCurrent(scope)) return Promise.reject(Error('date_ideas_pair_changed'));
  return withDeadline(signal => apiClient.get<T>(`${path}?pair=${scope.pair}&deckVersion=2${params}`, { signal })).catch(error => {
    invalidateScope(scope, error);
    throw error;
  });
}
function mergeRound(state: State, incoming: DateRound) {
  const previous = state.rounds[incoming.id];
  if (previous?.settled && !incoming.settled) return previous;
  return {
    ...incoming,
    mine: incoming.mine ?? previous?.mine ?? null,
    partnerSubmitted: incoming.partnerSubmitted || previous?.partnerSubmitted === true,
    seen: incoming.seen || previous?.seen === true,
  };
}

// A local deck is scoped to the preceding assignment. Only a server UUID may enter the submit queue.
function nextGroup(round?: DateRound) {
  const match = /^(?:v6-)?(often|ldr)-(\d+)-1$/.exec(round?.cards[0]?.id ?? '');
  return match ? { [match[1]]: Number(match[2]) % 100 + 1 } : {};
}

function planDeck(state: State) {
  const mode = state.jobs.find(job => job.action === 'mode')?.mode ?? state.mode;
  if (!mode) return null;
  const current = state.today ? state.rounds[state.today] : undefined;
  const group = state.nextGroups?.[mode] ?? nextGroup(current)[mode] ?? 1;
  const bodies = bundledDecks[mode][group - 1];
  if (!bodies) return null;
  const id = `local:${current?.id ?? 'first'}:v6:${mode}:${group}`;
  if (preparedDeck?.id === id) return preparedDeck;
  preparedDeck = { id, cards: bodies.map((body, i) => ({ id: `v6-${mode}-${group}-${i + 1}`, body })) };
  return preparedDeck;
}

export function preparedDateRound(state: State | null): DateRound | null {
  if (!state) return null;
  const current = state.today ? state.rounds[state.today] : undefined;
  if (current && !(current.settled && dateIdeasTurnedOver(current, state.clockOffset))) return null;
  const deck = planDeck(state);
  return deck && { ...deck, day: '', expiresAt: '9999-12-30T00:00:00Z', turnoverAt: '9999-12-30T00:00:00Z',
    mine: null, partnerSubmitted: false, settled: false, expired: false, seen: false, partnerPicks: null, coins: null };
}

function reconcilePrepared(state: State, round: DateRound): State {
  const picks = state.preparedPicks;
  if (!picks || picks.deck.startsWith(`local:${round.id}:`)) return state;
  // Another device may already have picked a different track or submitted this round.
  const sameCards = round.cards.length === picks.cards.length && round.cards.every((card, i) =>
    card.id === picks.cards[i].id && card.body === picks.cards[i].body);
  if (!sameCards || round.mine || round.expired || state.rejected[round.id] || state.drafts[round.id]?.length)
    return { ...state, preparedPicks: undefined, picksChanged: !sameCards };
  const jobs: Job[] = picks.votes.length === round.cards.length
    ? [...state.jobs, { action: 'submit', id: round.id, votes: picks.votes }] : state.jobs;
  return { ...state, preparedPicks: undefined, drafts: { ...state.drafts, [round.id]: picks.votes }, jobs };
}

let fetching: { scope: Scope; task: Promise<boolean> } | null = null;
// A committed remote write may arrive during a GET that started before it.
export function notifyDateIdeasChanged(owner: string) {
  if (AppState.currentState !== 'active' || sessionUserId() !== owner) return;
  const pair = selectPair(getBurrowSnapshot());
  if (pair) { fetching = null; void refreshDateIdeas(pair); }
}

export function refreshDateIdeas(pair: string): Promise<boolean> {
  const scope = scopeFor(pair);
  if (fetching?.scope.key === scope.key && fetching.scope.epoch === scope.epoch) return fetching.task;
  const task = query<Today>(scope, '&plan=1').then(value => {
    if (fetching?.task !== task) return false;
    const saved = update(scope, state => {
      const clockOffset = Date.parse(value.serverNow) - Date.now();
      if ((value.revision ?? 0) < (state.revision ?? 0)) return state;
      const preference = { mode: value.mode, revision: value.revision };
      if (!value.round) return { ...state, ...preference, today: null, clockOffset };
      const rounds = { ...state.rounds };
      const keep = new Set([value.round.id, ...value.earlier.map(round => round.id),
        ...state.jobs.filter(job => 'id' in job).map(jobId)]);
      for (const [id, round] of Object.entries(rounds)) {
        if (!keep.has(id) && Date.now() + clockOffset - Date.parse(round.expiresAt) > 7 * 86_400_000) delete rounds[id];
      }
      for (const round of [value.round, ...value.earlier]) rounds[round.id] = mergeRound(state, round);
      const drafts = Object.fromEntries(Object.entries(state.drafts).filter(([id]) =>
        rounds[id]?.mine === null && (keep.has(id) || Date.now() + clockOffset < Date.parse(rounds[id].expiresAt))));
      const nextGroups = { ...state.nextGroups, ...value.nextGroups, ...nextGroup(value.round) };
      return reconcilePrepared({ ...state, ...preference, nextGroups, today: value.round.id,
        earlier: value.earlier.map(round => round.id), clockOffset, rounds, drafts }, rounds[value.round.id]);
    });
    if (saved && read(scope)?.jobs.some(job => job.action === 'submit')) void drain(scope);
    if (saved && value.wallet && isCurrent(scope)) syncCoinWallet(value.wallet);
    return saved;
  }).catch(() => false).finally(() => {
    if (fetching?.task === task) fetching = null;
  });
  fetching = { scope, task };
  return task;
}

const roundReads = new Map<string, Promise<'ready' | 'missing' | 'retry'>>();
export function loadDateRound(pair: string, id: string) {
  const scope = scopeFor(pair);
  const key = `${scope.epoch}:${scope.key}:${id}`;
  const existing = roundReads.get(key);
  if (existing) return existing;
  const task = query<DateRound>(scope, `&action=round&id=${id}`).then(round =>
    update(scope, state => ({ ...state, rounds: { ...state.rounds, [id]: mergeRound(state, round) } })) ? 'ready' as const : 'retry' as const)
    .catch(error => rejection(error) === 'round_not_found' ? 'missing' as const : 'retry' as const)
    .finally(() => { roundReads.delete(key); });
  roundReads.set(key, task);
  return task;
}

let draining: Scope | null = null;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
let listWriteRevision = 0;
function sendJob(scope: Scope, job: Job) {
  return withDeadline(signal => apiClient.post<JobReceipt>(path,
    'item' in job ? { pair: scope.pair, action: job.action, id: job.item.id, version: job.item.version, key: job.key }
      : { pair: scope.pair, ...job }, { signal }));
}
function compareJob(a: Job, b: Job) {
  return 'item' in a ? 'item' in b && a.key === b.key : 'id' in b && a.id === b.id && a.action === b.action;
}
function jobId(job: Job) { return 'item' in job ? job.item.id : job.id; }

function moveProjection(state: State, item: ListItem, next: ListItem) {
  const from = item.done ? 'done' : 'todo', to = next.done ? 'done' : 'todo';
  const lists = { ...state.lists }, counts = { ...state.counts };
  const existing = lists[to]?.items.some(entry => entry.id === item.id);
  for (const tab of ['todo', 'done'] as const) {
    const page = lists[tab];
    if (!page) continue;
    const entries = page.items.filter(entry => entry.id !== item.id);
    lists[tab] = { ...page, items: tab === to ? newestDatesFirst([...entries, next]) : entries };
  }
  if (from !== to && !existing) {
    counts[from] = Math.max(0, counts[from] - 1);
    counts[to]++;
  }
  return { lists, counts };
}

function newestDatesFirst(items: ListItem[]) {
  // Old cached rows have no timestamp and stay in their existing relative order.
  return items.sort((a, b) => {
    if (!a.createdAt || !b.createdAt) return Number(Boolean(b.createdAt)) - Number(Boolean(a.createdAt));
    return Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  });
}

async function drain(scope: Scope) {
  if (draining || AppState.currentState !== 'active' || !isCurrent(scope)) return;
  clearTimeout(retryTimer);
  const identity = scope;
  draining = identity;
  let retry = false;
  try {
    for (const job of read(scope)?.jobs ?? []) {
      if (!isCurrent(scope) || AppState.currentState !== 'active') break;
      let result: JobReceipt | undefined;
      let reason: string | null = null;
      try {
        result = await sendJob(scope, job);
        if (!result || (job.action === 'submit' ? !('cards' in result) || result.id !== job.id
          : job.action === 'mode' ? !('revision' in result) || !['often','ldr'].includes(result.mode) || (!job.selectedAt && result.mode !== job.mode)
          : job.action === 'seen' ? !('seen' in result) || result.seen !== true
          : !('done' in result) || result.id !== job.item.id)) throw Error('date_ideas_invalid_receipt');
      }
      catch (error) {
        result = undefined;
        reason = rejection(error);
        invalidateScope(scope, error);
        if (!reason) { retry = true; continue; }
      }
      if (!isCurrent(scope)) break;
      update(scope, state => {
        const jobs = state.jobs.filter(other => !compareJob(other, job));
        if (job.action === 'mode') {
          if (reason || !result || !('revision' in result)) return { ...state, jobs, modeConflict: true };
          if (result.revision < (state.revision ?? 0)) return { ...state, jobs };
          return { ...state, jobs, mode: result.mode, revision: result.revision, modeConflict: false };
        }
        if (reason) return { ...state, jobs, rejected: { ...state.rejected, [jobId(job)]: reason } };
        if (job.action === 'submit' && result && 'cards' in result) {
          const drafts = { ...state.drafts };
          delete drafts[job.id];
          return { ...state, jobs, drafts, rounds: { ...state.rounds, [job.id]: mergeRound(state, result) } };
        }
        if ('item' in job && result && 'done' in result) {
          listWriteRevision++;
          return { ...state, jobs, ...moveProjection(state, job.item, { ...job.item, version: result.version, done: result.done }) };
        }
        return { ...state, jobs };
      });
      if (job.action === 'done' && result && 'done' in result && result.done) refreshRoomQuests();
      if (result && 'wallet' in result && result.wallet) syncCoinWallet(result.wallet);
      if (job.action === 'mode' || (job.action === 'submit' && result && 'cards' in result && result.settled)) {
        // A read started before the write may still contain the previous preference.
        fetching = null;
        void refreshDateIdeas(scope.pair);
      }
      if ('item' in job) void Promise.all([refreshDateList(scope.pair, false), refreshDateList(scope.pair, true)]);
      if (reason === 'round_expired' || reason === 'choices_already_submitted') void refreshDateIdeas(scope.pair);
    }
  } catch {
    retry = true;
  } finally {
    if (draining === identity) {
      draining = null;
      if (isCurrent(scope) && read(scope)?.jobs.length && AppState.currentState === 'active') {
        failures = retry ? failures + 1 : 0;
        retryTimer = setTimeout(() => { void drain(scope); }, retry ? Math.min(60_000, 1500 * 2 ** Math.min(failures, 6)) : 0);
      } else failures = 0;
    }
  }
}

export function saveDateMode(pair: string, mode: DateMode, version: number) {
  const scope = scopeFor(pair);
  const state = read(scope);
  if (!state || state.jobs.some(job => job.action === 'mode')) return false;
  const job: ModeJob = { action: 'mode', mode, version, selectedAt: Math.round(Date.now() + state.clockOffset), id: randomUUID() };
  if (!commit(scope, { ...state, modeConflict: false, jobs: [...state.jobs, job] })) return false;
  void drain(scope);
  return true;
}

export function retryDatePicks(pair:string,id:string) {
  const scope=scopeFor(pair);
  if(!isCurrent(scope))return;
  const state=read(scope),round=state?.rounds[id],votes=state?.drafts[id];
  if(!state||!round||round.mine||round.expired||Date.now()+state.clockOffset>=Date.parse(round.expiresAt)
    ||state.rejected[id]!=='economy_not_available'||votes?.length!==round.cards.length)return;
  const rejected={...state.rejected};delete rejected[id];
  if(commit(scope,{...state,rejected,jobs:[...state.jobs,{action:'submit',id,votes}]}))void drain(scope);
}

export function pickDateIdea(pair: string, round: DateRound, index: number, liked: boolean) {
  const scope = scopeFor(pair);
  const state = read(scope);
  if (state && round.id.startsWith('local:')) {
    const deck = preparedDateRound(state);
    if (!deck || deck.id !== round.id) return false;
    const votes = state.preparedPicks?.deck === deck.id ? state.preparedPicks.votes : [];
    if (index !== votes.length || index >= deck.cards.length) return false;
    const saved = commit(scope, { ...state, picksChanged: false,
      preparedPicks: { deck: deck.id, cards: deck.cards, votes: [...votes, liked] } });
    if (saved) void refreshDateIdeas(pair);
    return saved;
  }
  const current = state?.rounds[round.id];
  const votes = state?.drafts[round.id] ?? [];
  if (!state || !current || current.mine || current.expired || state.rejected[round.id] || index !== votes.length || index >= current.cards.length
    || Date.now() + state.clockOffset >= Date.parse(round.expiresAt)) return false;
  const next = [...votes, liked];
  const jobs: Job[] = next.length === current.cards.length ? [...state.jobs, { action: 'submit', id: round.id, votes: next }] : state.jobs;
  const saved = commit(scope, { ...state, picksChanged: false, jobs, drafts: { ...state.drafts, [round.id]: next } });
  if (saved && next.length === current.cards.length) void drain(scope);
  return saved;
}
export function seeDateResult(pair: string, id: string) {
  const scope = scopeFor(pair);
  const state = read(scope);
  const round = state?.rounds[id];
  if (!state || !round?.settled || round.seen) return false;
  const saved = commit(scope, { ...state, rounds: { ...state.rounds, [id]: { ...round, seen: true } },
    jobs: [...state.jobs, { action: 'seen', id }] });
  if (saved) void drain(scope);
  return saved;
}

export function celebrateDateResult(pair: string, id: string, origin: CoinRewardPoint) {
  const round = read(scopeFor(pair))?.rounds[id];
  if (round?.settled && round.seen && round.coins) presentConfirmedCoinReward(`date-ideas-round:${id}`, round.coins, origin);
}
export function moveDateIdea(pair: string, item: ListItem) {
  const scope = scopeFor(pair);
  const state = read(scope);
  if (!state || state.jobs.some(job => 'item' in job && job.item.id === item.id)) return false;
  const job: ListCommand = { action: item.done ? 'reschedule' : 'done', item, key: randomUUID() };
  const rejected = { ...state.rejected };
  delete rejected[item.id];
  if (!commit(scope, { ...state, jobs: [...state.jobs, job], rejected })) return false;
  void drain(scope);
  return true;
}

const listReads = new Map<string, Promise<boolean>>();
export function refreshDateList(pair: string, done: boolean, more = false) {
  const scope = scopeFor(pair);
  const tab = done ? 'done' : 'todo';
  const start = read(scope)?.lists[tab];
  if (start || read(scope)) void drain(scope);
  const before = more ? start?.before : null;
  if (more && !before) return Promise.resolve(false);
  const revision = listWriteRevision;
  const key = `${scope.epoch}:${scope.key}:${tab}:${before ?? ''}:${revision}`;
  const existing = listReads.get(key);
  if (existing) return existing;
  const task = query<ListPage>(scope, `&action=list&done=${done}${before ? `&before=${before}` : ''}`)
    .then(page => {
      if (revision !== listWriteRevision) return true;
      const saved = update(scope, state => {
        const latest = state.lists[tab];
        if (more && latest?.before !== before) return state;
        const received = page.items.slice(0, pageSize).filter(item =>
          !state.lists[item.done ? 'todo' : 'done']?.items.some(other => other.id === item.id && other.version > item.version));
        const tail = page.items.length > pageSize ? page.items[pageSize - 1].id : null;
        const seen = new Set(received.map(item => item.id));
        const keep = more ? latest?.items.filter(item => !seen.has(item.id)) ?? []
          : latest?.items.filter(item => (item.version > (received.find(other => other.id === item.id)?.version ?? 0))
            && state.jobs.some(job => 'item' in job && job.item.id === item.id)) ?? [];
        return { ...state, counts: { todo: page.todoCount, done: page.doneCount },
          lists: { ...state.lists, [tab]: { items: newestDatesFirst([...keep, ...received]), before: tail } } };
      });
      if (saved && page.wallet && isCurrent(scope)) syncCoinWallet(page.wallet);
      return saved;
    }).catch(() => false).finally(() => { listReads.delete(key); });
  listReads.set(key, task);
  return task;
}

export function visibleDateList(state: State | null, done: boolean) {
  if (!state) return { items: [], before: null, counts: { todo: 0, done: 0 } };
  let projected = state;
  for (const job of state.jobs) {
    if ('item' in job) projected = { ...projected, ...moveProjection(projected, job.item, { ...job.item, done: job.action === 'done' }) };
  }
  const list = projected.lists[done ? 'done' : 'todo'];
  return { items: list?.items ?? [], before: list?.before ?? null, counts: projected.counts };
}

export function availableEarlier(state: State | null) {
  return state?.earlier.flatMap(id => {
    const round = state.rounds[id];
    return round && !round.expired && (round.mine || round.partnerSubmitted || state.drafts[id]?.length) ? [round] : [];
  }) ?? [];
}

export function useDateIdeas(pair: string | null, focused: boolean, cadence = 30_000) {
  const [, tick] = useState(0);
  const state = useSyncExternalStore(subscribe, () => pair ? read(scopeFor(pair)) : null);
  const turnoverAt = state?.today ? state.rounds[state.today]?.turnoverAt : null;
  const offset = state?.clockOffset ?? 0;
  useEffect(() => {
    if (!pair || !focused) return;
    const scope = scopeFor(pair);
    const refresh = () => {
      if (AppState.currentState !== 'active') return;
      void refreshDateIdeas(pair);
      void drain(scope);
    };
    refresh();
    const wake = () => { tick(n => n + 1); refresh(); };
    const subscription = AppState.addEventListener('change', status => { if (status === 'active') wake(); });
    const interval = setInterval(refresh, cadence);
    if (!read(scope)?.lists.todo) void refreshDateList(pair, false);
    return () => { clearInterval(interval); subscription.remove(); };
  }, [pair, focused, cadence]);
  useEffect(() => {
    if (!pair || !focused || !turnoverAt) return;
    const delay = Date.parse(turnoverAt) - Date.now() - offset;
    if (delay <= 0 || delay > 2_147_483_000) return;
    const timer = setTimeout(() => {
      tick(n => n + 1);
      if (AppState.currentState === 'active') void refreshDateIdeas(pair);
    }, delay + 20);
    return () => clearTimeout(timer);
  }, [pair, focused, turnoverAt, offset]);
  return state;
}

function hasCompleteCards(round: DateRound) {
  const cards = round.cards;
  return Array.isArray(cards) && [3, 5].includes(cards.length) &&
    cards.every(card => card && typeof card.id === 'string' && card.id.length > 0 &&
      typeof card.body === 'string' && card.body.trim().length > 0) &&
    new Set(cards.map(card => card.id)).size === cards.length;
}

// Earlier results remain accessible by explicit links, but never take over the room or its badge.
function unreadResult(state: State | null) {
  if (!state?.today) return;
  const round = state.rounds[state.today];
  if (!round?.settled || round.seen || dateIdeasTurnedOver(round, state.clockOffset)) return;
  if (Array.isArray(round.mine) && Array.isArray(round.partnerPicks) && hasCompleteCards(round) &&
      [...round.mine, ...round.partnerPicks].every(pick => round.cards.some(card => card.id === pick))) {
    return round.id;
  }
}

function hasUnopenedDeck(state: State | null) {
  const round = state?.today ? state.rounds[state.today] : null;
  return Boolean(state && state.mode !== null && round && !round.mine && !round.settled && !round.expired && hasCompleteCards(round)
    && state.openedRound !== round.id && !state.drafts[round.id]?.length
    && Date.now() + state.clockOffset < Date.parse(round.expiresAt));
}

export function dateIdeasAttention(state: State | null) {
  return Boolean(unreadResult(state)) || hasUnopenedDeck(state);
}

export function openDateIdeasRound(pair: string, id: string) {
  const scope = scopeFor(pair);
  const state = read(scope);
  if (state?.today === id && hasUnopenedDeck(state)) commit(scope, { ...state, openedRound: id });
}

export function dateListPickingStatus(state: State | null) {
  const prepared = preparedDateRound(state);
  if (prepared) return state?.preparedPicks?.deck === prepared.id && state.preparedPicks.votes.length === prepared.cards.length ? 'sending' : 'picking';
  const round = state?.today ? state.rounds[state.today] : undefined;
  if (!state || !round || state.rejected[round.id]) return null;
  if (round.settled) {
    if (dateIdeasTurnedOver(round, state.clockOffset)) return null;
    return round.mine?.some(id => round.partnerPicks?.includes(id)) ? 'finished' : 'no-match';
  }
  if (round.expired || Date.now() + state.clockOffset >= Date.parse(round.expiresAt)) return null;
  if (round.mine) return 'waiting';
  if (state.drafts[round.id]?.length === round.cards.length) return 'sending';
  return [3, 5].includes(round.cards.length) ? 'picking' : null;
}

export function dateIdeasToDo(state: State | null) {
  const prepared = preparedDateRound(state);
  if (prepared) return state?.preparedPicks?.deck === prepared.id && state.preparedPicks.votes.length === prepared.cards.length;
  const round = state?.today ? state.rounds[state.today] : null;
  return Boolean(state && state.mode !== null && round && (round.mine || state.drafts[round.id]?.length === round.cards.length)
    && (round.mine || !state.rejected[round.id]) && (!round.settled || !dateIdeasTurnedOver(round, state.clockOffset)));
}

export function dateIdeasTurnedOver(round: DateRound, offset: number) {
  return Date.now() + offset >= Date.parse(round.turnoverAt);
}

export function enterDateIdeas() {
  const pair = selectPair(getBurrowSnapshot());
  const state = pair ? read(scopeFor(pair)) : null;
  const result = unreadResult(state);
  if (result) return result;
  if (pair && state?.today) {
    try { openDateIdeasRound(pair, state.today); } catch { /* Keep the unopened badge on disk failure. */ }
  }
  return dateIdeasToDo(state);
}

AppState.addEventListener('change', status => {
  const pair = selectPair(getBurrowSnapshot());
  if (status === 'active' && pair) void drain(scopeFor(pair));
});
subscribeSessionIdentity(() => {
  preparedDeck = null;
  cache = null;
  deniedScope = null;
  fetching = null;
  draining = null;
  failures = 0;
  listWriteRevision++;
  clearTimeout(retryTimer);
  publish();
});
