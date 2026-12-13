/**
 * Reflect submission + local cache.
 *
 * submitReflect posts to /api/reflect, which computes the numbers with the
 * engine and writes them through the submit_reflect RPC, then returns a
 * complete snapshot. We adopt that snapshot as-is (server authority): the cache
 * is a read-only shadow of what the server returned, never a local computation.
 *
 * The cache (kReflectState) holds today's count so the screen can show
 * "N left today" and block a fourth attempt before a round-trip. It is only a
 * fast-path for the UI -- the real limit is the RPC's daily gate, which checks
 * the database under a lock. A stale cache at worst mis-renders for one submit,
 * which the next server response corrects.
 */
import { ApiError } from '@novame/api-client';
import { randomUUID } from 'expo-crypto';

import { apiClient } from './api';
import { confirmCloverAward } from './cosmetics-api';
import { dailyCoinRewardKey, type CoinResponse } from './coin-reward-store';
import {submitCoinOperation} from './coin-command-outbox';
import { sessionEpoch } from './session-lifecycle';

import { kReflectShareDefaults, kReflectState } from '../shared/storage/keys';
import { storage } from './storage';
import { supabase } from './supabase';
import {
  beginReflectPreparation, endReflectPreparation, holdReflectSettlement,
  readSettlementCheckpoint, writeSettlementCheckpoint, clearSettlementCheckpoint,
} from './reflect-settlement-outbox';

const DAILY_LIMIT = 3;

export type JournalKind = 'write_freely' | 'tap_your_day' | 'remember_together';
export type JournalEntryStatus = 'available' | 'in_progress' | 'completed';
export type JournalEntryStates = Record<JournalKind, JournalEntryStatus>;
const AVAILABLE_ENTRIES: JournalEntryStates = {
  write_freely: 'available',
  tap_your_day: 'available',
  remember_together: 'available',
};

/** The snapshot /api/reflect returns; the client renders it directly. */
export interface MatchedItem {
  itemId: string;
  displayName: string;
  rarity: string;
  label: string;
  sourceExcerpt?: string;
  custom?: boolean;
  matchedKeywords?: string[];
}

export type MemorySource = 'manual' | 'ai' | 'use_my_words' | 'legacy';

export interface ReflectMemoryDraft {
  itemId: string;
  text: string;
  source: MemorySource;
  visible: boolean;
  /** Includes explicit clearing; AI may not refill a user-edited memory. */
  edited?: boolean;
}

export interface PreparedReflect {
  draftId: string;
  userId?: string;
  reflectId?: string;
  revision?: number;
  memories?: ReflectMemoryDraft[];
  mode: 'typing' | 'prompt' | 'items';
  hasContext: boolean;
  matchedItems: MatchedItem[];
  aiMemories: Record<string, string>;
  bubble: string | null;
  isPaid: boolean;
  xpAwarded: number;
  /** Server-owned permission for Memory copy and Connection on this entry. */
  aiEligible: boolean;
  plusAiRemaining: number;
  reflectsRemaining: number;
  journalKind: JournalKind;
}

export interface SharedReflectItem {
  id: string;
  authorUserId: string;
  itemId: string;
  description: string;
  source: 'manual' | 'reflect';
  createdAt: string;
}

export interface ReflectSnapshot {
  reflectId: string;
  /** Finalize can save successfully while supplementary quest registration is
   * pending. Only a registration receipt can release a queued quest Claim. */
  adventureRecordRegistered?: boolean;
  xpAwarded: number;
  companionXp: number;
  reflectsToday: number;
  reflectsRemaining: number;
  matchedItems: MatchedItem[];
  /** Shared Memories created by this submission, ready for optimistic merge. */
  sharedItems: SharedReflectItem[];
  bubble: string | null;
  memories?: ReflectMemoryDraft[];
}

export type ReflectError =
  | 'daily_adventure_used'
  | 'not_paired'
  | 'journal_kind_disabled'
  | 'daily_limit' // already reflected 3 times today
  | 'journal_kind_used' // this Journal entry was already used today
  | 'companion_not_ready' // no companion row (should not happen post-onboarding)
  | 'too_long' // body over 5000 chars
  | 'empty' // nothing typed
  | 'plus_required' // Shared Memories creation is a Plus feature
  | 'selection_unavailable' // mobile selection format is newer than the API
  | 'network'; // request failed / server error

export const SELECTION_UNAVAILABLE_MESSAGE = 'The server needs an update to save these selections. Your selections are still here. Please try again after the service is updated.';

export type SubmitResult =
  | { ok: true; snapshot: ReflectSnapshot }
  | { ok: false; error: ReflectError };

export type PrepareResult =
  | { ok: true; draft: PreparedReflect }
  | { ok: false; error: ReflectError };

interface CachedState {
  date: string; // YYYY-MM-DD (device-local) this count belongs to
  reflectsToday: number;
  entries?: JournalEntryStates;
  plusAiRemaining?: number;
  lastSnapshot?: ReflectSnapshot;
}

/** Device-local YYYY-MM-DD. The daily boundary follows the user's own day. */
function localDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function journalKindForPrepare(params: {
  friendUserId?: string;
  mode?: 'typing' | 'prompt' | 'items';
}): JournalKind {
  if (params.friendUserId) return 'remember_together';
  if (params.mode === 'prompt') return 'tap_your_day';
  return 'write_freely';
}

function readCache(): CachedState | null {
  const raw = storage.getString(kReflectState.name);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CachedState;
  } catch {
    return null;
  }
}

function writeCache(state: CachedState): void {
  const previous = readCache();
  storage.set(kReflectState.name, JSON.stringify({
    ...state,
    entries: state.entries ?? (previous?.date === state.date ? previous.entries : undefined),
    plusAiRemaining: state.plusAiRemaining
      ?? (previous?.date === state.date ? previous.plusAiRemaining : undefined),
  }));
}

/**
 * Today's reflect count for the UI. Resets across a day boundary: a cache from
 * a previous date reads as zero today, so the screen re-opens fresh each day
 * without any server call.
 */
/** __DEV__ helper: clear the local reflect count so today resets on device. */
export function clearReflectLocal(): void {
  storage.remove(kReflectState.name);
}

export function getReflectStateToday(): {
  reflectsToday: number;
  reflectsRemaining: number;
} {
  const cache = readCache();
  const today = localDateStr();
  const count = cache && cache.date === today ? cache.reflectsToday : 0;
  return {
    reflectsToday: count,
    reflectsRemaining: Math.max(0, DAILY_LIMIT - count),
  };
}

export function getJournalEntryStatesToday(): JournalEntryStates {
  const cache = readCache();
  return cache?.date === localDateStr() && cache.entries
    ? { ...AVAILABLE_ENTRIES, ...cache.entries }
    : { ...AVAILABLE_ENTRIES };
}

/** Optimistic default avoids a false warning before the first server status. */
export function getPlusAiRemainingToday(): number {
  const cache = readCache();
  return cache?.date === localDateStr() && typeof cache.plusAiRemaining === 'number'
    ? Math.max(0, cache.plusAiRemaining)
    : 2;
}

export interface BurrowRecordPolicy {
  mode: 'burrow'; localDate: string; canRecord: boolean;
  reason: 'not_paired' | 'daily_adventure_used' | null;
  hasPlus: boolean; pendingDraftId: string | null;
}

export async function fetchJournalEntryStates(requireBurrow = false): Promise<{
  entries: JournalEntryStates;
  reflectsToday: number;
  reflectsRemaining: number;
  plusAiRemaining: number;
  policy?: BurrowRecordPolicy;
}> {
  const local = getReflectStateToday();
  const unavailable = { entries: { write_freely: 'completed', tap_your_day: 'completed',
    remember_together: 'completed' } as JournalEntryStates,
    reflectsToday: 0, reflectsRemaining: 0, plusAiRemaining: 0 };
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId && requireBurrow) return unavailable;
    if (!userId) return {
      entries: getJournalEntryStatesToday(), plusAiRemaining: getPlusAiRemainingToday(), ...local,
    };
    const wire = await apiClient.get<{
      success?: boolean;
      policy?: BurrowRecordPolicy;
      localDate?: string;
      reflectsToday?: number;
      reflectsRemaining?: number;
      plusAiRemaining?: number;
      journalKind?: JournalKind;
      entries?: Partial<JournalEntryStates>;
    }>(`/api/reflect/status?userId=${encodeURIComponent(userId)}`);
    const current = await supabase.auth.getSession();
    if (current.data.session?.user?.id !== userId) return unavailable;
    // Server-local date may differ from the device date. Never persist new
    // policy as an old three-entry quota or treat stale cache as permission.
    if (wire.success && wire.policy?.mode === 'burrow') return {
      ...unavailable, policy: wire.policy, reflectsToday: wire.reflectsToday ?? 0,
      entries: { write_freely: wire.policy.canRecord ? 'available' : 'completed',
        tap_your_day: wire.policy.canRecord ? 'available' : 'completed', remember_together: 'completed' },
    };
    if (requireBurrow) return unavailable;
    if (!wire.success || wire.localDate !== localDateStr()) {
      return {
        entries: getJournalEntryStatesToday(), plusAiRemaining: getPlusAiRemainingToday(), ...local,
      };
    }
    const entries = { ...AVAILABLE_ENTRIES, ...(wire.entries || {}) };
    const reflectsToday = wire.reflectsToday ?? local.reflectsToday;
    const reflectsRemaining = wire.reflectsRemaining ?? Math.max(0, DAILY_LIMIT - reflectsToday);
    const plusAiRemaining = wire.plusAiRemaining ?? getPlusAiRemainingToday();
    writeCache({ date: wire.localDate, reflectsToday, entries, plusAiRemaining });
    return { entries, reflectsToday, reflectsRemaining, plusAiRemaining };
  } catch {
    if (requireBurrow) return unavailable;
    return {
      entries: getJournalEntryStatesToday(), plusAiRemaining: getPlusAiRemainingToday(), ...local,
    };
  }
}

/** Wire shape from /api/reflect (snake_case from the RPC snapshot). */
interface WireSnapshot extends CoinResponse {
  success?: boolean;
  memories?: ReflectMemoryDraft[];
  error?: string;
  reflect_id?: string;
  xp_awarded?: number;
  companion_xp?: number;
  reflects_today?: number;
  reflects_remaining?: number;
  matchedItems?: MatchedItem[];
  sharedItems?: {
    id: string;
    author_user_id: string;
    item_id: string;
    description: string;
    source: 'manual' | 'reflect';
    created_at: string;
  }[];
  bubble?: string | null;
}

function toSnapshot(w: WireSnapshot): ReflectSnapshot {
  return {
    reflectId: w.reflect_id ?? '',
    xpAwarded: w.xp_awarded ?? 0,
    companionXp: w.companion_xp ?? 0,
    reflectsToday: w.reflects_today ?? 0,
    reflectsRemaining: w.reflects_remaining ?? 0,
    matchedItems: w.matchedItems ?? [],
    sharedItems: (w.sharedItems ?? []).map((item) => ({
      id: item.id,
      authorUserId: item.author_user_id,
      itemId: item.item_id,
      description: item.description,
      source: item.source,
      createdAt: item.created_at,
    })),
    bubble: w.bubble ?? null,
  };
}

export async function prepareReflect(params: {
  journalMood?: string; journalPhotoId?: string; journalCaptureDay?: string; journalPair?: string | null;
  localDate?: string;
  shareToPartner?: boolean;
  promptId: number;
  body: string;
  sourceKit?: 'new_lens';
  friendUserId?: string;
  mode?: 'typing' | 'prompt' | 'items';
  selectionVersion?: string;
  selectedItems?: { itemId: string; label?: string; kind?: string; group?: string; custom?: boolean }[];
  removedItemIds?: string[];
  idempotencyKey?: string;
}): Promise<PrepareResult> {
  const mode = params.mode ?? 'typing';
  const body = params.body.trim();
  if (mode === 'typing' && !body) return { ok: false, error: 'empty' };
  if (mode !== 'typing' && (params.selectedItems?.length ?? 0) === 0 && !(mode==='prompt' && params.journalMood)) {
    return { ok: false, error: 'empty' };
  }
  if (body.length > 5000) return { ok: false, error: 'too_long' };
  const epoch = sessionEpoch();
  beginReflectPreparation();
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId || epoch !== sessionEpoch()) return { ok: false, error: 'network' };
    const wire = await apiClient.post<{
      success?: boolean;
      error?: string;
      draftId?: string;
      policyMode?: 'burrow' | 'legacy';
      reflectId?: string;
      localDate?: string;
      revision?: number;
      memories?: ReflectMemoryDraft[];
      matches?: MatchedItem[];
      aiMemories?: Record<string, string>;
      bubble?: string | null;
      isPaid?: boolean;
      xpAwarded?: number;
      aiEligible?: boolean;
      plusAiRemaining?: number;
      reflectsRemaining?: number;
      journalKind?: JournalKind;
    }>('/api/reflect/prepare', {
      userId,
      promptId: params.promptId,
      shareToPartner: params.shareToPartner,
      body,
      localDate: params.localDate ?? localDateStr(),
      sourceKit: params.sourceKit,
      friendUserId: params.friendUserId,
      mode,
      selectionVersion: params.selectionVersion,
      journalMood:params.journalMood, journalPhotoId:params.journalPhotoId, ...(params.journalCaptureDay?{journalCaptureDay:params.journalCaptureDay}:{}), journalPair:params.journalPair,
      selectedItems: params.selectedItems,
      removedItemIds: params.removedItemIds,
      idempotencyKey: params.idempotencyKey ?? randomUUID(),
    });
    if (epoch !== sessionEpoch() || !wire.success || !wire.draftId) return { ok: false, error: 'network' };
    if (params.selectionVersion) {
      const returnedIds = new Set((wire.matches ?? []).map((item) => item.itemId));
      // Never silently proceed with an older API's truncated selection list.
      if (params.selectedItems?.some((item) => !returnedIds.has(item.itemId))) {
        console.warn('[reflect/prepare] server did not retain all selected items');
        return { ok: false, error: 'selection_unavailable' };
      }
    }
    holdReflectSettlement(wire.draftId);
    const journalKind = wire.journalKind || journalKindForPrepare(params);
    if (wire.policyMode !== 'burrow' && wire.reflectId && wire.localDate === localDateStr()) {
      writeCache({
        date: localDateStr(),
        reflectsToday: DAILY_LIMIT - (wire.reflectsRemaining ?? 0),
        entries: {
          ...getJournalEntryStatesToday(),
          [journalKind]: journalKind === 'write_freely' && wire.isPaid === true
            ? 'available' : 'in_progress',
        },
        plusAiRemaining: wire.plusAiRemaining ?? getPlusAiRemainingToday(),
      });
    }
    return {
      ok: true,
      draft: {
        draftId: wire.draftId,
        userId, reflectId: wire.reflectId, revision: wire.revision, memories: wire.memories,
        mode,
        hasContext: body.length > 0,
        matchedItems: wire.matches ?? [],
        aiMemories: wire.aiMemories ?? {},
        bubble: wire.bubble ?? null,
        isPaid: wire.isPaid === true,
        xpAwarded: wire.xpAwarded ?? 0,
        aiEligible: wire.aiEligible === true,
        plusAiRemaining: wire.plusAiRemaining ?? getPlusAiRemainingToday(),
        reflectsRemaining: wire.reflectsRemaining ?? getReflectStateToday().reflectsRemaining,
        journalKind,
      },
    };
  } catch (error) {
    if (epoch !== sessionEpoch()) return { ok: false, error: 'network' };
    const code = error instanceof ApiError && typeof error.body === 'object' && error.body && 'error' in error.body
      ? error.body.error : '';
    // Status/code/count only: never log reflection text, user IDs or tokens.
    console.warn('[reflect/prepare] request failed', {
      status: error instanceof ApiError ? error.status : undefined,
      code: typeof code === 'string' && /^[a-z_]{1,64}$/.test(code) ? code : 'request_failed',
      selectedCount: params.selectedItems?.length ?? 0,
    });
    // Older deployed APIs do not know the new selection-only people IDs either.
    // Report a catalog/version mismatch, not a connection failure; never drop picks.
    if (params.selectionVersion && error instanceof ApiError && error.status === 400
      && (code === 'too_many_items' || code === 'too_many_items_in_category' || code === 'invalid_selection_version'
        || code === 'unknown_item' || code === 'invalid_selection_item')) {
      return { ok: false, error: 'selection_unavailable' };
    }
    if (error instanceof ApiError && error.status === 403) return { ok: false, error: 'plus_required' };
    if (error instanceof ApiError && error.status === 409) {
      if (code === 'daily_adventure_used' || code === 'not_paired' || code === 'journal_kind_disabled') {
        return { ok: false, error: code };
      }
      if (code === 'journal_kind_used') {
        const journalKind = journalKindForPrepare(params);
        const state = getReflectStateToday();
        writeCache({
          date: localDateStr(),
          reflectsToday: Math.max(1, state.reflectsToday),
          entries: { ...getJournalEntryStatesToday(), [journalKind]: 'completed' },
        });
        return { ok: false, error: 'journal_kind_used' };
      }
      if (code === 'daily_limit_reached') {
        writeCache({ date: localDateStr(), reflectsToday: DAILY_LIMIT });
        return { ok: false, error: 'daily_limit' };
      }
    }
    if (code === 'companion_not_initialized') return { ok: false, error: 'companion_not_ready' };
    if (code === 'empty' || code === 'too_long') return { ok: false, error: code };
    return { ok: false, error: 'network' };
  } finally {
    endReflectPreparation();
  }
}

export async function enrichReflectDraft(
  draftId: string,
  emptyItemIds: string[],
): Promise<{ ok: boolean; aiMemories: Record<string, string>; bubble: string | null }> {
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId) return { ok: false, aiMemories: {}, bubble: null };
    const result = await apiClient.post<{
      success?: boolean; aiMemories?: Record<string, string>; bubble?: string | null;
    }>('/api/reflect/enrich', { userId, draftId, emptyItemIds });
    return {
      ok: result.success === true,
      aiMemories: result.aiMemories ?? {},
      bubble: result.bubble ?? null,
    };
  } catch {
    return { ok: false, aiMemories: {}, bubble: null };
  }
}

export async function finalizeReflect(
  draft: PreparedReflect,
  memories: ReflectMemoryDraft[],
  presentation?: { operationId:string; deferred:boolean },
): Promise<SubmitResult> {
  const epoch = sessionEpoch();
  const coinKey=draft.journalKind==='remember_together'?null:dailyCoinRewardKey('record-first');
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId || epoch !== sessionEpoch() || (draft.userId && draft.userId !== userId)) {
      return { ok: false, error: 'network' };
    }
    const checkpoint = draft.userId
      ? readSettlementCheckpoint(draft.userId, draft.draftId) ?? writeSettlementCheckpoint(draft, memories)
      : null;
    const wire = await submitCoinOperation<WireSnapshot>({id:presentation?.operationId??`record:${draft.draftId}`,key:coinKey,amount:10,deferred:presentation?.deferred??false,path:'/api/reflect/finalize',payload:{
      userId,
      draftId: draft.draftId,
      revision: checkpoint?.revision,
      memories: memories.map(({ itemId, text, source, edited }) => ({ itemId, text: text.trim(), source, edited })),
      visibility: memories.map(({ itemId, visible }) => ({ itemId, visible })),
    }});
    if (epoch !== sessionEpoch()) return { ok: false, error: 'network' };
    if (wire.error === 'daily_limit_reached') {
      writeCache({ date: localDateStr(), reflectsToday: DAILY_LIMIT });
      return { ok: false, error: 'daily_limit' };
    }
    if (wire.error || !wire.success) return { ok: false, error: 'network' };
    if (checkpoint) clearSettlementCheckpoint(userId, draft.draftId, checkpoint.revision);
    const snapshot = { ...toSnapshot(wire), memories: wire.memories ?? memories,
      adventureRecordRegistered: typeof wire.reward==='number' };
    writeCache({
      date: localDateStr(),
      reflectsToday: snapshot.reflectsToday,
      lastSnapshot: snapshot,
      entries: {
        ...getJournalEntryStatesToday(),
        [draft.journalKind]: draft.journalKind === 'write_freely' && draft.isPaid
          ? 'available' : 'completed',
      },
      plusAiRemaining: draft.plusAiRemaining,
    });
    confirmCloverAward(snapshot.xpAwarded);
    return { ok: true, snapshot };
  } catch (error) {
    if((error as Error)?.message==='daily_limit_reached'){writeCache({date:localDateStr(),reflectsToday:DAILY_LIMIT});return{ok:false,error:'daily_limit'};}
    if (epoch !== sessionEpoch()) return { ok: false, error: 'network' };
    if (error instanceof ApiError && error.status === 403) {
      return { ok: false, error: 'plus_required' };
    }
    if (error instanceof ApiError && error.status === 409) {
      writeCache({ date: localDateStr(), reflectsToday: DAILY_LIMIT });
      return { ok: false, error: 'daily_limit' };
    }
    return { ok: false, error: 'network' };
  }
}

/**
 * Submit one Reflect. Returns the server snapshot on success, or a typed error
 * the screen maps to a message. Refreshes the local count cache from whichever
 * the server reports -- success or daily_limit both carry the true count.
 */
export async function submitReflect(params: {
  promptId: number;
  body: string;
  /** New Lens routes here with a source tag. */
  sourceKit?: 'new_lens';
  /**
   * Co-creation / 共享回忆开关: matched items also land in the shared memory
   * box with this friend. Server re-verifies the friendship; a bad id just
   * skips the box write, never fails the reflect.
   */
  friendUserId?: string;
  /**
   * Which entry made this reflect (2026-07-23 三流程). 'typing' (default)
   * matches the body server-side; 'prompt' / 'items' submit explicit picks.
   */
  mode?: 'typing' | 'prompt' | 'items';
  /** prompt/items modes: the user's picks; note becomes the memory excerpt. */
  selectedItems?: { itemId: string; note?: string }[];
  /** typing mode: chips dismissed in the live-match bar (remove-only). */
  removedItemIds?: string[];
  /** typing mode: per-item notes from the edit sheet (override the label). */
  itemNotes?: Record<string, string>;
  /** "对好友可见"（细节可见性，结果页 toggle 提交后还可改）. */
  visibleToFriend?: boolean;
}): Promise<SubmitResult> {
  const mode = params.mode ?? 'typing';
  const body = params.body.trim();
  if (mode === 'typing' && body.length === 0) return { ok: false, error: 'empty' };
  if (mode !== 'typing' && (params.selectedItems?.length ?? 0) === 0) {
    return { ok: false, error: 'empty' };
  }
  if (body.length > 5000) return { ok: false, error: 'too_long' };

  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return { ok: false, error: 'network' };

  const today = localDateStr();

  try {
    const data = await apiClient.post<WireSnapshot>('/api/reflect', {
      userId,
      promptId: params.promptId,
      body,
      localDate: today,
      sourceKit: params.sourceKit,
      friendUserId: params.friendUserId,
      mode,
      selectedItems: params.selectedItems,
      removedItemIds: params.removedItemIds,
      itemNotes: params.itemNotes,
      visibleToFriend: params.visibleToFriend,
    });

    if (data.error === 'journal_kind_used') {
      const journalKind = journalKindForPrepare(params);
      writeCache({
        date: today,
        reflectsToday: Math.max(1, getReflectStateToday().reflectsToday),
        entries: { ...getJournalEntryStatesToday(), [journalKind]: 'completed' },
      });
      return { ok: false, error: 'journal_kind_used' };
    }
    if (data.error === 'daily_limit_reached') {
      writeCache({ date: today, reflectsToday: DAILY_LIMIT });
      return { ok: false, error: 'daily_limit' };
    }
    if (data.error === 'companion_not_initialized') {
      return { ok: false, error: 'companion_not_ready' };
    }
    if (data.error === 'plus_required') {
      return { ok: false, error: 'plus_required' };
    }
    if (data.error || !data.success) {
      return { ok: false, error: 'network' };
    }

    const snapshot = toSnapshot(data);
    const journalKind = journalKindForPrepare(params);
    writeCache({
      date: today,
      reflectsToday: snapshot.reflectsToday,
      lastSnapshot: snapshot,
      entries: { ...getJournalEntryStatesToday(), [journalKind]: 'completed' },
    });
    confirmCloverAward(snapshot.xpAwarded);
    return { ok: true, snapshot };
  } catch (e) {
    if (
      e instanceof ApiError
      && e.status === 403
      && typeof e.body === 'object'
      && e.body !== null
      && 'error' in e.body
      && e.body.error === 'plus_required'
    ) {
      return { ok: false, error: 'plus_required' };
    }
    // ApiError with a 409 carries the daily-limit body; other codes are network.
    if (e instanceof ApiError && e.status === 409) {
      const code = typeof e.body === 'object' && e.body && 'error' in e.body ? e.body.error : '';
      if (code === 'journal_kind_used') {
        const journalKind = journalKindForPrepare(params);
        writeCache({
          date: today,
          reflectsToday: Math.max(1, getReflectStateToday().reflectsToday),
          entries: { ...getJournalEntryStatesToday(), [journalKind]: 'completed' },
        });
        return { ok: false, error: 'journal_kind_used' };
      }
      writeCache({ date: today, reflectsToday: DAILY_LIMIT });
      return { ok: false, error: 'daily_limit' };
    }
    return { ok: false, error: 'network' };
  }
}

/**
 * "Add Memories Manually" (claim screen): overwrite this reflect's matched
 * memory excerpts with the user's own words. Fire-and-check; failures are
 * non-fatal (the rule-matched label stays).
 */
export async function editReflectMemories(
  reflectId: string,
  edits: { itemId: string; text: string; source?: MemorySource; visible?: boolean }[],
): Promise<boolean> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId || edits.length === 0) return false;
  try {
    const data = await apiClient.post<{ success?: boolean }>('/api/reflect/edit-memories', {
      userId,
      reflectId,
      edits,
    });
    if (data.success) {
      const cacheKey = reflectMemoryCacheKey(userId, reflectId);
      const cached = reflectMemoryCache.get(cacheKey);
      if (cached) {
        const editsByItem = new Map(edits.map((edit) => [edit.itemId, edit]));
        reflectMemoryCache.set(cacheKey, {
          ...cached,
          items: cached.items.map((item) => {
            const edit = editsByItem.get(item.itemId);
            return edit ? {
              ...item,
              text: edit.text,
              source: edit.source ?? item.source,
              visible: edit.visible !== false,
            } : item;
          }),
        });
      }
    }
    return !!data.success;
  } catch {
    return false;
  }
}

export type EditJournalEntryError = 'empty' | 'too_long' | 'not_found' | 'network';

export type EditJournalEntryResult =
  | {
    ok: true;
    body: string;
  }
  | { ok: false; error: EditJournalEntryError };

/**
 * Edit the written body of one published Journal. Derived Icons, Memories and
 * Connection insights remain exactly as they were at the original save.
 */
export async function editJournalEntry(
  reflectId: string,
  body: string,
): Promise<EditJournalEntryResult> {
  const normalizedBody = body.trim();
  if (normalizedBody.length > 5000) return { ok: false, error: 'too_long' };
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return { ok: false, error: 'network' };
  try {
    const result = await apiClient.post<{
      success?: boolean;
      body?: string;
    }>('/api/reflect/edit-entry', {
      userId,
      reflectId,
      body: normalizedBody,
    });
    if (!result.success) return { ok: false, error: 'network' };
    return {
      ok: true,
      body: result.body ?? normalizedBody,
    };
  } catch (error) {
    const code = error instanceof ApiError && typeof error.body === 'object' && error.body
      && 'error' in error.body ? error.body.error : '';
    if (code === 'empty' || code === 'too_long' || code === 'not_found') {
      return { ok: false, error: code };
    }
    return { ok: false, error: 'network' };
  }
}

export interface ReflectMemoryEditorData {
  shared: boolean;
  /** Optional for older servers; selected flows never support Use My Words. */
  mode?: 'typing' | 'prompt' | 'items';
  items: Array<{
    itemId: string;
    displayName: string;
    sourceExcerpt: string;
    text: string;
    source: MemorySource;
    visible: boolean;
  }>;
}

const reflectMemoryCache = new Map<string, ReflectMemoryEditorData>();
const reflectMemoryInflight = new Map<string, Promise<ReflectMemoryEditorData | null>>();

function reflectMemoryCacheKey(userId: string, reflectId: string): string {
  return `${userId}:${reflectId}`;
}

export async function fetchReflectMemories(
  reflectId: string,
  options?: { force?: boolean },
): Promise<ReflectMemoryEditorData | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return null;
  const cacheKey = reflectMemoryCacheKey(userId, reflectId);
  if (!options?.force) {
    const cached = reflectMemoryCache.get(cacheKey);
    if (cached) return cached;
    const inflight = reflectMemoryInflight.get(cacheKey);
    if (inflight) return inflight;
  }

  const request = (async () => {
    try {
      const result = await apiClient.get<{ success?: boolean } & ReflectMemoryEditorData>(
        `/api/reflect/edit-memories?userId=${encodeURIComponent(userId)}&reflectId=${encodeURIComponent(reflectId)}`,
      );
      if (!result.success) return null;
      const normalized = { shared: result.shared, mode: result.mode, items: result.items };
      reflectMemoryCache.set(cacheKey, normalized);
      return normalized;
    } catch {
      return null;
    } finally {
      reflectMemoryInflight.delete(cacheKey);
    }
  })();
  reflectMemoryInflight.set(cacheKey, request);
  return request;
}

/**
 * 右上角双开关的记忆（2026-07-23 需求: 记住上次选择）:
 * visibleToFriend — 此回忆对好友可见; shareToBox — 此回忆进共享回忆盒子.
 * Defaults: visible, not shared to box.
 */
export interface ReflectShareDefaults {
  visibleToFriend: boolean;
  shareToBox: boolean;
}

export function getReflectShareDefaults(): ReflectShareDefaults {
  try {
    const raw = storage.getString(kReflectShareDefaults.name);
    if (raw) {
      const p = JSON.parse(raw) as Partial<ReflectShareDefaults>;
      return { visibleToFriend: p.visibleToFriend !== false, shareToBox: p.shareToBox === true };
    }
  } catch {
    // fall through to defaults
  }
  return { visibleToFriend: true, shareToBox: false };
}

export function setReflectShareDefaults(d: ReflectShareDefaults): void {
  storage.set(kReflectShareDefaults.name, JSON.stringify(d));
}

/**
 * Result-page toggle: whether the paired partner can see this reflect's
 * memory DETAILS (icons always show). Fire-and-forget from the claim screen.
 */
export async function setReflectVisibility(reflectId: string, visible: boolean): Promise<boolean> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return false;
  try {
    const data = await apiClient.post<{ success?: boolean }>('/api/reflect/visibility', {
      userId,
      reflectId,
      visible,
    });
    return !!data.success;
  } catch {
    return false;
  }
}
