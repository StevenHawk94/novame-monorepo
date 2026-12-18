/**
 * Both paywalls call checkoutSubscription, which checks existing ownership
 * without a store sync. Only an explicit Restore asks for native sync.
 * The global listener also sees renewals and replayed purchases. On iOS the
 * native request result must match the active account and plan for a new
 * purchase callback. Restores never run the purchase celebration or ad path.
 */
import { Platform } from 'react-native';
import { androidTrialDuration, iosTrialDuration, formatSubscriptionCurrency } from './paywall-presentation';
import { isCarrotProduct,handleCarrotPurchase,handleCarrotError,coinPurchaseBusy,setSubscriptionPurchaseGuard } from './carrot-iap';
import { prewarmCoinPrices } from './coin-store-prices';
import { sessionEpoch, sessionUserId } from './session-lifecycle';
import { withDeadline } from './async-lifecycle';
import * as Crypto from 'expo-crypto';
import {
  initConnection,
  endConnection,
  fetchProducts,
  requestPurchase,
  finishTransaction,
  restorePurchases,
  getAvailablePurchases,
  getPendingTransactionsIOS,
  presentCodeRedemptionSheetIOS,
  isEligibleForIntroOfferIOS,
  purchaseUpdatedListener,
  purchaseErrorListener,
  createPurchaseError,
  ErrorCode,
  type Purchase,
  type ExpoPurchaseError as PurchaseError,
  type ProductSubscription,
} from 'expo-iap';

import { apiClient } from './api';
import { ApiError } from '@novame/api-client';
import { clearQuotaExhausted } from './quota-flag';
import { refreshMeStats } from './me-stats';
import { ensureSession } from './auth';
import { supabase } from './supabase';
import {
  clearCachedSubscription,
  fetchSubscriptionTier,
  setCachedSubscription,
} from './subscription';
import type { PricingTierKey } from '@novame/core';
import { logStartTrial, logSubscribe } from './ad-measurement';

// ---- Purchase outcome (for paywall to react to upgrade vs downgrade) ----

/**
 * Result of a user-initiated subscribe call.
 *
 * Apple StoreKit 2 has different behavior for upgrade vs downgrade vs
 * crossgrade (same level, different duration):
 *   - new / upgrade  -> requestPurchase resolves to a Purchase, the
 *                       purchaseUpdatedListener fires with the new
 *                       transaction, money is charged immediately.
 *   - downgrade      -> requestPurchase resolves to null. NO new
 *                       transaction, NO listener fire. The change
 *                       lands in renewalInfo.autoRenewPreference and
 *                       takes effect at the end of the current
 *                       billing period.
 *   - crossgrade     -> same as downgrade for behavior purposes
 *                       (Apple treats same-level/different-duration
 *                       as deferred per StoreKit 2 docs).
 *
 * We surface these distinctions so the paywall can show the correct
 * post-purchase UX (e.g. "Welcome to Pro" vs "Your plan changes on
 * YYYY-MM-DD").
 */
export type PurchaseOutcome =
  | { kind: 'completed'; productId: string }
  | { kind: 'scheduled'; productId: string }
  | { kind: 'cancelled' };

// ---- Store product IDs ----

export const IOS_SUBSCRIPTION_PRODUCT_IDS = [
  'novame.plus.monthly',
  'novame.plus.yearly',
  'novame.plusduo.monthly',
  'novame.plusduo.yearly',
] as const;

export type IOSSubscriptionProductId =
  (typeof IOS_SUBSCRIPTION_PRODUCT_IDS)[number];

// Google Play Console currently has two separate Burrow Plus subscriptions.
// Keep this list separate because Duo exists on iOS but is not a Play product.
export const ANDROID_SUBSCRIPTION_PRODUCT_IDS = [
  'novame.plus.monthly',
  'novame.plus.yearly',
] as const;
type SubscriptionCycle = 'monthly' | 'yearly';
type PlanType = 'solo' | 'duo';

const PRODUCT_TO_TIER: Record<IOSSubscriptionProductId, PricingTierKey> = {
  'novame.plus.monthly': 'plus',
  'novame.plus.yearly': 'plus',
  'novame.plusduo.monthly': 'plus',
  'novame.plusduo.yearly': 'plus',
};

/** Seat model per product: plusduo grants an extra seat to invite one member. */
export const PRODUCT_TO_PLAN_TYPE: Record<IOSSubscriptionProductId, PlanType> = {
  'novame.plus.monthly': 'solo',
  'novame.plus.yearly': 'solo',
  'novame.plusduo.monthly': 'duo',
  'novame.plusduo.yearly': 'duo',
};

const PRODUCT_TO_CYCLE: Record<IOSSubscriptionProductId, SubscriptionCycle> = {
  'novame.plus.monthly': 'monthly',
  'novame.plus.yearly': 'yearly',
  'novame.plusduo.monthly': 'monthly',
  'novame.plusduo.yearly': 'yearly',
};

function isIOSProductId(id: string): id is IOSSubscriptionProductId {
  return (IOS_SUBSCRIPTION_PRODUCT_IDS as readonly string[]).includes(id);
}

function getPurchaseEntitlement(purchase: Purchase): {
  tier: PricingTierKey;
  cycle: SubscriptionCycle;
} | null {
  if (isIOSProductId(purchase.productId)) {
    return {
      tier: PRODUCT_TO_TIER[purchase.productId],
      cycle: PRODUCT_TO_CYCLE[purchase.productId],
    };
  }
  return null;
}

// ---- Module-level state (single listener, single connection) ----

let initialized = false;
let initIAPInFlight: Promise<void> | null = null;
let purchaseUpdateSub: { remove: () => void } | null = null;
let purchaseErrorSub: { remove: () => void } | null = null;
let reconciliationInFlight: Promise<boolean> | null = null;
type CoinRecoveryResult = 'recovered' | 'unresolved' | 'empty' | 'unavailable' | 'stale';
let coinReconciliationInFlight: { epoch: number; task: Promise<CoinRecoveryResult> } | null = null;
let alreadyOwnedRecoveryInFlight: Promise<boolean> | null = null;
let recentAlreadyOwnedRecovery: { at: number; recovered: boolean } | null = null;

// Stage 5.IAP fix: tracks transactionIds we have already processed in
// this app launch. Sandbox + Apple replay any unfinished transactions
// every time initConnection runs, AND every auto-renewal (every 5
// minutes in sandbox) fires the listener again. Without dedup we'd
// re-upload the same transaction many times. Server is upsert-safe
// but the UI complete-callback is not.
const processedTransactionIds = new Set<string>();
// Processing/dedup is not proof of a granted entitlement (e.g. a 409).
const verifiedTransactionIds = new Set<string>();

// Stage 5.IAP fix: distinguishes user-initiated purchases from queue
// replays / auto-renewals. Set to true only inside purchaseSubscription
// for the duration of the StoreKit dialog. The listener uses this flag
// to decide whether to fire onPurchaseComplete callbacks (which close
// the paywall + show the success alert). Replays / renewals must NOT
// trigger that UI -- they should just sync silently to the server.
let userInitiatedInFlight = false;
export const isSubscriptionPurchaseBusy = () => userInitiatedInFlight;
setSubscriptionPurchaseGuard(isSubscriptionPurchaseBusy);
let userInitiatedTimer: ReturnType<typeof setTimeout> | null = null;
// UUID that launched the active store sheet. It prevents a transaction from
// being uploaded under a different account if the auth session changes while
// StoreKit / Play Billing is still open.
let purchaseAccountIdInFlight: string | null = null;
let purchaseIncludesFreeTrialInFlight = false;
type IOSSubscriptionAttempt = {
  epoch: number;
  productId: IOSSubscriptionProductId;
  userId: string;
  updates: Map<string, Purchase>;
};
let iosSubscriptionAttempt: IOSSubscriptionAttempt | null = null;

function clearSubscriptionAttempt() {
  iosSubscriptionAttempt = null;
  userInitiatedInFlight = false;
  purchaseIncludesFreeTrialInFlight = false;
  purchaseAccountIdInFlight = null;
  if (userInitiatedTimer) clearTimeout(userInitiatedTimer);
  userInitiatedTimer = null;
}

// Event emitter for UI to subscribe to purchase outcomes.
type PurchaseCompleteCallback = (info: {
  tier: PricingTierKey;
  cycle: 'monthly' | 'yearly';
}) => void;
type PurchaseErrorCallback = (error: PurchaseError) => void;

const completeCallbacks = new Set<PurchaseCompleteCallback>();
const errorCallbacks = new Set<PurchaseErrorCallback>();
let pendingOwnershipError: {epoch:number; error:PurchaseError} | null = null;

class PurchasePendingError extends Error {
  constructor(message = 'Your payment is still pending in Google Play. Plus will activate automatically after Google confirms it.') {
    super(message);
    this.name = 'PurchasePendingError';
  }
}

type IapApiErrorBody = {
  code?: unknown;
  error?: unknown;
  pending?: unknown;
};

function apiErrorBody(error: unknown): IapApiErrorBody | null {
  if (!(error instanceof ApiError) || !error.body || typeof error.body !== 'object') return null;
  return error.body as IapApiErrorBody;
}

function isAndroidPurchasePending(purchase: Purchase): boolean {
  return Platform.OS === 'android' && purchase.purchaseState === 'pending';
}

function isPurchaseVerificationPending(error: unknown): boolean {
  if (error instanceof PurchasePendingError) return true;
  if (Platform.OS !== 'ios') return false;
  if (error instanceof ApiError) return error.kind === 'network' || error.status === 429 || (error.status ?? 0) >= 500;
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError' ||
    ['Operation timed out', 'Network request failed', 'Failed to fetch', 'auth_refresh_failed'].includes(error.message));
}

function purchaseFailureMessage(error: unknown): string {
  if (error instanceof PurchasePendingError) return error.message;
  if (isPurchaseVerificationPending(error)) {
    return 'Burrow is still confirming your Apple purchase. Use Restore Purchases to check the same purchase.';
  }
  const body = apiErrorBody(error);
  if (Platform.OS === 'ios' && body?.error === 'SUBSCRIPTION_NOT_ENTITLED') {
    return 'Apple does not currently show this subscription as active.';
  }
  const code = typeof body?.code === 'string' ? body.code : null;
  switch (code) {
    case 'GOOGLE_PLAY_CONFIGURATION_ERROR':
    case 'GOOGLE_PLAY_TEMPORARY_UNAVAILABLE':
      return 'Google Play confirmed the order, but Burrow could not finish syncing it yet. Your purchase is safe and will be restored automatically; please try Restore Purchases shortly.';
    case 'PURCHASE_NOT_FOUND':
      return 'Google Play has not made this order available to Burrow yet. Please wait a moment, then use Restore Purchases.';
    case 'PURCHASE_PENDING_CANCELED':
      return 'The pending Google Play payment was canceled. You have not been charged by Burrow.';
    case 'SUBSCRIPTION_NOT_ENTITLED':
      return 'Google Play does not currently show this subscription as active.';
    case 'AUTH_ACCOUNT_CHANGED':
      return 'Your account changed while the purchase was open. Return to the Burrow account that started the purchase and restore it.';
    default:
      if (typeof body?.error === 'string' && body.error) return body.error;
      if (error instanceof Error && error.message && !(error instanceof ApiError)) return error.message;
      return 'We could not finish syncing your purchase. Your order will be restored automatically; you can also use Restore Purchases.';
  }
}

export type RecoveryResult = {
  restored: boolean;
  tier?: PricingTierKey;
  cycle?: SubscriptionCycle;
  ownershipConflict?: PurchaseOwnershipConflict;
  pending?: boolean;
  error?: string;
  expired?: boolean;
  shared?: boolean;
  domainConflict?: boolean;
  review?: {id:string;state:string};
};

type RecoveryStatus = {own:boolean;plus:boolean;domainConflict:boolean;review?:RecoveryResult['review']};
let recoveryTask: {epoch:number;task:Promise<RecoveryResult>} | undefined;
let alreadyOwnedEpoch = -1;

// A purchase attempt never calls AppStore.sync(). Only explicit Restore does.
export function recoverSubscription(sync = true): Promise<RecoveryResult> {
  const epoch=sessionEpoch(), owner=sessionUserId();
  if (!owner) return Promise.resolve({restored:false,error:'Please sign in again.'});
  if(recoveryTask?.epoch===epoch)return recoveryTask.task;
  const task=(async (): Promise<RecoveryResult>=>{
    const state = withDeadline(apiClient.post<RecoveryStatus>('/api/subscriptions/recovery',{action:'status',userId:owner}),12000)
      .catch(()=>null);
    const result:RecoveryResult=await withDeadline(restoreSubscriptions(sync),sync?45000:18000)
      .catch(()=>({restored:false,pending:true}));
    const status=await state;
    if(epoch!==sessionEpoch()||owner!==sessionUserId())return {restored:false};
    if(result.restored)return result;
    if(status&&(typeof status.own!=='boolean'||typeof status.plus!=='boolean'||typeof status.domainConflict!=='boolean'))
      return result.ownershipConflict||result.pending?result:{restored:false,error:'Couldn’t check your subscription. Please try again.'};
    // Only trust an empty store read alongside authoritative server ownership.
    if(status?.own && !result.expired && !result.ownershipConflict && !result.pending && !result.error && !status.domainConflict){
      // Commit the verified tier before refreshing other views. A slow cache
      // read cannot turn the server's receipt into a pending transaction.
      try{setCachedSubscription({tier:'plus',lastFetchedAtMs:Date.now(),serverConfirmed:true});}catch{}
      void refreshSubscriptionCache({preserveExisting:true}).catch(()=>{});
      if(epoch!==sessionEpoch()||owner!==sessionUserId())return {restored:false};
      return {restored:true,tier:'plus'};
    }
    if(status?.own && result.expired && !result.ownershipConflict)return {restored:false,pending:true};
    if(!status && !result.ownershipConflict && !result.pending)
      return {restored:false,error:result.error||'Couldn’t check your subscription. Please try again.'};
    return {...result,shared:status?.plus&&!status.own,domainConflict:status?.domainConflict,review:status?.review};
  })().finally(()=>{if(recoveryTask?.epoch===epoch)recoveryTask=undefined;});
  recoveryTask={epoch,task};
  return task;
}

let checkoutEpoch:number|undefined;
export async function checkoutSubscription(product:IOSSubscriptionProductId,visible:()=>boolean):Promise<PurchaseOutcome|{kind:'recovery';result:RecoveryResult}>{
  const epoch=sessionEpoch(),owner=sessionUserId();
  if(!owner)return {kind:'recovery',result:{restored:false,error:'Please sign in again.'}};
  if(checkoutEpoch===epoch||userInitiatedInFlight)return {kind:'cancelled'};
  checkoutEpoch=epoch;
  try{
    const result=await recoverSubscription(false);
    if(!visible()||sessionEpoch()!==epoch||owner!==sessionUserId())return {kind:'cancelled'};
    if(result.restored||result.pending||result.error||result.ownershipConflict||result.shared||result.domainConflict||result.review)
      return {kind:'recovery',result};
    recentAlreadyOwnedRecovery=null;
    return await purchaseSubscription(product);
  }finally{if(checkoutEpoch===epoch)checkoutEpoch=undefined;}
}

export function recoveryFromError(e:unknown):RecoveryResult|undefined{
  return (e as {recovery?:RecoveryResult}|null)?.recovery;
}

async function recoverAlreadyOwnedPurchase(productId?: string | null): Promise<boolean> {
  const epoch=sessionEpoch();
  if(alreadyOwnedEpoch!==epoch){
    alreadyOwnedEpoch=epoch;
    recentAlreadyOwnedRecovery=null;
    alreadyOwnedRecoveryInFlight=null;
  }
  if(recentAlreadyOwnedRecovery&&Date.now()-recentAlreadyOwnedRecovery.at<3000)return recentAlreadyOwnedRecovery.recovered;
  if(alreadyOwnedRecoveryInFlight)return alreadyOwnedRecoveryInFlight;
  clearSubscriptionAttempt();
  const task=(async()=>{
    const result=await recoverSubscription(false);
    if(epoch!==sessionEpoch())return false;
    if(!result.restored&&!result.error&&!result.ownershipConflict&&!result.review&&!result.shared)result.pending=true;
    // Already-owned is a restore, never a new purchase / welcome or ad event.
    const error=createPurchaseError({code:ErrorCode.PurchaseVerificationFailed,message:'Check your existing subscription.',
      productId:productId??undefined,platform:Platform.OS==='ios'?'ios':'android'});
    handlePurchaseError(Object.assign(error,{recovery:result}));
    return result.restored;
  })();
  alreadyOwnedRecoveryInFlight=task;
  try{
    const recovered=await task;
    if(epoch===sessionEpoch())recentAlreadyOwnedRecovery={at:Date.now(),recovered};
    return recovered;
  }finally{if(alreadyOwnedRecoveryInFlight===task)alreadyOwnedRecoveryInFlight=null;}
}
type StoreEnvironment = 'sandbox' | 'production' | 'unknown';

type PurchaseOwnershipConflict = {
  storeEnvironment: StoreEnvironment;
  message: string;
  domain?: boolean;
  requestReview?: () => Promise<{id:string}>;
  diagnose?: () => Promise<{destination?:string;guest:boolean;login:boolean;domain:boolean;own:boolean;same:boolean;periodEnd:string}>;
};

function purchaseOwnershipConflict(error: unknown, purchase?:Purchase): PurchaseOwnershipConflict | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const body = error.body && typeof error.body === 'object'
    ? error.body as { code?: unknown; error?: unknown; storeEnvironment?: unknown }
    : null;
  const isOwnershipConflict = body?.code === 'PURCHASE_ACCOUNT_CONFLICT'
    || body?.error === 'Purchase belongs to another account';
  const domain=body?.code==='PURCHASE_ECONOMIC_DOMAIN_CONFLICT';
  if (!isOwnershipConflict&&!domain) return null;

  const storeEnvironment: StoreEnvironment = body?.storeEnvironment === 'sandbox'
    ? 'sandbox'
    : body?.storeEnvironment === 'production'
      ? 'production'
      : 'unknown';
  const message = storeEnvironment === 'sandbox'
    ? 'This Sandbox purchase is linked to another Burrow test account. Clear Purchase History in Settings > Developer > Sandbox Apple Account > Manage, sign out and back in, then try again.'
    : 'This purchase is linked to another Burrow account. Sign in to the Burrow account that originally purchased it, then restore purchases.';
  return {storeEnvironment,message,domain,...reviewActions(purchase)};
}

function reviewActions(purchase?:Purchase):Pick<PurchaseOwnershipConflict,'diagnose'|'requestReview'>{
  const epoch=sessionEpoch(),userId=sessionUserId(),receipt=purchase?.purchaseToken;
  if(!receipt||!userId)return {};
  const request=async<T,>(action:'review'|'diagnose')=>{
    if(epoch!==sessionEpoch()||userId!==sessionUserId())throw Error('Session changed');
    return apiClient.post<T>('/api/subscriptions/recovery',{
      userId,action,store:Platform.OS==='ios'?'apple':'google',receipt,
    });
  };
  return {diagnose:()=>request('diagnose'),requestReview:()=>request('review')};
}

async function finishOwnershipConflict(
  purchase: Purchase,
  conflict: PurchaseOwnershipConflict,
): Promise<boolean> {
  if(Platform.OS==='android'||conflict.domain)return false;
  try {
    // A verified transaction rejected for account ownership is a permanent
    // business failure for the CURRENT app account, not a transient upload
    // failure. Finishing removes it from StoreKit's update queue so it does
    // not POST 409 on every launch. The underlying entitlement remains
    // restorable after the user signs into the correct Burrow account.
    await finishTransaction({ purchase, isConsumable: false });
    console.warn(
      '[iap] finished account-conflict transaction:',
      conflict.storeEnvironment,
    );
    return true;
  } catch {
    console.warn('[iap] could not finish account-conflict transaction');
    return false;
  }
}

function notifyOwnershipConflict(
  conflict: PurchaseOwnershipConflict,
  productId: string,
): void {
  const error = createPurchaseError({
    code: ErrorCode.PurchaseVerificationFailed,
    message: conflict.message,
    productId,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  Object.assign(error,{recovery:{restored:false,ownershipConflict:conflict}});
  if (errorCallbacks.size === 0) {
    // A direct checkout may outlive its surface. Only the same session
    // can consume its result. Silent replays never enqueue alerts.
    pendingOwnershipError = {epoch:sessionEpoch(),error};
    return;
  }
  handlePurchaseError(error);
}

export function onPurchaseComplete(
  cb: PurchaseCompleteCallback,
): () => void {
  completeCallbacks.add(cb);
  return () => {
    completeCallbacks.delete(cb);
  };
}

export function onPurchaseError(
  cb: PurchaseErrorCallback,
): () => void {
  errorCallbacks.add(cb);
  if (pendingOwnershipError) {
    const pending = pendingOwnershipError;
    pendingOwnershipError = null;
    if(pending.epoch===sessionEpoch())cb(pending.error);
  }
  return () => {
    errorCallbacks.delete(cb);
  };
}

// ---- Lifecycle ----

/**
 * Initialize StoreKit 2 connection + register global listeners.
 * Idempotent: safe to call multiple times. Called once from
 * app/_layout.tsx RootLayout on mount.
 */
export async function initIAP(): Promise<void> {
  if (initialized) return;
  if (initIAPInFlight) return initIAPInFlight;

  initIAPInFlight = initializeIAP();
  try {
    await initIAPInFlight;
  } finally {
    initIAPInFlight = null;
  }
}

async function initializeIAP(): Promise<void> {

  try {
    await initConnection();
  } catch (e) {
    console.warn('[iap] initConnection failed:', e);
    return;
  }

  // Install listeners before querying purchases so a state transition that
  // happens during cold-start recovery cannot be missed.
  purchaseUpdateSub = purchaseUpdatedListener((purchase) => {
    const attempt = iosSubscriptionAttempt;
    if (attempt?.productId === purchase.productId && attempt.epoch === sessionEpoch()) {
      // OpenIAP emits an update before resolving requestPurchase. Only the
      // result returned to that request can claim its checkout.
      attempt.updates.set(purchase.id, purchase);
      return;
    }
    void handlePurchaseUpdate(purchase);
  });

  purchaseErrorSub = purchaseErrorListener((error) => {
    if (handleCarrotError(error)) return;
    if (Platform.OS === 'ios' && (iosSubscriptionAttempt || !userInitiatedInFlight)) return;
    if (Platform.OS === 'android' && error.code === ErrorCode.AlreadyOwned) {
      if (!userInitiatedInFlight || purchaseAccountIdInFlight!==sessionUserId()) return;
      void recoverAlreadyOwnedPurchase(error.productId);
      return;
    }
    handlePurchaseError(error);
  });
  initialized = true;
  // Query official coin prices as soon as the store connects, in parallel with
  // receipt recovery; opening the coin shop normally needs no new price wait.
  prewarmCoinPrices();

  // Recover active/unacknowledged transactions silently. The same idempotent
  // reconciliation runs again on auth restoration and every foreground entry.
  void reconcileAvailablePurchasesInternal();
}

async function reconcileAvailablePurchasesInternal(): Promise<boolean> {
  if (reconciliationInFlight) return reconciliationInFlight;
  reconciliationInFlight = (async () => {
    const epoch = sessionEpoch();
    const { data: sessionData } = await supabase.auth.getSession();
    if (epoch !== sessionEpoch() || !sessionData.session?.user?.id) return false;

    let restored = false;
    const purchases = await getAvailablePurchases();
    if (epoch !== sessionEpoch()) return false;
    // Separate lanes: an old subscription timeout cannot hold paid coins hostage.
    const coins = (purchases ?? []).filter(purchase => isCarrotProduct(purchase.productId));
    const subscriptions = (purchases ?? []).filter(purchase => !isCarrotProduct(purchase.productId));
    const coinRecovery = (async () => {
      for (const purchase of coins) {
        if (epoch !== sessionEpoch()) return;
        try { await handleCarrotPurchase(purchase); }
        catch (error) { console.warn('[iap] coin recovery pending:', error); }
      }
    })();
    for (const purchase of subscriptions) {
      if (epoch !== sessionEpoch()) break;
      if (!getPurchaseEntitlement(purchase) || isAndroidPurchasePending(purchase)) continue;
      const txnId = `${epoch}:${purchase.id}`;
      const before = verifiedTransactionIds.has(txnId);
      await handlePurchaseUpdate(purchase);
      if (!before && verifiedTransactionIds.has(txnId)) restored = true;
    }
    if (restored && epoch === sessionEpoch()) void refreshSubscriptionCache({ preserveExisting: true });
    await coinRecovery;
    return restored;
  })();
  try {
    return await reconciliationInFlight;
  } catch (error) {
    console.warn('[iap] purchase reconciliation failed:', error);
    return false;
  } finally {
    reconciliationInFlight = null;
  }
}

/** Reconcile purchases after auth restore and whenever the app returns active. */
export async function reconcileAvailablePurchases(): Promise<boolean> {
  if (!initialized) await initIAP();
  if (!initialized) return false;
  return reconcileAvailablePurchasesInternal();
}

/** User-requested recovery of coin receipts, independent of subscriptions. */
export function checkPendingCoinPurchases(): Promise<CoinRecoveryResult> {
  const epoch = sessionEpoch();
  if (coinReconciliationInFlight?.epoch === epoch) return coinReconciliationInFlight.task;

  const task = (async (): Promise<CoinRecoveryResult> => {
    if (!initialized) await initIAP();
    if (epoch !== sessionEpoch()) return 'stale';
    if (!initialized) return 'unavailable';
    const { data, error } = await supabase.auth.getSession();
    if (epoch !== sessionEpoch()) return 'stale';
    if (error || !data.session?.user.id) return 'unavailable';

    // The iOS default queries current entitlements, which omit consumables.
    // Query the StoreKit ledger for signed receipts, then keep only coin packs.
    const purchases = Platform.OS === 'ios'
      ? await getAvailablePurchases({ onlyIncludeActiveItemsIOS: false })
      : await getAvailablePurchases();
    let recovered = false;
    let unresolved = false;
    for (const purchase of purchases ?? []) {
      if (epoch !== sessionEpoch()) return 'stale';
      if (!isCarrotProduct(purchase.productId)) continue;
      if (Platform.OS === 'ios' && 'appAccountToken' in purchase && purchase.appAccountToken &&
          purchase.appAccountToken.toLowerCase() !== data.session.user.id.toLowerCase()) continue;
      if (await handleCarrotPurchase(purchase)) recovered = true;
      else unresolved = true;
    }
    if (epoch !== sessionEpoch()) return 'stale';
    if (unresolved) return 'unresolved';
    return recovered ? 'recovered' : 'empty';
  })().catch((): CoinRecoveryResult => epoch === sessionEpoch() ? 'unavailable' : 'stale')
    .finally(() => { if (coinReconciliationInFlight?.task === task) coinReconciliationInFlight = null; });
  coinReconciliationInFlight = { epoch, task };
  return task;
}

/**
 * Tear down on app shutdown. RootLayout unmounts only when the entire
 * app exits, so this is mostly defensive.
 */
export async function cleanupIAP(): Promise<void> {
  if (initIAPInFlight) {
    try {
      await initIAPInFlight;
    } catch {
      /* initialization already logged its failure */
    }
  }
  purchaseUpdateSub?.remove();
  purchaseErrorSub?.remove();
  purchaseUpdateSub = null;
  purchaseErrorSub = null;
  if (initialized) {
    try {
      await endConnection();
    } catch {
      /* ignore -- shutdown best-effort */
    }
    initialized = false;
    processedTransactionIds.clear();
    verifiedTransactionIds.clear();
  }
}

// ---- Product fetching (for localized storefront pricing) ----

/** Fetches and normalizes the current storefront's subscription prices. */
type AndroidOffer = {
  basePlanIdAndroid?: string | null;
  currency?: string | null;
  displayPrice: string;
  offerTokenAndroid?: string | null;
  price: number;
  pricingPhasesAndroid?: {
    pricingPhaseList: Array<{
      formattedPrice: string;
      priceAmountMicros: string;
      priceCurrencyCode: string;
      billingPeriod?: string;
      billingCycleCount?: number;
    }>;
  } | null;
};

export type SubscriptionPlanPricing = {
  displayPrice: string;
  price: number;
  currency: string;
};

export type StoreSubscriptionPricing = {
  yearly: SubscriptionPlanPricing;
  monthly: SubscriptionPlanPricing;
  yearlyPerMonth: string;
  monthlyAnnualized: string;
  yearlyTrialEligible: boolean;
  /** Display metadata only; offer selection and settlement remain unchanged. */
  yearlyTrialDuration?: import('./paywall-presentation').TrialDuration | null;
};

function hasFreePhase(offer: AndroidOffer): boolean {
  return Boolean(
    offer.pricingPhasesAndroid?.pricingPhaseList.some(
      (phase) => Number(phase.priceAmountMicros) === 0,
    ),
  );
}

async function isIOSIntroTrialEligible(
  productId: string,
  prefetchedProducts?: ProductSubscription[],
  requireKnown = false,
): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    const products = prefetchedProducts ?? await fetchSubscriptionProducts();
    const product = products.find((item) => item.id === productId) as
      | (ProductSubscription & {
          subscriptionInfoIOS?: { subscriptionGroupId?: string } | null;
          introductoryPricePaymentModeIOS?: string | null;
        })
      | undefined;
    const groupId = product?.subscriptionInfoIOS?.subscriptionGroupId;
    const hasFreeTrial = product?.introductoryPricePaymentModeIOS === 'free-trial';
    return Boolean(hasFreeTrial && groupId && await isEligibleForIntroOfferIOS(groupId));
  } catch (error) {
    console.warn('[iap] could not verify introductory-offer eligibility:', error);
    if(requireKnown)throw error;
    return false;
  }
}

function isAndroidIntroTrialEligible(
  products: ProductSubscription[],
  productId: string,
): boolean {
  if (Platform.OS !== 'android') return false;
  const product = products.find((item) => item.id === productId);
  const offers = ((product as { subscriptionOffers?: AndroidOffer[] } | undefined)
    ?.subscriptionOffers ?? []);
  return offers.some(hasFreePhase);
}

function selectAndroidOffer(
  offers: AndroidOffer[],
  cycle: SubscriptionCycle,
): AndroidOffer | undefined {
  // Prefer the configured free trial when the user is eligible. Google only
  // returns eligible offers; otherwise fall back to the active base plan.
  return cycle === 'yearly'
    ? offers.find(hasFreePhase) ?? offers[0]
    : offers[0];
}

export function getSubscriptionPlanPricing(
  products: ProductSubscription[],
  cycle: SubscriptionCycle,
): SubscriptionPlanPricing | null {
  if (Platform.OS === 'android') {
    const product = products.find((item) => item.id === `novame.plus.${cycle}`);
    const offers = ((product as { subscriptionOffers?: AndroidOffer[] } | undefined)
      ?.subscriptionOffers ?? []);
    const offer = selectAndroidOffer(offers, cycle);
    if (!offer) return null;
    // A trial offer's top-level display price can be $0.00. The final pricing
    // phase is the recurring base-plan price shown on the paywall.
    const phases = offer.pricingPhasesAndroid?.pricingPhaseList ?? [];
    const recurring = phases[phases.length - 1];
    return recurring
      ? {
          displayPrice: recurring.formattedPrice,
          price: Number(recurring.priceAmountMicros) / 1_000_000,
          currency: recurring.priceCurrencyCode || offer.currency || product?.currency || '',
        }
      : {
          displayPrice: offer.displayPrice,
          price: offer.price,
          currency: offer.currency || product?.currency || '',
        };
  }

  const product = products.find(
    (item) => item.id === `novame.plus.${cycle}`,
  );
  if (!product?.displayPrice || typeof product.price !== 'number') return null;
  return {
    displayPrice: product.displayPrice,
    price: product.price,
    currency: product.currency,
  };
}

export async function fetchSubscriptionProducts(): Promise<ProductSubscription[]> {
  if (!initialized) {
    try {
      await initIAP();
    } catch {
      return [];
    }
  }
  try {
    const products = await fetchProducts({
      skus: Platform.OS === 'android'
        ? [...ANDROID_SUBSCRIPTION_PRODUCT_IDS]
        : [...IOS_SUBSCRIPTION_PRODUCT_IDS],
      type: 'subs',
    });
    const list = Array.isArray(products) ? (products as ProductSubscription[]) : [];
    return list;
  } catch (e) {
    console.warn('[iap] fetchProducts failed:', e);
    return [];
  }
}

function formatStoreCurrency(amount: number, currency: string): string {
  return formatSubscriptionCurrency(amount, currency);
}

/**
 * Returns the complete customer-facing price model for both paywalls.
 * Charged prices are the store-provided display strings. Derived comparison
 * amounts use only the store's numeric values and currency (never USD stubs).
 */
export async function fetchStoreSubscriptionPricing(): Promise<StoreSubscriptionPricing> {
  const products = await fetchSubscriptionProducts();
  const yearly = getSubscriptionPlanPricing(products, 'yearly');
  const monthly = getSubscriptionPlanPricing(products, 'monthly');

  if (!yearly || !monthly || !yearly.currency || !monthly.currency) {
    throw new Error('Subscription prices are temporarily unavailable.');
  }

  const yearlyTrialEligible = Platform.OS === 'android'
    ? isAndroidIntroTrialEligible(products, 'novame.plus.yearly')
    : await isIOSIntroTrialEligible('novame.plus.yearly', products, true);

  return {
    yearly,
    monthly,
    yearlyPerMonth: formatStoreCurrency(yearly.price / 12, yearly.currency),
    monthlyAnnualized: formatStoreCurrency(monthly.price * 12, monthly.currency),
    yearlyTrialEligible,
    yearlyTrialDuration: yearlyTrialEligible ? (Platform.OS === 'android'
      ? androidTrialDuration(selectAndroidOffer((products.find(p => p.id === 'novame.plus.yearly') as { subscriptionOffers?: AndroidOffer[] } | undefined)?.subscriptionOffers ?? [], 'yearly'))
      : iosTrialDuration(products.find(p => p.id === 'novame.plus.yearly'))) : null,
  };
}

// ---- Purchase trigger (paywall calls this) ----

/**
 * Trigger StoreKit purchase dialog for the given product. Does NOT
 * return the purchase; the result arrives via the global listener
 * (which then notifies UI via onPurchaseComplete callbacks).
 *
 * Throws on configuration errors (e.g. native module not initialized).
 * User cancellation is NOT thrown -- it surfaces via onPurchaseError
 * listeners with code 'user-cancelled'.
 */
export async function purchaseSubscription(
  productId: IOSSubscriptionProductId,
): Promise<PurchaseOutcome> {
  const startedAt = Date.now();
  const requestedAccount = sessionUserId();
  if (coinPurchaseBusy()) throw new Error('Please finish your coin purchase first.');
  if (userInitiatedInFlight) throw new Error('A subscription purchase is already in progress.');
  const requestedEpoch = sessionEpoch();
  if (!initialized) {
    await initIAP();
  }
  if (!initialized) {
    throw new Error('The App Store connection is not ready. Please try again.');
  }

  // Purchases are allowed for guest users, but the receipt must still be
  // attached to a durable Supabase UUID. Create/restore that anonymous
  // session silently before opening StoreKit or Play Billing.
  let purchaseUserId = sessionUserId();
  if (!purchaseUserId && await ensureSession()) {
    const { data } = await supabase.auth.getSession();
    purchaseUserId = data.session?.user.id;
  }
  if (!purchaseUserId) {
    throw new Error(
      'We couldn’t prepare your account for purchase. Check your connection and try again.',
    );
  }
  const purchaseEpoch = sessionEpoch();
  if (requestedAccount && (requestedAccount !== purchaseUserId || requestedEpoch !== purchaseEpoch)) {
    throw new Error('Your account changed. Reopen the purchase page and try again.');
  }

  // Recheck after asynchronous setup; another checkout may have started while
  // authentication or the native connection was being prepared.
  if (coinPurchaseBusy()) throw new Error('Please finish your coin purchase first.');
  if (userInitiatedInFlight) throw new Error('A subscription purchase is already in progress.');
  // Android still receives its active result via the listener. iOS uses
  // the direct native result to distinguish the checkout from replays.
  userInitiatedInFlight = true;
  purchaseIncludesFreeTrialInFlight = false;
  purchaseAccountIdInFlight = purchaseUserId;
  const iosAttempt = Platform.OS === 'ios'
    ? { epoch: purchaseEpoch, productId, userId: purchaseUserId, updates: new Map<string, Purchase>() }
    : null;
  iosSubscriptionAttempt = iosAttempt;
  if (userInitiatedTimer) clearTimeout(userInitiatedTimer);
  userInitiatedTimer = setTimeout(() => {
    if (iosAttempt && (iosSubscriptionAttempt !== iosAttempt || iosAttempt.epoch !== sessionEpoch())) {
      if (iosSubscriptionAttempt === iosAttempt) clearSubscriptionAttempt();
      return;
    }
    const timedOutProductId = productId;
    userInitiatedInFlight = false;
    purchaseIncludesFreeTrialInFlight = false;
    purchaseAccountIdInFlight = null;
    userInitiatedTimer = null;
    handlePurchaseError(createPurchaseError({
      code: ErrorCode.PurchaseVerificationFailed,
      message: 'Your purchase is taking longer than expected. It will be restored automatically; you can also try Restore Purchases.',
      productId: timedOutProductId,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    }));
  }, 10 * 60 * 1000);

  try {
    // requestPurchase returns:
    //   - Purchase           -> new / upgrade (immediate, listener fires)
    //   - null               -> downgrade or crossgrade (scheduled,
    //                           NO new transaction, listener does NOT
    //                           fire). The change lives in renewalInfo.
    //                           autoRenewPreference and takes effect at
    //                           the end of the current period.
    // Cancellation throws ErrorCode.UserCancelled.
    // Android requires an eligible Play offer token alongside the SKU. Query
    // it immediately before launch instead of reusing the paywall's earlier
    // ProductDetails: Google explicitly warns that stale ProductDetails can
    // make launchBillingFlow fail.
    const cycle = PRODUCT_TO_CYCLE[productId];
    const androidProductId = productId;
    let androidOffer: string | undefined;
    if (Platform.OS === 'android') {
      const products = await fetchSubscriptionProducts();
      const product = products.find((item) => item.id === androidProductId);
      const offers = (product as { subscriptionOffers?: AndroidOffer[] } | undefined)
        ?.subscriptionOffers ?? [];
      const selectedOffer = selectAndroidOffer(offers, cycle);
      androidOffer = selectedOffer?.offerTokenAndroid ?? undefined;
      purchaseIncludesFreeTrialInFlight = Boolean(selectedOffer && hasFreePhase(selectedOffer));
    }
    if (Platform.OS === 'android' && !androidOffer) {
      throw new Error(
        `Google Play could not load the ${cycle} plan. Use a Play license tester or install the opted-in Play test-track build, then try again.`,
      );
    }
    const googleAccountId = Platform.OS === 'android' ? await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `novame:${purchaseUserId}`,
      { encoding: Crypto.CryptoEncoding.HEX },
    ) : undefined;
    if (purchaseEpoch !== sessionEpoch()) {
      throw new Error('Your account changed. Reopen the purchase page and try again.');
    }
    if (iosAttempt && typeof __DEV__ !== 'undefined' && __DEV__) {
      console.info('[iap] Native subscription payment requested', { productId, preparationMs: Date.now() - startedAt });
    }
    const result = await requestPurchase({
      request: {
        apple: { sku: productId, appAccountToken: purchaseUserId },
        google: {
          skus: [androidProductId],
          ...(googleAccountId ? { obfuscatedAccountId: googleAccountId } : {}),
          obfuscatedProfileId: purchaseUserId,
          ...(androidOffer
            ? { subscriptionOffers: [{ sku: androidProductId, offerToken: androidOffer }] }
            : {}),
        },
      },
      type: 'subs',
    });

    if (iosAttempt) {
      if (iosSubscriptionAttempt !== iosAttempt || iosAttempt.epoch !== sessionEpoch()) {
        if (iosSubscriptionAttempt === iosAttempt) clearSubscriptionAttempt();
        return { kind: 'cancelled' };
      }
      const returned = Array.isArray(result) ? result : result ? [result] : [];
      const purchase = returned.find(item => item.productId === productId);
      if (purchase) {
        const token = 'appAccountToken' in purchase ? purchase.appAccountToken : null;
        if (token?.toLowerCase() !== iosAttempt.userId.toLowerCase()) {
          clearSubscriptionAttempt();
          throw Object.assign(new Error('This purchase could not be matched to this Burrow account.'),{
            recovery: {restored:false,ownershipConflict:{storeEnvironment:'unknown',
              message:'Check the account linked to this subscription.',...reviewActions(purchase)}},
          });
        }
        // Dispatch before draining listener updates so deduplication favors
        // the transaction returned by this particular native request.
        void handlePurchaseUpdate(purchase, iosAttempt);
        return { kind: 'completed', productId };
      }
      if (returned.length) {
        const scheduled = returned.some(item => 'renewalInfoIOS' in item &&
          item.renewalInfoIOS?.autoRenewPreference === productId &&
          'appAccountToken' in item && item.appAccountToken?.toLowerCase() === iosAttempt.userId.toLowerCase());
        if (!scheduled) throw Object.assign(new Error('Apple returned a different subscription plan.'),{recovery:await recoverSubscription(false)});
      }
      clearSubscriptionAttempt();
      void refreshSubscriptionCache();
      return { kind: 'scheduled', productId };
    }

    if (result === null || result === undefined) {
      // Scheduled change -- clear the in-flight flag because the
      // listener won't fire. The paywall will show "scheduled" UI.
      userInitiatedInFlight = false;
      purchaseIncludesFreeTrialInFlight = false;
      purchaseAccountIdInFlight = null;
      if (userInitiatedTimer) {
        clearTimeout(userInitiatedTimer);
        userInitiatedTimer = null;
      }
      // Refresh the cached subscription so renewalInfo settles -- the
      // server doesn't know yet, but local cache reflects current state.
      void refreshSubscriptionCache();
      return { kind: 'scheduled', productId };
    }

    // Immediate purchase -- the listener will pick up the transaction
    // (uploadPurchaseToServer + finishTransaction + fire complete
    // callbacks). The paywall should wait for onPurchaseComplete
    // before closing, so it sees the server-confirmed tier.
    return { kind: 'completed', productId };
  } catch (e) {
    if (iosAttempt && iosSubscriptionAttempt !== iosAttempt) {
      if (iosAttempt.epoch !== sessionEpoch()) return { kind: 'cancelled' };
    } else clearSubscriptionAttempt();
    // Detect user cancellation -- expo-iap throws an error with
    // code='user-cancelled'. We don't want to surface this as a
    // failure to the UI.
    const errCode =
      typeof e === 'object' && e !== null && 'code' in e
        ? (e as { code?: string }).code
        : undefined;
    if (errCode === ErrorCode.UserCancelled) {
      return { kind: 'cancelled' };
    }
    if (iosAttempt && errCode === ErrorCode.AlreadyOwned) {
      await recoverAlreadyOwnedPurchase(productId);
      return {kind:'completed', productId};
    }
    if (iosAttempt && errCode && (errCode === ErrorCode.Pending || errCode === ErrorCode.DeferredPayment)) {
      handlePurchaseError(createPurchaseError({
        code: ErrorCode.Pending,
        message: 'Your payment is pending approval. Plus will activate after Apple confirms it.',
        productId,
        platform: 'ios',
      }));
      return { kind: 'completed', productId };
    }
    if (Platform.OS === 'android' && errCode === ErrorCode.AlreadyOwned) {
      // Play already owns the SKU when a previous verification/acknowledgement
      // attempt was interrupted. Reconcile that purchase instead of asking the
      // user to buy it again.
      const recovered = await recoverAlreadyOwnedPurchase(productId);
      return recovered
        ? { kind: 'completed', productId }
        : { kind: 'cancelled' };
    }
    throw e;
  } finally {
    if (iosAttempt?.epoch === sessionEpoch()) {
      for (const purchase of iosAttempt.updates.values()) void handlePurchaseUpdate(purchase);
    }
  }
}

// ---- Restore purchases ----

/**
 * Restore previously purchased subscriptions. The flow:
 *   1. Call restorePurchases() -- triggers StoreKit sync (no return).
 *   2. Call getAvailablePurchases() -- returns the list.
 *   3. Process each via the same upload-to-server pipeline as new
 *      purchases. The server is idempotent (upserts on
 *      apple_original_transaction_id), so re-running is safe.
 *   4. Return whether any active sub was found.
 *
 * Does NOT throw on no-purchases-found -- returns { restored: false }.
 */
export async function restoreSubscriptions(sync=true): Promise<RecoveryResult> {
  const epoch = sessionEpoch();
  const expectedUserId = sessionUserId();
  if (!initialized) {
    try {
      await initIAP();
    } catch {
      return { restored: false, error: 'The app store is temporarily unavailable. Please try again.' };
    }
  }

  // initializeIAP logs a connection failure and returns without installing
  // listeners. That is unknown store state, not an authoritative empty list.
  if (!initialized) return { restored: false, error: 'The app store is temporarily unavailable. Please try again.' };

  try {
    if (!expectedUserId || epoch !== sessionEpoch()) return {restored:false};
    if (sync) await restorePurchases(); // only in response to an explicit tap
    if (epoch !== sessionEpoch()) return { restored: false };
    const activePurchases = getAvailablePurchases();
    // A signed transaction awaiting verification can still be unfinished even
    // when StoreKit's current entitlements query does not return it.
    const unfinishedPurchases = Platform.OS === 'ios' ? getPendingTransactionsIOS() : Promise.resolve([]);
    const [active, unfinished] = await Promise.allSettled([activePurchases, unfinishedPurchases]);
    if (epoch !== sessionEpoch()) return { restored: false };
    const purchases = new Map<string, Purchase>();
    for (const result of [active, unfinished]) {
      if (result.status === 'fulfilled') {
        for (const purchase of result.value ?? []) {
          // Prefer current entitlements to a stale copy of the same unfinished transaction.
          if(!purchases.has(purchase.id))purchases.set(purchase.id, purchase);
        }
      }
    }

    let expired=false;
    let highestTier: PricingTierKey | undefined;
    let restoredCycle: SubscriptionCycle | undefined;
    let ownershipConflict: PurchaseOwnershipConflict | undefined;
    let sawPending = false;
    let firstError = [active, unfinished].some(result => result.status === 'rejected')
      ? 'The app store is temporarily unavailable. Please try again.'
      : undefined;
    // OpenIAP's pending snapshot uses the transaction ID as purchaseToken when
    // the JWS is missing. Only recover that exact transaction from StoreKit.
    // Never send the ledger, another renewal of the same SKU, or the bare ID.
    if (Platform.OS === 'ios') {
      const hasJws = (p: Purchase) => typeof p.purchaseToken === 'string'
        && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(p.purchaseToken);
      const missing = [...purchases.values()].filter(p => getPurchaseEntitlement(p) && !hasJws(p));
      if (missing.length) {
        const history = await getAvailablePurchases({onlyIncludeActiveItemsIOS:false, alsoPublishToEventListenerIOS:false})
          .catch(() => []);
        if (epoch !== sessionEpoch() || expectedUserId !== sessionUserId()) return {restored:false};
        for (const pending of missing) {
          const signed = history.find(p => p.id === pending.id && p.productId === pending.productId && hasJws(p));
          if (signed) purchases.set(pending.id, signed);
          else {
            purchases.delete(pending.id);
            sawPending = true;
          }
        }
      }
    }
    const confirmedChains=new Set<string>();
    for (const purchase of purchases.values()) {
      const chain='originalTransactionIdentifierIOS' in purchase ? purchase.originalTransactionIdentifierIOS : null;
      if(chain && confirmedChains.has(chain))continue;
      if (epoch !== sessionEpoch()) return { restored: false };
      const productId = purchase.productId;
      const entitlement = getPurchaseEntitlement(purchase);
      if (!entitlement) continue;
      if (isAndroidPurchasePending(purchase)) {
        sawPending = true;
        continue;
      }
      let verified: AppleIapResponse;
      try {
        verified = await uploadPurchaseToServer(purchase, expectedUserId);
      } catch (e) {
        if (epoch !== sessionEpoch()) return { restored: false };
        const conflict = purchaseOwnershipConflict(e,purchase);
        if (conflict) {
          ownershipConflict ??= conflict;
          await finishOwnershipConflict(purchase, conflict);
          continue;
        }
        if ((e as {body?:IapApiErrorBody})?.body?.error==='SUBSCRIPTION_NOT_ENTITLED'||
            (e as {body?:IapApiErrorBody})?.body?.code==='SUBSCRIPTION_NOT_ENTITLED') {
          // The Apple API verified the current status of the whole original
          // transaction. Rechecking its older renewals can exhaust preflight.
          if (Platform.OS === 'ios' && chain) confirmedChains.add(chain);
          expired=true;
          continue;
        }
        console.warn('[iap] restore verification unavailable');
        if (isPurchaseVerificationPending(e)) {
          sawPending = true;
          if (Platform.OS === 'ios') firstError = purchaseFailureMessage(e);
        }
        firstError ??= 'We couldn’t verify this purchase. Check your connection and try again.';
        continue;
      }
      if (epoch !== sessionEpoch()) return { restored: false };
      const confirmedTier = verified.tier;
      if (confirmedTier !== 'plus') {sawPending=true;continue;}
      // Acknowledgement may be retried independently from a committed grant.
      void finishTransaction({ purchase, isConsumable: false }).catch(()=>{});
      highestTier = pickHigherTier(highestTier, confirmedTier);
      if(chain)confirmedChains.add(chain);
      restoredCycle = verified.billingCycle==='yearly'||verified.billingCycle==='monthly'?verified.billingCycle:entitlement.cycle;
    }

    if (highestTier) {
      // Commit the verified tier before refreshing other views. A slow cache
      // read cannot turn the server's receipt into a pending transaction.
      try{setCachedSubscription({tier:'plus',lastFetchedAtMs:Date.now(),serverConfirmed:true});}catch{}
      void refreshSubscriptionCache({preserveExisting:true}).catch(()=>{});
      if (epoch !== sessionEpoch()) return { restored: false };
      return { restored: true, tier: highestTier, cycle: restoredCycle };
    }
    return {
      restored: false,
      ownershipConflict,
      expired,
      pending: sawPending,
      error: firstError,
    };
  } catch (e) {
    console.warn('[iap] restore unavailable');
    return { restored: false, error: 'The app store is temporarily unavailable. Please try again.' };
  }
}

// ---- Internal: purchase event handling ----

async function handlePurchaseUpdate(purchase: Purchase, directAttempt?: IOSSubscriptionAttempt): Promise<void> {
  if (isCarrotProduct(purchase.productId)) { await handleCarrotPurchase(purchase); return; }
  const epoch = sessionEpoch();
  const productId = purchase.productId;
  const entitlement = getPurchaseEntitlement(purchase);
  if (!entitlement) {
    console.warn('[iap] unknown productId:', productId);
    return;
  }

  // Google explicitly forbids granting or acknowledging while a purchase is
  // pending. Play will emit it again as PURCHASED and foreground recovery also
  // queries it, so keeping it unfinished is intentional.
  if (isAndroidPurchasePending(purchase)) {
    const wasUserInitiated = userInitiatedInFlight;
    userInitiatedInFlight = false;
    purchaseIncludesFreeTrialInFlight = false;
    purchaseAccountIdInFlight = null;
    if (userInitiatedTimer) {
      clearTimeout(userInitiatedTimer);
      userInitiatedTimer = null;
    }
    if (wasUserInitiated) {
      handlePurchaseError(createPurchaseError({
        code: ErrorCode.Pending,
        message: new PurchasePendingError().message,
        productId,
        platform: 'android',
      }));
    }
    return;
  }

  // Stage 5.IAP fix (Bug #7 + #8): dedup by transactionId. Sandbox
  // replays the same transaction every initConnection AND every
  // auto-renewal (~5min in sandbox). Without this, the listener
  // would re-upload + re-fire UI callbacks on every replay.
  const txnId = `${epoch}:${purchase.id}`;
  if (processedTransactionIds.has(txnId)) {
    if (directAttempt && iosSubscriptionAttempt === directAttempt && epoch === sessionEpoch()) {
      handlePurchaseError(createPurchaseError({
        code: ErrorCode.PurchaseVerificationFailed,
        message: 'Apple returned a subscription already being processed. Check Restore Purchases before trying again.',
        productId,
        platform: 'ios',
      }));
    }

    return;
  }
  processedTransactionIds.add(txnId);

  // Stage 5.IAP fix: capture the user-initiated flag at the start of
  // handling. Even if userInitiatedInFlight clears mid-flight (60s
  // timeout) we want to honor the original intent.
  const isCurrentDirect = () => !!directAttempt && iosSubscriptionAttempt === directAttempt && epoch === sessionEpoch();
  const wasUserInitiated = isCurrentDirect() || (userInitiatedInFlight && !iosSubscriptionAttempt &&
    (Platform.OS !== 'ios' || purchaseAccountIdInFlight === null));
  const startedFreeTrial = directAttempt
    ? ('offerIOS' in purchase && purchase.offerIOS?.paymentMode === 'free-trial')
    : wasUserInitiated && purchaseIncludesFreeTrialInFlight;
  const expectedUserId = directAttempt?.userId ?? (wasUserInitiated ? purchaseAccountIdInFlight : null);
  if (wasUserInitiated && !directAttempt) {
    userInitiatedInFlight = false;
    purchaseIncludesFreeTrialInFlight = false;
    purchaseAccountIdInFlight = null;
    if (userInitiatedTimer) {
      clearTimeout(userInitiatedTimer);
      userInitiatedTimer = null;
    }
  }

  let verified: AppleIapResponse;
  try {
    const verification = uploadPurchaseToServer(purchase, expectedUserId);
    verified = await (directAttempt ? withDeadline(verification, 20_000) : verification);
  } catch (e) {
    if (epoch !== sessionEpoch()) {
      if (directAttempt && iosSubscriptionAttempt === directAttempt) clearSubscriptionAttempt();
      processedTransactionIds.delete(txnId);
      return;
    }
    const report = directAttempt ? isCurrentDirect() : wasUserInitiated;
    const conflict = purchaseOwnershipConflict(e,purchase);
    if (conflict) {
      console.warn('[iap] purchase account conflict:', conflict.storeEnvironment);
      if (report) {
        if (directAttempt) clearSubscriptionAttempt();
        notifyOwnershipConflict(conflict, productId);
      }
      if (!await finishOwnershipConflict(purchase, conflict)) processedTransactionIds.delete(txnId);
      return;
    }
    console.warn('[iap] server upload pending');
    // Don't finish the transaction -- StoreKit replays it on next
    // launch and we can retry the upload then. Also remove from the
    // dedup set so a future retry can attempt again.
    processedTransactionIds.delete(txnId);
    if (report) {
      const message = purchaseFailureMessage(e);
      handlePurchaseError(createPurchaseError({
        code: isPurchaseVerificationPending(e) ? ErrorCode.Pending : ErrorCode.PurchaseVerificationFailed,
        message,
        productId,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      }));
    }
    return;
  }

  if (epoch !== sessionEpoch()) {
    if (directAttempt && iosSubscriptionAttempt === directAttempt) clearSubscriptionAttempt();
    processedTransactionIds.delete(txnId);
    return;
  }
  verifiedTransactionIds.add(txnId);
  // Server accepted -- finish the transaction so StoreKit drops it.
  void finishTransaction({ purchase, isConsumable: false }).catch(e => {
    console.warn('[iap] finishTransaction failed (non-fatal):', e);
  });

  // The verification endpoint is authoritative and already returns the
  // granted tier. Persist it immediately so closing the paywall cannot flash
  // Free while a second user-sync request is still in flight.
  const verifiedTier = verified.tier ?? 'free';
  setCachedSubscription({
    tier: verifiedTier,
    lastFetchedAtMs: Date.now(),
    serverConfirmed: true,
  });
  clearQuotaExhausted();

  // Only fire the success UI callback if this was a user tap on
  // Subscribe. Replays and silent auto-renewals must NOT close the
  // paywall or show "Subscription Active" because the user did not
  // just initiate anything.
  if (!(directAttempt ? isCurrentDirect() : wasUserInitiated)) {
    return;
  }

  if (directAttempt) clearSubscriptionAttempt();
  const { cycle } = entitlement;
  for (const cb of completeCallbacks) {
    try {
      cb({ tier: verifiedTier, cycle });
    } catch (e) {
      console.warn('[iap] completeCallback threw:', e);
    }
  }

  try {
    if (startedFreeTrial) logStartTrial({ productId, cycle });
    else logSubscribe({ productId, cycle });
  } catch (error) {
    console.warn('[iap] subscription measurement failed:', error);
  }
  const userId = sessionUserId();
  if (userId) void refreshMeStats(userId).catch(error => console.warn('[iap] me-stats refresh failed:', error));

  // Reconcile verbose subscription/profile caches after the UI has already
  // closed. This is intentionally not awaited: server verification above is
  // the durable success boundary, while this GET is redundant bookkeeping.
  void refreshSubscriptionCache({ preserveExisting: true });
}

function handlePurchaseError(error: PurchaseError): void {
  clearSubscriptionAttempt();
  // user-cancelled is silent (per expo-iap official guidance:
  // "Don't show error message, just continue").
  if (error.code === ErrorCode.UserCancelled) return;

  for (const cb of errorCallbacks) {
    try {
      cb(error);
    } catch (e) {
      console.warn('[iap] errorCallback threw:', e);
    }
  }
}

// ---- Internal: server upload + cache refresh ----

type AppleIapResponse = {
  success: boolean;
  tier?: PricingTierKey;
  billingCycle?: string;
  periodEnd?: string;
  storeEnvironment?: StoreEnvironment;
  pending?: boolean;
  code?: string;
  acknowledgementPending?: boolean;
  error?: string;
};

async function uploadPurchaseToServer(
  purchase: Purchase,
  expectedUserId: string | null = null,
): Promise<AppleIapResponse> {
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId) {
    throw new Error('No active session for IAP upload');
  }
  if (expectedUserId && userId !== expectedUserId) {
    throw new Error(
      'Your account changed while the purchase was open. Return to the account that started the purchase and restore it.',
    );
  }

  // iOS StoreKit fields (verified against PurchaseIOS interface in
  // node_modules/expo-iap/build/types.d.ts):
  //   - purchase.id                              StoreKit transaction.id
  //   - purchase.originalTransactionIdentifierIOS StoreKit originalID
  //   - purchase.productId                       e.g. "novame.pro.monthly"
  //   - purchase.expirationDateIOS               unix ms (number) or null
  //
  // Server contract (apps/api/.../apple-iap/route.js): expects
  //   { userId, transactionId, productId, originalTransactionId,
  //     expiresDate (ISO string or null) }
  const expirationMs =
    'expirationDateIOS' in purchase &&
    typeof purchase.expirationDateIOS === 'number'
      ? purchase.expirationDateIOS
      : null;
  const expiresIso = expirationMs
    ? new Date(expirationMs).toISOString()
    : null;

  const originalTxnId =
    'originalTransactionIdentifierIOS' in purchase &&
    typeof purchase.originalTransactionIdentifierIOS === 'string' &&
    purchase.originalTransactionIdentifierIOS
      ? purchase.originalTransactionIdentifierIOS
      : String(purchase.id);

  // A2: send the StoreKit 2 signed transaction (JWS) so the server can
  // verify it with Apple instead of trusting the plain fields. In expo-iap
  // 4.2.4 the unified `purchaseToken` carries the iOS JWS (types.d.ts:
  // "Unified purchase token (iOS JWS, Android purchaseToken)"). Sent now
  // (1.0.7); the server starts REQUIRING + verifying it only after 1.0.7
  // is forced live, so older clients are never broken mid-rollout.
  const jws =
    'purchaseToken' in purchase &&
    typeof purchase.purchaseToken === 'string' &&
    purchase.purchaseToken
      ? purchase.purchaseToken
      : null;

  const endpoint = Platform.OS === 'android' ? '/api/google-iap' : '/api/apple-iap';
  const body = Platform.OS === 'android'
    ? { userId, purchaseToken: jws }
    : {
        userId,
        transactionId: String(purchase.id),
        productId: purchase.productId,
        originalTransactionId: originalTxnId,
        expiresDate: expiresIso,
        jws,
      };
  let data: AppleIapResponse;
  try {
    data = await apiClient.post<AppleIapResponse>(endpoint, body);
  } catch (error) {
    const response = apiErrorBody(error);
    // A stale Supabase access token must not strand a completed store order.
    // Refresh exactly once, verify that the user identity did not change, then
    // retry the same idempotent purchase token.
    if (
      Platform.OS === 'android'
      && error instanceof ApiError
      && error.status === 401
      && response?.code === 'AUTH_INVALID'
    ) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !refreshed.session) throw error;
      if (refreshed.session.user.id !== userId) {
        throw new Error(
          'Your account changed while the purchase was being verified. Return to the account that started it and restore purchases.',
        );
      }
      data = await apiClient.post<AppleIapResponse>(endpoint, body);
    } else {
      throw error;
    }
  }

  if (data.pending || data.code === 'PURCHASE_PENDING' || (data.success && data.tier!=='plus')) {
    throw new PurchasePendingError(data.error??(Platform.OS==='ios'?'Please check Restore Purchases again shortly.':undefined));
  }
  if (!data.success) {
    throw new Error(data.error ?? "We couldn’t finish syncing your purchase. Try Restore Purchases");
  }
  return data;
}

async function refreshSubscriptionCache(
  options?: { preserveExisting?: boolean },
): Promise<void> {
  const epoch=sessionEpoch();
  const { data: sess } = await supabase.auth.getSession();
  const userId = sess.session?.user?.id;
  if (!userId||epoch!==sessionEpoch()||userId!==sessionUserId()) return;
  if (!options?.preserveExisting) clearCachedSubscription();
  try {
    await fetchSubscriptionTier(userId, { force: true });
    if(epoch!==sessionEpoch()||userId!==sessionUserId())return;
    // A purchase just upgraded the tier, so any locally-remembered
    // "quota exhausted" verdict from the old tier is now stale. Clear it
    // so the next Transform proceeds instead of popping the paywall again.
    clearQuotaExhausted();
  } catch (e) {
    console.warn('[iap] cache refresh failed:', e);
  }
}

// ---- Helpers ----

const TIER_RANK: Record<PricingTierKey, number> = {
  free: 0,
  plus: 1,
};

/**
 * Classify a subscription change. Mirrors the App Store Connect
 * subscription-group ranking: plus (level 1) > free. Same tier + same cycle =
 * same; solo<->duo or monthly<->yearly within plus is a crossgrade.
 * Same tier + different cycle = crossgrade (deferred per Apple).
 *
 * Used by the paywall CTA to choose the right label and post-action
 * messaging.
 */
export type SubscriptionChange =
  | 'new'         // user is on free, buying their first paid plan
  | 'same'        // exact same plan + cycle (button should be disabled)
  | 'upgrade'     // higher tier (immediate)
  | 'downgrade'   // lower tier (scheduled)
  | 'crossgrade'; // same tier, different cycle (scheduled per Apple StoreKit 2)

/**
 * Present Apple's offer-code redemption sheet (iOS only; real device
 * only -- not the simulator, and offer codes are not redeemable in
 * Sandbox/TestFlight per Apple, so this is testable only in a live
 * build with a real code).
 *
 * We mark the flow as user-initiated (same flag + 60s auto-clear as
 * purchaseSubscription) so the redeemed transaction fires
 * completeCallbacks -- refreshing the subscription cache + me-stats --
 * instead of going through the silent auto-renewal branch. Like a normal
 * purchase we do NOT show our own success alert: Apple's redemption sheet
 * already confirms success, and the Me page reflects the new tier on its
 * next focus (same industry-standard rationale as the paywall).
 *
 * Best-effort: never throws. On failure we clear the user-initiated flag
 * so a later unrelated transaction isn't mislabelled.
 */
export async function presentOfferCodeRedemption(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  if (coinPurchaseBusy() || userInitiatedInFlight) return;

  userInitiatedInFlight = true;
  purchaseIncludesFreeTrialInFlight = false;
  if (userInitiatedTimer) clearTimeout(userInitiatedTimer);
  userInitiatedTimer = setTimeout(() => {
    userInitiatedInFlight = false;
    purchaseIncludesFreeTrialInFlight = false;
    userInitiatedTimer = null;
  }, 60000);

  try {
    await presentCodeRedemptionSheetIOS();
  } catch (e) {
    console.warn('[iap] offer code redemption sheet failed:', e);
    userInitiatedInFlight = false;
    purchaseIncludesFreeTrialInFlight = false;
    if (userInitiatedTimer) {
      clearTimeout(userInitiatedTimer);
      userInitiatedTimer = null;
    }
  }
}

export function classifySubscriptionChange(
  current: { tier: PricingTierKey; cycle?: 'monthly' | 'yearly' | null },
  target: { tier: PricingTierKey; cycle: 'monthly' | 'yearly' },
): SubscriptionChange {
  if (current.tier === 'free') return 'new';
  if (current.tier === target.tier) {
    if (current.cycle === target.cycle) return 'same';
    return 'crossgrade';
  }
  if (TIER_RANK[target.tier] > TIER_RANK[current.tier]) return 'upgrade';
  return 'downgrade';
}

/**
 * Seat model for the v2 Plus plan. Both plus (solo) and plusduo (duo) grant the
 * same tier; the seat count is the only difference, so change classification
 * runs on the seat rank, not the tier.
 */
export type PlanSeat = 'plus' | 'plusduo';

const SEAT_RANK: Record<PlanSeat, number> = {
  plus: 1,
  plusduo: 2,
};

/**
 * Classify a plan change within Plus (Apple StoreKit 2 semantics, option A):
 *   - from free               -> 'new'      (immediate)
 *   - more seats (solo->duo)  -> 'upgrade'  (immediate; Apple prorates)
 *   - fewer seats (duo->solo) -> 'downgrade'(scheduled, end of period)
 *   - same seat, diff cycle   -> 'crossgrade'(scheduled; monthly<->yearly)
 *   - identical               -> 'same'
 *
 * Cycle changes are always crossgrade (never upgrade), so a monthly<->yearly
 * switch defers to period end -- no proration edge cases. Only a seat increase
 * is immediate.
 */
export function classifyPlanChange(
  current: { seat: PlanSeat; cycle: 'monthly' | 'yearly' } | null,
  target: { seat: PlanSeat; cycle: 'monthly' | 'yearly' },
): SubscriptionChange {
  if (!current) return 'new';
  if (current.seat === target.seat) {
    return current.cycle === target.cycle ? 'same' : 'crossgrade';
  }
  return SEAT_RANK[target.seat] > SEAT_RANK[current.seat] ? 'upgrade' : 'downgrade';
}

function pickHigherTier(
  a: PricingTierKey | undefined,
  b: PricingTierKey,
): PricingTierKey {
  if (!a) return b;
  return TIER_RANK[b] > TIER_RANK[a] ? b : a;
}
