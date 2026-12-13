/**
 * Friends data + actions (C11a). A "keep your distance" model: a friend's card
 * shows the emoji of the items they collected today (resolved from the shared
 * dictionary by id), never their reflections. Entering a stable code pairs
 * both accounts immediately; there is no recipient approval step.
 */
import { syncWidgetLatestFriend } from './widget-sync';

import { apiClient } from './api';
import { supabase } from './supabase';
import { storage } from './storage';
import { kCommonItems, kConnInsights, kFriendsFeed, kFriendsStatus, kPairingStatus, kSharedBoxState } from '../shared/storage/keys';
import { localDateKey, patchAnalysisCache, readAnalysisCache } from './connection-analysis-cache';
import { shouldResumeAfterAbsence } from './analysis-refresh-policy';
import { fetchSubscriptionTier } from './subscription';
import { cacheTheirItemsFromFeed } from './bags-api';
import { mergedItemDictionary } from './remote-items';
import { sessionEpoch, sessionUserId, subscribeSessionIdentity } from './session-lifecycle';
import { cachedPartnerInvite, rememberPartnerInvite } from './partner-invite-cache';

export interface FriendCard {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  /** false only when they uploaded a real avatar; default art renders client-side. */
  isDefaultAvatar?: boolean;
  todayItemIds: string[];
  todayEmoji: string[]; // decorated from dictionary
}

export interface PendingRequest {
  friendshipId: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  /** false only when they uploaded a real avatar; default art renders client-side. */
  isDefaultAvatar?: boolean;
  /** The relationship proposed on the invitation (2026-07-24 pairing flow). */
  relationship?: string | null;
  /** Kept optional so an older persisted cache remains readable after upgrade. */
  createdAt?: string;
  expiresAt?: string;
}

export interface SentRequest {
  friendshipId: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  /** false only when they uploaded a real avatar; default art renders client-side. */
  isDefaultAvatar?: boolean;
  createdAt: string;
  expiresAt?: string;
}

export interface FriendsStatus {
  inviteCode: string | null;
  friends: FriendCard[];
  pending: PendingRequest[];
  /** Requests I sent, still unanswered (Add Friends page's Pending rows). */
  sent: SentRequest[];
}

const EMPTY_STATUS: FriendsStatus = { inviteCode: null, friends: [], pending: [], sent: [] };
const FRIENDS_CACHE_MAX_AGE_MS = 5 * 60_000;
const PAIRING_INVITATION_TTL_MS = 48 * 60 * 60_000;

function invitationIsActive(request: { createdAt?: string; expiresAt?: string }): boolean {
  const explicitExpiry = request.expiresAt ? Date.parse(request.expiresAt) : Number.NaN;
  const createdAt = request.createdAt ? Date.parse(request.createdAt) : Number.NaN;
  const expiresAt = Number.isFinite(explicitExpiry)
    ? explicitExpiry
    : Number.isFinite(createdAt)
      ? createdAt + PAIRING_INVITATION_TTL_MS
      : Number.POSITIVE_INFINITY;
  return expiresAt > Date.now();
}

function withoutExpiredInvitations(status: FriendsStatus): FriendsStatus {
  return {
    ...status,
    pending: status.pending.filter(invitationIsActive),
    sent: status.sent.filter(invitationIsActive),
  };
}

interface FriendsStatusCache {
  status: FriendsStatus;
  fetchedAtMs: number;
  localDate: string;
}

interface FriendsFeedCache {
  feed: FeedEntry[];
  fetchedAtMs: number;
  localDate: string;
  hasMore: boolean;
  nextBeforeCreatedAt?: string | null;
  nextBeforeId?: string | null;
}

let friendsStatusRequest: Promise<FriendsStatus> | null = null;
let friendsStatusForcedFollowup: Promise<FriendsStatus> | null = null;
let friendsFeedRequest: Promise<FeedEntry[]> | null = null;
let friendsFeedForcedFollowup: Promise<FeedEntry[]> | null = null;

function readFriendsStatusCache(): FriendsStatusCache | null {
  try {
    const raw = storage.getString(kFriendsStatus.name);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FriendsStatusCache | FriendsStatus;
    if ('status' in parsed && parsed.status) return parsed;
    return { status: parsed as FriendsStatus, fetchedAtMs: 0, localDate: '' };
  } catch { return null; }
}

function readFriendsFeedCache(): FriendsFeedCache | null {
  try {
    const raw = storage.getString(kFriendsFeed.name);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FriendsFeedCache | FeedEntry[];
    if (Array.isArray(parsed)) return { feed: parsed, fetchedAtMs: 0, localDate: '', hasMore: false };
    if (Array.isArray(parsed.feed)) return {
      ...parsed,
      hasMore: parsed.hasMore === true,
      nextBeforeCreatedAt: parsed.nextBeforeCreatedAt ?? null,
      nextBeforeId: parsed.nextBeforeId ?? null,
    };
  } catch { /* fall through */ }
  return null;
}

/** Last good status — the tab paints this instantly, then revalidates. */
export function getCachedFriends(): FriendsStatus {
  const status = readFriendsStatusCache()?.status ?? EMPTY_STATUS;
  return withoutExpiredInvitations({ ...status, inviteCode: cachedPartnerInvite() ?? status.inviteCode });
}

/** Last good Messages feed. */
export function getCachedFriendFeed(): FeedEntry[] {
  return readFriendsFeedCache()?.feed ?? [];
}

export interface FriendFeedPage {
  feed: FeedEntry[];
  hasMore: boolean;
  nextBeforeCreatedAt?: string | null;
  nextBeforeId?: string | null;
}

export function getCachedFriendFeedPage(): FriendFeedPage {
  const cached = readFriendsFeedCache();
  return {
    feed: cached?.feed ?? [],
    hasMore: cached?.hasMore === true,
    nextBeforeCreatedAt: cached?.nextBeforeCreatedAt ?? null,
    nextBeforeId: cached?.nextBeforeId ?? null,
  };
}

export function localDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function emojiFor(itemId: string): string {
  return mergedItemDictionary().items[itemId]?.emoji ?? '✨';
}

export function fetchFriends(options?: { force?: boolean }): Promise<FriendsStatus> {
  const today = localDateStr();
  const cached = readFriendsStatusCache();
  // A successful-but-incomplete snapshot must not cache an empty invite for
  // five minutes and defeat onboarding's early code preparation/retry.
  if (!options?.force && cached?.status.inviteCode && cached.localDate === today
    && Date.now() - cached.fetchedAtMs < FRIENDS_CACHE_MAX_AGE_MS) {
    return Promise.resolve(cached.status);
  }
  if (friendsStatusRequest) {
    if (!options?.force) return friendsStatusRequest;
    // A force refresh is an explicit invalidation signal. Reusing a request
    // that began before that signal can return the exact stale snapshot the
    // caller is trying to replace, so queue one (and only one) follow-up.
    if (!friendsStatusForcedFollowup) {
      friendsStatusForcedFollowup = friendsStatusRequest
        .then(() => fetchFriends({ force: true }))
        .finally(() => { friendsStatusForcedFollowup = null; });
    }
    return friendsStatusForcedFollowup;
  }
  const revision = pairingRevision, epoch = sessionEpoch();
  const request = (async () => {
    const { data: sess } = await supabase.auth.getSession();
    if (revision !== pairingRevision || epoch !== sessionEpoch()) return EMPTY_STATUS;
    const userId = sess.session?.user?.id;
    if (!userId) return EMPTY_STATUS;

    try {
      const data = await apiClient.get<{
        success?: boolean;
        inviteCode?: string | null;
        friends?: { userId: string; displayName: string; avatarUrl?: string; isDefaultAvatar?: boolean; todayItemIds: string[] }[];
        pending?: PendingRequest[];
        sent?: SentRequest[];
      }>(`/api/friends/status?userId=${encodeURIComponent(userId)}&localDate=${today}`);
      if (revision !== pairingRevision || epoch !== sessionEpoch()) return EMPTY_STATUS;
      if (!data.success) return getCachedFriends();
      const status = withoutExpiredInvitations({
        inviteCode: data.inviteCode ?? null,
        friends: (data.friends || []).map((f) => ({
          ...f,
          todayEmoji: f.todayItemIds.map(emojiFor),
        })),
        pending: data.pending || [],
        sent: data.sent || [],
      });
      if (status.inviteCode) rememberPartnerInvite(userId, status.inviteCode);
      storage.set(kFriendsStatus.name, JSON.stringify({
        status,
        fetchedAtMs: Date.now(),
        localDate: today,
      } satisfies FriendsStatusCache));
      return status;
    } catch {
      return getCachedFriends();
    }
  })().finally(() => { if (friendsStatusRequest === request) friendsStatusRequest = null; });
  friendsStatusRequest = request;
  return request;
}

type ConfirmedPairReceipt = { partner: NonNullable<PairingStatus['partner']>; pairVersion: string };

/** Authenticated relationship only, never prepares rooms or shared benefits. */
export async function readConfirmedPair(owner: string, code?: string): Promise<ConfirmedPairReceipt | null | undefined> {
  const epoch = sessionEpoch();
  if (owner !== sessionUserId()) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2_500);
  try {
    const result = await apiClient.get<{success?: boolean; receipt?: ConfirmedPairReceipt | null}>(
      `/api/friends/pair?userId=${encodeURIComponent(owner)}&view=receipt`,
      { signal: controller.signal, ...(code ? { headers: {'X-Burrow-Pair-Code': code} } : {}) },
    );
    if (controller.signal.aborted || epoch !== sessionEpoch() || owner !== sessionUserId()) return null;
    if (result.success && !('receipt' in result)) return undefined; // Legacy endpoint ignored the view.
    const receipt = result.receipt;
    return !controller.signal.aborted && epoch === sessionEpoch() && owner === sessionUserId() && result.success
      && receipt?.partner?.userId && /^[a-f0-9]{32}$/.test(receipt.pairVersion) ? receipt : null;
  } catch (error) {
    return !controller.signal.aborted && epoch === sessionEpoch() && owner === sessionUserId()
      && (error as {status?:number}).status === 404 ? undefined : null;
  }
  finally { clearTimeout(timeout); }
}

export async function addFriend(
  code: string,
  opts?: { relationship?: string; relationshipSince?: string; deferRefresh?: boolean },
): Promise<{ ok: boolean; error?: string; pairedName?: string; partner?: PairingStatus['partner'];pairVersion?:string }> {
  const epoch = sessionEpoch();
  const { data: sess } = await supabase.auth.getSession();
  if (epoch !== sessionEpoch()) return { ok: false, error: 'no_session' };
  const userId = sess.session?.user?.id;
  if (!userId) return { ok: false, error: 'no_session' };
  const store = import('./burrow-store').catch(() => null);
  const scope = store.then(m => m?.burrowPairGeneration());
  function adopt(partner: NonNullable<PairingStatus['partner']>, pairVersion: string,
    adventureTeam?: import('./cooperative-adventure').AdventureTeamState) {
    void Promise.all([store, scope]).then(([module, generation]) => {
      if (module && generation === module.burrowPairGeneration() && epoch === sessionEpoch() && userId === sessionUserId())
        module.confirmBurrowPair(userId!, partner, pairVersion, adventureTeam);
    }).catch(() => {});
  }
  try {
    const data = await apiClient.post<{
      success?: boolean;
      error?: string;
      pairedName?: string;
      partner?: PairingStatus['partner'];
      pairVersion?: string;
      adventureTeam?: import('./cooperative-adventure').AdventureTeamState;
    }>(
      '/api/friends/add',
      { userId, code, relationship: opts?.relationship, relationshipSince: opts?.relationshipSince, receiptVersion: 1 },
    );
    if (epoch !== sessionEpoch() || userId !== sessionUserId()) return { ok: false, error: 'no_session' };
    if (data.error) return { ok: false, error: data.error };
    if (!data.success) return { ok: false, error: 'network' };
    // Adopt only server-confirmed identity/version, never preview/code lookup
    // results or inferred Plus. Other room content still prepares normally.
    if (data.partner && data.pairVersion) adopt(data.partner, data.pairVersion, data.adventureTeam);
    const refresh = Promise.all([
      fetchFriends({ force: true }).catch(() => null),
      fetchPairing({ force: true }).catch(() => null),
      fetchSubscriptionTier(userId, { force: true }).catch(() => null),
    ]);
    // The mutation response already confirms the pair and both profiles.
    // Cache/entitlement reads must not delay its success presentation.
    if (!opts?.deferRefresh) await refresh;
    if (epoch !== sessionEpoch() || userId !== sessionUserId()) return { ok: false, error: 'no_session' };
    return { ok: true, pairedName: data.pairedName, partner: data.partner ?? null,...(data.pairVersion?{pairVersion:data.pairVersion}:{}) };
  } catch (err) {
    const e = (err as { body?: { error?: string } })?.body?.error;
    const status = (err as {status?: number})?.status;
    if ((!status || status >= 500 || e === 'already_paired' || e === 'target_already_paired')
        && epoch === sessionEpoch() && userId === sessionUserId()) {
      const receipt = await readConfirmedPair(userId, code.trim().toUpperCase());
      if (receipt && epoch === sessionEpoch() && userId === sessionUserId()) {
        adopt(receipt.partner, receipt.pairVersion);
        return { ok: true, ...receipt, pairedName: receipt.partner.displayName };
      }
    }
    return { ok: false, error: status && status < 500 ? e || 'network' : 'unconfirmed' };
  }
}

/** Resolve a Pair ID to a name WITHOUT sending anything (search-result card). */
export async function previewFriend(
  code: string,
): Promise<{ ok: boolean; targetName?: string; targetUserId?: string; targetAvatarUrl?: string; targetIsDefaultAvatar?: boolean; error?: string }> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return { ok: false, error: 'no_session' };
  try {
    const data = await apiClient.post<{
      success?: boolean;
      error?: string;
      targetName?: string;
      targetUserId?: string;
      targetAvatarUrl?: string;
      targetIsDefaultAvatar?: boolean;
    }>(
      '/api/friends/add',
      { userId, code, preview: true },
    );
    if (data.error) return { ok: false, error: data.error };
    return {
      ok: true,
      targetName: data.targetName,
      targetUserId: data.targetUserId,
      targetAvatarUrl: data.targetAvatarUrl,
      targetIsDefaultAvatar: data.targetIsDefaultAvatar,
    };
  } catch (err) {
    const e = (err as { body?: { error?: string } })?.body?.error;
    return { ok: false, error: e || 'network' };
  }
}

export async function respondFriend(
  friendshipId: string,
): Promise<{ ok: boolean; error?: string }> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return { ok: false, error: 'no_session' };
  try {
    const data = await apiClient.post<{ success?: boolean; error?: string }>(
      '/api/friends/respond', { userId, friendshipId, action: 'accept' },
    );
    if (data.error) return { ok: false, error: data.error };
    // Pair acceptance can grant this free account its partner's Duo seat.
    // Refresh the local entitlement before returning so every screen opened
    // immediately afterwards sees Plus without requiring an app restart.
    await Promise.all([
      fetchSubscriptionTier(userId, { force: true }).catch(() => null),
      fetchFriends({ force: true }).catch(() => null),
      fetchPairing({ force: true }).catch(() => null),
      fetchFriendFeed(undefined, { force: true }).catch(() => null),
    ]);
    return { ok: true };
  } catch (err) {
    const error = (err as { body?: { error?: string } })?.body?.error;
    return { ok: false, error: error || 'network' };
  }
}

// ---- v2: Messages feed, privacy, shared memory boxes (PRD §6) -------------

export interface FeedDetail {
  itemId: string;
  text: string;
}

export interface FeedEntry {
  friendUserId: string;
  friendName: string;
  friendAvatarUrl?: string;
  friendIsDefaultAvatar?: boolean;
  reflectId: string;
  createdAt: string;
  localDate?: string;
  itemIds: string[];
  /** Remember Together items belong to Ours, never Mine/Theirs. */
  isSharedMemory?: boolean;
  emoji: string[]; // decorated from the shared dictionary
  /** Present ONLY when that friend opted into sharing details (server-enforced). */
  details: FeedDetail[] | null;
  sharesDetails: boolean;
  unread: boolean;
}

/** The Messages list: friends' recent memories, unread first. */
export function fetchFriendFeed(
  range?: { start: string; end: string },
  options?: { force?: boolean; awaitWidgetSync?: boolean },
): Promise<FeedEntry[]> {
  return fetchFriendFeedPage(range, options).then((page) => page.feed);
}

/** First six visible reflections. Cached pages paint immediately. */
export function fetchFriendFeedPage(
  range?: { start: string; end: string },
  options?: { force?: boolean; awaitWidgetSync?: boolean },
): Promise<FriendFeedPage> {
  const today = localDateStr();
  const cached = readFriendsFeedCache();
  if (!range && !options?.force && cached && cached.localDate === today
    && Date.now() - cached.fetchedAtMs < FRIENDS_CACHE_MAX_AGE_MS) {
    return Promise.resolve(getCachedFriendFeedPage());
  }
  if (!range && friendsFeedRequest) {
    if (!options?.force) return friendsFeedRequest.then(() => getCachedFriendFeedPage());
    // A push tap is an explicit invalidation signal. If an older feed request
    // is already in flight, queue exactly one forced follow-up rather than
    // reusing the stale snapshot that caused the missing Home bubbles.
    if (!friendsFeedForcedFollowup) {
      friendsFeedForcedFollowup = friendsFeedRequest
        .then(() => fetchFriendFeed(undefined, options))
        .finally(() => { friendsFeedForcedFollowup = null; });
    }
    return friendsFeedForcedFollowup.then(() => getCachedFriendFeedPage());
  }
  const revision = pairingRevision, epoch = sessionEpoch();
  const request = (async () => {
    const { data: sess } = await supabase.auth.getSession();
    if (revision !== pairingRevision || epoch !== sessionEpoch()) return { feed: [], hasMore: false };
    const userId = sess.session?.user?.id;
    if (!userId) return { feed: [], hasMore: false } satisfies FriendFeedPage;
    try {
      const data = await apiClient.get<{
        success?: boolean;
        feed?: Omit<FeedEntry, 'emoji'>[];
        hasMore?: boolean;
        nextBeforeCreatedAt?: string | null;
        nextBeforeId?: string | null;
      }>(
        `/api/friends/feed?userId=${encodeURIComponent(userId)}${range ? `&start=${range.start}&end=${range.end}` : ''}`,
      );
      if (revision !== pairingRevision || epoch !== sessionEpoch()) return { feed: [], hasMore: false };
      if (!data.success || !data.feed) return range
        ? { feed: [], hasMore: false }
        : getCachedFriendFeedPage();
      const feed = data.feed.map((e) => ({ ...e, emoji: e.itemIds.map(emojiFor) }));
      const page: FriendFeedPage = {
        feed,
        hasMore: data.hasMore === true,
        nextBeforeCreatedAt: data.nextBeforeCreatedAt ?? null,
        nextBeforeId: data.nextBeforeId ?? null,
      };
      if (!range) {
        storage.set(kFriendsFeed.name, JSON.stringify({
          ...page,
          fetchedAtMs: Date.now(),
          localDate: today,
        } satisfies FriendsFeedCache));
        const byOwner = new Map<string, FeedEntry[]>();
        for (const entry of feed) {
          const current = byOwner.get(entry.friendUserId) ?? [];
          current.push(entry);
          byOwner.set(entry.friendUserId, current);
        }
        for (const [ownerUserId, entries] of byOwner) cacheTheirItemsFromFeed(ownerUserId, entries);
        const widgetSync = syncWidgetLatestFriend(feed, getCachedPairing());
        if (options?.awaitWidgetSync) await widgetSync;
        else void widgetSync;
      }
      return page;
    } catch (error) {
      if (range) throw error;
      return getCachedFriendFeedPage();
    }
  })().finally(() => {
    if (!range && revision === pairingRevision && epoch === sessionEpoch()) friendsFeedRequest = null;
  });
  if (!range) friendsFeedRequest = request.then((page) => page.feed);
  return request;
}

/** Load the next six reflections. The caller owns range-specific accumulated state. */
export async function fetchMoreFriendFeed(
  current: FriendFeedPage,
  range?: { start: string; end: string },
): Promise<FriendFeedPage> {
  if (!current.hasMore || !current.nextBeforeCreatedAt) return current;
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return current;
  const params = new URLSearchParams({
    userId,
    beforeCreatedAt: current.nextBeforeCreatedAt,
  });
  if (current.nextBeforeId) params.set('beforeId', current.nextBeforeId);
  if (range) { params.set('start', range.start); params.set('end', range.end); }
  try {
    const data = await apiClient.get<{
      success?: boolean;
      feed?: Omit<FeedEntry, 'emoji'>[];
      hasMore?: boolean;
      nextBeforeCreatedAt?: string | null;
      nextBeforeId?: string | null;
    }>(`/api/friends/feed?${params.toString()}`);
    if (!data.success || !Array.isArray(data.feed)) return current;
    const incoming = data.feed.map((entry) => ({ ...entry, emoji: entry.itemIds.map(emojiFor) }));
    const byReflect = new Map(current.feed.map((entry) => [entry.reflectId, entry]));
    for (const entry of incoming) byReflect.set(entry.reflectId, entry);
    const next: FriendFeedPage = {
      feed: [...byReflect.values()],
      hasMore: data.hasMore === true,
      nextBeforeCreatedAt: data.nextBeforeCreatedAt ?? null,
      nextBeforeId: data.nextBeforeId ?? null,
    };
    // Keep only the newest six rows in MMKV so every fresh visit paints the
    // requested default page. Deeper pages live in screen state and are loaded
    // again only when the user scrolls.
    return next;
  } catch {
    return current;
  }
}

/** Move the unread cursor for one friend (fire-and-forget safe). */
export async function markFriendRead(friendUserId: string): Promise<void> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return;
  try {
    await apiClient.post('/api/friends/read', { userId, friendUserId });
  } catch {
    // cursor is cosmetic; next fetch just shows unread again
  }
}

/** My detail-sharing switch (2026-08-10 ruling: default ON — users hide
 * individual reflects from the post-reflect reward screen instead). */
export type MemoryDetailsMode = 'all' | 'none' | 'custom';

export async function fetchSharePrivacy(): Promise<MemoryDetailsMode> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return 'custom';
  try {
    const data = await apiClient.get<{ success?: boolean; share?: boolean; mode?: MemoryDetailsMode }>(
      `/api/friends/privacy?userId=${encodeURIComponent(userId)}`,
    );
    return data.mode ?? (data.share === false ? 'none' : 'custom');
  } catch {
    return 'custom';
  }
}

export async function setSharePrivacy(mode: MemoryDetailsMode): Promise<boolean> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return false;
  try {
    const data = await apiClient.post<{ success?: boolean }>('/api/friends/privacy', {
      userId,
      mode,
    });
    if (data.success) void fetchFriendFeed(undefined, { force: true });
    return !!data.success;
  } catch {
    return false;
  }
}

export const GOOD_VIBE_MESSAGES = [
  'Love you to bits!',
  'So grateful for you.',
  'Always by your side.',
  'You mean the world.',
  'Rooting for you always!',
  'Good things are coming.',
  "You've got this!",
  'Keep shining your light.',
  'Ride or Die, No Cap',
  'Proud of you, always.',
  'Sending a big hug!',
  'Thinking of you today.',
  "Tomorrow's a fresh start.",
  'Delulu is the Solulu.',
  "Don't Let Idiots Ruin Your Day.",
  'Main Character Energy Only!',
  'More Espresso, Less Depresso.',
  'In My Rest & Healing Era.',
  'Slay the Day, Then Take a Nap.',
  'Kindness is Cool, Drama is Not.',
  'Overthinking, but Make it Cute.',
  'Every day counts, truly.',
  'Big wins ahead today!',
  'Forever on Your Team!',
  'My Favorite Notification Is You.',
] as const;

export interface GoodVibeInboxItem {
  id: string;
  senderUserId: string;
  senderName: string;
  senderAvatarUrl?: string;
  senderIsDefaultAvatar?: boolean;
  messageIndex: number;
  message: string;
  createdAt: string;
  messageType: 'initial' | 'reply';
  canReply: boolean;
}

export async function fetchUnreadGoodVibe(): Promise<GoodVibeInboxItem | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return null;
  try {
    const result = await apiClient.get<{ success?: boolean; vibe?: GoodVibeInboxItem | null }>(
      `/api/friends/good-vibes?userId=${encodeURIComponent(userId)}&localDate=${localDateStr()}`,
    );
    return result.vibe ?? null;
  } catch { return null; }
}

/**
 * Server-owned daily status for the Good Vibes entry point. `null` means the
 * status could not be checked, so callers can preserve the server-side send
 * guard without incorrectly claiming that the user has already sent today.
 */
export interface GoodVibeDailyStatus {
  sentToday: boolean;
  localDate: string;
}

export async function fetchGoodVibeDailyStatus(): Promise<GoodVibeDailyStatus | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return null;
  try {
    const result = await apiClient.get<{ success?: boolean; sentToday?: boolean; localDate?: string }>(
      `/api/friends/good-vibes?userId=${encodeURIComponent(userId)}&localDate=${localDateStr()}`,
    );
    if (!/^\d{4}-\d{2}-\d{2}$/.test(result.localDate ?? '')) return null;
    return { sentToday: result.sentToday === true, localDate: result.localDate! };
  } catch {
    return null;
  }
}

export async function sendGoodVibe(messageIndex: number, replyToId?: string): Promise<{ ok: boolean; error?: string }> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return { ok: false, error: 'network' };
  try {
    await apiClient.post('/api/friends/good-vibes', {
      userId, messageIndex, localDate: localDateStr(), replyToId,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as { body?: { error?: string } })?.body?.error || 'network' };
  }
}

export async function markGoodVibeRead(vibeId: string): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user?.id;
  if (!userId) return;
  try { await apiClient.post('/api/friends/good-vibes', { userId, action: 'read', vibeId }); } catch { /* retry next foreground */ }
}

export interface SharedBoxItem {
  id: string;
  authorUserId: string;
  itemId: string;
  reflectId?: string;
  emoji: string;
  description: string;
  source: 'manual' | 'reflect';
  createdAt: string;
}

export interface SharedBoxResult {
  items: SharedBoxItem[];
  hasUnreadFromPartner: boolean;
  readThrough: string;
  /** False means another server page may exist below the cached rows. */
  historyComplete: boolean;
  /** Last successful refresh of the newest page, not a pagination request. */
  fetchedAt: number;
  nextBeforeCreatedAt?: string | null;
  nextBeforeId?: string | null;
}

interface SharedBoxCache {
  version?: number;
  friendUserId: string;
  result: SharedBoxResult;
}

const SHARED_BOX_CACHE_VERSION = 2;

export function getCachedSharedBox(friendUserId?: string): SharedBoxResult {
  const empty: SharedBoxResult = {
    items: [],
    hasUnreadFromPartner: false,
    readThrough: new Date(0).toISOString(),
    historyComplete: false,
    fetchedAt: 0,
  };
  const raw = storage.getString(kSharedBoxState.name);
  if (!raw) return empty;
  try {
    const cached = JSON.parse(raw) as SharedBoxCache;
    if (cached.version !== SHARED_BOX_CACHE_VERSION) return empty;
    if (friendUserId && cached.friendUserId !== friendUserId) return empty;
    if (!cached.result || !Array.isArray(cached.result.items)) return empty;
    return {
      ...cached.result,
      historyComplete: cached.result.historyComplete ?? false,
      fetchedAt: cached.result.fetchedAt ?? 0,
      nextBeforeCreatedAt: cached.result.nextBeforeCreatedAt ?? null,
      nextBeforeId: cached.result.nextBeforeId ?? null,
    };
  } catch { return empty; }
}

export interface SharedBoxChange {
  friendUserId: string;
  items: SharedBoxItem[];
  /** A remote database invalidation must bypass only the Ours TTL once. */
  forceRefresh?: boolean;
}

type SharedBoxChangeListener = (change: SharedBoxChange) => void;
const sharedBoxChangeListeners = new Set<SharedBoxChangeListener>();
const sharedBoxFetchGenerations = new Map<string, number>();
const sharedBoxAppliedGenerations = new Map<string, number>();
const sharedBoxFirstRequests = new Map<string, Promise<SharedBoxResult>>();
const sharedBoxMoreRequests = new Map<string, Promise<SharedBoxResult>>();
const SHARED_BOX_PAGE_SIZE = 100;
const SHARED_BOX_CACHE_MAX_AGE_MS = 5 * 60_000;

function mergeSharedBoxItems(current: SharedBoxItem[], incoming: SharedBoxItem[]): SharedBoxItem[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function cacheSharedBox(friendUserId: string, result: SharedBoxResult): void {
  storage.set(kSharedBoxState.name, JSON.stringify({
    version: SHARED_BOX_CACHE_VERSION,
    friendUserId,
    result,
  } satisfies SharedBoxCache));
}

export function isSharedBoxCacheStale(friendUserId: string, maxAgeMs = SHARED_BOX_CACHE_MAX_AGE_MS): boolean {
  const cached = getCachedSharedBox(friendUserId);
  return cached.fetchedAt === 0 || Date.now() - cached.fetchedAt >= maxAgeMs;
}

interface SharedBoxWireResponse {
  success?: boolean;
  hasUnreadFromPartner?: boolean;
  readThrough?: string;
  hasMore?: boolean;
  nextBeforeCreatedAt?: string | null;
  nextBeforeId?: string | null;
  items?: { id: string; author_user_id: string; item_id: string; reflect_id?: string; description: string; source: 'manual' | 'reflect'; created_at: string }[];
}

function mapSharedBoxRows(rows: NonNullable<SharedBoxWireResponse['items']>): SharedBoxItem[] {
  return rows.map((row) => ({
    id: row.id,
    authorUserId: row.author_user_id,
    itemId: row.item_id,
    reflectId: row.reflect_id,
    emoji: emojiFor(row.item_id),
    description: row.description,
    source: row.source,
    createdAt: row.created_at,
  }));
}

/**
 * The creator screen is pushed above the Memories tab, so on some Expo Router
 * stacks the tab never actually loses focus. A small in-process signal makes
 * the mounted Ours collection refresh immediately after a successful create
 * instead of waiting for the user to switch tabs.
 */
export function subscribeSharedBoxChanges(listener: SharedBoxChangeListener): () => void {
  sharedBoxChangeListeners.add(listener);
  return () => sharedBoxChangeListeners.delete(listener);
}

export function notifySharedBoxChanged(friendUserId: string, items: SharedBoxItem[] = []): void {
  if (items.length > 0) {
    const cached = getCachedSharedBox(friendUserId);
    cacheSharedBox(friendUserId, {
      ...cached,
      items: mergeSharedBoxItems(cached.items, items),
    });
  }
  const change = { friendUserId, items } satisfies SharedBoxChange;
  for (const listener of sharedBoxChangeListeners) listener(change);
}

/**
 * Apply the partner's tiny realtime invalidation without polling. The existing
 * five-minute TTL remains the delivery fallback; setting fetchedAt to zero
 * only makes the next Ours read refresh immediately after this explicit event.
 */
export function notifyRemoteSharedBoxChanged(friendUserId: string, reflectId?: string): void {
  if (!friendUserId) return;
  const cached = getCachedSharedBox(friendUserId);
  cacheSharedBox(friendUserId, {
    ...cached,
    items: reflectId ? cached.items.filter((item) => item.reflectId !== reflectId) : cached.items,
    hasUnreadFromPartner: true,
    fetchedAt: 0,
  });
  const change = {
    friendUserId,
    items: [],
    forceRefresh: true,
  } satisfies SharedBoxChange;
  for (const listener of sharedBoxChangeListeners) listener(change);
}

/** Evict one locally edited Remember Together projection without showing a
 * false unread badge. The authoritative first page is fetched immediately by
 * the mounted Memories tab, or on its next focus. */
export function invalidateEditedSharedReflect(friendUserId: string, reflectId: string): void {
  if (!friendUserId || !reflectId) return;
  const cached = getCachedSharedBox(friendUserId);
  cacheSharedBox(friendUserId, {
    ...cached,
    items: cached.items.filter((item) => item.reflectId !== reflectId),
    fetchedAt: 0,
  });
  const change = { friendUserId, items: [], forceRefresh: true } satisfies SharedBoxChange;
  for (const listener of sharedBoxChangeListeners) listener(change);
}

/** The shared memory box with one friend. */
export async function fetchSharedBox(friendUserId: string, options?: { force?: boolean }): Promise<SharedBoxItem[]> {
  return (await fetchSharedBoxWithMeta(friendUserId, options)).items;
}

export function fetchSharedBoxWithMeta(
  friendUserId: string,
  options?: { force?: boolean },
): Promise<SharedBoxResult> {
  if (!options?.force && !isSharedBoxCacheStale(friendUserId)) {
    return Promise.resolve(getCachedSharedBox(friendUserId));
  }
  const inflight = sharedBoxFirstRequests.get(friendUserId);
  if (inflight) return inflight;
  const request = (async () => {
  const generation = (sharedBoxFetchGenerations.get(friendUserId) ?? 0) + 1;
  sharedBoxFetchGenerations.set(friendUserId, generation);
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return getCachedSharedBox(friendUserId);
  try {
    const data = await apiClient.get<SharedBoxWireResponse>(
      `/api/friends/box?userId=${encodeURIComponent(userId)}&friendUserId=${encodeURIComponent(friendUserId)}&limit=${SHARED_BOX_PAGE_SIZE}`,
    );
    if (!data.success || !data.items) return getCachedSharedBox(friendUserId);
    const serverItems = mapSharedBoxRows(data.items);
    const appliedGeneration = sharedBoxAppliedGenerations.get(friendUserId) ?? 0;
    if (generation < appliedGeneration) return getCachedSharedBox(friendUserId);
    // Shared rows are append-only. Preserve optimistic rows that may not have
    // reached a racing full response yet; matching ids from the server win so
    // refined descriptions are reconciled in the background.
    const cached = getCachedSharedBox(friendUserId);
    const result: SharedBoxResult = {
      items: mergeSharedBoxItems(cached.items, serverItems),
      hasUnreadFromPartner: !!data.hasUnreadFromPartner,
      readThrough: data.readThrough || new Date(0).toISOString(),
      // A latest-page refresh cannot make already cached deeper history
      // incomplete. Only an empty/first cache takes the server flag directly.
      historyComplete: cached.items.length > serverItems.length
        ? cached.historyComplete
        : !data.hasMore,
      fetchedAt: Date.now(),
      nextBeforeCreatedAt: cached.items.length > serverItems.length
        ? cached.nextBeforeCreatedAt ?? null
        : data.nextBeforeCreatedAt ?? null,
      nextBeforeId: cached.items.length > serverItems.length
        ? cached.nextBeforeId ?? null
        : data.nextBeforeId ?? null,
    };
    cacheSharedBox(friendUserId, result);
    sharedBoxAppliedGenerations.set(friendUserId, generation);
    return result;
  } catch {
    return getCachedSharedBox(friendUserId);
  }
  })().finally(() => sharedBoxFirstRequests.delete(friendUserId));
  sharedBoxFirstRequests.set(friendUserId, request);
  return request;
}

/** Fetch one older Ours page. Concurrent FlatList end events share one promise. */
export function fetchMoreSharedBox(friendUserId: string): Promise<SharedBoxResult> {
  const existing = sharedBoxMoreRequests.get(friendUserId);
  if (existing) return existing;
  const request = (async () => {
    const cached = getCachedSharedBox(friendUserId);
    if (cached.historyComplete || cached.items.length === 0) return cached;
    const { data: sess } = await supabase.auth.getSession();
    const userId = sess.session?.user?.id;
    if (!userId) return cached;
    try {
      const oldest = cached.items[cached.items.length - 1];
      const cursorCreatedAt = cached.nextBeforeCreatedAt || oldest.createdAt;
      const cursorId = cached.nextBeforeId || oldest.id;
      const data = await apiClient.get<SharedBoxWireResponse>(
        `/api/friends/box?userId=${encodeURIComponent(userId)}&friendUserId=${encodeURIComponent(friendUserId)}&limit=${SHARED_BOX_PAGE_SIZE}&beforeCreatedAt=${encodeURIComponent(cursorCreatedAt)}&beforeId=${encodeURIComponent(cursorId)}`,
      );
      if (!data.success || !data.items) return getCachedSharedBox(friendUserId);
      const current = getCachedSharedBox(friendUserId);
      const mergedItems = mergeSharedBoxItems(current.items, mapSharedBoxRows(data.items));
      const result: SharedBoxResult = {
        ...current,
        items: mergedItems,
        historyComplete: !data.hasMore,
        nextBeforeCreatedAt: data.nextBeforeCreatedAt ?? null,
        nextBeforeId: data.nextBeforeId ?? null,
      };
      cacheSharedBox(friendUserId, result);
      return result;
    } catch {
      return getCachedSharedBox(friendUserId);
    }
  })().finally(() => sharedBoxMoreRequests.delete(friendUserId));
  sharedBoxMoreRequests.set(friendUserId, request);
  return request;
}

export async function markSharedBoxRead(friendUserId: string, readThrough: string): Promise<boolean> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return false;
  try {
    const data = await apiClient.post<{ success?: boolean }>('/api/friends/box', {
      userId, friendUserId, action: 'read', readThrough,
    });
    if (data.success) {
      const cached = getCachedSharedBox(friendUserId);
      cacheSharedBox(friendUserId, { ...cached, hasUnreadFromPartner: false, readThrough });
    }
    return !!data.success;
  } catch { return false; }
}

// ---- 1:1 pairing (2026-07-23 需求: 那个愿意共享生活点滴的人) ----------------

export interface PairingStatus {
  initiatorId?:string|null;
  paired: boolean;
  partner: { userId: string; displayName: string; avatarUrl?: string; isDefaultAvatar?: boolean } | null;
  relationship?: string | null;
  relationshipSince?: string | null;
  pairedAt?: string | null;
  pairedDays?: number;
  fetchedAt?: number;
}

const PAIRING_CACHE_MAX_AGE_MS = 5 * 60_000;
let pairingRequest: Promise<PairingStatus> | null = null;
let pairingRevision = 0;
const pairingStatusListeners = new Set<(status: PairingStatus | null) => void>();
export function subscribePairingStatus(listener: (status: PairingStatus | null) => void) {
  pairingStatusListeners.add(listener);
  return () => { pairingStatusListeners.delete(listener); };
}
function publishPairingStatus(status: PairingStatus | null) {
  for (const listener of pairingStatusListeners) {
    try { listener(status); } catch { /* One unmounted observer cannot block revocation. */ }
  }
}
/** A realtime pair change revokes the old cache immediately, before any read.
 * A failed read must never restore the former partner or retain a five-minute TTL. */
export function invalidatePairingCache() {
  pairingRevision++;
  pairingRequest = null;
  friendsStatusRequest = friendsStatusForcedFollowup = null;
  friendsFeedRequest = friendsFeedForcedFollowup = null;
  const status: PairingStatus = { paired: false, partner: null, fetchedAt: 0 };
  try { storage.set(kPairingStatus.name, JSON.stringify(status)); } catch {}
  for (const key of [kCommonItems, kFriendsStatus, kFriendsFeed, kSharedBoxState, kConnInsights]) {
    try { storage.remove(key.name); } catch {}
  }
  publishPairingStatus(status);
  void syncWidgetLatestFriend([], status);
}
subscribeSessionIdentity(() => {
  pairingRevision++;
  pairingRequest = null;
  friendsStatusRequest = friendsStatusForcedFollowup = null;
  friendsFeedRequest = friendsFeedForcedFollowup = null;
  publishPairingStatus(null);
});

export function isPairingCacheStale(maxAgeMs = 5 * 60_000): boolean {
  const cached = getCachedPairing();
  return !cached?.fetchedAt || Date.now() - cached.fetchedAt >= maxAgeMs;
}

/** Cached pairing snapshot — tabs paint from this instantly on open. */
export function getCachedPairing(): PairingStatus | null {
  try {
    const raw = storage.getString(kPairingStatus.name);
    if (raw) return JSON.parse(raw) as PairingStatus;
  } catch { /* fall through */ }
  return null;
}

export function fetchPairing(options?: { force?: boolean }): Promise<PairingStatus> {
  const cached = getCachedPairing();
  if (!options?.force && cached?.fetchedAt
    && Date.now() - cached.fetchedAt < PAIRING_CACHE_MAX_AGE_MS) {
    void syncWidgetLatestFriend(getCachedFriendFeed(), cached);
    return Promise.resolve(cached);
  }
  if (pairingRequest) return pairingRequest;
  const revision = pairingRevision, epoch = sessionEpoch();
  const current = () => revision === pairingRevision && epoch === sessionEpoch();
  const request = (async () => {
    const { data: sess } = await supabase.auth.getSession();
    if (!current()) return getCachedPairing() ?? { paired: false, partner: null };
    const userId = sess.session?.user?.id;
    if (!userId) {
      const status = { paired: false, partner: null } satisfies PairingStatus;
      void syncWidgetLatestFriend([], status);
      return status;
    }
    try {
      const data = await apiClient.get<{ success?: boolean } & PairingStatus>(
        `/api/friends/pair?userId=${encodeURIComponent(userId)}`,
      );
      if (!current() || userId !== sessionUserId()) return getCachedPairing() ?? { paired: false, partner: null };
      if (!data.success) {
        const status = getCachedPairing() ?? { paired: false, partner: null };
        void syncWidgetLatestFriend(getCachedFriendFeed(), status);
        return status;
      }
      const status: PairingStatus = {
        initiatorId:data.initiatorId??null,
        paired: !!data.paired,
        partner: data.partner ?? null,
        relationship: data.relationship ?? null,
        relationshipSince: data.relationshipSince ?? null,
        pairedAt: data.pairedAt ?? null,
        pairedDays: data.pairedDays ?? 0,
        fetchedAt: Date.now(),
      };
      storage.set(kPairingStatus.name, JSON.stringify(status));
      publishPairingStatus(status);
      void syncWidgetLatestFriend(getCachedFriendFeed(), status);
      return status;
    } catch {
      const status = getCachedPairing() ?? { paired: false, partner: null };
      void syncWidgetLatestFriend(getCachedFriendFeed(), status);
      return status;
    }
  })().finally(() => { if (pairingRequest === request) pairingRequest = null; });
  pairingRequest = request;
  return request;
}

/** Pair with an accepted friend. Errors map to a short reason for the UI. */
export async function setPairing(
  friendUserId: string,
): Promise<{ ok: boolean; error?: 'not_friends' | 'already_paired' | 'partner_already_paired' | 'network' }> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return { ok: false, error: 'network' };
  try {
    const data = await apiClient.post<{ success?: boolean; error?: string }>(
      '/api/friends/pair',
      { userId, friendUserId },
    );
    if (data.success) {
      await Promise.all([
        fetchPairing({ force: true }).catch(() => null),
        fetchFriends({ force: true }).catch(() => null),
      ]);
      return { ok: true };
    }
    const e = data.error;
    if (e === 'not_friends' || e === 'already_paired' || e === 'partner_already_paired') {
      return { ok: false, error: e };
    }
    return { ok: false, error: 'network' };
  } catch (err) {
    const e = (err as { body?: { error?: string } })?.body?.error;
    if (e === 'not_friends' || e === 'already_paired' || e === 'partner_already_paired') {
      return { ok: false, error: e };
    }
    return { ok: false, error: 'network' };
  }
}

export async function unsetPairing(): Promise<boolean> {
  const epoch = sessionEpoch();
  const { data: sess } = await supabase.auth.getSession();
  if (epoch !== sessionEpoch()) return false;
  const userId = sess.session?.user?.id;
  if (!userId) return false;
  try {
    const data = await apiClient.delete<{ success?: boolean }>('/api/friends/pair', { userId });
    if (!data.success || epoch !== sessionEpoch() || userId !== sessionUserId()) return false;
    invalidatePairingCache();
    // This DELETE is authenticated confirmation, unlike fetchedAt:0 cache
    // invalidation. Success-page continuations must revoke immediately too.
    publishPairingStatus({paired:false,partner:null,fetchedAt:Date.now()});
    return true;
  } catch {
    return false;
  }
}

/** The partner's icon stream for one day (widget + paired view). */
export interface PairedFeed {
  paired: boolean;
  partner: { userId: string; displayName: string; avatarUrl?: string; isDefaultAvatar?: boolean } | null;
  date: string;
  items: { itemId: string; reflectId: string; createdAt: string }[];
}

export async function fetchPairedFeed(date?: string): Promise<PairedFeed> {
  const empty: PairedFeed = { paired: false, partner: null, date: date ?? localDateStr(), items: [] };
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return empty;
  try {
    const d = date ?? localDateStr();
    const data = await apiClient.get<{ success?: boolean } & PairedFeed>(
      `/api/friends/paired-feed?userId=${encodeURIComponent(userId)}&date=${d}`,
    );
    if (!data.success) return empty;
    return { paired: !!data.paired, partner: data.partner ?? null, date: data.date ?? d, items: data.items ?? [] };
  } catch {
    return empty;
  }
}

// ---- Connection Dashboard (2026-07-24) --------------------------------------

export interface CommonItem {
  itemId: string;
  mine: { text: string; reflectId: string; createdAt: string };
  partner: { text: string | null; createdAt: string };
}

/** 板块3: up to 8 items both members reflected recently. */
export function getCachedCommonItems(): CommonItem[] {
  try {
    const raw = storage.getString(kCommonItems.name);
    if (raw) return JSON.parse(raw) as CommonItem[];
  } catch { /* fall through */ }
  return [];
}

export async function fetchCommonItems(): Promise<CommonItem[]> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) return [];
  try {
    const data = await apiClient.get<{ success?: boolean; items?: CommonItem[] }>(
      `/api/friends/common-items?userId=${encodeURIComponent(userId)}`,
    );
    if (!data.success) return getCachedCommonItems();
    const items = data.items ?? [];
    storage.set(kCommonItems.name, JSON.stringify(items));
    return items;
  } catch {
    return getCachedCommonItems();
  }
}

export function invalidateCommonItemsCache(): void {
  storage.remove(kCommonItems.name);
}

export type ConnectionModuleKey =
  | 'worth_knowing'
  | 'recent_vibe'
  | 'what_theyre_into'
  | 'how_to_show_up'
  | 'talk_about'
  | 'try_together'
  | 'shared_rhythm'
  | 'together_moments'
  | 'on_their_mind_us';

export interface ConnectionWaysIn {
  tag: string | null;
  title: string | null;
  description: string | null;
  action: string | null;
}

export interface ConnectionInsightCard {
  label: string;
  title: string | null;
  observation: string;
  meaning: string | null;
  takeaway: string | null;
  contentId?: string;
  parentCardId?: string;
  createdAt?: string;
  occurredOn?: string;
  waysIn?: ConnectionWaysIn;
}

export interface ConnectionInsights {
  schemaVersion: 3;
  modules: Record<ConnectionModuleKey, ConnectionInsightCard[]>;
  updatedAt?: string;
  lastProcessedReflectId?: string;
}

const CONNECTION_MODULE_KEYS: ConnectionModuleKey[] = [
  'worth_knowing', 'recent_vibe', 'what_theyre_into', 'how_to_show_up',
  'talk_about', 'try_together', 'shared_rhythm', 'together_moments', 'on_their_mind_us',
];

export type ConnectionHistorySection =
  | 'missed' | 'world' | 'ways_in' | 'between' | 'together' | 'on_their_mind';

const CONNECTION_SECTION_BY_MODULE: Record<ConnectionModuleKey, ConnectionHistorySection> = {
  worth_knowing: 'missed', recent_vibe: 'world', what_theyre_into: 'world',
  how_to_show_up: 'ways_in', talk_about: 'ways_in', try_together: 'ways_in',
  shared_rhythm: 'between',
  together_moments: 'together',
  on_their_mind_us: 'on_their_mind',
};

const CONNECTION_DEFAULT_LABEL: Record<ConnectionModuleKey, string> = {
  worth_knowing: 'Worth Noticing', recent_vibe: 'Recent Vibe', what_theyre_into: 'Interest',
  how_to_show_up: 'Support', talk_about: 'Conversation', try_together: 'Together',
  shared_rhythm: 'Shared Rhythm',
  together_moments: 'Together',
  on_their_mind_us: 'Us',
};

const CONNECTION_COPY_STOPWORDS = new Set([
  'about', 'after', 'again', 'also', 'because', 'been', 'being', 'could', 'from', 'have',
  'into', 'just', 'more', 'might', 'really', 'some', 'that', 'their', 'them', 'there',
  'they', 'this', 'today', 'with', 'would',
]);

const CONNECTION_TERM_EQUIVALENTS: Record<string, string> = {
  completed: 'complete', completing: 'complete', finished: 'complete', finishing: 'complete', done: 'complete',
  played: 'play', playing: 'play', plays: 'play',
  enjoyed: 'enjoy', enjoying: 'enjoy', enjoys: 'enjoy',
  chatted: 'talk', chatting: 'talk', talked: 'talk', talking: 'talk',
  encouraged: 'encourage', encouraging: 'encourage', comforted: 'comfort', comforting: 'comfort',
  listened: 'listen', listening: 'listen', supported: 'support', supporting: 'support',
};

function connectionTerms(value: string | null): Set<string> {
  return new Set((value ?? '').toLowerCase().match(/[a-z0-9']+/g)?.map((term) => (
    CONNECTION_TERM_EQUIVALENTS[term] ?? term
  )).filter((term) => term.length >= 3 && !CONNECTION_COPY_STOPWORDS.has(term)) ?? []);
}

function connectionCopyOverlap(left: string | null, right: string | null): { count: number; ratio: number } {
  const a = connectionTerms(left);
  const b = connectionTerms(right);
  if (!a.size || !b.size) return { count: 0, ratio: 0 };
  let count = 0;
  for (const term of a) if (b.has(term)) count += 1;
  return { count, ratio: count / Math.min(a.size, b.size) };
}

function duplicateConnectionCopy(left: string | null, right: string | null, threshold: number): boolean {
  if (!left || !right) return false;
  const a = left.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const b = right.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (a === b || (Math.min(a.length, b.length) >= 18 && (a.includes(b) || b.includes(a)))) return true;
  const shared = connectionCopyOverlap(left, right);
  return shared.count >= 2 && shared.ratio >= threshold;
}

function duplicateConnectionCards(left: ConnectionInsightCard, right: ConnectionInsightCard): boolean {
  const leftCopy = [left.title, left.observation, left.meaning, left.takeaway].filter(Boolean).join(' ');
  const rightCopy = [right.title, right.observation, right.meaning, right.takeaway].filter(Boolean).join(' ');
  return duplicateConnectionCopy(leftCopy, rightCopy, 0.8);
}

function normalizeConnectionCard(
  value: unknown,
  moduleKey: ConnectionModuleKey,
): ConnectionInsightCard | null {
  if (!value || typeof value !== 'object') return null;
  const card = value as Record<string, unknown>;
  const v8 = typeof card.contentId === 'string' && card.contentId.startsWith('v8:');
  if (v8) {
    const observation = typeof card.observation === 'string' ? card.observation.trim() : '';
    if (!observation) return null;
    const nullable = (input: unknown): string | null => (
      typeof input === 'string' && input.trim() ? input.trim() : null
    );
    const rawWays = card.waysIn && typeof card.waysIn === 'object'
      ? card.waysIn as Record<string, unknown> : null;
    return {
      label: nullable(card.label) || CONNECTION_DEFAULT_LABEL[moduleKey],
      title: nullable(card.title),
      observation,
      meaning: nullable(card.meaning),
      takeaway: nullable(card.takeaway),
      contentId: card.contentId as string,
      ...(typeof card.parentCardId === 'string' ? { parentCardId: card.parentCardId } : {}),
      ...(typeof card.createdAt === 'string' ? { createdAt: card.createdAt } : {}),
      ...(typeof card.occurredOn === 'string' ? { occurredOn: card.occurredOn } : {}),
      ...(rawWays ? {
        waysIn: {
          tag: nullable(rawWays.tag),
          title: nullable(rawWays.title),
          description: nullable(rawWays.description),
          action: nullable(rawWays.action),
        },
      } : {}),
    };
  }
  const rawLabel = typeof card.label === 'string' ? card.label.trim() : '';
  const labelWords = rawLabel.split(/\s+/).filter(Boolean);
  const label = rawLabel.length <= 36 && labelWords.length >= 1 && labelWords.length <= 3
    && /^[A-Za-z][A-Za-z'’&-]*(?:\s+[A-Za-z][A-Za-z'’&-]*){0,2}$/.test(rawLabel)
    ? rawLabel : CONNECTION_DEFAULT_LABEL[moduleKey];
  let title = typeof card.title === 'string' && card.title.trim() ? card.title.trim()
    : typeof card.headline === 'string' && card.headline.trim() ? card.headline.trim() : null;
  const observation = typeof card.observation === 'string' && card.observation.trim()
    ? card.observation.trim()
    : typeof card.body === 'string' ? card.body.trim() : '';
  if (!observation) return null;
  const optional = (primary: unknown, legacy: unknown): string | null => (
    typeof primary === 'string' && primary.trim() ? primary.trim()
      : typeof legacy === 'string' && legacy.trim() ? legacy.trim() : null
  );
  let meaning = optional(card.meaning, card.supportingText);
  let takeaway = optional(card.takeaway, card.action);
  if (duplicateConnectionCopy(title, observation, 0.64)) title = null;
  if (duplicateConnectionCopy(meaning, observation, 0.68)
    || duplicateConnectionCopy(meaning, title, 0.72)) {
    meaning = null;
  } else if (/^(?:this|that|it)\s+(?:suggests?|may|might|could|seems?|looks?)/i.test(meaning ?? '')
    && connectionCopyOverlap(meaning, observation).count >= 2) {
    meaning = null;
  }
  if (duplicateConnectionCopy(takeaway, observation, 0.82)
    || duplicateConnectionCopy(takeaway, title, 0.82)
    || duplicateConnectionCopy(takeaway, meaning, 0.82)) {
    takeaway = null;
  }
  const waysRaw = card.waysIn && typeof card.waysIn === 'object'
    ? card.waysIn as Record<string, unknown> : null;
  const waysIn = waysRaw ? {
    tag: optional(waysRaw.tag, null),
    title: optional(waysRaw.title, null),
    description: optional(waysRaw.description, null),
    action: optional(waysRaw.action, null),
  } : undefined;
  return {
    label, title, observation, meaning, takeaway,
    ...(typeof card.contentId === 'string' ? { contentId: card.contentId } : {}),
    ...(typeof card.parentCardId === 'string' ? { parentCardId: card.parentCardId } : {}),
    ...(typeof card.createdAt === 'string' ? { createdAt: card.createdAt } : {}),
    ...(typeof card.occurredOn === 'string' ? { occurredOn: card.occurredOn } : {}),
    ...(waysIn ? { waysIn } : {}),
  };
}

function normalizeConnectionInsights(value: unknown): ConnectionInsights | null {
  if (!value || typeof value !== 'object') return null;
  const insight = value as { schemaVersion?: unknown; modules?: Record<string, unknown>; updatedAt?: unknown };
  if (insight.schemaVersion !== 3 || !insight.modules) return null;
  const limits: Record<ConnectionHistorySection, number> = {
    missed: 2, world: 2, ways_in: 4, between: 1, together: 1, on_their_mind: 1,
  };
  const counts: Record<ConnectionHistorySection, number> = {
    missed: 0, world: 0, ways_in: 0, between: 0, together: 0, on_their_mind: 0,
  };
  const seenCards: ConnectionInsightCard[] = [];
  const modules = Object.fromEntries(CONNECTION_MODULE_KEYS.map((key) => {
    const section = CONNECTION_SECTION_BY_MODULE[key];
    const remaining = Math.max(0, limits[section] - counts[section]);
    const cards: ConnectionInsightCard[] = [];
    for (const raw of Array.isArray(insight.modules?.[key]) ? insight.modules[key] : []) {
      if (cards.length >= remaining) break;
      const card = normalizeConnectionCard(raw, key);
      if (!card || seenCards.some((prior) => duplicateConnectionCards(prior, card))) continue;
      seenCards.push(card);
      cards.push(card);
    }
    counts[section] += cards.length;
    return [key, cards];
  })) as Record<ConnectionModuleKey, ConnectionInsightCard[]>;
  return {
    schemaVersion: 3,
    modules,
    ...(typeof insight.updatedAt === 'string' ? { updatedAt: insight.updatedAt } : {}),
  };
}

export interface ConnectionHistoryCard extends ConnectionInsightCard {
  id: string;
  section: ConnectionHistorySection;
  moduleKey: ConnectionModuleKey;
  date: string;
  createdAt: string;
}

function normalizeConnectionHistoryCard(value: unknown): ConnectionHistoryCard | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const moduleKey = raw.moduleKey as ConnectionModuleKey;
  if (typeof raw.id !== 'string' || typeof raw.date !== 'string'
    || typeof raw.createdAt !== 'string' || !CONNECTION_MODULE_KEYS.includes(moduleKey)
    || !['missed', 'world', 'ways_in', 'between', 'together', 'on_their_mind']
      .includes(String(raw.section))) return null;
  const card = normalizeConnectionCard(raw, moduleKey);
  if (!card) return null;
  return {
    ...card,
    id: raw.id,
    date: raw.date,
    createdAt: raw.createdAt,
    moduleKey,
    section: raw.section as ConnectionHistorySection,
  };
}

export type ConnectionHistoryResult =
  | {
    ok: true; paired: boolean; unavailable?: boolean; cards: ConnectionHistoryCard[];
    hasMore?: boolean; nextBeforeCreatedAt?: string | null; nextBeforeId?: string | null;
  }
  | { ok: false; error: 'plus_required' | 'network' };

type ConnectionHistoryListener = (result: ConnectionHistoryResult) => void;

const connectionHistoryListeners = new Set<ConnectionHistoryListener>();
let connectionHistoryRequest: Promise<ConnectionHistoryResult> | null = null;
let connectionInsightsRequest: Promise<InsightsResult> | null = null;
let connectionInsightsRequestResumes = false;
let connectionInsightsResumeFollowup: Promise<InsightsResult> | null = null;

export type InsightsResult =
  | { ok: true; insights: ConnectionInsights | null; refreshPending?: boolean; resumed?: boolean }
  | { ok: false; error: 'plus_required' | 'network' };

export function getCachedInsights(): InsightsResult | null {
  const cached = (readAnalysisCache().insights as InsightsResult | undefined) ?? null;
  return cached?.ok ? { ...cached, insights: normalizeConnectionInsights(cached.insights) } : cached;
}

export function getCachedConnectionHistory(): ConnectionHistoryResult | null {
  const cached = readAnalysisCache().history as ConnectionHistoryResult | undefined;
  return cached?.ok === true
    ? { ...cached, cards: cached.cards.map(normalizeConnectionHistoryCard)
      .filter((card): card is ConnectionHistoryCard => card !== null) }
    : null;
}

export function subscribeConnectionHistory(listener: ConnectionHistoryListener): () => void {
  connectionHistoryListeners.add(listener);
  return () => connectionHistoryListeners.delete(listener);
}

function publishConnectionHistory(result: ConnectionHistoryResult): void {
  for (const listener of connectionHistoryListeners) {
    try {
      listener(result);
    } catch (error) {
      console.warn('[connection-history] listener failed:', error);
    }
  }
}

/** Cache-first daily reconciliation, plus a one-time refresh after 48h away. */
export function shouldRefreshConnectionDashboard(): boolean {
  const cache = readAnalysisCache();
  return cache.dashboardDate !== localDateKey()
    || shouldResumeAfterAbsence(2, cache.dashboardFetchedAt);
}

/** Long-absence UI signal captured before foreground activity updates the API. */
export function shouldShowConnectionResumeLoading(): boolean {
  return shouldResumeAfterAbsence(2, readAnalysisCache().dashboardFetchedAt);
}

export function markConnectionDashboardRefreshed(): void {
  patchAnalysisCache({ dashboardDate: localDateKey(), dashboardFetchedAt: Date.now() });
}

/** Plus Connection modules. The server may catch up one latest reflection. */
export function fetchInsights(options?: { resume?: boolean }): Promise<InsightsResult> {
  if (connectionInsightsRequest) {
    if (!options?.resume || connectionInsightsRequestResumes) return connectionInsightsRequest;
    // A normal cache reconciliation must not swallow the stronger resume
    // request that retries a pending durable analysis job.
    if (!connectionInsightsResumeFollowup) {
      connectionInsightsResumeFollowup = connectionInsightsRequest
        .then(() => fetchInsights({ resume: true }))
        .finally(() => {
          connectionInsightsResumeFollowup = null;
        });
    }
    return connectionInsightsResumeFollowup;
  }
  connectionInsightsRequestResumes = options?.resume === true;
  const request = (async (): Promise<InsightsResult> => {
    const { data: sess } = await supabase.auth.getSession();
    const userId = sess.session?.user?.id;
    if (!userId) return { ok: false, error: 'network' };
    const date = localDateKey();
    try {
      const data = await apiClient.get<{
        success?: boolean;
        error?: string;
        insights?: ConnectionInsights | null;
        refreshPending?: boolean;
        resumed?: boolean;
      }>(
        `/api/friends/insights?userId=${encodeURIComponent(userId)}&date=${date}&intent=view${options?.resume ? '&resume=1' : ''}`,
      );
      if (data.success) {
        const cachedResult: InsightsResult = {
          ok: true,
          insights: normalizeConnectionInsights(data.insights),
        };
        patchAnalysisCache({ insights: cachedResult });
        return {
          ...cachedResult,
          refreshPending: data.refreshPending === true,
          resumed: data.resumed === true,
        };
      }
      if (data.error === 'plus_required') {
        const res: InsightsResult = { ok: false, error: 'plus_required' };
        patchAnalysisCache({ insights: res });
        return res;
      }
      return getCachedInsights() ?? { ok: false, error: 'network' };
    } catch (err) {
      const e = (err as { body?: { error?: string } })?.body?.error;
      if (e === 'plus_required') return { ok: false, error: e };
      return getCachedInsights() ?? { ok: false, error: 'network' };
    }
  })().finally(() => {
    if (connectionInsightsRequest === request) {
      connectionInsightsRequest = null;
      connectionInsightsRequestResumes = false;
    }
  });
  connectionInsightsRequest = request;
  return request;
}

function mergeConnectionHistoryCards(
  cached: ConnectionHistoryCard[],
  incoming: ConnectionHistoryCard[],
): ConnectionHistoryCard[] {
  const byId = new Map<string, ConnectionHistoryCard>();
  for (const card of [...cached, ...incoming]) {
    if (card?.id) byId.set(card.id, card);
  }
  return [...byId.values()].sort((a, b) => {
    const dateOrder = b.date.localeCompare(a.date);
    if (dateOrder !== 0) return dateOrder;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/**
 * Append-only Connection cards. Full history is cached locally; Realtime and
 * reconnects request only rows at/after the newest cached timestamp, then
 * de-duplicate by immutable history id.
 */
export async function fetchConnectionHistory(options?: {
  start?: string | null;
  end?: string | null;
  incremental?: boolean;
  force?: boolean;
  beforeCreatedAt?: string | null;
  beforeId?: string | null;
  append?: boolean;
}): Promise<ConnectionHistoryResult> {
  const cacheable = !options?.start && !options?.end;
  const cached = cacheable ? getCachedConnectionHistory() : null;
  if (!options?.force && !options?.incremental && !options?.beforeCreatedAt && cached) return cached;
  if (cacheable && connectionHistoryRequest) return connectionHistoryRequest;

  const request = (async (): Promise<ConnectionHistoryResult> => {
    const { data: sess } = await supabase.auth.getSession();
    const userId = sess.session?.user?.id;
    if (!userId) return { ok: false, error: 'network' };
    const params = new URLSearchParams({ userId });
    if (options?.start) params.set('start', options.start);
    if (options?.end) params.set('end', options.end);
    if (options?.beforeCreatedAt) params.set('beforeCreatedAt', options.beforeCreatedAt);
    if (options?.beforeId) params.set('beforeId', options.beforeId);
    if (cacheable && options?.incremental && cached?.ok && cached.cards.length > 0) {
      params.set('since', cached.cards.reduce((latest, card) => (
        card.createdAt > latest ? card.createdAt : latest
      ), cached.cards[0].createdAt));
    }
    try {
      const result = await apiClient.get<{
        success?: boolean;
        paired?: boolean;
        unavailable?: boolean;
        cards?: ConnectionHistoryCard[];
        hasMore?: boolean;
        nextBeforeCreatedAt?: string | null;
        nextBeforeId?: string | null;
        error?: string;
      }>(`/api/friends/insights/history?${params.toString()}`);
      if (result.success) {
        const incomingCards = (Array.isArray(result.cards) ? result.cards : [])
          .map(normalizeConnectionHistoryCard)
          .filter((card): card is ConnectionHistoryCard => card !== null);
        const next: ConnectionHistoryResult = {
          ok: true,
          paired: result.paired === true,
          unavailable: result.unavailable === true,
          cards: cacheable && cached?.ok && result.paired === true && result.unavailable !== true
            ? mergeConnectionHistoryCards(cached.cards, incomingCards)
            : incomingCards,
          hasMore: cacheable && options?.incremental && cached?.ok
            ? cached.hasMore === true : result.hasMore === true,
          nextBeforeCreatedAt: cacheable && options?.incremental && cached?.ok
            ? cached.nextBeforeCreatedAt ?? null : result.nextBeforeCreatedAt ?? null,
          nextBeforeId: cacheable && options?.incremental && cached?.ok
            ? cached.nextBeforeId ?? null : result.nextBeforeId ?? null,
        };
        if (cacheable) {
          patchAnalysisCache({ history: next, historyFetchedAt: Date.now() });
          publishConnectionHistory(next);
        }
        return next;
      }
      return cached ?? { ok: false, error: result.error === 'plus_required' ? 'plus_required' : 'network' };
    } catch (error) {
      const code = (error as { body?: { error?: string } })?.body?.error;
      return cached ?? { ok: false, error: code === 'plus_required' ? 'plus_required' : 'network' };
    }
  })().finally(() => {
    if (connectionHistoryRequest === request) connectionHistoryRequest = null;
  });

  if (cacheable) connectionHistoryRequest = request;
  return request;
}

export function fetchMoreConnectionHistory(
  current: ConnectionHistoryResult,
): Promise<ConnectionHistoryResult> {
  if (!current.ok || !current.hasMore || !current.nextBeforeCreatedAt) return Promise.resolve(current);
  return fetchConnectionHistory({
    force: true,
    append: true,
    beforeCreatedAt: current.nextBeforeCreatedAt,
    beforeId: current.nextBeforeId,
  });
}
