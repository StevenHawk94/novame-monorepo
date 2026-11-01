import type { RealtimeChannel } from '@supabase/supabase-js';

import {
  fetchFriendFeed,
  fetchFriends,
  fetchConnectionHistory,
  fetchInsights,
  fetchPairing,
  invalidatePairingCache,
  getCachedConnectionHistory,
  getCachedPairing,
  notifyRemoteSharedBoxChanged,
  type FeedEntry,
  type FriendsStatus,
  type PairingStatus,
  markConnectionDashboardRefreshed,
  shouldRefreshConnectionDashboard,
} from './friends-api';
import { supabase } from './supabase';
import { invalidateConnectionDashboard } from './connection-analysis-cache';
import { fetchBags } from './bags-api';
import { getCachedSubscriptionTier } from './subscription';
import { invalidateBurrowPair } from './burrow-store';

// This client no longer mounts legacy feeds/Connection dashboards. Cached
// rollout settings must not revive those reads; core pairing stays live.
const legacyDataEnabled = () => false;
const legacyFeedNeeded = () => legacyDataEnabled() && listeners.size > 0;

export type PairingRealtimeSnapshot = {
  pairing: PairingStatus;
  friends: FriendsStatus;
  feed: FeedEntry[];
};

type Listener = (snapshot: PairingRealtimeSnapshot) => void;
type FriendshipListener = (status: FriendsStatus) => void;
type GoodVibeListener = () => void;
type ConnectionListener = () => void;
type CourtListener = (sessionId?: string) => void;

const listeners = new Set<Listener>();
const friendshipListeners = new Set<FriendshipListener>();
const goodVibeListeners = new Set<GoodVibeListener>();
const connectionListeners = new Set<ConnectionListener>();
const courtListeners = new Set<CourtListener>();
let channel: RealtimeChannel | null = null;
let activeUserId: string | null = null;
let generation = 0;
let reconcileInFlight: Promise<void> | null = null;
let reconcileQueued: 'pairing' | 'reflect' | null = null;
let friendshipReconcileInFlight: Promise<void> | null = null;
let friendshipReconcileQueued = false;
let connectionReconcileInFlight: Promise<void> | null = null;
let connectionReconcileQueuedChanged = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempted = false;
let channelHealthy = false;

function publish(snapshot: PairingRealtimeSnapshot): void {
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch (error) {
      console.warn('[pairing] realtime listener failed:', error);
    }
  }
}

function publishFriendships(status: FriendsStatus): void {
  for (const listener of friendshipListeners) {
    try {
      listener(status);
    } catch (error) {
      console.warn('[pairing] friendship realtime listener failed:', error);
    }
  }
}

function publishGoodVibes(): void {
  for (const listener of goodVibeListeners) {
    try {
      listener();
    } catch (error) {
      console.warn('[pairing] Good Vibes realtime listener failed:', error);
    }
  }
}

function publishConnectionChanged(): void {
  for (const listener of connectionListeners) {
    try {
      listener();
    } catch (error) {
      console.warn('[pairing] Connection realtime listener failed:', error);
    }
  }
}

function publishCourtChanged(sessionId?: string): void {
  for (const listener of courtListeners) {
    try { listener(sessionId); }
    catch (error) { console.warn('[court] realtime listener failed:', error); }
  }
}

async function reconcileConnection(
  userId: string,
  expectedGeneration: number,
  options?: { knownChanged?: boolean },
): Promise<void> {
  if (activeUserId !== userId || generation !== expectedGeneration || !legacyDataEnabled() || connectionListeners.size === 0) return;
  if (connectionReconcileInFlight) {
    if (options?.knownChanged) connectionReconcileQueuedChanged = true;
    return connectionReconcileInFlight;
  }
  const request = (async () => {
    const previousHistory = getCachedConnectionHistory();
    if (options?.knownChanged) invalidateConnectionDashboard();
    const nextHistory = await fetchConnectionHistory({ incremental: true });
    const historyChanged = nextHistory.ok && (
      !previousHistory?.ok
      || nextHistory.cards.length !== previousHistory.cards.length
      || nextHistory.cards[0]?.id !== previousHistory.cards[0]?.id
    );
    const shouldFetchDashboard = getCachedSubscriptionTier() !== 'free'
      && (options?.knownChanged === true || historyChanged || shouldRefreshConnectionDashboard());
    const insightResult = shouldFetchDashboard ? await fetchInsights() : null;
    if (activeUserId !== userId || generation !== expectedGeneration) return;
    if (insightResult?.ok && insightResult.refreshPending !== true) {
      markConnectionDashboardRefreshed();
    }
    // Publish only after persistent caches contain the recovered result. A
    // preloaded hidden Connection screen can then update once, off the user's
    // navigation frame, and the next click paints the latest snapshot.
    publishConnectionChanged();
  })().catch((error) => {
    console.warn('[pairing] Connection reconcile failed:', error);
  }).finally(() => {
    // An old account's request may settle after stop/start has installed a new
    // in-flight request. It must not consume the new account's queued signal.
    if (connectionReconcileInFlight === request) {
      connectionReconcileInFlight = null;
      if (connectionReconcileQueuedChanged) {
        connectionReconcileQueuedChanged = false;
        if (activeUserId === userId && generation === expectedGeneration) {
          void reconcileConnection(userId, expectedGeneration, { knownChanged: true });
        }
      }
    }
  });
  connectionReconcileInFlight = request;
  return request;
}

async function reconcileFriendships(userId: string, expectedGeneration: number): Promise<void> {
  if (activeUserId !== userId || generation !== expectedGeneration) return;
  if (friendshipReconcileInFlight) {
    // Coalesce any number of overlapping invalidations into exactly one
    // follow-up read after the older snapshot settles.
    friendshipReconcileQueued = true;
    return friendshipReconcileInFlight;
  }
  const request = (async () => {
    try {
      const friends = await fetchFriends({ force: true });
      if (activeUserId !== userId || generation !== expectedGeneration) return;
      publishFriendships(friends);
    } catch (error) {
      console.warn('[pairing] friendship realtime reconcile failed:', error);
    }
  })().finally(() => {
    if (friendshipReconcileInFlight === request) {
      friendshipReconcileInFlight = null;
      if (friendshipReconcileQueued) {
        friendshipReconcileQueued = false;
        if (activeUserId === userId && generation === expectedGeneration) {
          void reconcileFriendships(userId, expectedGeneration);
        }
      }
    }
  });
  friendshipReconcileInFlight = request;
  return request;
}

function scheduleSingleReconnect(userId: string, expectedGeneration: number): void {
  if (reconnectTimer || reconnectAttempted || activeUserId !== userId || generation !== expectedGeneration) return;
  reconnectAttempted = true;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (activeUserId !== userId || generation !== expectedGeneration) return;
    const staleChannel = channel;
    channel = null;
    activeUserId = null;
    void (async () => {
      if (staleChannel) {
        try {
          await supabase.removeChannel(staleChannel);
        } catch {
          // startPairingRealtime below creates a fresh channel regardless.
        }
      }
      if (generation !== expectedGeneration) return;
      await startPairingRealtime(userId, { recovery: true });
    })();
  }, 1_500);
}

async function reconcile(userId: string, expectedGeneration: number): Promise<void> {
  if (activeUserId !== userId || generation !== expectedGeneration) return;
  if (reconcileInFlight) {
    reconcileQueued = 'pairing';
    return reconcileInFlight;
  }
  const request = (async () => {
    try {
      // A pairing notification is an explicit invalidation signal, so these
      // reads intentionally bypass only their TTL. The cache storage and every
      // page's normal cache-first behavior remain unchanged.
      const [pairing, friends] = await Promise.all([
        fetchPairing({ force: true }),
        fetchFriends({ force: true }),
      ]);
      const partnerId = pairing.paired ? pairing.partner?.userId : undefined;
      if (activeUserId !== userId || generation !== expectedGeneration) return;
      const feed = pairing.paired && legacyFeedNeeded() ? await fetchFriendFeed(undefined, { force: true }) : [];
      if (activeUserId !== userId || generation !== expectedGeneration) return;
      publish({ pairing, friends, feed });
      // The first visible Paired/Connection caches must not wait for the
      // heavier grouped Memories endpoint. Reconcile it independently, then
      // notify the already-preloaded Memories tab once its cache is ready.
      if (partnerId && legacyFeedNeeded()) void fetchBags('their', partnerId).then(() => {
        if (activeUserId === userId && generation === expectedGeneration) {
          publish({ pairing, friends, feed });
        }
      }).catch((error) => {
        console.warn('[pairing] partner Memories reconcile failed:', error);
      });
    } catch (error) {
      // The next channel reconnect or app foreground retries. Existing cached
      // state stays visible instead of turning a transport failure into a UI
      // or process failure.
      console.warn('[pairing] realtime reconcile failed:', error);
    }
  })().finally(() => {
    if (reconcileInFlight === request) {
      reconcileInFlight = null;
      const queued = reconcileQueued;
      reconcileQueued = null;
      if (queued && activeUserId === userId && generation === expectedGeneration) {
        if (queued === 'reflect') void reconcileReflectFeed(userId, expectedGeneration);
        else void reconcile(userId, expectedGeneration);
      }
    }
  });
  reconcileInFlight = request;
  return request;
}

async function reconcileReflectFeed(userId: string, expectedGeneration: number): Promise<void> {
  if (activeUserId !== userId || generation !== expectedGeneration || !legacyFeedNeeded()) return;
  if (reconcileInFlight) {
    // A reflection invalidation is more specific than a pairing resume. Do not
    // lose it when foreground reconciliation is already in flight.
    reconcileQueued = 'reflect';
    return reconcileInFlight;
  }
  const request = (async () => {
    try {
      const pairing = getCachedPairing() ?? await fetchPairing({ force: true });
      const partnerId = pairing.paired ? pairing.partner?.userId : undefined;
      const [friends, feed] = await Promise.all([
        fetchFriends({ force: true }),
        pairing.paired ? fetchFriendFeed(undefined, { force: true }) : Promise.resolve([]),
      ]);
      if (activeUserId !== userId || generation !== expectedGeneration) return;
      publish({ pairing, friends, feed });
      if (partnerId && legacyFeedNeeded()) void fetchBags('their', partnerId).then(() => {
        if (activeUserId === userId && generation === expectedGeneration) {
          publish({ pairing, friends, feed });
        }
      }).catch((error) => {
        console.warn('[pairing] partner Memories reflect reconcile failed:', error);
      });
    } catch (error) {
      console.warn('[pairing] reflect feed reconcile failed:', error);
    }
  })().finally(() => {
    if (reconcileInFlight === request) {
      reconcileInFlight = null;
      const queued = reconcileQueued;
      reconcileQueued = null;
      if (queued && activeUserId === userId && generation === expectedGeneration) {
        if (queued === 'reflect') void reconcileReflectFeed(userId, expectedGeneration);
        else void reconcile(userId, expectedGeneration);
      }
    }
  });
  reconcileInFlight = request;
  return request;
}

export function subscribePairingRealtime(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeFriendshipRealtime(listener: FriendshipListener): () => void {
  friendshipListeners.add(listener);
  return () => friendshipListeners.delete(listener);
}

export function subscribeGoodVibeRealtime(listener: GoodVibeListener): () => void {
  goodVibeListeners.add(listener);
  return () => goodVibeListeners.delete(listener);
}

export function subscribeConnectionRealtime(listener: ConnectionListener): () => void {
  connectionListeners.add(listener);
  if (activeUserId) void reconcileConnection(activeUserId, generation);
  return () => connectionListeners.delete(listener);
}

export function subscribeCourtRealtime(listener: CourtListener): () => void {
  courtListeners.add(listener);
  return () => courtListeners.delete(listener);
}

export async function startPairingRealtime(
  userId: string,
  options?: { recovery?: boolean },
): Promise<void> {
  let attemptGeneration: number | null = null;
  try {
    if (!options?.recovery) reconnectAttempted = false;
    if (activeUserId === userId && channel) {
      if (channelHealthy) {
        void reconcile(userId, generation);
      } else {
        scheduleSingleReconnect(userId, generation);
      }
      return;
    }

    await stopPairingRealtime();
    attemptGeneration = ++generation;

    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session || session.user.id !== userId || attemptGeneration !== generation) return;

    await supabase.realtime.setAuth(session.access_token);
    if (attemptGeneration !== generation) return;

    activeUserId = userId;
    const subscribedGeneration = attemptGeneration;
    channel = supabase
      .channel(`pairing:${userId}`, { config: { private: true } })
      .on('broadcast', { event: 'pairing_changed' }, () => {
        if (activeUserId !== userId || generation !== subscribedGeneration) return;
        invalidateBurrowPair({retainSolo:true,revalidate:true});
        invalidatePairingCache();
        void reconcile(userId, subscribedGeneration);
      })
      .on('broadcast', { event: 'friendship_invited' }, () => {
        // Invite events only invalidate the small Friends status resource.
        void reconcileFriendships(userId, subscribedGeneration);
      })
      .on('broadcast', { event: 'good_vibe_received' }, () => {
        // The event is only an invalidation signal. The protected API remains
        // authoritative for the sender, message and reply state.
        publishGoodVibes();
      })
      .on('broadcast', { event: 'reflect_feed_changed' }, (message) => {
        if (activeUserId !== userId || generation !== subscribedGeneration || !legacyDataEnabled()) return;
        // One tiny invalidation per finalized/edited reflection. No journal or
        // memory text is carried over Realtime and no polling loop is added.
        void reconcileReflectFeed(userId, subscribedGeneration);
      })
      .on('broadcast', { event: 'connection_changed' }, () => {
        // Payload is an invalidation only. Refresh both the current dashboard
        // and append-only History globally, even when the tab is hidden.
        void reconcileConnection(userId, subscribedGeneration, { knownChanged: true });
      })
      .on('broadcast', { event: 'court_changed' }, (message) => {
        const sessionId = message.payload?.session_id;
        publishCourtChanged(typeof sessionId === 'string' ? sessionId : undefined);
      })
      .on('broadcast', { event: 'shared_box_changed' }, (message) => {
        const partnerUserId = message.payload?.partner_user_id;
        const reflectId = message.payload?.reflect_id;
        if (typeof partnerUserId !== 'string' || !partnerUserId) return;
        // Treat broadcast payloads as invalidations, not authority. Only the
        // currently authenticated pairing may select which local cache moves.
        if (getCachedPairing()?.partner?.userId !== partnerUserId) return;
        notifyRemoteSharedBoxChanged(
          partnerUserId,
          typeof reflectId === 'string' && reflectId ? reflectId : undefined,
        );
      })
      .subscribe((status) => {
        if (activeUserId !== userId || generation !== subscribedGeneration) return;
        // Reconcile after every successful subscription as the delivery
        // fallback for events missed while the device was offline/backgrounded.
        if (status === 'SUBSCRIBED') {
          channelHealthy = true;
          reconnectAttempted = false;
          void reconcile(userId, subscribedGeneration);
          // Recover any Good Vibes event missed while offline or while the
          // private channel was reconnecting. The inbox gate coalesces this
          // with its launch/foreground check.
          publishGoodVibes();
          // A private broadcast may have been missed while backgrounded.
          // Invalidate once per reconnect and silently catch up only History
          // rows not already present in the local append-only cache.
          void reconcileConnection(userId, subscribedGeneration);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          channelHealthy = false;
          // One temporary recovery attempt for this failure incident. There is
          // no polling loop; foregrounding the app is the later fallback.
          scheduleSingleReconnect(userId, subscribedGeneration);
        }
      });
  } catch (error) {
    if (attemptGeneration === null || attemptGeneration === generation) {
      activeUserId = null;
      channel = null;
    }
    console.warn('[pairing] realtime start failed:', error);
  }
}

export async function resumePairingRealtime(): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user?.id;
    if (!userId) return;
    await startPairingRealtime(userId);
  } catch (error) {
    console.warn('[pairing] realtime resume failed:', error);
  }
}

export async function stopPairingRealtime(): Promise<void> {
  generation += 1;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  activeUserId = null;
  channelHealthy = false;
  reconcileInFlight = null;
  reconcileQueued = null;
  friendshipReconcileInFlight = null;
  friendshipReconcileQueued = false;
  connectionReconcileInFlight = null;
  connectionReconcileQueuedChanged = false;
  const current = channel;
  channel = null;
  if (!current) return;
  try {
    await supabase.removeChannel(current);
  } catch (error) {
    console.warn('[pairing] realtime stop failed:', error);
  }
}
